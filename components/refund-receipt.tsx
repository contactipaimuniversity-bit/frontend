"use client";

import type { jsPDF as JsPDF } from "jspdf";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrandLogo } from "@/components/brand-logo";
import { loadReceiptLogo, receiptTop } from "@/components/receipt";
import { useWindowClose } from "@/components/ui-kit";
import { logPrint } from "@/lib/print-log";
import { dayText, localDay } from "@/lib/periods";
import { printStarted, savePdf } from "@/lib/print-progress";
import { generatedByLine } from "@/lib/session";
import { PaymentTransaction, formatMoney, fullName, pdfSafe } from "@/lib/types";
import { phoneText } from "@/lib/words";

const longDate = (value: string) => `${dayText(localDay(value))} à ${new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;

const refundReference = (refund: PaymentTransaction) => refund.numeroRecu ?? `REMB-${refund.id.slice(0, 8).toUpperCase()}`;
const refundAmount = (refund: PaymentTransaction) => Math.abs(Number(refund.montant));
const acknowledgement = (refund: PaymentTransaction) =>
  `Je soussigné(e) reconnais avoir reçu de l'IPAIM la somme de ${formatMoney(refundAmount(refund))}, en remboursement de ce qui a été payé en trop.`;

function drawRefund(pdf: JsPDF, logo: HTMLImageElement, refund: PaymentTransaction) {
  let y = 2 + receiptTop(pdf, logo, {
    title: "REÇU DE REMBOURSEMENT",
    number: refundReference(refund),
    dateLabel: "DATE DU REMBOURSEMENT",
    date: longDate(refund.datePaiement),
    intro: "REMBOURSÉ À",
    person: refund.personne,
  });

  const row = (label: string, value: string) => {
    const lines = pdf.splitTextToSize(value || "-", 118);
    pdf.setTextColor(102, 114, 140);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.text(label.toUpperCase(), 20, y + 5);
    pdf.setTextColor(36, 51, 76);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.5);
    pdf.text(lines, 72, y + 5);
    y += 6 + lines.length * 4.2;
    pdf.setDrawColor(226, 232, 242);
    pdf.line(18, y, 192, y);
  };
  row("Payé en trop pour", refund.obligation ?? "-");
  row("Dossier", refund.dossier);
  row("Raison", refund.motif ?? "-");
  row("Argent rendu par", refund.saisiParNom ?? "-");

  y += 8;
  pdf.setFillColor(247, 239, 217);
  pdf.roundedRect(18, y, 174, 19, 2, 2, "F");
  pdf.setFillColor(200, 148, 27);
  pdf.rect(18, y, 3, 19, "F");
  pdf.setTextColor(102, 114, 140);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.text("MONTANT REMBOURSÉ", 25, y + 11.5);
  pdf.setTextColor(20, 40, 92);
  pdf.setFontSize(17);
  pdf.text(pdfSafe(formatMoney(refundAmount(refund))), 185, y + 12.5, { align: "right" });

  y += 32;
  pdf.setTextColor(36, 51, 76);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);
  pdf.text(pdf.splitTextToSize(pdfSafe(acknowledgement(refund)), 174), 18, y);

  // Les deux signatures : celui qui reçoit l'argent, celui qui le remet.
  const signatureY = 232;
  pdf.setDrawColor(155, 168, 187);
  pdf.line(18, signatureY + 22, 92, signatureY + 22);
  pdf.line(118, signatureY + 22, 192, signatureY + 22);
  pdf.setTextColor(102, 114, 140);
  pdf.setFontSize(7.5);
  pdf.text("L'étudiant ou son parent", 18, signatureY);
  pdf.text("Nom, date et signature, précédés de « Lu et approuvé »", 18, signatureY + 4);
  pdf.text("Le service de comptabilité", 118, signatureY);
  pdf.text("Signature et cachet de l'établissement", 118, signatureY + 4);

  pdf.setDrawColor(200, 148, 27);
  pdf.line(18, 285.5, 192, 285.5);
  pdf.setFontSize(7);
  pdf.text(`Référence de transaction : ${refund.id}`, 18, 290);
  pdf.text("IPAIM UNIVERSITY", 192, 290, { align: "right" });
  pdf.text(pdfSafe(generatedByLine()), 105, 294, { align: "center" });
}

// À l'impression, la feuille sort en deux exemplaires : un pour l'étudiant, un pour l'école.
async function refundReceiptPdf(refund: PaymentTransaction, keep: boolean) {
  const [{ jsPDF }, logo] = await Promise.all([import("jspdf"), loadReceiptLogo()]);
  printStarted();
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  drawRefund(pdf, logo, refund);
  if (!keep) {
    pdf.addPage();
    drawRefund(pdf, logo, refund);
  }
  savePdf(pdf, `recu-remboursement-ipaim-${refund.id.slice(0, 8)}.pdf`, keep ? { keep } : { now: true });
}

// Reçu remis à l'étudiant quand on lui rend ce qu'il a payé en trop : il le signe, l'établissement en garde un exemplaire.
export function RefundReceipt({ refund, onClose }: { refund: PaymentTransaction; onClose: () => void }) {
  const box = useRef<HTMLElement>(null);
  useWindowClose(box, onClose);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [generatedBy] = useState(() => generatedByLine());
  const recordPrint = (mode: "IMPRESSION" | "PDF") =>
    logPrint({ typeDocument: "RECU_REMBOURSEMENT", mode, dossierType: refund.dossierType, dossierId: refund.dossierId, libelle: `${fullName(refund.personne)} · ${formatMoney(refundAmount(refund))}`, reference: refundReference(refund) });
  const produce = async (mode: "IMPRESSION" | "PDF") => {
    setPdfBusy(true);
    setPdfError("");
    try {
      await refundReceiptPdf(refund, mode === "PDF");
      recordPrint(mode);
    } catch (failure) {
      if (mode === "PDF") setPdfError(failure instanceof Error ? failure.message : "La copie n'a pas pu être préparée.");
      else {
        recordPrint(mode);
        window.print();
      }
    } finally {
      setPdfBusy(false);
    }
  };
  return createPortal((
    <div className="modal-backdrop receipt-backdrop" onMouseDown={onClose}>
      <section ref={box} className="modal payment-receipt-modal" role="dialog" aria-modal="true" aria-label="Reçu de remboursement" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header receipt-modal-header">
          <h3>Reçu de remboursement</h3>
          <button className="modal-close" onClick={onClose} aria-label="Fermer l’aperçu">×</button>
        </div>
        <p className="refund-receipt-hint">Deux feuilles sortent de l&apos;imprimante : l&apos;étudiant (ou son parent) signe les deux, il en garde une et l&apos;école garde l&apos;autre.</p>
        <article className="payment-receipt-print">
          <header className="receipt-brand-header">
            <BrandLogo compact />
            <div>
              <strong>IPAIM UNIVERSITY</strong>
              <span>INNOVER · FORMER · TRANSFORMER</span>
            </div>
            <p>REÇU DE REMBOURSEMENT</p>
          </header>
          <div className="receipt-reference">
            <div><span>Reçu n°</span><strong>{refundReference(refund)}</strong></div>
            <div><span>Date du remboursement</span><strong>{longDate(refund.datePaiement)}</strong></div>
          </div>
          <p className="receipt-intro">Remboursé à</p>
          <h2 className="receipt-student-name">{fullName(refund.personne)}</h2>
          {refund.personne?.telephone && <p className="receipt-contact">Téléphone : {phoneText(refund.personne.telephone)}</p>}
          <section className="receipt-detail-list">
            <div><span>Payé en trop pour</span><strong>{refund.obligation ?? "-"}</strong></div>
            <div><span>Dossier</span><strong>{refund.dossier}</strong></div>
            <div><span>Raison</span><strong>{refund.motif ?? "-"}</strong></div>
            <div><span>Argent rendu par</span><strong>{refund.saisiParNom ?? "-"}</strong></div>
          </section>
          <div className="receipt-amount"><span>Montant remboursé</span><strong>{formatMoney(refundAmount(refund))}</strong></div>
          <p className="receipt-thanks">{acknowledgement(refund)}</p>
          <footer className="receipt-signature">
            <div><span>L&apos;étudiant ou son parent · nom, date et signature, précédés de « Lu et approuvé »</span><i /></div>
            <div><span>Le service de comptabilité · signature et cachet</span><i /></div>
          </footer>
          <div className="receipt-footer">IPAIM UNIVERSITY · Référence de transaction : {refund.id}<br />{generatedBy}</div>
        </article>
        {pdfError && <p className="form-error receipt-pdf-error" role="alert">{pdfError}</p>}
        <div className="receipt-print-actions">
          <button className="secondary-button" onClick={onClose}>Fermer</button>
          <button className="outline-button" onClick={() => void produce("PDF")} disabled={pdfBusy}>Garder une copie</button>
          <button className="primary-button compact" disabled={pdfBusy} onClick={() => void produce("IMPRESSION")}>{pdfBusy ? "Préparation…" : "Imprimer le reçu"}</button>
        </div>
      </section>
    </div>
  ), document.body);
}
