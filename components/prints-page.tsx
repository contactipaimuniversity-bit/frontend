"use client";

import { useState } from "react";
import { PeriodPicker } from "@/components/period-picker";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, LoadingBlock, Modal, PageBar, SearchBox, useKept, useLoad, useTyped } from "@/components/ui-kit";
import { Scale, dayText, localDay, periodOf } from "@/lib/periods";
import { hourText } from "@/lib/words";
import { navigateTo, pathForDossier, pathForView } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";

// Les documents imprimés ou gardés en fichier : lequel, pour qui, par qui, quand.

type Print = {
  id: string;
  typeDocument: string;
  mode: string;
  dossierType?: string | null;
  dossierId?: string | null;
  libelle: string;
  reference?: string | null;
  utilisateurNom: string;
  date: string;
};
type Page = {
  data: Print[];
  auteurs: Array<{ utilisateurId: string; utilisateurNom: string }>;
  meta: { page: number; total: number; totalPages: number };
};

const DOCUMENTS: Record<string, string> = {
  RECU_PAIEMENT: "Reçu de paiement",
  RECU_REMBOURSEMENT: "Reçu d'argent rendu",
  CERTIFICAT_BOURSE: "Certificat de bourse",
  CERTIFICAT_INSCRIPTION: "Certificat d'inscription",
  CERTIFICAT_SCOLARITE: "Certificat de scolarité",
  ATTESTATION_REUSSITE: "Attestation de réussite",
  DIPLOME: "Diplôme",
  BULLETIN_NOTES: "Bulletin de notes",
  RELEVE_NOTES: "Relevé de notes",
  PV_DELIBERATION: "Décisions du jury",
  FICHE_ANONYMAT: "Codes d'un examen sans nom",
  CARTE_ETUDIANT: "Carte d'étudiant",
  CARTE_EMPLOYE: "Carte d'employé",
  ACCES_ETUDIANT: "Code d'accès d'un étudiant",
  LISTE_INSCRITS: "Liste d'étudiants",
  LISTE_BOURSIERS: "Liste des boursiers",
  LISTE_DEMANDES_BOURSE: "Liste des demandes de bourse",
  BULLETIN_PAIE: "Bulletin de paie",
  BON_COMMANDE: "Bon de commande",
  RAPPORT_ACTIVITE: "Rapport",
};
const MODES: Record<string, string> = { IMPRESSION: "Imprimé", PDF: "Imprimé, envoyé ou gardé", EXCEL: "Gardé en fichier Excel", WORD: "Gardé en fichier Word" };

const time = (value: string) => new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const dayTitle = (day: string) => {
  if (day === localDay()) return "Aujourd'hui";
  const name = dayText(day, { weekday: "long", day: "numeric", month: "long" });
  return name.charAt(0).toUpperCase() + name.slice(1);
};

function placeOf(print: Print) {
  if (!print.dossierId) return null;
  if (print.dossierType === "demande-bourse" || print.dossierType === "inscription") return { path: pathForDossier({ type: print.dossierType, id: print.dossierId }), label: "Ouvrir sa fiche" };
  if (print.dossierType === "depense") return { path: `${pathForView("États de besoin")}?depense=${print.dossierId}`, label: "Voir la dépense" };
  return null;
}

export function PrintsPage({ refreshSignal }: { refreshSignal: number }) {
  const [scale, setScale] = useKept<Scale>("imprimes:duree", "mois");
  const [day, setDay] = useKept("imprimes:jour", localDay());
  const [kind, setKind] = useKept("imprimes:document", "");
  const [who, setWho] = useKept("imprimes:qui", "");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Print | null>(null);
  const search = useTyped(query, () => setPage(1));
  const period = periodOf(scale, day);
  const params = new URLSearchParams({
    page: String(page),
    limit: "100",
    dateDebut: new Date(`${period.debut}T00:00:00`).toISOString(),
    dateFin: new Date(`${period.fin}T23:59:59.999`).toISOString(),
  });
  if (search) params.set("q", search);
  if (kind) params.set("typeDocument", kind);
  if (who) params.set("utilisateurId", who);
  const prints = useLoad<Page>(`/impressions?${params}`, refreshSignal);
  const data = prints.data;
  const busy = prints.pending || query.trim() !== search;
  const { near } = searchIn(busy ? null : data?.data, search, (print) => [print.libelle, print.reference, DOCUMENTS[print.typeDocument], print.utilisateurNom]);
  const days = new Map<string, Print[]>();
  for (const print of data?.data ?? []) {
    const key = localDay(print.date);
    days.set(key, [...(days.get(key) ?? []), print]);
  }
  const place = open && placeOf(open);
  // Un jour à cheval sur deux pages n'est pas montré en entier : son compte serait faux.
  const whole = (index: number) => !data || ((index > 0 || data.meta.page === 1) && (index < days.size - 1 || data.meta.page >= data.meta.totalPages));
  return (
    <div className="content-scroll">
      <PeriodPicker scale={scale} day={day} scales={["jour", "semaine", "mois"]} onChange={(nextScale, nextDay) => { setScale(nextScale); setDay(nextDay); setPage(1); }} />
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Chercher un nom, un numéro de reçu…" near={near} busy={busy} />
        <label className="year-choice">Quel document ?
          <select value={kind} onChange={(event) => { setKind(event.target.value); setPage(1); }}>
            <option value="">Tous</option>
            {Object.entries(DOCUMENTS).sort((a, b) => a[1].localeCompare(b[1], "fr")).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="year-choice">Par qui ?
          <select value={who} onChange={(event) => { setWho(event.target.value); setPage(1); }}>
            <option value="">Tout le monde</option>
            {data?.auteurs.map((item) => <option key={item.utilisateurId} value={item.utilisateurId}>{item.utilisateurNom}</option>)}
          </select>
        </label>
      </div>
      {prints.error && <p className="notice warn">{prints.error}</p>}
      {!data && !prints.error && <LoadingBlock lines={8} />}
      {data && !data.data.length && <div className="list-empty"><p>{search || kind || who ? "Aucun document ne correspond sur cette période." : "Aucun document imprimé sur cette période."}</p></div>}
      {[...days].map(([key, items], index) => (
        <section className={`list-group${busy ? " list-waiting" : ""}`} aria-busy={busy} key={key}>
          <h2>{dayTitle(key)} {whole(index) && <b>{items.length}</b>}</h2>
          <ListRows onOpen={setOpen} faces={false} empty={null} step={60} items={items.map((print): ListItem<Print> => ({
            key: print.id,
            lead: time(print.date),
            name: DOCUMENTS[print.typeDocument] ?? "Document",
            detail: print.libelle,
            side: print.utilisateurNom,
            row: print,
          }))} />
        </section>
      ))}
      {data && data.meta.totalPages > 1 && <PageBar page={data.meta.page} pageCount={data.meta.totalPages} total={data.meta.total} noun="document" onPage={setPage} />}
      {open && (
        <Modal title={DOCUMENTS[open.typeDocument] ?? "Document"} onClose={() => setOpen(null)}>
          <Facts items={[
            ["Pour", open.libelle],
            ...(open.reference ? [["Numéro", open.reference] as [string, string]] : []),
            ["Comment", MODES[open.mode] ?? "Imprimé"],
            ["Par", open.utilisateurNom],
            ["Quand", `${dayText(localDay(open.date))} à ${hourText(open.date)}`],
          ]} />
          <div className="form-actions">
            <button type="button" className={place ? "secondary-button" : "primary-button compact"} onClick={() => setOpen(null)}>Fermer</button>
            {place && <button type="button" className="primary-button compact" onClick={() => navigateTo(place.path)}>{place.label}</button>}
          </div>
        </Modal>
      )}
    </div>
  );
}
