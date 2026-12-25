"use client";

import type { jsPDF as JsPDF } from "jspdf";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrandLogo } from "@/components/brand-logo";
import { LoadingBlock, useWindowClose } from "@/components/ui-kit";
import { apiFetch } from "@/lib/api";
import { LOGO_DATA_URL } from "@/lib/brand-logo-data";
import { dayText, localDay } from "@/lib/periods";
import { logPrint } from "@/lib/print-log";
import { printStarted, savePdf } from "@/lib/print-progress";
import { currentUser, generatedByLine } from "@/lib/session";
import { PaymentTransaction, Person, RequiredElement, TuitionPlan, formatDate, formatMoney, fullName, paymentModeLabel, pdfSafe, tuitionExceptionLabel } from "@/lib/types";
import { phoneText } from "@/lib/words";

// Le reçu d'un paiement : affiché aussitôt encaissé, réimprimable à tout moment.

export const paymentLabels: Record<string, string> = {
  FRAIS_DEPOT: "Frais de dépôt",
  FRAIS_INSCRIPTION: "Frais d’inscription",
  ECHEANCE_BOURSE: "Scolarité",
  MENSUALITE: "Scolarité",
  FRAIS_ANNEXE: "Autre frais",
  REMBOURSEMENT: "Argent rendu",
  REPORT: "Argent gardé pour un autre frais",
  ANNULATION: "Paiement annulé",
};

// Seul un encaissement s'annule ; les régularisations restent telles quelles.
export const cancellablePaymentTypes = ["FRAIS_DEPOT", "FRAIS_INSCRIPTION", "ECHEANCE_BOURSE", "MENSUALITE", "FRAIS_ANNEXE"];

/** Ce que l'étudiant a payé, dit simplement. */
export const paidFor = (payment: Pick<PaymentTransaction, "obligation" | "echeance" | "typePaiement">) => payment.obligation ?? payment.echeance ?? paymentLabels[payment.typePaiement] ?? payment.typePaiement;

type SavedPayment = { id: string; datePaiement?: string; numeroRecu?: string | null; saisiParNom?: string | null; _offline?: boolean };

/** Le reçu d'un paiement tout juste enregistré, sans relire tout le journal. */
export function receiptOf(saved: SavedPayment, details: { person: Person; dossierId: string; dossierType: PaymentTransaction["dossierType"]; dossier: string; obligation: string; montant: string | number; typePaiement: string; modePaiement: string }): PaymentTransaction {
  const { person, ...rest } = details;
  const cashier = currentUser();
  return {
    id: saved.id,
    datePaiement: saved.datePaiement ?? new Date().toISOString(),
    numeroRecu: saved.numeroRecu ?? null,
    saisiParNom: saved.saisiParNom ?? (cashier ? [cashier.prenom, cashier.nom].filter(Boolean).join(" ") : null),
    personne: person,
    echeance: null,
    affecte: true,
    _offline: saved._offline,
    ...rest,
  };
}

// Numéro de reçu suivi ; une saisie hors ligne garde sa référence provisoire jusqu'à l'envoi.
export const receiptNumber = (payment: PaymentTransaction) => payment.numeroRecu ?? `IPAIM-${payment.id.slice(0, 8).toUpperCase()}`;

function paymentDate(value: string) {
  return `${dayText(localDay(value))} à ${new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

function receiptFileName(payment: PaymentTransaction) {
  const person = fullName(payment.personne)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  return `recu-ipaim-${person}-${payment.id.slice(0, 8)}.pdf`;
}

export async function loadReceiptLogo() {
  const image = new Image();
  image.src = LOGO_DATA_URL;
  await image.decode();
  return image;
}

type ReceiptTop = { title: string; note?: string; number: string; dateLabel: string; date: string; intro: string; person: PaymentTransaction["personne"] };
/** Le haut d'un reçu : le bandeau de l'école, le numéro et la date, puis la personne. Rend la hauteur où la suite commence. */
export function receiptTop(pdf: JsPDF, logo: HTMLImageElement, top: ReceiptTop) {
  const pageWidth = pdf.internal.pageSize.getWidth();
  pdf.setFillColor(20, 40, 92);
  pdf.rect(0, 0, pageWidth, 38, "F");
  pdf.setFillColor(200, 148, 27);
  pdf.rect(0, 37, pageWidth, 1.6, "F");
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(18, 6, 25, 25, 2, 2, "F");
  pdf.addImage(logo, "JPEG", 19, 7, 23, 23);
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text("IPAIM UNIVERSITY", 52, 15);
  pdf.setTextColor(222, 232, 247);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.text("INNOVER · FORMER · TRANSFORMER", 52, 21);
  pdf.setTextColor(228, 177, 59);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.text(top.title, 52, 28.5);
  if (top.note) {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.text(top.note, 52, 33);
  }

  pdf.setFillColor(242, 245, 250);
  pdf.roundedRect(18, 44, 174, 15, 2, 2, "F");
  pdf.setTextColor(102, 114, 140);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  pdf.text("REÇU N°", 22, 49.5);
  pdf.text(top.dateLabel, 108, 49.5);
  pdf.setTextColor(20, 40, 92);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.text(top.number, 22, 55.5);
  pdf.setFont("helvetica", "normal");
  pdf.text(top.date, 108, 55.5);

  pdf.setTextColor(102, 114, 140);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.text(top.intro, 18, 68);
  if (top.person?.telephone) pdf.text(pdfSafe(`Téléphone : ${phoneText(top.person.telephone)}`), 192, 68, { align: "right" });
  pdf.setTextColor(20, 40, 92);
  pdf.setFont("helvetica", "bold");
  const nameLines = pdf.splitTextToSize(fullName(top.person), 174) as string[];
  pdf.setFontSize(nameLines.length > 1 ? 14 : 19);
  pdf.text(nameLines, 18, 76);
  return 74 + nameLines.length * 6;
}

// Hauteur d'une ligne ; elle se resserre quand il reste beaucoup à payer et à apporter.
const LINE = 5.2;
const TIGHT_LINE = 3.9;

type Situation = {
  dues: Array<{ nom: string; limite: string | null; prix: number; reste: number }>;
  paid: string;
  pieces: Array<{ nom: string; obligatoire: boolean }>;
  total: number;
  regime: string | null;
};
type Plan = TuitionPlan | "aucun" | "indisponible";

const tuitionLineName = (ligne: TuitionPlan["mensualites"][number]) => ligne.exception ? `${ligne.libelle} (arrangement : ${tuitionExceptionLabel(ligne.exception)})` : ligne.libelle;

// Tout ce que l'étudiant doit encore payer (les frais de son dossier, puis ses mois)
// ou apporter, et ce qu'il a déjà réglé.
function situationOf(elements: RequiredElement[], plan: Plan): Situation {
  const known = typeof plan === "string" ? null : plan;
  const isFee = (element: RequiredElement) => element.montantAttendu !== null && element.montantAttendu !== undefined;
  const fees = elements.filter(isFee).map((element) => {
    const prix = Number(element.montantAttendu);
    const paye = (element.paiements ?? []).reduce((total, item) => total + Number(item.montant), 0);
    return { nom: element.elementRequis.nom, limite: null, prix, reste: Math.max(0, Math.round((prix - paye) * 100) / 100), offert: false };
  });
  const lines = known ? [...known.mensualites, ...known.annexes].map((ligne) => ({ nom: tuitionLineName(ligne), limite: ligne.dateLimite ?? null, prix: ligne.montant, reste: ligne.reste, offert: Boolean(ligne.exception) })) : [];
  const dues = [...fees, ...lines].filter((line) => line.reste > 0);
  const paid = (rows: typeof lines) => rows.filter((line) => line.reste <= 0 && (line.prix > 0 || line.offert)).map((line) => line.nom).join(", ");
  const months = paid(lines);
  return {
    dues,
    paid: [paid(fees), months && `Scolarité : ${months}`].filter(Boolean).join(" · "),
    pieces: elements.filter((element) => !isFee(element) && element.statut !== "FOURNI" && element.statut !== "SUBSTITUE").map((element) => ({ nom: element.elementRequis.nom, obligatoire: element.elementRequis.obligatoire !== false })),
    total: dues.reduce((sum, line) => sum + line.reste, 0),
    // Le prix ordinaire va de soi : on ne nomme que ce qui le change (bourse, réduction).
    regime: known && known.mensualites.length && known.regime !== "Prix ordinaire" ? known.regime : null,
  };
}

const settled = (situation: Situation) => !situation.total && !situation.pieces.length;
const situationHeadline = (situation: Situation) => settled(situation)
  ? "Dossier complet : il ne reste rien à payer ni à apporter."
  : [
    situation.total ? `Reste à payer : ${formatMoney(situation.total)}` : "Tout est payé",
    situation.pieces.length ? `${situation.pieces.length} pièce${situation.pieces.length > 1 ? "s" : ""} à apporter` : "aucune pièce à apporter",
  ].join(" · ");
const UNREAD_MONTHS = "Ses mois de scolarité n'ont pas pu être lus : ils ne sont pas comptés ici.";

// Tout est serré en hauteur : un reçu tient sur une feuille, même avec toute l'année à payer.
async function paymentReceiptPdf(payment: PaymentTransaction, situation: Situation | null, plan: Plan | null, keep: boolean) {
  const [{ jsPDF }, logo] = await Promise.all([import("jspdf"), loadReceiptLogo()]);
  printStarted();
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  let rowY = receiptTop(pdf, logo, {
    title: payment._offline ? "REÇU DE PAIEMENT PROVISOIRE" : "REÇU DE PAIEMENT",
    note: payment._offline ? "Noté sans internet : le numéro définitif viendra après l'envoi" : undefined,
    number: receiptNumber(payment),
    dateLabel: "DATE DU PAIEMENT",
    date: paymentDate(payment.datePaiement),
    intro: "REÇU DE LA PART DE",
    person: payment.personne,
  });

  // Détails sur deux colonnes : la place gagnée sert à la situation du dossier.
  const addPair = (cells: Array<[string, string]>) => {
    pdf.setDrawColor(226, 232, 242);
    pdf.line(18, rowY + 12, 192, rowY + 12);
    cells.forEach(([label, value], index) => {
      const x = 20 + index * 88;
      pdf.setTextColor(102, 114, 140);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      pdf.text(label.toUpperCase(), x, rowY + 4.5);
      pdf.setTextColor(36, 51, 76);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.text(pdf.splitTextToSize(value || "-", 82)[0], x, rowY + 9.5);
    });
    rowY += 12;
  };

  addPair([
    ["Payé pour", paidFor(payment)],
    ["Dossier", payment.dossier.replace("·", "-")],
  ]);
  addPair([
    ["Moyen de paiement", paymentModeLabel(payment.modePaiement)],
    ["Reçu par", payment.saisiParNom ?? "-"],
  ]);

  const amountY = rowY + 5;
  pdf.setFillColor(247, 239, 217);
  pdf.roundedRect(18, amountY, 174, 15, 2, 2, "F");
  pdf.setFillColor(200, 148, 27);
  pdf.rect(18, amountY, 3, 15, "F");
  pdf.setTextColor(102, 114, 140);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.text("MONTANT REÇU", 25, amountY + 9);
  pdf.setTextColor(20, 40, 92);
  pdf.setFontSize(17);
  pdf.text(pdfSafe(formatMoney(payment.montant)), 187, amountY + 10, { align: "right" });

  // Situation du dossier : ce que l'étudiant doit encore payer ou fournir.
  let y = amountY + 23;
  const generatedBy = generatedByLine();
  const footer = () => {
    pdf.setDrawColor(200, 148, 27);
    pdf.line(18, 285.5, 192, 285.5);
    pdf.setTextColor(102, 114, 140);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.text(`Référence de transaction : ${payment.id}${payment._offline ? " · noté sans internet, pas encore envoyé" : ""}`, 18, 290);
    pdf.text("IPAIM UNIVERSITY", 192, 290, { align: "right" });
    // Traçabilité du document : qui l'a édité, quel jour et à quelle heure.
    pdf.text(pdfSafe(generatedBy), 105, 294, { align: "center" });
  };
  const ensureSpace = (height: number, limit = 280) => {
    if (y + height <= limit) return;
    footer();
    pdf.addPage();
    y = 22;
  };
  if (situation) {
    const complete = settled(situation);
    pdf.setTextColor(20, 40, 92);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.text("CE QUI RESTE À CE JOUR", 18, y);
    y += 3;
    pdf.setFillColor(...((complete ? [230, 243, 236] : [251, 243, 223]) as [number, number, number]));
    pdf.roundedRect(18, y, 174, 9, 2, 2, "F");
    pdf.setTextColor(...((complete ? [25, 116, 88] : [143, 103, 28]) as [number, number, number]));
    pdf.setFontSize(9);
    pdf.text(pdfSafe(situationHeadline(situation)), 22, y + 6);
    y += 14;

    const notes = [situation.paid && `Déjà payé : ${situation.paid}.`, situation.regime && `Scolarité : ${situation.regime}.`, plan === "indisponible" && UNREAD_MONTHS].filter(Boolean) as string[];
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    const noteLines = notes.flatMap((note) => pdf.splitTextToSize(pdfSafe(note), 170) as string[]);
    const noteHeight = noteLines.length ? noteLines.length * 4.4 + 3 : 0;
    // Ce qui reste entre ici et la signature se partage entre toutes les lignes.
    const room = 266 - y - (situation.dues.length ? 7.5 : 0) - noteHeight - 6.5;
    const line = Math.min(LINE, Math.max(TIGHT_LINE, room / (situation.dues.length + Math.max(1, Math.ceil(situation.pieces.length / 2)))));
    if (situation.dues.length) {
      pdf.setTextColor(102, 114, 140);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      pdf.text("À PAYER", 20, y);
      pdf.text("AVANT LE", 128, y, { align: "right" });
      pdf.text("PRIX", 158, y, { align: "right" });
      pdf.text("RESTE", 190, y, { align: "right" });
      pdf.setDrawColor(226, 232, 242);
      pdf.line(18, y + 2, 192, y + 2);
      y += 6.5;
      for (const due of situation.dues) {
        ensureSpace(line);
        pdf.setTextColor(36, 51, 76);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8.5);
        pdf.text(pdf.splitTextToSize(pdfSafe(due.nom), 86)[0], 20, y);
        pdf.text(due.limite ? formatDate(due.limite) : "-", 128, y, { align: "right" });
        pdf.text(pdfSafe(formatMoney(due.prix)), 158, y, { align: "right" });
        pdf.setFont("helvetica", "bold");
        pdf.setTextColor(170, 60, 50);
        pdf.text(pdfSafe(formatMoney(due.reste)), 190, y, { align: "right" });
        y += line;
      }
      y += 1;
    }
    if (noteLines.length) {
      ensureSpace(noteHeight);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8.5);
      pdf.setTextColor(36, 51, 76);
      pdf.text(noteLines, 20, y, { lineHeightFactor: 1.45 });
      y += noteHeight;
    }

    ensureSpace(6.5 + line);
    pdf.setTextColor(102, 114, 140);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.text("PIÈCES ET FOURNITURES À APPORTER", 20, y);
    pdf.setDrawColor(226, 232, 242);
    pdf.line(18, y + 2, 192, y + 2);
    y += 6.5;
    pdf.setFontSize(8.5);
    if (!situation.pieces.length) {
      pdf.setTextColor(25, 116, 88);
      pdf.text("Toutes les pièces demandées ont été apportées.", 20, y);
      y += line;
    }
    // Liste sur deux colonnes pour tenir sur une seule page.
    for (let index = 0; index < situation.pieces.length; index += 2) {
      ensureSpace(line);
      pdf.setTextColor(36, 51, 76);
      for (const [offset, piece] of situation.pieces.slice(index, index + 2).entries()) {
        const label = `•  ${piece.nom}${piece.obligatoire ? "" : " (facultatif)"}`;
        pdf.text(pdf.splitTextToSize(label, 82)[0], 20 + offset * 88, y);
      }
      y += line;
    }
  }

  // Visa en bas de page : signature de la comptabilité et emplacement du cachet.
  ensureSpace(17, 284);
  const signatureY = Math.max(y, 266);
  pdf.setDrawColor(155, 168, 187);
  pdf.line(18, signatureY + 12, 88, signatureY + 12);
  pdf.setLineDashPattern([1.6, 1.4], 0);
  pdf.roundedRect(122, signatureY, 70, 16.5, 2, 2, "S");
  pdf.setLineDashPattern([], 0);
  pdf.setTextColor(102, 114, 140);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  pdf.text("Le service de comptabilité", 18, signatureY + 16);
  pdf.text("Cachet de l’établissement", 157, signatureY + 4.5, { align: "center" });
  footer();
  savePdf(pdf, receiptFileName(payment), keep ? { keep } : { now: true });
}

export function PaymentReceipt({ payment, saved, onCancel, onClose }: { payment: PaymentTransaction; saved?: boolean; onCancel?: () => void; onClose: () => void }) {
  const box = useRef<HTMLElement>(null);
  useWindowClose(box, onClose);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState("");
  // null = en cours de chargement, « indisponible » = lecture impossible (sans internet, droits).
  const [elements, setElements] = useState<RequiredElement[] | "indisponible" | null>(null);
  const [plan, setPlan] = useState<Plan | null>(payment.dossierType === "inscription" ? null : "aucun");
  useEffect(() => {
    let active = true;
    const resource = payment.dossierType === "demande-bourse" ? "demandes-bourse" : "inscriptions";
    void apiFetch<RequiredElement[]>(`/${resource}/${payment.dossierId}/elements`)
      .then((rows) => { if (active) setElements(rows); })
      .catch(() => { if (active) setElements("indisponible"); });
    if (payment.dossierType === "inscription") {
      void apiFetch<TuitionPlan>(`/frais-scolarite/inscriptions/${payment.dossierId}`)
        .then((data) => { if (active) setPlan(data); })
        .catch(() => { if (active) setPlan("indisponible"); });
    }
    return () => { active = false; };
  }, [payment.dossierId, payment.dossierType]);
  // Le reçu attend d'avoir tout lu : sinon il annoncerait « tout est payé » sans compter les mois.
  const loading = elements === null || plan === null;
  const situation = Array.isArray(elements) && plan ? situationOf(elements, plan) : null;
  const [generatedBy] = useState(() => generatedByLine());
  const recordPrint = (mode: "IMPRESSION" | "PDF") =>
    logPrint({ typeDocument: "RECU_PAIEMENT", mode, dossierType: payment.dossierType, dossierId: payment.dossierId, libelle: `${fullName(payment.personne)} · ${formatMoney(payment.montant)}`, reference: payment.id.slice(0, 8).toUpperCase() });
  // Imprimer ou garder une copie : c'est la même feuille.
  const produce = async (mode: "IMPRESSION" | "PDF") => {
    setPdfBusy(true);
    setPdfError("");
    try {
      await paymentReceiptPdf(payment, situation, plan, mode === "PDF");
      recordPrint(mode);
    } catch (failure) {
      if (mode === "PDF") setPdfError(failure instanceof Error ? failure.message : "La copie n'a pas pu être préparée.");
      else {
        // La feuille n'a pas pu être préparée (sans internet) : l'écran s'imprime tel quel.
        recordPrint(mode);
        window.print();
      }
    } finally {
      setPdfBusy(false);
    }
  };
  return createPortal((
    <div className="modal-backdrop receipt-backdrop" onMouseDown={saved ? undefined : onClose}>
      <section ref={box} className="modal payment-receipt-modal" role="dialog" aria-modal="true" aria-label="Reçu" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header receipt-modal-header">
          <h3>{saved ? "Paiement enregistré" : "Reçu"}</h3>
          <button className="modal-close" onClick={onClose} aria-label="Fermer">×</button>
        </div>
        {saved && <p className="receipt-saved" role="status">{payment._offline ? "Il partira tout seul au retour d'internet. " : ""}Imprimez le reçu et donnez-le à la personne qui a payé.</p>}
        <article className="payment-receipt-print">
          <header className="receipt-brand-header">
            <BrandLogo compact />
            <div>
              <strong>IPAIM UNIVERSITY</strong>
              <span>INNOVER · FORMER · TRANSFORMER</span>
            </div>
            <p>REÇU DE PAIEMENT</p>
          </header>
          {payment._offline && <p className="receipt-provisional">Reçu provisoire, noté sans internet : le numéro définitif viendra après l&apos;envoi</p>}
          <div className="receipt-reference">
            <div><span>Reçu n°</span><strong>{receiptNumber(payment)}</strong></div>
            <div><span>Date du paiement</span><strong>{paymentDate(payment.datePaiement)}</strong></div>
          </div>
          <p className="receipt-intro">Reçu de la part de</p>
          <h2 className="receipt-student-name">{fullName(payment.personne)}</h2>
          {payment.personne?.telephone && <p className="receipt-contact">Téléphone : {phoneText(payment.personne.telephone)}</p>}
          <section className="receipt-detail-list">
            <div><span>Payé pour</span><strong>{paidFor(payment)}</strong></div>
            <div><span>Dossier</span><strong>{payment.dossier}</strong></div>
            <div><span>Moyen de paiement</span><strong>{paymentModeLabel(payment.modePaiement)}</strong></div>
            <div><span>Reçu par</span><strong>{payment.saisiParNom ?? "-"}</strong></div>
          </section>
          <div className="receipt-amount"><span>Montant reçu</span><strong>{formatMoney(payment.montant)}</strong></div>
          <section className="receipt-situation" aria-label="Ce qui reste à payer">
            <h3>Ce qui reste à ce jour</h3>
            {loading && <LoadingBlock compact />}
            {elements === "indisponible" && <p className="receipt-situation-note">Ce qui reste à payer n’a pas pu être lu ; ce n’est pas écrit sur ce reçu.</p>}
            {situation && (
              <>
                <p className={`receipt-situation-headline ${settled(situation) ? "settled" : ""}`}>{situationHeadline(situation)}</p>
                {situation.dues.length > 0 && (
                  <table className="receipt-obligations">
                    <thead><tr><th>À payer</th><th>Avant le</th><th>Prix</th><th>Reste</th></tr></thead>
                    <tbody>{situation.dues.map((due, index) => <tr key={index}><td>{due.nom}</td><td>{due.limite ? formatDate(due.limite) : "-"}</td><td>{formatMoney(due.prix)}</td><td className="due">{formatMoney(due.reste)}</td></tr>)}</tbody>
                  </table>
                )}
                {situation.paid && <p className="receipt-situation-note">Déjà payé : {situation.paid}.</p>}
                {situation.regime && <p className="receipt-situation-note">Scolarité : {situation.regime}.</p>}
                {plan === "indisponible" && <p className="receipt-situation-note">{UNREAD_MONTHS}</p>}
                <h4>Pièces et fournitures à apporter</h4>
                {situation.pieces.length ? (
                  <ul className="receipt-missing">{situation.pieces.map((piece) => <li key={piece.nom}>{piece.nom}{!piece.obligatoire && " (facultatif)"}</li>)}</ul>
                ) : (
                  <p className="receipt-situation-note paid">Toutes les pièces demandées ont été apportées.</p>
                )}
              </>
            )}
          </section>
          <p className="receipt-thanks">Nous vous remercions pour votre paiement.</p>
          <footer className="receipt-signature">
            <div><span>Le service de comptabilité</span><i /></div>
            <div><span>Cachet de l’établissement</span><i /></div>
          </footer>
          <div className="receipt-footer">IPAIM UNIVERSITY · Référence de transaction : {payment.id}{payment._offline && " · noté sans internet, pas encore envoyé"}<br />{generatedBy}</div>
        </article>
        {pdfError && <p className="form-error receipt-pdf-error" role="alert">{pdfError}</p>}
        <div className="receipt-print-actions">
          {onCancel && <button type="button" className="link-button danger" onClick={onCancel}>Annuler ce paiement</button>}
          <button className="secondary-button" onClick={onClose}>Fermer</button>
          <button className="outline-button" onClick={() => void produce("PDF")} disabled={pdfBusy || loading}>Garder une copie</button>
          <button className="primary-button compact" disabled={pdfBusy || loading} onClick={() => void produce("IMPRESSION")}>{pdfBusy ? "Préparation…" : "Imprimer le reçu"}</button>
        </div>
      </section>
    </div>
  ), document.body);
}
