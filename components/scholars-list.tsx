"use client";

import { useState } from "react";
import { toast } from "@/components/feedback";
import { Empty, Modal, messageOf, useLoad } from "@/components/ui-kit";
import {
  PendingScholarshipApplication,
  Scholar,
  pendingScholarshipApplicationsPdf,
  scholarSituation,
  scholarsPdf,
} from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { formatDate, ScholarshipType } from "@/lib/types";

const SITUATIONS = [
  { value: "", label: "Tous les boursiers", title: "Liste des boursiers" },
  { value: "INSCRITS", label: "Déjà inscrits", title: "Boursiers inscrits" },
  { value: "NON_INSCRITS", label: "Pas encore inscrits", title: "Boursiers pas encore inscrits" },
  { value: "EN_ATTENTE", label: "Demandes en attente", title: "Demandes de bourse en attente" },
];

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadPendingCsv(rows: PendingScholarshipApplication[]) {
  const headers = [
    "Nom", "Prénom", "Date de naissance", "Lieu de naissance", "Quartier", "Ville",
    "Filière souhaitée", "Numéro de téléphone",
    "Sexe", "Matricule", "Nom du tuteur", "Prénom du tuteur", "Téléphone du tuteur",
    "Statut", "Type de bourse", "Niveau demandé",
    "Filière secondaire souhaitée", "École d'origine", "Date de dépôt",
    "Date d'entretien", "Équipe d'entretien", "Date de décision",
    "Pièces du dossier", "Paiements des pièces", "Autres paiements du dossier",
  ];
  const data = rows.map((item) => [
    item.personne.nom,
    item.personne.prenom,
    item.personne.dateNaissance ? formatDate(item.personne.dateNaissance) : "",
    item.personne.lieuNaissance,
    item.personne.quartier,
    item.personne.ville,
    item.filiereSouhaitee,
    item.personne.telephone,
    item.personne.sexe,
    item.personne.matricule,
    item.personne.tuteurNom,
    item.personne.tuteurPrenom,
    item.personne.tuteurTelephone,
    item.statut,
    item.typeBourse?.nom,
    item.niveauDemande,
    item.filiereSecondaireSouhaitee,
    item.ecoleOrigine,
    formatDate(item.dateDepot),
    item.dateEntretien ? formatDate(item.dateEntretien) : "",
    item.equipeEntretien,
    item.dateDecision ? formatDate(item.dateDecision) : "",
    item.elementsDossier.map((element) =>
      `${element.elementRequis.nom}: ${element.statut}${element.elementSubstitutUtilise ? ` (remplacé par ${element.elementSubstitutUtilise.nom})` : ""}${element.dateFourniture ? `, fourni le ${formatDate(element.dateFourniture)}` : ""}${element.montantAttendu !== null ? `, montant attendu ${element.montantAttendu}` : ""}`,
    ).join(" | "),
    item.elementsDossier.flatMap((element) => element.paiements.map((payment) =>
      `${element.elementRequis.nom}: ${payment.montant} · ${formatDate(payment.datePaiement)} · ${payment.typePaiement} · ${payment.modePaiement ?? "Mode non renseigné"} · reçu ${payment.numeroRecu ?? "non renseigné"}`,
    )).join(" | "),
    item.paiements.map((payment) =>
      `${payment.montant} · ${formatDate(payment.datePaiement)} · ${payment.typePaiement} · ${payment.modePaiement ?? "Mode non renseigné"} · reçu ${payment.numeroRecu ?? "non renseigné"}`,
    ).join(" | "),
  ]);
  const csv = [headers, ...data].map((line) => line.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "demandes-bourse-en-attente.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

// Liste à imprimer : les boursiers d'un type de bourse, inscrits ou non.
export function ScholarsListModal({ scholarshipTypes, onClose }: { scholarshipTypes: ScholarshipType[]; onClose: () => void }) {
  const [typeBourseId, setTypeBourseId] = useState("");
  const [situation, setSituation] = useState("");
  const [ville, setVille] = useState("");
  const [busy, setBusy] = useState(false);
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
  // Cases à cocher : seules les lignes cochées vont dans le PDF ou le fichier Excel.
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
  const download = async () => {
    setBusy(true);
    try {
      if (isPending) {
        await pendingScholarshipApplicationsPdf(pendingRows, typeName);
        logPrint({ typeDocument: "LISTE_DEMANDES_BOURSE", mode: "PDF", libelle: `${title} · ${typeName} · ${pendingRows.length} demande(s)` });
      } else {
        await scholarsPdf(rows, title, typeName);
        logPrint({ typeDocument: "LISTE_BOURSIERS", mode: "PDF", libelle: `${title} · ${typeName} · ${rows.length} étudiant(s)` });
      }
    } catch (failure) {
      toast(messageOf(failure, "Le PDF n'a pas pu être généré."), "error");
    } finally {
      setBusy(false);
    }
  };
  const exportPendingExcel = () => {
    try {
      downloadPendingCsv(pendingRows);
      logPrint({ typeDocument: "LISTE_DEMANDES_BOURSE", mode: "EXCEL", libelle: `${title} · ${typeName} · ${pendingRows.length} demande(s)` });
    } catch (failure) {
      toast(messageOf(failure, "Le fichier Excel n'a pas pu être généré."), "error");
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
        {loaded && <p className="panel-subtitle">{isPending ? `${pendingRows.length} demande(s) cochée(s) sur ${allPendingRows.length}` : `${rows.length} étudiant(s) coché(s) sur ${allRows.length}${withoutPhone ? ` · ${withoutPhone} sans numéro de téléphone` : ""}`} · décoche ceux qui ne doivent pas figurer sur le document.</p>}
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
                <td>{item.niveauDemande}</td>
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
          {isPending && <button type="button" className="secondary-button" disabled={!pendingRows.length} onClick={exportPendingExcel}>Télécharger pour Excel</button>}
          <button type="button" className="primary-button compact" disabled={busy || !(isPending ? pendingRows.length : rows.length)} onClick={() => void download()}>{busy ? "Génération..." : "Télécharger le PDF"}</button>
        </div>
      </div>
    </Modal>
  );
}
