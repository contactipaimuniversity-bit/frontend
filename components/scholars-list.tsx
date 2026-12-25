"use client";

import { useState } from "react";
import { toast } from "@/components/feedback";
import { LoadingBlock, Modal, PillChoice, messageOf, useLoad } from "@/components/ui-kit";
import { citiesOf, cityOf } from "@/lib/cities";
import { type Cell, type SheetColumn, docxFile, officeLogo, saveOffice, xlsxFile } from "@/lib/office-docs";
import {
  APPLICATION_COLUMNS,
  PendingScholarshipApplication,
  SCHOLAR_COLUMNS,
  Scholar,
  applicationCells,
  applicationLevel,
  applicationLines,
  paymentText,
  pendingScholarshipApplicationsPdf,
  pieceText,
  scholarCells,
  scholarsPdf,
} from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { generatedByLine } from "@/lib/session";
import { formatDate, ScholarshipType, statusLabels } from "@/lib/types";
import { phoneText } from "@/lib/words";

const SITUATIONS = [
  { value: "EN_ATTENTE", label: "Demandes à étudier", title: "Demandes de bourse en attente" },
  { value: "TOUS", label: "Tous les boursiers", title: "Liste des boursiers" },
  { value: "INSCRITS", label: "Boursiers inscrits", title: "Boursiers inscrits" },
  { value: "NON_INSCRITS", label: "Boursiers pas encore inscrits", title: "Boursiers pas encore inscrits" },
];

type Format = "PDF" | "EXCEL" | "WORD";

const number = (label: string): SheetColumn => ({ label, center: true });
const name = (label: string): SheetColumn => ({ label, bold: true });
const text = (label: string): SheetColumn => ({ label });

// Feuille des boursiers : une information par colonne, pour trier et filtrer.
const SCHOLAR_SHEET: SheetColumn[] = [
  number("N°"), name("Nom"), name("Prénom"), number("Téléphone"), number("Tél. tuteur"), text("Ville"), number("Matricule"), text("Bourse"), text("Filière"), number("Niveau"),
  { label: "Situation", tone: (value) => (value === "Inscrit" ? "ok" : value === "Pas encore inscrit" ? "wait" : "bad") },
];
const scholarSheet = (item: Scholar, index: number): Cell[] => [
  index + 1,
  item.personne.nom,
  item.personne.prenom,
  phoneText(item.personne.telephone),
  phoneText(item.personne.tuteurTelephone),
  cityOf(item.personne.ville),
  item.personne.matricule,
  item.typeBourse,
  item.inscription?.filiere ?? item.filiereSouhaitee,
  item.inscription?.niveau,
  item.inscription ? (item.inscription.statut === "ABANDONNEE" ? "A quitté l'école" : "Inscrit") : "Pas encore inscrit",
];

// Demandes en attente : une feuille à imprimer, puis une feuille avec tout le détail.
const APPLICATION_SHEET: SheetColumn[] = [
  number("N°"), name("Nom"), name("Prénom"), number("Téléphone"), text("Ville"), text("Quartier"), text("Filière souhaitée"), number("Niveau"), number("Déposée le"),
  { label: "Statut", tone: () => "wait" },
];
const applicationSheet = (item: PendingScholarshipApplication, index: number): Cell[] => [
  index + 1,
  item.personne.nom,
  item.personne.prenom,
  phoneText(item.personne.telephone),
  cityOf(item.personne.ville),
  item.personne.quartier,
  item.filiereSouhaitee,
  applicationLevel(item.niveauDemande),
  formatDate(item.dateDepot),
  statusLabels[item.statut] ?? item.statut,
];
const DETAIL_SHEET: SheetColumn[] = [
  number("N°"), name("Nom"), name("Prénom"), number("Né(e) le"), text("Lieu de naissance"), number("Sexe"), number("Téléphone"), text("Quartier"), text("Ville"),
  text("Filière souhaitée"), text("Filière secondaire"), number("Niveau"), text("Type de bourse"), text("École d'origine"), number("Déposée le"), number("Entretien le"), text("Équipe d'entretien"),
  text("Tuteur"), number("Tél. tuteur"), text("Pièces du dossier"), text("Paiements"),
];
const detailSheet = (item: PendingScholarshipApplication, index: number): Cell[] => [
  index + 1,
  item.personne.nom,
  item.personne.prenom,
  item.personne.dateNaissance ? formatDate(item.personne.dateNaissance) : "",
  item.personne.lieuNaissance,
  item.personne.sexe,
  phoneText(item.personne.telephone),
  item.personne.quartier,
  cityOf(item.personne.ville),
  item.filiereSouhaitee,
  item.filiereSecondaireSouhaitee,
  applicationLevel(item.niveauDemande),
  item.typeBourse?.nom,
  item.ecoleOrigine,
  formatDate(item.dateDepot),
  item.dateEntretien ? formatDate(item.dateEntretien) : "",
  item.equipeEntretien,
  [item.personne.tuteurNom, item.personne.tuteurPrenom].filter(Boolean).join(" "),
  phoneText(item.personne.tuteurTelephone),
  item.elementsDossier.map(pieceText).join("\n"),
  [...item.elementsDossier.flatMap((element) => element.paiements.map((payment) => `${element.elementRequis.nom} : ${paymentText(payment)}`)), ...item.paiements.map(paymentText)].join("\n"),
];

/** Imprimer une liste de candidats ou de boursiers : laquelle, et sur quel papier. */
export function ScholarsListModal({ onClose }: { onClose: () => void }) {
  const types = useLoad<ScholarshipType[]>("/types-bourse");
  const [typeBourseId, setTypeBourseId] = useState("");
  const [situation, setSituation] = useState("EN_ATTENTE");
  const [ville, setVille] = useState("");
  const [pages, setPages] = useState(true);
  const [busy, setBusy] = useState<Format | null>(null);
  const isPending = situation === "EN_ATTENTE";
  const query = new URLSearchParams({ ...(typeBourseId ? { typeBourseId } : {}), ...(isPending || situation === "TOUS" ? {} : { inscription: situation }) }).toString();
  const scholars = useLoad<Scholar[]>(isPending ? null : `/demandes-bourse/boursiers${query ? `?${query}` : ""}`);
  const pending = useLoad<PendingScholarshipApplication[]>(isPending ? `/demandes-bourse/en-attente/export${query ? `?${query}` : ""}` : null);
  const source: Array<Scholar | PendingScholarshipApplication> | null = isPending ? pending.data : scholars.data;
  const error = isPending ? pending.error : scholars.error;
  // Les villes proposées sont celles de la liste chargée.
  const villes = citiesOf((source ?? []).map((item) => item.personne));
  const shown = (source ?? []).filter((item) => !ville || cityOf(item.personne.ville) === ville);
  // Les noms retirés à la main ; tout revient quand on change de liste.
  const listKey = `${typeBourseId}|${situation}|${ville}`;
  const [selection, setSelection] = useState<{ key: string; removed: Set<string> }>({ key: listKey, removed: new Set() });
  const removed = selection.key === listKey ? selection.removed : new Set<string>();
  const toggle = (id: string) => {
    const next = new Set(removed);
    if (!next.delete(id)) next.add(id);
    setSelection({ key: listKey, removed: next });
  };
  const kept = shown.filter((item) => !removed.has(item.id));
  const rows = isPending ? [] : (kept as Scholar[]);
  const pendingRows = isPending ? (kept as PendingScholarshipApplication[]) : [];
  const count = kept.length;
  const noun = isPending ? (count > 1 ? "demandes" : "demande") : count > 1 ? "boursiers" : "boursier";
  const title = SITUATIONS.find((item) => item.value === situation)!.title;
  const typeName = `${types.data?.find((type) => type.id === typeBourseId)?.nom ?? "Toutes les bourses"}${ville ? ` · ${ville}` : ""}`;
  const download = async (format: Format) => {
    setBusy(format);
    try {
      const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-");
      const fileName = `${plain(title)}${ville ? `-${plain(ville)}` : ""}`;
      const subtitle = `${typeName} · ${count} ${noun}`;
      if (format === "EXCEL")
        saveOffice(
          xlsxFile({
            title,
            subtitle: `${typeName} · le ${new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date())}`,
            total: `Total : ${count} ${noun}`,
            sheets: isPending
              ? [{ name: "Demandes", columns: APPLICATION_SHEET, rows: pendingRows.map(applicationSheet) }, { name: "Détails", columns: DETAIL_SHEET, rows: pendingRows.map(detailSheet) }]
              : [{ name: "Boursiers", columns: SCHOLAR_SHEET, rows: rows.map(scholarSheet) }],
            logo: await officeLogo(),
          }),
          fileName,
          "xlsx",
        );
      else if (format === "WORD")
        saveOffice(
          isPending
            ? docxFile({ title, subtitle, columns: APPLICATION_COLUMNS, rows: pendingRows.map(applicationCells), pages: (pages ? pendingRows : []).map((item, index) => ({ title: `Dossier du candidat · ${index + 1}/${pendingRows.length}`, lines: applicationLines(item) })), footer: generatedByLine() })
            : docxFile({ title, subtitle, columns: SCHOLAR_COLUMNS, rows: rows.map(scholarCells), footer: generatedByLine() }),
          fileName,
          "docx",
        );
      else if (isPending) await pendingScholarshipApplicationsPdf(pendingRows, typeName, pages);
      else await scholarsPdf(rows, title, typeName);
      if (format !== "PDF") toast(`Le fichier ${format === "EXCEL" ? "Excel" : "Word"} est dans vos « Téléchargements ».`);
      logPrint({ typeDocument: isPending ? "LISTE_DEMANDES_BOURSE" : "LISTE_BOURSIERS", mode: format, libelle: `${title} · ${subtitle}` });
    } catch (failure) {
      toast(messageOf(failure, "La liste n'a pas pu être préparée."), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Modal title="Imprimer une liste" onClose={onClose}>
      <div className="entity-form">
        <PillChoice label="Quelle liste ?" value={situation} onChange={setSituation} choices={SITUATIONS} />
        <div className="form-grid">
          {(types.data?.length ?? 0) > 1 && <label>Bourse<select value={typeBourseId} onChange={(event) => setTypeBourseId(event.target.value)}><option value="">Toutes</option>{types.data!.map((type) => <option key={type.id} value={type.id}>{type.nom}</option>)}</select></label>}
          {(villes.length > 1 || ville) && <label>Ville<select value={ville} onChange={(event) => setVille(event.target.value)}><option value="">Toutes</option>{villes.map((nom) => <option key={nom} value={nom}>{nom}</option>)}</select></label>}
        </div>
        {error && <p className="form-error">{error}</p>}
        {!source && !error && <LoadingBlock compact lines={1} />}
        {source && <p className="quiet-note"><strong>{count} {noun}</strong></p>}
        {isPending && count > 0 && <label className="check-line"><input type="checkbox" checked={pages} onChange={(event) => setPages(event.target.checked)} /><span>Ajouter une page par candidat, pour la commission</span></label>}
        {shown.length > 0 && (
          <details className="sheet-more">
            <summary>Retirer des noms</summary>
            <div className="check-list">{shown.map((item) => <label key={item.id} className="check-line"><input type="checkbox" checked={!removed.has(item.id)} onChange={() => toggle(item.id)} /><span>{item.personne.nom} {item.personne.prenom}</span></label>)}</div>
          </details>
        )}
        <div className="form-actions">
          <button type="button" className="secondary-button" disabled={Boolean(busy) || !count} onClick={() => void download("WORD")}>Fichier Word</button>
          <button type="button" className="secondary-button" disabled={Boolean(busy) || !count} onClick={() => void download("EXCEL")}>Fichier Excel</button>
          <button type="button" className="primary-button compact" disabled={Boolean(busy) || !count} onClick={() => void download("PDF")}>{busy === "PDF" ? "Préparation…" : "Imprimer"}</button>
        </div>
      </div>
    </Modal>
  );
}
