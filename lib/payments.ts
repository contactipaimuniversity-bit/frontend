import { PaymentTransaction } from "@/lib/types";

// Ce qu'une liste de paiements montre : une ligne par chose qui s'est passée. Un paiement
// annulé tient en une ligne ; de l'argent passé d'un frais à un autre aussi.

export type PaymentRow = {
  payment: PaymentTransaction;
  /** Le jour où ce paiement a été annulé. */
  cancelledOn?: string;
  /** Payé puis annulé dans ce qui est montré : la somme ne compte pas. */
  nothing?: boolean;
  /** Le paiement plus ancien que cette ligne annule. */
  cancels?: PaymentTransaction;
  /** De l'argent payé en trop, gardé pour un autre frais. */
  moved?: { from: string; to: string };
};

/** Une annulation suit toujours le paiement qu'elle annule : même personne, même caissier, même reçu. */
export function paymentSource(payment: PaymentTransaction, all: PaymentTransaction[]) {
  return (payment.annulePaiementId && all.find((item) => item.id === payment.annulePaiementId)) || payment;
}

export function paymentRows(payments: PaymentTransaction[], all: PaymentTransaction[] = payments): PaymentRow[] {
  const shown = new Set(payments.map((item) => item.id));
  const reversals = new Map(all.flatMap((item) => (item.annulePaiementId ? [[item.annulePaiementId, item] as const] : [])));
  return payments.flatMap((payment): PaymentRow[] => {
    if (payment.typePaiement === "REPORT") {
      const amount = Number(payment.montant);
      const twin = all.find((item) => item.typePaiement === "REPORT" && Number(item.montant) === -amount && item.personne?.id === payment.personne?.id && Math.abs(Date.parse(item.datePaiement) - Date.parse(payment.datePaiement)) < 5000);
      // Deux écritures pour un seul geste : celle qui retire l'argent dit tout.
      if (amount > 0 && twin) return [];
      return [{ payment, moved: twin?.obligation && payment.obligation ? { from: payment.obligation, to: twin.obligation } : undefined }];
    }
    if (payment.typePaiement === "ANNULATION") {
      const source = paymentSource(payment, all);
      return source !== payment && shown.has(source.id) ? [] : [{ payment, cancels: source === payment ? undefined : source }];
    }
    const reversal = reversals.get(payment.id);
    return [{ payment, cancelledOn: reversal?.datePaiement, nothing: Boolean(payment.annule && (!reversal || shown.has(reversal.id))) }];
  });
}

/** L'argent entré et l'argent rendu, jamais mélangés : « 100 000 F reçus · 5 000 F rendus ». Payé puis annulé ne compte pas. */
export function moneyMoved(rows: PaymentRow[]) {
  const total = (back: boolean) => rows.reduce((sum, { payment, nothing }) => (nothing || (payment.typePaiement === "REMBOURSEMENT") !== back ? sum : sum + Number(payment.montant)), 0);
  return { received: total(false), refunded: -total(true) };
}

/** Combien de fois de l'argent est entré, parmi ces lignes. */
export const paymentCount = (rows: PaymentRow[]) => rows.filter(({ payment, nothing }) => !nothing && !["ANNULATION", "REMBOURSEMENT", "REPORT"].includes(payment.typePaiement)).length;
