"use client";

import Image from "next/image";
import { Sheet } from "@/components/etudiant/student-ui";
import { FeePayment, money, paymentTitle, shortDate } from "@/lib/student-api";
import { paymentModeLabel } from "@/lib/types";

// Aperçu d'un reçu : l'étudiant le lit, il ne peut ni le modifier ni l'imprimer
// d'ici. Le vrai reçu reste celui donné à la caisse.
export function ReceiptSheet({ payment, student, dossier, onClose }: { payment: FeePayment; student: { nom: string; prenom: string; matricule: string | null } | null; dossier: { filiere: string; niveau: string } | null; onClose: () => void }) {
  const givenBack = payment.montant < 0;
  const title = givenBack ? "Argent rendu" : "Reçu de paiement";
  return (
    <Sheet title={title} onClose={onClose}>
      <article className="stu-receipt">
        <header className="stu-receipt-head">
          <Image src="/etudiant/icon-192.png" alt="" width={48} height={48} unoptimized />
          <div>
            <strong>IPAIM UNIVERSITY</strong>
            <span>Innover · Former · Transformer</span>
          </div>
        </header>
        <dl className="stu-receipt-ref">
          <div><dt>Reçu n°</dt><dd>{payment.numeroRecu ?? "—"}</dd></div>
          <div><dt>Date</dt><dd>{shortDate(payment.date, { day: "numeric", month: "long", year: "numeric" })}</dd></div>
        </dl>
        <h2 className="stu-receipt-name">{student ? `${student.prenom} ${student.nom}` : "—"}</h2>
        <dl className="stu-receipt-lines">
          {student?.matricule && <div><dt>Matricule</dt><dd>{student.matricule}</dd></div>}
          {dossier && <div><dt>Filière</dt><dd>{dossier.filiere}, {dossier.niveau}</dd></div>}
          <div><dt>{givenBack ? "Rendu sur" : "Payé pour"}</dt><dd>{givenBack && payment.libelle === paymentTitle(payment) ? "—" : payment.libelle}</dd></div>
          {payment.mode && <div><dt>{givenBack ? "Rendu en" : "Payé en"}</dt><dd>{paymentModeLabel(payment.mode)}</dd></div>}
          {payment.encaissePar && <div><dt>{givenBack ? "Rendu par" : "Reçu par"}</dt><dd>{payment.encaissePar}</dd></div>}
        </dl>
        <div className="stu-receipt-amount">
          <span>{givenBack ? "Montant rendu" : "Montant payé"}</span>
          <strong>{money(Math.abs(payment.montant))}</strong>
        </div>
      </article>
      <p className="stu-footnote stu-footnote-center">C&apos;est une copie. Garde bien le reçu donné à la caisse.</p>
    </Sheet>
  );
}
