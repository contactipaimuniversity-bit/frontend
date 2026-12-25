"use client";

import { useEffect, useState } from "react";
import { Copy, ExternalLink, UserPlus } from "lucide-react";
import { askConfirm, toast } from "@/components/feedback";
import { CALL_RESULTS, CallModal, ProspectModal, callResult } from "@/components/prospect-windows";
import { DecisionModal, InterviewModal } from "@/components/scholarship-tab";
import { ScholarsListModal } from "@/components/scholars-list";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, Filters, Modal, PageActions, PrintButton, SearchBox, personName, send, useAction, useAllPages, useAutoOpen, useKept, useLoad } from "@/components/ui-kit";
import { canOpenSheet, hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { tablePdf } from "@/lib/pdf-docs";
import { NEW_APPLICATION_PATH, NEW_STUDENT_PATH, navigateTo, pathForDossier, pathForPerson } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { Remark, requestedLevel } from "@/lib/students";
import { Application, Person, PersonPage, Prospect, User, formatDate } from "@/lib/types";
import { momentText, phoneText } from "@/lib/words";

// Ceux qui ne sont pas encore étudiants. Chaque ligne porte le bouton de
// l'étape suivante : on avance sans chercher où aller.

const personWords = (person?: { nom: string; prenom: string; telephone?: string | null; matricule?: string | null; quartier?: string | null; ville?: string | null } | null) => [`${person?.prenom ?? ""} ${person?.nom ?? ""}`, person?.telephone, person?.matricule, { firm: person?.quartier }, { firm: person?.ville }];

// ---------- Demandes de bourse ----------

type Stage = "entretien" | "prevu" | "decision" | "inscription" | "fini";
/** L'entretien n'a pas encore eu lieu. */
const toCome = (item: Application) => Boolean(item.dateEntretien) && new Date(item.dateEntretien!) > new Date();
const stageOf = (item: Application): Stage => (item.statut === "EN_ATTENTE" ? "entretien" : item.statut === "ENTRETIEN_PROGRAMME" && toCome(item) ? "prevu" : item.statut === "ENTRETIEN_PROGRAMME" || item.statut === "EN_DELIBERATION" ? "decision" : item.statut === "ACCEPTEE" && !item.inscriptions?.length ? "inscription" : "fini");
const STAGES: Array<{ key: Exclude<Stage, "fini">; title: string }> = [
  { key: "decision", title: "Décision à prendre" },
  { key: "inscription", title: "Bourse accordée, à inscrire" },
  { key: "entretien", title: "Entretien à fixer" },
  { key: "prevu", title: "Entretien prévu" },
];
type Tab = "a-traiter" | "pieces" | "acceptees" | "refusees" | "toutes";
const shortMoment = (value: string) => momentText(value, { day: "numeric", month: "short" });
const missingPieces = (item: Application) => (item.elementsDossier ?? []).filter((piece) => piece.montantAttendu === null && !["FOURNI", "SUBSTITUE"].includes(piece.statut)).map((piece) => piece.elementRequis?.nom ?? "une pièce");
/** Une fois inscrit, ce qui manque se suit chez les étudiants. */
const lacksPieces = (item: Application) => item.statut !== "REFUSEE" && !item.inscriptions?.length && missingPieces(item).length > 0;

function applicationMarks(item: Application): Remark[] {
  if (item._offline) return [{ text: "Pas encore envoyé", tone: "wait" }];
  if (item.statut === "REFUSEE") return [{ text: "Refusée", tone: "off" }];
  const pieces = missingPieces(item).length;
  return [
    ...(item.statut === "ACCEPTEE" ? [{ text: item.typeBourse?.nom ?? "Accordée", tone: "ok" as const }] : []),
    ...(item.statut === "ENTRETIEN_PROGRAMME" && item.dateEntretien ? [{ text: `Entretien ${shortMoment(item.dateEntretien)}`, tone: toCome(item) ? "off" as const : "bad" as const }] : []),
    ...((item.obligationsImpayees ?? []).length ? [{ text: "Frais non payés", tone: "bad" as const }] : []),
    ...(pieces ? [{ text: pieces > 1 ? `${pieces} pièces manquent` : "1 pièce manque", tone: "wait" as const }] : []),
  ].slice(0, 2);
}

export function ApplicationsPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const list = useAllPages<Application>("/demandes-bourse", refreshSignal);
  const [tab, setTab] = useKept<Tab>("demandes:onglet", "a-traiter");
  const [query, setQuery] = useKept("demandes:recherche", "");
  const [open, setOpen] = useState<{ kind: "entretien" | "decision"; item: Application } | null>(null);
  const [printing, setPrinting] = useState(false);
  // On vient de « 3 entretiens dans les 7 jours » : ce groupe passe devant.
  const [first, setFirst] = useState<Stage | null>(null);
  useAutoOpen("statut", (value) => { setQuery(""); setFirst(value === "ENTRETIEN_PROGRAMME" ? "prevu" : null); setTab(value === "ACCEPTEE" ? "acceptees" : value === "REFUSEE" ? "refusees" : "a-traiter"); });
  useAutoOpen("manque", () => { setQuery(""); setTab("pieces"); });
  useAutoOpen("nouveau", () => navigateTo(NEW_APPLICATION_PATH));
  const canEdit = hasAccess(user, "scholarships", "edit");
  const canEnroll = hasAccess(user, "enrollments", "edit");
  const all = list.rows ?? [];
  const inTab = (item: Application, key: Tab) => key === "toutes" || (key === "pieces" ? lacksPieces(item) : key === "a-traiter" ? stageOf(item) !== "fini" : item.statut === (key === "acceptees" ? "ACCEPTEE" : "REFUSEE"));
  const { rows: found, near } = searchIn(query.trim() ? all : all.filter((item) => inTab(item, tab)), query, (item) => [...personWords(item.personne), item.filiereSouhaitee, { firm: item.ecoleOrigine }]);
  const items = (rows: Application[]) => rows.map((item): ListItem<Application> => ({ key: item.id, name: personName(item.personne), ...(tab === "pieces" && !query.trim() ? { detail: `Il manque : ${missingPieces(item).join(", ")}` } : { detail: `${item.filiereSouhaitee} · ${requestedLevel(item.niveauDemande)}`, marks: applicationMarks(item) }), row: item }));
  const changed = () => { list.reload(); onChanged(); };
  const next = (item: Application) => {
    const stage = stageOf(item);
    if (stage === "entretien" && canEdit) return <button type="button" className="secondary-button" onClick={() => setOpen({ kind: "entretien", item })}>Fixer l&apos;entretien</button>;
    if ((stage === "decision" || stage === "prevu") && canEdit) return <button type="button" className="secondary-button" onClick={() => setOpen({ kind: "decision", item })}>Décider</button>;
    if (stage === "inscription" && canEnroll) return <button type="button" className="secondary-button" onClick={() => navigateTo(`${NEW_STUDENT_PATH}?demande=${item.id}`)}>Inscrire</button>;
    return null;
  };
  const openSheet = (item: Application) => navigateTo(pathForDossier({ type: "demande-bourse", id: item.id }));
  const count = (key: Tab) => (list.rows ? all.filter((item) => inTab(item, key)).length : null);
  const grouped = tab === "a-traiter" && !query.trim();
  return (
    <div className="content-scroll">
      <PageActions>
        {all.length > 0 && <PrintButton what="une liste" onClick={() => setPrinting(true)} />}
        {canEdit && <button type="button" className="primary-button compact" onClick={() => navigateTo(NEW_APPLICATION_PATH)}><UserPlus size={18} aria-hidden="true" /> Enregistrer une demande</button>}
      </PageActions>
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Nom, téléphone ou filière" near={near} />
        <Filters label="Quelles demandes ?" value={query.trim() ? "" : tab} onChange={(value) => { setTab(value); setQuery(""); }} choices={[{ value: "a-traiter", label: "À traiter", count: count("a-traiter") }, ...(tab === "pieces" || count("pieces") ? [{ value: "pieces" as const, label: "Il manque une pièce", count: count("pieces") }] : []), { value: "acceptees", label: "Acceptées", count: count("acceptees") }, { value: "refusees", label: "Refusées", count: count("refusees") }, { value: "toutes", label: "Toutes", count: count("toutes") }]} />
      </div>
      {list.error && !list.rows && <p className="notice warn">{list.error}</p>}
      {grouped && list.rows && found.length > 0 ? [...STAGES].sort((a, b) => Number(b.key === first) - Number(a.key === first)).map(({ key, title }) => {
        const rows = found.filter((item) => stageOf(item) === key);
        if (key === "prevu") rows.sort((a, b) => (a.dateEntretien ?? "").localeCompare(b.dateEntretien ?? ""));
        return rows.length ? <section key={key} className="list-group"><h2>{title} <b>{rows.length}</b></h2><ListRows items={items(rows)} step={8} onOpen={openSheet} tail={next} empty={null} /></section> : null;
      }) : (
        <ListRows key={`${tab}|${query}`} items={list.rows ? items(found) : list.error ? [] : null} onOpen={openSheet} tail={next}
          empty={query ? <p>Personne ne correspond à « {query} ».</p> : tab === "a-traiter" && all.length ? <p>Rien à traiter : toutes les demandes ont eu leur réponse.</p> : tab === "pieces" ? <p>Il ne manque aucune pièce.</p> : <><p>Aucune demande pour l&apos;instant.</p>{canEdit && <button type="button" className="primary-button compact" onClick={() => navigateTo(NEW_APPLICATION_PATH)}>Enregistrer une demande</button>}</>} />
      )}
      {open?.kind === "entretien" && <InterviewModal person={open.item.personne!} application={{ id: open.item.id, dateEntretien: open.item.dateEntretien ?? null, equipeEntretien: open.item.equipeEntretien ?? null }} onClose={() => setOpen(null)} onSaved={changed} />}
      {open?.kind === "decision" && <DecisionModal person={open.item.personne!} application={{ id: open.item.id, statut: open.item.statut, typeBourse: null }} user={user} onClose={() => setOpen(null)} onSaved={changed} />}
      {printing && <ScholarsListModal onClose={() => setPrinting(false)} />}
    </div>
  );
}

// ---------- Personnes intéressées ----------

type Follow = "A_RELANCER" | "RELANCE" | "CONVERTI" | "ABANDONNE" | "TOUTES";

export function InterestedPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const list = useAllPages<Prospect>("/prospects", refreshSignal);
  const [tab, setTab] = useKept<Follow>("interesses:onglet", "A_RELANCER");
  const [query, setQuery] = useKept("interesses:recherche", "");
  const [open, setOpen] = useState<{ kind: "ajouter" } | { kind: "appel" | "corriger"; item: Prospect } | null>(null);
  useAutoOpen("nouveau", () => setOpen({ kind: "ajouter" }));
  useAutoOpen("q", setQuery);
  const canEdit = hasAccess(user, "prospects", "edit");
  const opensSheet = canOpenSheet(user);
  const all = list.rows ?? [];
  const { rows: found, near } = searchIn(query.trim() ? all : all.filter((item) => tab === "TOUTES" || item.statutRelance === tab), query, (item) => [...personWords(item.personne), item.filiereSouhaitee]);
  // Ceux qu'on a promis de rappeler passent devant.
  const due = (item: Prospect) => item.relances?.[0]?.dateProchaineRelance ?? "9999";
  const rows = tab === "A_RELANCER" && !query ? [...found].sort((a, b) => due(a).localeCompare(due(b))) : found;
  const marks = (item: Prospect): Remark[] => {
    const date = item.relances?.[0]?.dateProchaineRelance;
    if (item.statutRelance === "A_RELANCER") return date ? [{ text: `À rappeler le ${formatDate(date)}`, tone: new Date(date) <= new Date() ? "bad" : "wait" }] : item.relances?.length ? [{ text: "À rappeler", tone: "wait" }] : [];
    return [{ text: callResult(item.statutRelance), tone: item.statutRelance === "CONVERTI" ? "ok" : "off" }];
  };
  const changed = () => { list.reload(); onChanged(); };
  const count = (key: Follow) => (list.rows ? all.filter((item) => item.statutRelance === key).length : null);
  const info = (item: Prospect) => ({ ...item, personne: item.personne });
  return (
    <div className="content-scroll">
      <PageActions>{canEdit && <button type="button" className="primary-button compact" onClick={() => setOpen({ kind: "ajouter" })}><UserPlus size={18} aria-hidden="true" /> Ajouter une personne</button>}</PageActions>
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Nom, téléphone ou filière" near={near} />
        <Filters label="Lesquelles ?" value={query.trim() ? "" : tab} onChange={(value) => { setTab(value); setQuery(""); }} choices={[...CALL_RESULTS.map((item) => ({ value: item.value as Follow, label: item.value === "A_RELANCER" ? "À appeler" : item.value === "RELANCE" ? "En attente" : item.value === "CONVERTI" ? "Veulent s'inscrire" : "Ne viendront pas", count: count(item.value as Follow) })), { value: "TOUTES", label: "Toutes", count: list.rows ? all.length : null }]} />
      </div>
      {list.error && !list.rows && <p className="notice warn">{list.error}</p>}
      <ListRows key={`${tab}|${query}`} onOpen={(item) => (opensSheet && item.personne ? navigateTo(pathForPerson(item.personne.id)) : setOpen({ kind: "corriger", item }))}
        items={list.rows ? rows.map((item) => ({ key: item.id, name: personName(item.personne), detail: [phoneText(item.personne?.telephone), item.filiereSouhaitee].filter(Boolean).join(" · ") || "Aucun numéro", marks: marks(item), row: item })) : list.error ? [] : null}
        tail={(item) => (canEdit ? <button type="button" className="secondary-button" onClick={() => setOpen({ kind: "appel", item })}>Noter l&apos;appel</button> : null)}
        empty={query ? <p>Personne ne correspond à « {query} ».</p> : tab === "A_RELANCER" && all.length ? <p>Personne à appeler pour l&apos;instant.</p> : <><p>Personne ici pour l&apos;instant.</p>{canEdit && <button type="button" className="primary-button compact" onClick={() => setOpen({ kind: "ajouter" })}>Ajouter une personne</button>}</>} />
      {open?.kind === "ajouter" && <ProspectModal onClose={() => setOpen(null)} onSaved={changed} />}
      {open?.kind === "corriger" && <ProspectModal prospect={info(open.item)} onClose={() => setOpen(null)} onSaved={changed} />}
      {open?.kind === "appel" && <CallModal prospect={info(open.item)} onClose={() => setOpen(null)} onSaved={(result) => { changed(); if (result === "CONVERTI" && opensSheet && open.item.personne) navigateTo(pathForPerson(open.item.personne.id)); }} />}
    </div>
  );
}

// ---------- Lycéens du site ----------

type Leaver = { id: string; nom: string; prenom: string; sexe: string; dateNaissance: string; telephone?: string | null; ecole: string; classe: string; serie: string; tuteurNom: string; tuteurPrenom: string; tuteurTelephone: string; filiereSouhaitee: string; dateEnregistrement: string; contacte: boolean };
type Wishes = { parFiliere: Array<{ filiere: string; total: number }>; parEcole: Array<{ ecole: string; total: number }> };
const FORM_PATH = "/enregistrements";
const age = (date: string) => Math.floor((Date.now() - new Date(date).getTime()) / (365.25 * 24 * 60 * 60 * 1000));

export function LeaversPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const list = useAllPages<Leaver>("/futurs-etudiants", refreshSignal);
  const wishes = useLoad<Wishes>("/futurs-etudiants/synthese", refreshSignal);
  const [tab, setTab] = useKept<"non" | "oui">("lyceens:onglet", "non");
  const [query, setQuery] = useKept("lyceens:recherche", "");
  const [open, setOpen] = useState<Leaver | null>(null);
  const action = useAction();
  useAutoOpen("q", setQuery);
  const canEdit = hasAccess(user, "prospects", "edit");
  const all = list.rows ?? [];
  const { rows, near } = searchIn(query.trim() ? all : all.filter((item) => item.contacte === (tab === "oui")), query, (item) => [`${item.prenom} ${item.nom}`, item.telephone, item.tuteurTelephone, item.ecole, item.filiereSouhaitee]);
  const changed = () => { list.reload(); onChanged(); };
  const link = () => `${window.location.origin}${FORM_PATH}`;
  const copy = () => void action.run(async () => { await navigator.clipboard.writeText(link()); toast("Lien copié : envoyez-le aux lycéens."); });
  const mark = (item: Leaver) => void action.run(async () => { await send(`/futurs-etudiants/${item.id}`, "PATCH", { contacte: !item.contacte }, true); toast(item.contacte ? "Remis dans la liste à appeler." : "Appel noté."); setOpen(null); changed(); });
  // Le lycéen devient une personne suivie, sans rien ressaisir.
  const follow = (item: Leaver) => void action.run(async () => {
    const prospect = await send<{ personneId: string }>("/prospects", "POST", { nom: item.nom, prenom: item.prenom, telephone: item.telephone || undefined, dateNaissance: item.dateNaissance, tuteurNom: item.tuteurNom, tuteurPrenom: item.tuteurPrenom, tuteurTelephone: item.tuteurTelephone, filiereSouhaitee: item.filiereSouhaitee, intention: `Lycéen en ${item.classe} série ${item.serie} au ${item.ecole}`, sourceConnaissance: "Formulaire en ligne des lycéens" }, true);
    if (!item.contacte) await send(`/futurs-etudiants/${item.id}`, "PATCH", { contacte: true }, true);
    toast(`${item.prenom} est maintenant dans les personnes intéressées.`);
    setOpen(null);
    changed();
    if (prospect?.personneId && canOpenSheet(user)) navigateTo(pathForPerson(prospect.personneId));
  });
  const remove = async (item: Leaver) => {
    if (!(await askConfirm({ title: `Supprimer ${item.prenom} ${item.nom} ?`, message: "Cette fiche disparaît pour toujours. Utile seulement pour une fausse fiche ou un doublon.", confirmLabel: "Supprimer", danger: true }))) return;
    void action.run(async () => { await send(`/futurs-etudiants/${item.id}`, "DELETE", undefined, true); toast("Fiche supprimée."); setOpen(null); changed(); });
  };
  const print = () => void action.run(() => tablePdf({
    title: "LYCÉENS INTÉRESSÉS",
    subtitle: `${rows.length} lycéen${rows.length > 1 ? "s" : ""}${query ? ` · « ${query} »` : tab === "non" ? " · à appeler" : " · déjà appelés"}`,
    fileName: "lyceens-interesses.pdf",
    columns: [{ label: "Lycéen", width: 52 }, { label: "Naissance", width: 24 }, { label: "Lycée", width: 55 }, { label: "Classe · série", width: 30 }, { label: "Parent", width: 46 }, { label: "Téléphone", width: 28 }, { label: "Filière voulue", width: 32 }],
    rows: rows.map((item) => [`${item.nom} ${item.prenom} (${item.sexe})`, formatDate(item.dateNaissance), item.ecole, `${item.classe} · ${item.serie}`, `${item.tuteurNom} ${item.tuteurPrenom}`, phoneText(item.tuteurTelephone), item.filiereSouhaitee]),
  }));
  return (
    <div className="content-scroll">
      <PageActions>
        <PrintButton what="cette liste" disabled={!rows.length || action.busy} onClick={print} />
        <button type="button" className="primary-button compact" onClick={copy}><Copy size={18} aria-hidden="true" /> Copier le lien à partager</button>
      </PageActions>
      <p className="quiet-note">Les lycéens qui ont rempli le formulaire du site. <a className="link-button" href={FORM_PATH} target="_blank" rel="noreferrer">Voir le formulaire <ExternalLink size={15} aria-hidden="true" /></a></p>
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Nom, lycée, téléphone ou filière" near={near} />
        <Filters label="Lesquels ?" value={query.trim() ? "" : tab} onChange={(value) => { setTab(value); setQuery(""); }} choices={[{ value: "non", label: "À appeler", count: list.rows ? all.filter((item) => !item.contacte).length : null }, { value: "oui", label: "Déjà appelés", count: list.rows ? all.filter((item) => item.contacte).length : null }]} />
      </div>
      {(action.error || (list.error && !list.rows)) && <p className="notice warn">{action.error || list.error}</p>}
      <ListRows key={`${tab}|${query}`} onOpen={setOpen}
        items={list.rows ? rows.map((item) => ({ key: item.id, name: `${item.nom} ${item.prenom}`, detail: `${item.classe} série ${item.serie}, ${item.ecole}`, side: item.filiereSouhaitee, row: item })) : list.error ? [] : null}
        tail={(item) => (canEdit && !item.contacte ? <button type="button" className="secondary-button" disabled={action.busy} onClick={() => mark(item)}>J&apos;ai appelé</button> : null)}
        empty={query ? <p>Personne ne correspond à « {query} ».</p> : all.length ? <p>{tab === "non" ? "Tous les lycéens ont été appelés." : "Aucun lycéen appelé pour l'instant."}</p> : <><p>Aucun lycéen pour l&apos;instant. Partagez le lien du formulaire dans les lycées.</p><button type="button" className="primary-button compact" onClick={copy}>Copier le lien</button></>} />
      {Boolean(wishes.data?.parFiliere.length) && (
        <details className="sheet-more">
          <summary>Ce qu&apos;ils veulent étudier</summary>
          <Facts items={[...wishes.data!.parFiliere.map((item): [string, string] => [item.filiere, `${item.total} lycéen${item.total > 1 ? "s" : ""}`])]} />
          {wishes.data!.parEcole.length > 0 && <p className="quiet-note">Lycées les plus présents : {wishes.data!.parEcole.map((item) => `${item.ecole} (${item.total})`).join(", ")}.</p>}
        </details>
      )}
      {open && (
        <Modal title={`${open.prenom} ${open.nom}`} onClose={() => setOpen(null)}>
          <Facts items={[
            ["Filière voulue", open.filiereSouhaitee],
            ["Lycée", `${open.ecole}, ${open.classe} série ${open.serie}`],
            ["Âge", `${age(open.dateNaissance)} ans (naissance le ${formatDate(open.dateNaissance)})`],
            ["Téléphone", open.telephone ? <a href={`tel:${open.telephone}`}>{phoneText(open.telephone)}</a> : null],
            ["Parent", `${open.tuteurPrenom} ${open.tuteurNom}`],
            ["Téléphone du parent", <a key="tel" href={`tel:${open.tuteurTelephone}`}>{phoneText(open.tuteurTelephone)}</a>],
            ["Formulaire rempli le", formatDate(open.dateEnregistrement)],
          ]} />
          {canEdit && (
            <div className="form-actions">
              <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove(open)}>Supprimer</button>
              <button type="button" className="secondary-button" disabled={action.busy} onClick={() => mark(open)}>{open.contacte ? "Remettre à appeler" : "J'ai appelé"}</button>
              <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => follow(open)}>Suivre cette personne</button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

// ---------- Toutes les personnes ----------

/** Le répertoire entier : on cherche un nom, on ouvre sa fiche. */
export function PeopleListPage({ refreshSignal }: { refreshSignal: number }) {
  const [query, setQuery] = useKept("personnes:recherche", "");
  const [result, setResult] = useState<{ key: string; rows: Person[]; total: number; pages: number } | null>(null);
  const [error, setError] = useState("");
  const [pages, setPages] = useState(1);
  useAutoOpen("q", setQuery);
  const typed = query.trim();
  const key = `${typed}|${pages}|${refreshSignal}`;
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void Promise.all(Array.from({ length: pages }, (_, index) => apiFetch<PersonPage>(`/personnes?page=${index + 1}&limit=100${typed ? `&q=${encodeURIComponent(typed)}` : ""}`)))
        .then((list) => { if (active) { setResult({ key, rows: list.flatMap((page) => page.data), total: list[0].meta.total, pages: list[0].meta.totalPages }); setError(""); } })
        .catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : "Liste indisponible."); });
    }, typed ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [key, pages, typed]);
  return (
    <div className="content-scroll">
      <p className="quiet-note">Toutes les personnes connues de l&apos;école : étudiants, candidats et personnes intéressées.</p>
      <div className="list-tools"><SearchBox value={query} onChange={(value) => { setQuery(value); setPages(1); }} placeholder="Nom, matricule ou téléphone" near={searchIn(result?.rows, typed, personWords).near} /></div>
      {error && !result && <p className="notice warn">{error}</p>}
      {result && <div className="list-head"><p><strong>{result.total}</strong> {result.total > 1 ? "personnes" : "personne"}</p></div>}
      <ListRows key={typed} step={100} onOpen={(person) => navigateTo(pathForPerson(person.id))}
        items={result ? result.rows.map((person) => ({ key: person.id, name: `${person.nom} ${person.prenom}`, detail: person.matricule ?? "Sans matricule", side: phoneText(person.telephone), row: person })) : error ? [] : null}
        empty={<p>{typed ? `Personne ne correspond à « ${typed} ».` : "Personne pour l'instant."}</p>} />
      {result && result.pages > pages && <button type="button" className="list-more" onClick={() => setPages(pages + 1)}>Voir plus de personnes</button>}
    </div>
  );
}
