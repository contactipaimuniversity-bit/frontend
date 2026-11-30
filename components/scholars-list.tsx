"use client";

import { useState } from "react";
import { toast } from "@/components/feedback";
import { Empty, Modal, messageOf, useLoad } from "@/components/ui-kit";
import { type Cell, docxFile, saveOffice, xlsxFile } from "@/lib/office-docs";
import {
  APPLICATION_COLUMNS,
  APPLICATION_FOOTER,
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
  scholarSituation,
  scholarsPdf,
} from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { generatedByLine } from "@/lib/session";
import { formatDate, ScholarshipType, statusLabels } from "@/lib/types";

const SITUATIONS = [
  { value: "", label: "Tous les boursiers", title: "Liste des boursiers" },
  { value: "INSCRITS", label: "Déjà inscrits", title: "Boursiers inscrits" },
  { value: "NON_INSCRITS", label: "Pas encore inscrits", title: "Boursiers pas encore inscrits" },
  { value: "EN_ATTENTE", label: "Demandes en attente", title: "Demandes de bourse en attente" },
];

type Format = "PDF" | "EXCEL" | "WORD";

// Feuille Excel des boursiers : une information par colonne, pour trier et filtrer.
const SCHOLAR_HEAD = ["N°", "Nom", "Prénom", "Téléphone", "Téléphone du tuteur", "Ville", "Quartier", "Matricule", "Bourse", "Filière", "Situation", "Niveau", "Année scolaire"];
const scholarSheet = (item: Scholar, index: number): Cell[] => [
  index + 1,
  item.personne.nom,
  item.personne.prenom,
  item.personne.telephone,
  item.personne.tuteurTelephone,
  item.personne.ville,
  item.personne.quartier,
  item.personne.matricule,
  item.typeBourse,
  item.inscription?.filiere ?? item.filiereSouhaitee,
  item.inscription ? (item.inscription.statut === "ABANDONNEE" ? "Inscription abandonnée" : "Inscrit") : "Pas encore inscrit",
  item.inscription?.niveau,
  item.inscription?.anneeScolaire,
];

const APPLICATION_HEAD = [
  "N°", "Nom", "Prénom", "Date de naissance", "Lieu de naissance", "Sexe", "Téléphone", "Quartier", "Ville",
  "Filière souhaitée", "Filière secondaire souhaitée", "Niveau demandé", "Type de bourse", "Statut", "École d'origine",
  "Date de dépôt", "Date d'entretien", "Équipe d'entretien", "Matricule",
  "Nom du tuteur", "Prénom du tuteur", "Téléphone du tuteur", "Pièces du dossier", "Paiements des pièces", "Autres paiements",
];
const applicationSheet = (item: PendingScholarshipApplication, index: number): Cell[] => [
  index + 1,
  item.personne.nom,
  item.personne.prenom,
  item.personne.dateNaissance ? formatDate(item.personne.dateNaissance) : "",
  item.personne.lieuNaissance,
  item.personne.sexe,
  item.personne.telephone,
  item.personne.quartier,
  item.personne.ville,
  item.filiereSouhaitee,
  item.filiereSecondaireSouhaitee,
  applicationLevel(item.niveauDemande),
  item.typeBourse?.nom,
  statusLabels[item.statut] ?? item.statut,
  item.ecoleOrigine,
  formatDate(item.dateDepot),
  item.dateEntretien ? formatDate(item.dateEntretien) : "",
  item.equipeEntretien,
  item.personne.matricule,
  item.personne.tuteurNom,
  item.personne.tuteurPrenom,
  item.personne.tuteurTelephone,
  item.elementsDossier.map(pieceText).join("\n"),
  item.elementsDossier.flatMap((element) => element.paiements.map((payment) => `${element.elementRequis.nom} : ${paymentText(payment)}`)).join("\n"),
  item.paiements.map(paymentText).join("\n"),
];

// Liste à imprimer : les boursiers d'un type de bourse, inscrits ou non.
export function ScholarsListModal({ scholarshipTypes, onClose }: { scholarshipTypes: ScholarshipType[]; onClose: () => void }) {
  const [typeBourseId, setTypeBourseId] = useState("");
  const [situation, setSituation] = useState("");
  const [ville, setVille] = useState("");
  const [busy, setBusy] = useState<Format | null>(null);
  const query = new URLSearchParams({ ...(typeBourseId ? { typeBourseId } : {}), ...(situation ? { inscription: situation } : {}) }).toString();
  const list = useLoad<Scholar[]>(situation === "EN_ATTENTE" ? null : `/demandes-bourse/boursiers${query ? `?${query}` : ""}`);
  const pendingQuery = new URLSearchParams(typeBourseId ? { typeBourseId } : {}).toString();
  const pendingList = useLoad<PendingScholarshipApplication[]>(situation === "EN_ATTENTE" ? `/demandes-bourse/en-attente/export${pendingQuery ? `?${pendingQuery}` : ""}` : null);
  // Filtre par ville, fait ici : les villes proposées sont celles de la liste chargée.
  const villeDe = (item: { personne: { ville?: string | null } }) => item.personne.ville?.trim().toUpperCase() || "";
  const villes = [...new Set((situation === "EN_ATTENTE" ? pendingList.data ?? [] : list.data ?? []).map(villeDe))].sort();
  const dansVille = (item: { personne: { ville?: string | null } }) => !ville || (ville === "-" ? !villeDe(item) : villeDe(item) === ville);
  const allRows = (list.data ?? []).filter(dansVille);
  const allPendingRows = (pendingList.data ?? []).filter(dansVille);
  // Cases à cocher : seules les lignes cochées vont dans le document.
  // Tout est coché à chaque nouvelle liste.
  const listKey = `${typeBourseId}|${situation}|${ville}`;
  const [selection, setSelection] = useState<{ key: string; unchecked: Set<string> }>({ key: listKey, unchecked: new Set() });
  const unchecked = selection.key === listKey ? selection.unchecked : new Set<string>();
  const setUnchecked = (next: Set<string>) => setSelection({ key: listKey, unchecked: next });
  const toggle = (id: string) => {
    const next = new Set(unchecked);
    if (next.has(id)) next.delete(id); else next.add(id);
    setUnchecked(next);
  };
  const shownIds = (situation === "EN_ATTENTE" ? allPendingRows : allRows).map((item) => item.id);
  const allChecked = shownIds.every((id) => !unchecked.has(id));
  const toggleAll = () => setUnchecked(allChecked ? new Set(shownIds) : new Set());
  const rows = allRows.filter((item) => !unchecked.has(item.id));
  const pendingRows = allPendingRows.filter((item) => !unchecked.has(item.id));
  const error = situation === "EN_ATTENTE" ? pendingList.error : list.error;
  const isPending = situation === "EN_ATTENTE";
  const withoutPhone = rows.filter((item) => !item.personne.telephone).length;
  const title = SITUATIONS.find((item) => item.value === situation)?.title ?? SITUATIONS[0].title;
  const typeName = `${scholarshipTypes.find((type) => type.id === typeBourseId)?.nom ?? "Toutes les bourses"}${ville ? ` · ${ville === "-" ? "Ville non renseignée" : ville}` : ""}`;
  const count = isPending ? pendingRows.length : rows.length;
  const download = async (format: Format) => {
    setBusy(format);
    try {
      const fileName = `${title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")}${ville ? `-${ville === "-" ? "ville-non-renseignee" : ville.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")}` : ""}`;
      const subtitle = `${typeName} · ${count} ${isPending ? "demande(s)" : "étudiant(s)"}`;
      if (format === "EXCEL")
        saveOffice(isPending ? xlsxFile(title, APPLICATION_HEAD, pendingRows.map(applicationSheet)) : xlsxFile(title, SCHOLAR_HEAD, rows.map(scholarSheet)), fileName, "xlsx");
      else if (format === "WORD")
        saveOffice(
          isPending
            ? docxFile({ title, subtitle, columns: APPLICATION_COLUMNS, rows: pendingRows.map(applicationCells), pages: pendingRows.map((item, index) => ({ title: `Dossier du candidat · ${index + 1}/${pendingRows.length}`, lines: applicationLines(item) })), footer: APPLICATION_FOOTER })
            : docxFile({ title, subtitle, columns: SCHOLAR_COLUMNS, rows: rows.map(scholarCells), footer: generatedByLine() }),
          fileName,
          "docx",
        );
      else if (isPending) await pendingScholarshipApplicationsPdf(pendingRows, typeName);
      else await scholarsPdf(rows, title, typeName);
      if (format !== "PDF") toast(`Fichier ${format === "EXCEL" ? "Excel" : "Word"} téléchargé.`);
      logPrint({ typeDocument: isPending ? "LISTE_DEMANDES_BOURSE" : "LISTE_BOURSIERS", mode: format, libelle: `${title} · ${subtitle}` });
    } catch (failure) {
      toast(messageOf(failure, "Le document n'a pas pu être généré."), "error");
    } finally {
      setBusy(null);
    }
  };
  const loaded = isPending ? pendingList.data : list.data;
  return (
    <Modal wide title={isPending ? "Demandes de bourse en attente" : "Liste des boursiers"} onClose={onClose}>
      <div className="entity-form">
        <div className="form-grid">
          <label>Type de bourse<select value={typeBourseId} onChange={(event) => setTypeBourseId(event.target.value)}><option value="">Toutes les bourses</option>{scholarshipTypes.map((type) => <option key={type.id} value={type.id}>{type.nom}</option>)}</select></label>
          <label>Situation<select value={situation} onChange={(event) => setSituation(event.target.value)}>{SITUATIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label>Ville<select value={ville} onChange={(event) => setVille(event.target.value)}><option value="">Toutes les villes</option>{villes.filter(Boolean).map((nom) => <option key={nom} value={nom}>{nom}</option>)}{villes.includes("") && <option value="-">Ville non renseignée</option>}</select></label>
        </div>
        {error && <p className="form-error">{error}</p>}
        {loaded && <p className="panel-subtitle">{isPending ? `${pendingRows.length} demande(s) cochée(s) sur ${allPendingRows.length}` : `${rows.length} étudiant(s) coché(s) sur ${allRows.length}${withoutPhone ? ` · ${withoutPhone} sans numéro de téléphone` : ""}`} · décochez ceux qui ne doivent pas figurer sur le document.</p>}
        <div className="table-wrap"><table>
          <thead><tr>{isPending
            ? <><th className="select-cell"><input type="checkbox" aria-label="Tout cocher" checked={shownIds.length > 0 && allChecked} onChange={toggleAll} /></th><th>Candidat</th><th>Téléphone</th><th>Ville</th><th>Niveau</th><th>Filière souhaitée</th><th>École d&apos;origine</th><th>Pièces du dossier</th></>
            : <><th className="select-cell"><input type="checkbox" aria-label="Tout cocher" checked={shownIds.length > 0 && allChecked} onChange={toggleAll} /></th><th>Étudiant</th><th>Téléphone</th><th>Ville</th><th>Bourse</th><th>Filière</th><th>Situation</th></>}</tr></thead>
          <tbody>
            {isPending ? allPendingRows.map((item) => (
              <tr key={item.id} className={unchecked.has(item.id) ? "row-unchecked" : undefined}>
                <td className="select-cell"><input type="checkbox" aria-label={`Imprimer ${item.personne.nom} ${item.personne.prenom}`} checked={!unchecked.has(item.id)} onChange={() => toggle(item.id)} /></td>
                <td className="strong-cell">{item.personne.nom} {item.personne.prenom}</td>
                <td>{item.personne.telephone ?? <span className="muted-action">Non renseigné</span>}</td>
                <td>{item.personne.ville ?? <span className="muted-action">—</span>}</td>
                <td>{applicationLevel(item.niveauDemande)}</td>
                <td>{item.filiereSouhaitee}</td>
                <td>{item.ecoleOrigine ?? <span className="muted-action">Non renseignée</span>}</td>
                <td>{item.elementsDossier.length} pièce(s)</td>
              </tr>
            )) : allRows.map((item) => (
              <tr key={item.id} className={unchecked.has(item.id) ? "row-unchecked" : undefined}>
                <td className="select-cell"><input type="checkbox" aria-label={`Imprimer ${item.personne.nom} ${item.personne.prenom}`} checked={!unchecked.has(item.id)} onChange={() => toggle(item.id)} /></td>
                <td className="strong-cell">{item.personne.nom} {item.personne.prenom}</td>
                <td>{item.personne.telephone ?? <span className="muted-action">Non renseigné</span>}</td>
                <td>{item.personne.ville ?? <span className="muted-action">—</span>}</td>
                <td>{item.typeBourse}</td>
                <td>{item.inscription?.filiere ?? item.filiereSouhaitee}</td>
                <td>{scholarSituation(item)}</td>
              </tr>
            ))}
            {!loaded && !error && <Empty columns={isPending ? 8 : 7} loading />}
            {loaded && !(isPending ? allPendingRows.length : allRows.length) && <Empty columns={isPending ? 8 : 7}>{isPending ? "Aucune demande en attente avec ces filtres." : "Aucun boursier avec ces filtres."}</Empty>}
          </tbody>
        </table></div>
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Fermer</button>
          <button type="button" className="secondary-button" disabled={Boolean(busy) || !count} onClick={() => void download("EXCEL")}>Excel</button>
          <button type="button" className="secondary-button" disabled={Boolean(busy) || !count} onClick={() => void download("WORD")}>Word</button>
          <button type="button" className="primary-button compact" disabled={Boolean(busy) || !count} onClick={() => void download("PDF")}>{busy === "PDF" ? "Génération..." : "PDF"}</button>
        </div>
      </div>
    </Modal>
  );
}
