"use client";

import { ReactNode } from "react";
import { PillChoice, today } from "@/components/ui-kit";
import { PAYMENT_MODE_LABELS } from "@/lib/types";

// Quand et comment l'argent est passé : les mêmes questions pour valider une
// dépense, la payer, en noter une déjà faite ou ajouter une entrée.

export type Passage = { date: string; mode: string; reference: string };
/** En espèces, aujourd'hui : ce qui est vrai presque toujours. */
export const inCash = (date = today()): Passage => ({ date, mode: "ESPECES", reference: "" });

const MODES = Object.entries(PAYMENT_MODE_LABELS).map(([value, label]) => ({ value, label }));

export function PaymentFields({ value, onChange, dateLabel = "Payée le", modeLabel = "Payée comment ?", note, numberRequired = true, children }: {
  value: Passage;
  onChange: (value: Passage) => void;
  dateLabel?: string;
  modeLabel?: string;
  /** Une précision sous la date. */
  note?: string;
  numberRequired?: boolean;
  /** Le montant, à côté de la date. */
  children?: ReactNode;
}) {
  const set = (change: Partial<Passage>) => onChange({ ...value, ...change });
  return (
    <>
      <div className={note ? "form-grid noted" : "form-grid"}>
        {children}
        <label>{dateLabel}<input required type="date" max={today()} value={value.date} onChange={(event) => set({ date: event.target.value })} />{note && <small>{note}</small>}</label>
      </div>
      <PillChoice label={modeLabel} value={value.mode} onChange={(mode) => set({ mode })} choices={MODES} />
      {value.mode !== "ESPECES" && <label>Numéro de l&apos;opération{!numberRequired && " (si vous l'avez)"}<input required={numberRequired} minLength={2} maxLength={60} placeholder={value.mode === "CHEQUE" ? "Numéro du chèque" : "Numéro écrit sur le reçu"} value={value.reference} onChange={(event) => set({ reference: event.target.value })} /></label>}
    </>
  );
}

/** L'envoi au serveur, avec le reçu s'il y en a un. */
export function paymentBody(fields: Record<string, string>, { date, mode, reference }: Passage, file: File | null) {
  const body = new FormData();
  for (const [key, value] of Object.entries({ ...fields, mode, datePaiement: date, reference: mode === "ESPECES" ? "" : reference })) body.append(key, value);
  if (file) body.append("fichier", file);
  return body;
}
