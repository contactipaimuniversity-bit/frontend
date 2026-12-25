"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { askConfirm, toast } from "@/components/feedback";
import { StudentRows } from "@/components/student-rows";
import { AccessCodeModal, GiveCodesModal, MissingCardsModal, printCards } from "@/components/student-windows";
import { Filters, Modal, SearchBox, messageOf, useKept, useLoad, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import type { MissingCard } from "@/lib/cards";
import { navigateTo, pathForDossier } from "@/lib/routes";
import { Remark, StudentRow, StudentsList, findStudents, left, studentsPath } from "@/lib/students";
import { Person, User, formatMoney } from "@/lib/types";
import { de } from "@/lib/words";

// Les cartes d'étudiant et les codes d'accès. Le système sait qui n'en
// a pas : un seul bouton les fait tous, et chaque ligne permet d'en refaire un.

type Kind = "cartes" | "codes";
type Show = "a-faire" | "donne" | "fait";

const ACCESS_MARKS: Record<StudentRow["acces"], Remark> = {
  AUCUN: { text: "Pas de code", tone: "wait" },
  CODE_REMIS: { text: "Code donné", tone: "off" },
  ACTIF: { text: "Utilise l'application", tone: "ok" },
  FERME: { text: "Accès fermé", tone: "bad" },
};

/** Pourquoi il n'y a pas encore de matricule, donc ni carte ni code. */
const waitingFor = (row: StudentRow) => (!row.filiereConnue ? `Sa filière « ${row.filiere} » n'est pas dans la liste de l'école` : row.argent?.inscription ? `Il reste ${formatMoney(row.argent.inscription)} de frais d'inscription à payer` : "Ses frais d'inscription ne sont pas encore payés");

export function CardsPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const [kind, openKind] = useSection<Kind>(["cartes", "codes"]);
  const list = useLoad<StudentsList>(studentsPath(), refreshSignal);
  const [classId, setClassId] = useKept("cartes:classe", "");
  const [query, setQuery] = useKept("cartes:recherche", "");
  const [show, setShow] = useKept<Show>(`cartes:${kind}`, "a-faire");
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<StudentRow[] | null>(null);
  const [one, setOne] = useState<StudentRow | null>(null);
  const [missing, setMissing] = useState<MissingCard[] | null>(null);
  const [blocked, setBlocked] = useState(false);
  const canCards = hasAccess(user, "enrollments", "edit") || hasAccess(user, "academics", "edit");
  const canCodes = hasAccess(user, "enrollments", "edit") || hasAccess(user, "people", "edit");
  const can = kind === "cartes" ? canCards : canCodes;

  const present = (list.data?.etudiants ?? []).filter((row) => !left(row) && !row._offline);
  const classes = [...new Map(present.flatMap((row) => (row.classe ? [[row.classe.id, row.classe.nom] as const] : []))).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  const className = classes.find(([id]) => id === classId)?.[1] ?? "";
  const group = present.filter((row) => !classId || row.classe?.id === classId);
  // Sans matricule, ni carte ni code : le système l'explique au lieu de refuser plus tard.
  const withoutNumber = group.filter((row) => !row.matricule);
  const ready = group.filter((row) => row.matricule);
  const stateOf = (row: StudentRow): Show => (kind === "cartes" ? (row.carte ? "fait" : "a-faire") : row.acces === "AUCUN" ? "a-faire" : row.acces === "CODE_REMIS" ? "donne" : "fait");
  const todo = ready.filter((row) => stateOf(row) === "a-faire");
  const shown = kind === "cartes" && show === "donne" ? "a-faire" : show;
  const { rows, near } = findStudents(query.trim() ? ready : ready.filter((row) => stateOf(row) === shown), query);
  const refresh = () => { list.reload(); onChanged(); };

  const print = async (target: StudentRow[], renew = false) => {
    if (renew && !(await askConfirm({ title: `Refaire la carte ${de(target[0].prenom)} ?`, message: "À faire quand la carte est perdue ou abîmée. L'ancienne ne marchera plus au contrôle.", confirmLabel: "Refaire la carte" }))) return;
    setBusy(true);
    try {
      const rest = await printCards(target, className || (target.length === 1 ? `${target[0].nom} ${target[0].prenom}` : "etudiants"), renew);
      if (rest.length) setMissing(rest);
      refresh();
    } catch (failure) {
      toast(messageOf(failure, "Les cartes n'ont pas pu être préparées."), "error");
    } finally {
      setBusy(false);
    }
  };
  const count = (key: Show) => (list.data ? ready.filter((row) => stateOf(row) === key).length : null);
  const openFile = (inscriptionId: string) => navigateTo(pathForDossier({ type: "inscription", id: inscriptionId }));
  return (
    <div className="content-scroll">
      <div className="list-tools">
        <Filters label="Que voulez-vous faire ?" value={kind} onChange={openKind} choices={[{ value: "cartes", label: "Cartes" }, { value: "codes", label: "Codes d'accès" }]} />
        {classes.length > 1 && <select aria-label="Classe" value={classId} onChange={(event) => setClassId(event.target.value)}><option value="">Toutes les classes</option>{classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
      </div>
      {list.error && !list.data && <p className="notice warn">{list.error}</p>}
      {list.data && (
        <section className="big-action">
          <div>
            <h2>{!todo.length ? (kind === "cartes" ? "Toutes les cartes sont faites" : "Tout le monde a son code") : kind === "cartes" ? (todo.length > 1 ? `${todo.length} étudiants n'ont pas encore leur carte` : "Un étudiant n'a pas encore sa carte") : todo.length > 1 ? `${todo.length} étudiants n'ont pas encore de code` : "Un étudiant n'a pas encore de code"}</h2>
            <p>{kind === "cartes" ? "La carte sert à l'entrée et pour l'appel. Imprimez recto verso, sur du papier épais." : "Avec son code, l'étudiant voit ses notes, ses cours et ses paiements sur son téléphone."}</p>
          </div>
          {can && todo.length > 0 && (kind === "cartes"
            ? <button type="button" className="primary-button" disabled={busy} onClick={() => void print(todo)}><Printer size={19} aria-hidden="true" /> {busy ? "Préparation…" : todo.length > 1 ? `Imprimer les ${todo.length} cartes` : "Imprimer sa carte"}</button>
            : <button type="button" className="primary-button" onClick={() => setCodes(todo)}><Printer size={19} aria-hidden="true" /> {todo.length > 1 ? `Donner les ${todo.length} codes` : "Donner son code"}</button>)}
        </section>
      )}
      {withoutNumber.length > 0 && <p className="quiet-note">{withoutNumber.length > 1 ? `${withoutNumber.length} étudiants n'ont pas encore de matricule : ils auront leur ${kind === "cartes" ? "carte" : "code"} après.` : `Un étudiant n'a pas encore de matricule : il aura ${kind === "cartes" ? "sa carte" : "son code"} après.`} <button type="button" className="link-button" onClick={() => setBlocked(true)}>Voir pourquoi</button></p>}
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Chercher un étudiant" near={near} />
        <Filters label="Lesquels ?" value={query.trim() ? "" : shown} onChange={(value) => { setShow(value); setQuery(""); }} choices={kind === "cartes" ? [{ value: "a-faire", label: "Sans carte", count: count("a-faire") }, { value: "fait", label: "Carte déjà faite", count: count("fait") }] : [{ value: "a-faire", label: "Sans code", count: count("a-faire") }, { value: "donne", label: "Code donné", count: count("donne") }, { value: "fait", label: "Déjà dans l'application", count: count("fait") }]} />
      </div>
      <StudentRows key={`${kind}|${classId}|${shown}|${query}`} rows={list.data ? rows : list.error ? [] : null}
        // Le choix du dessus dit déjà ce que la liste montre : la remarque ne sert que pendant une recherche.
        marks={(row) => (!query.trim() && (kind === "cartes" || show !== "fait") ? [] : kind === "cartes" ? [row.carte ? { text: "Carte faite", tone: "ok" } : { text: "Sans carte", tone: "wait" }] : [ACCESS_MARKS[row.acces]])}
        onOpen={(row) => openFile(row.inscriptionId)}
        tail={(row) => (!can ? null : kind === "cartes"
          ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void print([row], row.carte)}>{row.carte ? "Refaire" : "Imprimer"}</button>
          : <button type="button" className="secondary-button" onClick={() => setOne(row)}>{row.acces === "AUCUN" ? "Donner son code" : "Nouveau code"}</button>)}
        empty={<p>{query ? `Personne ne correspond à « ${query} ».` : shown === "a-faire" ? (kind === "cartes" ? "Personne n'attend sa carte." : "Personne n'attend son code.") : "Personne pour l'instant."}</p>} />
      {codes && <GiveCodesModal rows={codes} name={className || "etudiants"} onClose={() => setCodes(null)} onDone={refresh} />}
      {one && <AccessCodeModal person={{ id: one.personneId, nom: one.nom, prenom: one.prenom, matricule: one.matricule } as Person} onClose={() => setOne(null)} onChanged={refresh} />}
      {missing && <MissingCardsModal missing={missing} onOpen={openFile} onClose={() => setMissing(null)} />}
      {blocked && (
        <Modal title="Pas encore de matricule" onClose={() => setBlocked(false)}>
          <p className="quiet-note">Le matricule arrive tout seul dès que les frais d&apos;inscription sont payés et que la filière est connue.</p>
          <ul className="reason-list">{withoutNumber.map((row) => <li key={row.inscriptionId}><span><strong>{row.nom} {row.prenom}</strong><small>{waitingFor(row)}</small></span><button type="button" className="secondary-button" onClick={() => openFile(row.inscriptionId)}>Ouvrir sa fiche</button></li>)}</ul>
        </Modal>
      )}
    </div>
  );
}
