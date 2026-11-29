import { createPdf, footer, header } from "@/lib/pdf-docs";
import { savePdf } from "@/lib/print-progress";
import { formatDate, pdfSafe } from "@/lib/types";

// Fiches de poste, fiches d'objectifs et grilles d'évaluation, à imprimer et signer.

export type SheetLine = { id: string; texte: string; detail: string | null };
export type Section = { id: string; titre: string; lignes: SheetLine[]; source?: string };
export type Marks = Record<string, { note: number | null; commentaire: string | null }>;
export type SheetKind = "poste" | "objectifs" | "competences";
export type Sheet = { titulaire: string; fonction: string; superieur: string | null; poste: Section[]; objectifs: Section[]; competences: Section[] };
export type Campaign = { id: string; periode: string; annee: number; dateDebut: string; dateFin: string; statut: string; etat: "A_VENIR" | "EN_COURS" | "TERMINEE" | "CLOTUREE" };
export type EvaluationRecord = {
  id: string;
  titulaire: string;
  fonction: string;
  grille: Section[];
  notesEmploye: Marks;
  commentaireEmploye: string | null;
  employeLe: string | null;
  employeParNom: string | null;
  notesResponsable: Marks;
  commentaireResponsable: string | null;
  responsableLe: string | null;
  responsableParNom: string | null;
  compteLie: boolean;
  campagne: Campaign;
};

export const SHEET_TITLES: Record<SheetKind, string> = { poste: "Fiche de poste", objectifs: "Fiche d'objectifs", competences: "Grille de compétences" };
export const SOURCE_TITLES: Record<string, string> = { POSTE: "Missions du poste", OBJECTIFS: "Objectifs", COMPETENCES: "Compétences et performances" };
export const PERIOD_LABELS: Record<string, string> = { MI_ANNEE: "Milieu d'année", FIN_ANNEE: "Fin d'année" };
export const campaignTitle = (campaign: { periode: string; annee: number }) => `${PERIOD_LABELS[campaign.periode] ?? campaign.periode} ${campaign.annee}`;

export function average(marks: Marks, sections: Section[]): number | null {
  const values = sections.flatMap((section) => section.lignes).flatMap((line) => (marks[line.id]?.note ? [marks[line.id].note as number] : []));
  return values.length ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100 : null;
}
const mark = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value).replace(".", ","));

/** Fiche d'un poste dont la personne n'est pas encore choisie. */
export const NO_HOLDER = "À renseigner";

type Pdf = Awaited<ReturnType<typeof createPdf>>;
const LEFT = 15;
const WIDTH = 180;
const BOTTOM = 280;
const slug = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

function identity(pdf: Pdf, rows: Array<[string, string]>) {
  let y = 38;
  for (const [label, value] of rows) {
    pdf.setFont("helvetica", "bold").setFontSize(9.5).text(pdfSafe(`${label} :`), LEFT, y);
    pdf.setFont("helvetica", "normal").text(pdfSafe(value), LEFT + 38, y);
    y += 6;
  }
  return y + 2;
}

function room(pdf: Pdf, y: number, needed: number, top: () => number = () => 18) {
  if (y + needed <= BOTTOM) return y;
  footer(pdf);
  pdf.addPage();
  return top();
}

function band(pdf: Pdf, text: string, y: number) {
  pdf.setFillColor(226, 232, 245).rect(LEFT, y, WIDTH, 7, "F");
  pdf.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(20, 40, 92).text(pdfSafe(text), LEFT + 2, y + 4.8);
  pdf.setTextColor(30, 40, 60);
  return y + 7;
}

// Tableau à lignes hautes : le texte passe à la ligne, chaque case est dessinée.
function grid(pdf: Pdf, y: number, widths: number[], head: string[], rows: Array<{ band?: string; cells?: string[] }>, centered: number[] = []) {
  const drawHead = (top: number) => {
    pdf.setFillColor(20, 40, 92).rect(LEFT, top, WIDTH, 7, "F");
    pdf.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(255, 255, 255);
    let left = LEFT;
    head.forEach((label, index) => {
      pdf.text(pdfSafe(label), centered.includes(index) ? left + widths[index] / 2 : left + 2, top + 4.8, { align: centered.includes(index) ? "center" : "left" });
      left += widths[index];
    });
    pdf.setTextColor(30, 40, 60);
    return top + 7;
  };
  y = drawHead(room(pdf, y, 30));
  for (const row of rows) {
    if (row.band) {
      // Un intitulé ne reste jamais seul en bas de page.
      y = band(pdf, row.band, room(pdf, y, 18, () => drawHead(18)));
      continue;
    }
    pdf.setFont("helvetica", "normal").setFontSize(9);
    const cells = (row.cells ?? []).map((cell, index) => pdf.splitTextToSize(pdfSafe(cell), widths[index] - 4) as string[]);
    const height = Math.max(9, Math.max(1, ...cells.map((lines) => lines.length)) * 4 + 4);
    y = room(pdf, y, height, () => drawHead(18));
    pdf.setFont("helvetica", "normal").setFontSize(9).setDrawColor(190, 200, 218).setLineWidth(0.15);
    let left = LEFT;
    cells.forEach((lines, index) => {
      pdf.rect(left, y, widths[index], height);
      pdf.text(lines, centered.includes(index) ? left + widths[index] / 2 : left + 2, y + 5.2, { align: centered.includes(index) ? "center" : "left" });
      left += widths[index];
    });
    y += height;
  }
  return y + 5;
}

// Plusieurs signatures à remplir : la personne et son responsable.
function signatures(pdf: Pdf, y: number, name: string) {
  y = room(pdf, y, 34);
  pdf.setDrawColor(190, 200, 218).setLineWidth(0.15);
  ([["La personne", name], ["Le responsable", ""]] as const).forEach(([label, value], index) => {
    const x = LEFT + index * 92;
    pdf.rect(x, y, 88, 30);
    pdf.setFont("helvetica", "bold").setFontSize(9).text(pdfSafe(label), x + 3, y + 6);
    pdf.setFont("helvetica", "normal").text(pdfSafe(value), x + 3, y + 11);
    pdf.setFontSize(8).setTextColor(110, 120, 135).text("Date et signature", x + 3, y + 27).setTextColor(30, 40, 60);
  });
}

function sheetPage(pdf: Pdf, sheet: Sheet, kind: SheetKind) {
  // Sans personne désignée, la ligne du nom s'imprime vide, à remplir à la main.
  const holder = sheet.titulaire === NO_HOLDER ? "" : sheet.titulaire;
  header(pdf, SHEET_TITLES[kind].toUpperCase(), [holder, sheet.fonction].filter(Boolean).join(" · "));
  let y = identity(pdf, [["Nom", holder || "........................................................"], ["Fonction", sheet.fonction], ["Sous l'autorité de", sheet.superieur || "-"]]);
  const sections = sheet[kind];
  if (!sections.length) {
    pdf.setFont("helvetica", "italic").setFontSize(9.5).text("Aucune rubrique pour l'instant.", LEFT, y + 4);
    y += 12;
  } else if (kind === "objectifs") {
    y = grid(pdf, y, [10, 88, 82], ["N°", "Objectif", "Indicateur de réussite"], numbered(sections, (line) => [line.texte, line.detail ?? ""]), [0]);
  } else {
    y = grid(pdf, y, [10, 170], ["N°", kind === "poste" ? "Mission" : "Compétence attendue"], numbered(sections, (line) => [line.detail ? `${line.texte} (${line.detail})` : line.texte]), [0]);
  }
  signatures(pdf, y, holder);
  footer(pdf);
}

function numbered(sections: Section[], cells: (line: SheetLine) => string[]) {
  let index = 0;
  return sections.flatMap((section) => [{ band: section.titre }, ...section.lignes.map((line) => ({ cells: [String((index += 1)), ...cells(line)] }))]);
}

/** Les fiches choisies de chaque personne, une par page, dans un seul PDF. */
export async function sheetsPdf(sheets: Sheet[], kinds: SheetKind[], fileName?: string) {
  const pdf = await createPdf();
  let first = true;
  for (const sheet of sheets)
    for (const kind of kinds) {
      if (!first) pdf.addPage();
      first = false;
      sheetPage(pdf, sheet, kind);
    }
  savePdf(pdf, fileName ?? `${kinds.length === 1 ? slug(SHEET_TITLES[kinds[0]]) : "fiches"}-${sheets.length === 1 ? slug(sheets[0].titulaire === NO_HOLDER ? sheets[0].fonction : sheets[0].titulaire) : "personnel"}.pdf`);
}

function evaluationPage(pdf: Pdf, record: EvaluationRecord, blank: boolean) {
  header(pdf, "ÉVALUATION DES COMPÉTENCES ET DES PERFORMANCES", `${campaignTitle(record.campagne)} · ${record.titulaire}`);
  let y = identity(pdf, [
    ["Nom", record.titulaire],
    ["Fonction", record.fonction],
    ["Campagne", `${campaignTitle(record.campagne)} · du ${formatDate(record.campagne.dateDebut)} au ${formatDate(record.campagne.dateFin)}`],
  ]);
  pdf.setFont("helvetica", "italic").setFontSize(8.5).text("Chaque ligne est notée de 1 (insuffisant) à 10 (excellent).", LEFT, y);
  y += 4;
  const rows = record.grille.flatMap((section) => [
    { band: section.source && SOURCE_TITLES[section.source] ? `${SOURCE_TITLES[section.source]} · ${section.titre}` : section.titre },
    ...section.lignes.map((line) => {
      const own = blank ? undefined : record.notesEmploye[line.id];
      const manager = blank ? undefined : record.notesResponsable[line.id];
      const comments = [own?.commentaire && `Personne : ${own.commentaire}`, manager?.commentaire && `Responsable : ${manager.commentaire}`].filter(Boolean).join("\n");
      return { cells: [line.detail ? `${line.texte}\n${line.detail}` : line.texte, mark(own?.note), mark(manager?.note), comments] };
    }),
  ]);
  y = grid(pdf, y, [78, 20, 22, 60], ["Question", "Personne", "Responsable", "Commentaires"], rows, [1, 2]);
  if (!blank) {
    y = room(pdf, y, 10);
    const own = average(record.notesEmploye, record.grille);
    const manager = average(record.notesResponsable, record.grille);
    pdf.setFont("helvetica", "bold").setFontSize(10).text(pdfSafe(`Moyenne de la personne : ${own === null ? "-" : `${mark(own)} / 10`}     Moyenne du responsable : ${manager === null ? "-" : `${mark(manager)} / 10`}`), LEFT, y);
    y += 8;
  }
  for (const [label, text] of [["Commentaire de la personne", record.commentaireEmploye], ["Commentaire du responsable", record.commentaireResponsable]] as const) {
    const lines = blank || !text ? [] : (pdf.splitTextToSize(pdfSafe(text), WIDTH - 6) as string[]);
    const height = Math.max(20, lines.length * 4 + 12);
    y = room(pdf, y, height + 4);
    pdf.setDrawColor(190, 200, 218).setLineWidth(0.15).rect(LEFT, y, WIDTH, height);
    pdf.setFont("helvetica", "bold").setFontSize(9).text(label, LEFT + 3, y + 5.5);
    pdf.setFont("helvetica", "normal").text(lines, LEFT + 3, y + 11);
    y += height + 4;
  }
  signatures(pdf, y, record.titulaire);
  footer(pdf);
}

/** Évaluations d'une campagne : remplies, ou vierges à compléter à la main. */
export async function evaluationsPdf(records: EvaluationRecord[], blank: boolean) {
  const pdf = await createPdf();
  records.forEach((record, index) => {
    if (index) pdf.addPage();
    evaluationPage(pdf, record, blank);
  });
  savePdf(pdf, `evaluation${blank ? "-vierge" : ""}-${records.length === 1 ? slug(records[0].titulaire) : "personnel"}.pdf`);
}
