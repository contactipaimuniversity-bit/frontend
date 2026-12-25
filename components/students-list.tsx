"use client";

import { useState } from "react";
import { toast } from "@/components/feedback";
import { LoadingBlock, Modal, PillChoice, messageOf, useLoad } from "@/components/ui-kit";
import { cityOf } from "@/lib/cities";
import { type Cell, type SheetColumn, officeLogo, saveOffice, xlsxFile } from "@/lib/office-docs";
import { PdfColumn, tablePdf } from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { StudentRow, left } from "@/lib/students";
import { formatDate } from "@/lib/types";
import { fileSlug, phoneText } from "@/lib/words";

// Imprimer la liste affichée : ce qu'on voit à l'écran est ce qui sort sur le papier.

type EnrolledStudent = {
  id: string;
  niveau: string;
  filiere: string;
  pole: string | null;
  poleOrdre: number | null;
  classe: string | null;
  viaBourse: boolean;
  bourse: string | null;
  dateInscription: string;
  fraisInscriptionPayes: boolean;
  personne: { nom: string; prenom: string; matricule: string | null; sexe: string | null; telephone: string | null; ville?: string | null; tuteurTelephone: string | null; dateNaissance: string | null; lieuNaissance: string | null };
};

type ListedStudent = EnrolledStudent & { pieces: string };
type Column = { key: string; label: string; width: number; value: (item: ListedStudent) => string };
const COLUMNS: Column[] = [
  { key: "matricule", label: "Matricule", width: 24, value: (item) => item.personne.matricule ?? "-" },
  { key: "classe", label: "Classe", width: 20, value: (item) => item.classe ?? "-" },
  { key: "filiere", label: "Filière", width: 40, value: (item) => item.filiere },
  { key: "niveau", label: "Niveau", width: 14, value: (item) => item.niveau },
  { key: "telephone", label: "Téléphone", width: 26, value: (item) => phoneText(item.personne.telephone) || "-" },
  { key: "tuteur", label: "Tél. du tuteur", width: 26, value: (item) => phoneText(item.personne.tuteurTelephone) || "-" },
  { key: "sexe", label: "Sexe", width: 12, value: (item) => item.personne.sexe ?? "-" },
  { key: "naissance", label: "Naissance", width: 24, value: (item) => (item.personne.dateNaissance ? formatDate(item.personne.dateNaissance) : "-") },
  { key: "lieu", label: "Lieu de naissance", width: 30, value: (item) => item.personne.lieuNaissance ?? "-" },
  { key: "ville", label: "Ville", width: 26, value: (item) => cityOf(item.personne.ville) },
  { key: "bourse", label: "Bourse", width: 30, value: (item) => item.bourse ?? (item.viaBourse ? "Oui" : "-") },
  { key: "frais", label: "Frais d'inscription", width: 26, value: (item) => (item.fraisInscriptionPayes ? "Payés" : "Non payés") },
  { key: "pieces", label: "Pièces à apporter", width: 90, value: (item) => item.pieces || "-" },
  { key: "date", label: "Inscription", width: 22, value: (item) => formatDate(item.dateInscription) },
];

const MODELS = {
  noms: { label: "Noms et matricules", columns: ["matricule", "classe"] },
  telephones: { label: "Numéros de téléphone", columns: ["classe", "telephone", "tuteur"] },
  frais: { label: "Frais d'inscription", columns: ["classe", "telephone", "frais"] },
  pieces: { label: "Pièces à apporter", columns: ["classe", "telephone", "pieces"] },
  choix: { label: "Je choisis", columns: ["matricule", "classe"] },
};
type Model = keyof typeof MODELS;
type Group = "classe" | "filiere" | "pole" | "";
const GROUPS: Array<{ value: Group; label: string; column: string; key: (item: EnrolledStudent) => string }> = [
  { value: "classe", label: "Classe", column: "Classe", key: (item) => item.classe ?? "Sans classe" },
  { value: "filiere", label: "Filière", column: "Filière", key: (item) => `${item.filiere} · ${item.niveau}` },
  { value: "pole", label: "Pôle", column: "Pôle", key: (item) => item.pole ?? "Sans pôle" },
  { value: "", label: "Ne pas ranger", column: "", key: () => "" },
];

const plural = (count: number) => `${count} étudiant${count > 1 ? "s" : ""}`;

export function StudentsListModal({ rows, year, about, start = "noms", onClose }: { rows: StudentRow[]; year: string | null; about: string; /** Ce que l'écran montrait déjà. */ start?: Model; onClose: () => void }) {
  const query = new URLSearchParams({ ...(year ? { anneeScolaire: year } : {}), ...(rows.length > 0 && rows.every(left) ? { statut: "ABANDONNEE" } : {}) }).toString();
  const list = useLoad<EnrolledStudent[]>(`/inscriptions/liste${query ? `?${query}` : ""}`);
  const [model, setModel] = useState<Model>(start);
  const [picked, setPicked] = useState<string[]>(MODELS.choix.columns);
  const [group, setGroup] = useState<Group>("classe");
  const [busy, setBusy] = useState(false);
  const shown = new Map(rows.map((row) => [row.inscriptionId, row.piecesManquantes.join(", ")]));
  const students = (list.data ?? []).filter((item) => shown.has(item.id)).map((item): ListedStudent => ({ ...item, pieces: shown.get(item.id)! }));
  const grouping = GROUPS.find((item) => item.value === group)!;
  const wanted = model === "choix" ? picked : MODELS[model].columns;
  // Une colonne qui répète le titre du groupe n'apprend rien.
  const columns = COLUMNS.filter((column) => wanted.includes(column.key) && column.key !== group);
  const sections = () => {
    const map = new Map<string, { label: string; order: number; items: ListedStudent[] }>();
    for (const item of students) {
      const label = grouping.key(item);
      if (!map.has(label)) map.set(label, { label, order: group === "pole" ? item.poleOrdre ?? Infinity : 0, items: [] });
      map.get(label)!.items.push(item);
    }
    return [...map.values()].sort((first, second) => first.order - second.order || first.label.localeCompare(second.label, "fr"));
  };
  const subtitle = [about, year].filter(Boolean).join(" · ");
  const fileName = fileSlug(`liste-etudiants-${about}`);
  const run = async (mode: "PDF" | "EXCEL", make: () => Promise<void>) => {
    setBusy(true);
    try {
      await make();
      logPrint({ typeDocument: "LISTE_INSCRITS", mode, libelle: `${subtitle} · ${plural(students.length)}` });
      if (mode === "EXCEL") toast("Le fichier Excel est dans vos « Téléchargements ».");
      onClose();
    } catch (failure) {
      toast(messageOf(failure, "La liste n'a pas pu être préparée."), "error");
    } finally {
      setBusy(false);
    }
  };
  const print = () => run("PDF", async () => {
    const body: string[][] = [];
    const groupRows: number[] = [];
    for (const section of sections()) {
      if (section.label) {
        groupRows.push(body.length);
        body.push([`${section.label} · ${plural(section.items.length)}`]);
      }
      section.items.forEach((item, index) => body.push([String(index + 1), `${item.personne.nom} ${item.personne.prenom}`, ...columns.map((column) => column.value(item))]));
    }
    const fixed: PdfColumn[] = [{ label: "N°", width: 10, align: "right" }, { label: "Nom et prénom", width: 65 }];
    // Peu de colonnes : la feuille reste debout. Beaucoup : elles se partagent la feuille couchée.
    const weight = columns.reduce((total, column) => total + column.width, 0);
    const share = weight > 180 - 75 ? (267 - 75) / weight : 1;
    await tablePdf({ title: "LISTE DES ÉTUDIANTS", subtitle: `${subtitle} · ${plural(students.length)}`, fileName: `${fileName}.pdf`, columns: [...fixed, ...columns.map((column) => ({ label: column.label, width: column.width * share }))], rows: body, groupRows });
  });
  const spreadsheet = () => run("EXCEL", async () => {
    const centered = new Set(["matricule", "sexe", "naissance", "telephone", "tuteur", "niveau", "date"]);
    const sheet: SheetColumn[] = [
      { label: "N°", center: true },
      { label: "Nom", bold: true },
      { label: "Prénom", bold: true },
      ...(group ? [{ label: grouping.column }] : []),
      ...columns.map((column): SheetColumn => ({ label: column.label, center: centered.has(column.key), ...(column.key === "frais" ? { tone: (value: string) => (value === "Payés" ? "ok" as const : "bad" as const) } : {}) })),
    ];
    let index = 0;
    const data = sections().flatMap((section) => section.items.map((item): Cell[] => [(index += 1), item.personne.nom, item.personne.prenom, ...(group ? [section.label] : []), ...columns.map((column) => column.value(item))]));
    const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date());
    saveOffice(xlsxFile({ title: "Liste des étudiants", subtitle: `${subtitle} · le ${date}`, total: `Total : ${plural(students.length)}`, sheets: [{ name: "Étudiants", columns: sheet, rows: data }], logo: await officeLogo() }), fileName, "xlsx");
  });
  return (
    <Modal title="Imprimer cette liste" onClose={onClose}>
      <div className="entity-form">
        <p className="quiet-note"><strong>{plural(rows.length)}</strong>{about ? ` : ${about}` : ""}. Pour en imprimer moins, cherchez ou choisissez une classe avant d&apos;imprimer.</p>
        <PillChoice label="Ce qu'il faut voir" value={model} onChange={setModel} choices={(Object.keys(MODELS) as Model[]).map((key) => ({ value: key, label: MODELS[key].label }))} />
        {model === "choix" && (
          <div className="pill-choices" role="group" aria-label="Colonnes">
            {COLUMNS.map((column) => <button key={column.key} type="button" aria-pressed={picked.includes(column.key)} onClick={() => setPicked(picked.includes(column.key) ? picked.filter((key) => key !== column.key) : [...picked, column.key])}>{column.label}</button>)}
          </div>
        )}
        <PillChoice label="Ranger par" value={group} onChange={setGroup} choices={GROUPS} />
        {list.error && <p className="form-error">{list.error}</p>}
        {!list.data && !list.error && <LoadingBlock compact lines={1} />}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Annuler</button>
          <button type="button" className="secondary-button" disabled={busy || !students.length} onClick={() => void spreadsheet()}>Fichier Excel</button>
          <button type="button" className="primary-button compact" disabled={busy || !students.length} onClick={() => void print()}>{busy ? "Préparation…" : "Imprimer"}</button>
        </div>
      </div>
    </Modal>
  );
}
