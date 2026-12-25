import { lineTotal } from "@/lib/expenses";
import { createPdf, footer, header, table } from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { printTask, savePdf } from "@/lib/print-progress";
import { ExpenseDetail, formatDate, formatMoney, pdfSafe } from "@/lib/types";
import { de, phoneText } from "@/lib/words";

// Les papiers d'une dépense : la lettre de demande, que le système écrit avec
// ce qui a été saisi, et le bon de commande à donner au fournisseur.

type Pdf = import("jspdf").jsPDF;
type Line = { designation: string; quantite: string | number; prixUnitaire: string | number };

export const LETTER_FILE = "lettre-de-demande.pdf";

const LINE_COLUMNS = [{ label: "Ce qui est demandé", width: 92 }, { label: "Quantité", width: 24, align: "right" as const }, { label: "Prix d'une unité", width: 32, align: "right" as const }, { label: "Total", width: 32, align: "right" as const }];
const lineRows = (lines: Line[]) => lines.map((line) => ({ cells: [line.designation, Number(line.quantite).toLocaleString("fr-FR"), formatMoney(line.prixUnitaire), formatMoney(lineTotal(line))] }));
const sum = (lines: Line[]) => lines.reduce((total, line) => total + lineTotal(line), 0);

function writer(pdf: Pdf) {
  let y = 42;
  return {
    get y() { return y; },
    set y(value: number) { y = value; },
    text(value: string, options: { bold?: boolean; gap?: number } = {}) {
      pdf.setFont("helvetica", options.bold ? "bold" : "normal").setFontSize(11);
      for (const line of pdf.splitTextToSize(pdfSafe(value), 180) as string[]) {
        if (y > 275) { footer(pdf); pdf.addPage(); y = 24; }
        pdf.text(line, 15, y);
        y += 5.6;
      }
      y += options.gap ?? 3;
    },
  };
}

export type LetterContent = { author: string; lines: Line[]; reason: string; supplier: string; category: string };

async function letterPdf(content: LetterContent) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  header(pdf, "LETTRE DE DEMANDE", `Le ${formatDate(new Date().toISOString())}`);
  const page = writer(pdf);
  page.text(`De : ${content.author}`);
  page.text("À : la direction de l'IPAIM", { gap: 8 });
  page.text("Objet : demande de dépense", { bold: true, gap: 6 });
  page.text("Madame, Monsieur,", { gap: 4 });
  page.text("Je demande votre accord pour la dépense suivante.", { gap: 5 });
  page.y = table(pdf, page.y, LINE_COLUMNS, [...lineRows(content.lines), { cells: ["Total", "", "", formatMoney(sum(content.lines))], bold: true, fill: true }]) + 10;
  page.text(`Pourquoi : ${content.reason}`, { gap: 5 });
  if (content.supplier) page.text(`Fournisseur ou personne à payer : ${content.supplier}`);
  if (content.category) page.text(`Budget : ${content.category}`, { gap: 8 });
  page.text("Je vous prie d'agréer, Madame, Monsieur, mes salutations respectueuses.", { gap: 12 });
  page.text(content.author, { bold: true });
  footer(pdf);
  return pdf;
}

/** La lettre de demande, prête à joindre : personne n'a besoin de la taper ailleurs. */
export async function requestLetter(content: LetterContent) {
  return new File([(await letterPdf(content)).output("blob")], LETTER_FILE, { type: "application/pdf" });
}

/** La même lettre, à relire avant l'envoi. */
export const showLetter = (content: LetterContent) => printTask("Préparation de la lettre…", async () => savePdf(await letterPdf(content), LETTER_FILE));

/** Le bon de commande : ce que l'école achète, à donner au fournisseur. */
export async function printPurchaseOrder(expense: ExpenseDetail) {
  const pdf = await createPdf();
  header(pdf, "BON DE COMMANDE", `N° ${expense.numeroBonCommande ?? "-"}, le ${formatDate(expense.dateBonCommande ?? undefined)}`);
  const page = writer(pdf);
  page.text(`Fournisseur : ${expense.fournisseur?.nom ?? "-"}`, { bold: true, gap: 1 });
  const contact = [pdfSafe(phoneText(expense.fournisseur?.telephone)), expense.fournisseur?.adresse].filter(Boolean).join(", ");
  if (contact) page.text(contact, { gap: 1 });
  page.text(`Demande n° ${expense.numero}`, { gap: 6 });
  page.y = table(pdf, page.y, LINE_COLUMNS, [...lineRows(expense.lignes), { cells: ["Total", "", "", formatMoney(expense.montant)], bold: true, fill: true }]) + 12;
  page.text(`Demandé par ${expense.initiateurNom}`, { gap: 1 });
  if (expense.validation1ParNom) page.text(`Accord ${de(expense.validation1ParNom)}, le ${formatDate(expense.dateValidation1 ?? undefined)}`, { gap: 1 });
  if (expense.validation2ParNom) page.text(`Accord ${de(expense.validation2ParNom)}, le ${formatDate(expense.dateValidation2 ?? undefined)}`, { gap: 1 });
  pdf.setFont("helvetica", "normal").setFontSize(11).text("Signature et cachet", 195, page.y + 12, { align: "right" });
  footer(pdf);
  savePdf(pdf, `bon-de-commande-${expense.numeroBonCommande ?? expense.numero}.pdf`);
  logPrint({ typeDocument: "BON_COMMANDE", mode: "PDF", dossierType: "depense", dossierId: expense.id, libelle: `${expense.numero} · ${expense.objet}`, reference: expense.numeroBonCommande });
}
