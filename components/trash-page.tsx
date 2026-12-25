"use client";

import { ReactNode, useState } from "react";
import { askConfirm, toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, LoadingBlock, Modal, SearchBox, send, useAction, useLoad } from "@/components/ui-kit";
import { dayText, localDay } from "@/lib/periods";
import { searchIn } from "@/lib/search-match";
import { formatDate, formatMoney, statusLabels } from "@/lib/types";
import { phoneText } from "@/lib/words";

// La corbeille : ce qui a été supprimé, et un bouton pour le remettre.

type Entry = {
  id: string;
  type: string;
  libelle: string;
  motif: string;
  supprimeParNom: string;
  dateSuppression: string;
};
type Snapshot = Record<string, unknown>;
type Detail = Entry & {
  donnees: Snapshot | null;
  /** Ce qui revient en même temps, parce qu'il ne tient pas sans. */
  avec: Array<{ id: string; libelle: string }>;
  impossible: string | null;
};

const KINDS: Record<string, string> = {
  PERSONNE: "Fiche d'une personne",
  DEMANDE_BOURSE: "Demande de bourse",
  INSCRIPTION: "Inscription",
  UTILISATEUR: "Compte d'un collègue",
  ELEMENT_REQUIS: "Pièce ou frais demandé",
  TYPE_BOURSE: "Bourse",
};

const text = (value: unknown) => (typeof value === "string" && value ? value : null);
const rowsOf = (value: unknown) => (Array.isArray(value) ? (value as Snapshot[]) : []);
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count > 1 ? many : one}`;

/** Ce qui était écrit dessus, en quelques lignes : de quoi reconnaître le bon. */
function remembered({ type, donnees }: Detail): Array<[string, ReactNode]> {
  if (!donnees) return [];
  const facts: Array<[string, ReactNode]> = [];
  const add = (label: string, value: string | null | undefined) => { if (value) facts.push([label, value]); };
  const paid = (list: Snapshot[]) => {
    const total = list.reduce((sum, item) => sum + Number(item.montant ?? 0), 0);
    if (list.length) add("Paiements", `${plural(list.length, "paiement")}, ${formatMoney(total)}`);
  };
  const schooling = (item: Snapshot) => [text(item.anneeScolaire), text(item.filiere), text(item.niveau)].filter(Boolean).join(", ");
  switch (type) {
    case "PERSONNE": {
      const person = (donnees.personne ?? {}) as Snapshot;
      add("Matricule", text(person.matricule));
      add("Téléphone", phoneText(text(person.telephone)));
      add("Date de naissance", text(person.dateNaissance) && formatDate(String(person.dateNaissance)));
      add("Parent", [text(person.tuteurPrenom), text(person.tuteurNom), phoneText(text(person.tuteurTelephone))].filter(Boolean).join(" "));
      add("Inscriptions", rowsOf(donnees.inscriptions).map(schooling).join(" · "));
      const requests = rowsOf(donnees.demandesBourse).length;
      add("Bourse", requests ? plural(requests, "demande de bourse", "demandes de bourse") : null);
      paid(rowsOf(donnees.paiements));
      break;
    }
    case "DEMANDE_BOURSE":
      add("Filière", [text(donnees.filiereSouhaitee), text(donnees.niveauDemande)].filter(Boolean).join(", "));
      add("Demandée le", text(donnees.dateDepot) && formatDate(String(donnees.dateDepot)));
      add("État", text(donnees.statut) && (statusLabels[String(donnees.statut)] ?? null));
      paid(rowsOf(donnees.paiements));
      break;
    case "INSCRIPTION":
      add("Études", schooling(donnees));
      add("Date d'inscription", text(donnees.dateInscription) && formatDate(String(donnees.dateInscription)));
      paid(rowsOf(donnees.paiements));
      break;
    case "UTILISATEUR":
      add("Adresse email", text(donnees.email));
      break;
    case "ELEMENT_REQUIS": {
      const element = (donnees.elementRequis ?? {}) as Snapshot;
      const amount = Number(element.montantAttendu ?? 0);
      if (amount) add("Montant", formatMoney(amount));
      const files = rowsOf(donnees.elementsDossier).length;
      add("Demandé à", files ? plural(files, "étudiant") : null);
      break;
    }
    case "TYPE_BOURSE":
      add("Réduction", donnees.tauxReduction ? `${Number(donnees.tauxReduction)} %` : null);
      add("Moyenne à garder", donnees.moyenneMinimale ? `${String(donnees.moyenneMinimale).replace(".", ",")} sur 20` : null);
      break;
  }
  return facts;
}

/** « Serge Bemba · Marketing · 2026-2027 » : le nom, puis de quoi il s'agit. */
const split = (entry: Entry) => {
  const [name, ...rest] = entry.libelle.split(" · ");
  return { name, detail: [KINDS[entry.type] ?? "Autre", ...rest].join(", ") };
};

const when = (value: string) => {
  const day = localDay(value);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return day === localDay() ? "Aujourd'hui" : day === localDay(yesterday) ? "Hier" : dayText(day);
};

export function TrashPage({ refreshSignal }: { refreshSignal: number }) {
  const entries = useLoad<Entry[]>("/corbeille", refreshSignal);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Entry | null>(null);
  const { rows: found, near } = searchIn(entries.data, query, (entry) => [entry.libelle, KINDS[entry.type], entry.supprimeParNom, entry.motif], true);
  return (
    <div className="content-scroll">
      {(entries.data?.length ?? 0) > 8 && <div className="list-tools"><SearchBox value={query} onChange={setQuery} placeholder="Chercher un nom" near={near} /></div>}
      {entries.error && <p className="notice warn">{entries.error}</p>}
      <ListRows onOpen={setOpen} faces={false}
        empty={query ? <p>Rien ne correspond à « {query} ».</p> : <p>La corbeille est vide. Ce que vous supprimez arrive ici, et peut en revenir.</p>}
        items={found?.map((entry): ListItem<Entry> => ({
          key: entry.id,
          ...split(entry),
          side: `Supprimé par ${entry.supprimeParNom}`,
          amount: when(entry.dateSuppression),
          row: entry,
        })) ?? (entries.error ? [] : null)} />
      {open && <EntryWindow entry={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); entries.reload(); }} />}
    </div>
  );
}

function EntryWindow({ entry, onClose, onDone }: { entry: Entry; onClose: () => void; onDone: () => void }) {
  const detail = useLoad<Detail>(`/corbeille/${entry.id}`, 0);
  const action = useAction();
  const restore = () => void action.run(async () => {
    const result = await send<{ avec?: string[] }>(`/corbeille/${entry.id}/restaurer`, "POST", undefined, true);
    toast(result.avec?.length ? `« ${entry.libelle} » est de retour, avec ${result.avec.map((name) => `« ${name} »`).join(" et ")}.` : `« ${entry.libelle} » est de retour à sa place.`);
    onDone();
  });
  const erase = async () => {
    if (!(await askConfirm({ title: `Supprimer « ${entry.libelle} » pour toujours ?`, message: "Personne ne pourra plus le remettre.", confirmLabel: "Supprimer pour toujours", danger: true }))) return;
    void action.run(async () => {
      await send(`/corbeille/${entry.id}`, "DELETE", undefined, true);
      toast(`« ${entry.libelle} » est supprimé pour toujours.`);
      onDone();
    });
  };
  const data = detail.data;
  return (
    <Modal title={split(entry).name} onClose={onClose}>
      {detail.error && <p className="notice warn">{detail.error}</p>}
      {!data && !detail.error && <LoadingBlock lines={5} />}
      {data && (
        <>
          <Facts items={[
            ["C'était", KINDS[entry.type] ?? "Autre"],
            ...remembered(data),
            ["Supprimé", `${when(entry.dateSuppression)}, par ${entry.supprimeParNom}`],
            ["Pourquoi", entry.motif],
          ]} />
          {data.impossible && <p className="notice warn"><span>On ne peut plus le remettre. {data.impossible}.</span></p>}
          {data.avec.length > 0 && !data.impossible && <p className="quiet-note">{data.avec.map((item) => `« ${item.libelle} »`).join(" et ")} {data.avec.length > 1 ? "reviendront" : "reviendra"} aussi.</p>}
          <p className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void erase()}>Supprimer pour toujours</button></p>
        </>
      )}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onClose}>Fermer</button>
        {data && !data.impossible && <button type="button" className="primary-button compact" disabled={action.busy} onClick={restore}>{action.busy ? "Un instant…" : "Remettre à sa place"}</button>}
      </div>
    </Modal>
  );
}
