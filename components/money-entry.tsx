"use client";

import { FormEvent, useState } from "react";
import { toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { PaymentFields, inCash } from "@/components/payment-fields";
import { FormActions, Modal, send, useAction } from "@/components/ui-kit";
import { PAID_BY, formatMoney } from "@/lib/types";

/** De l'argent reçu que le système ne peut pas connaître tout seul : un don, un prêt, une location. */
export function MoneyEntry({ onClose, onSaved }: { onClose: () => void; /** Le jour où l'argent est entré, pour le montrer dans le livre. */ onSaved: (day: string) => void }) {
  const [form, setForm] = useState({ libelle: "", montant: "", aRendre: false });
  const [payment, setPayment] = useState(inCash);
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/comptabilite/entrees", "POST", { ...form, date: payment.date, mode: payment.mode, reference: payment.mode === "ESPECES" ? "" : payment.reference }, true);
      toast(`${formatMoney(form.montant)} ajoutés au livre des comptes.`);
      onSaved(payment.date);
      onClose();
    });
  };
  return (
    <Modal title="Ajouter une entrée" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="quiet-note">Les paiements des étudiants s&apos;écrivent déjà tout seuls. Ajoutez seulement le reste : un don, un prêt, une location…</p>
        <label>D&apos;où vient cet argent ?<input required autoFocus minLength={3} maxLength={200} placeholder="Ex. Location de la grande salle" value={form.libelle} onChange={(event) => setForm({ ...form, libelle: event.target.value })} /></label>
        <PaymentFields value={payment} onChange={setPayment} dateLabel="Reçu le" modeLabel="Reçu comment ?" numberRequired={false}>
          <label>Combien ? (F)<MoneyInput required min={1} value={form.montant} onChange={(montant) => setForm({ ...form, montant })} /></label>
        </PaymentFields>
        <label className="check-line"><input type="checkbox" checked={form.aRendre} onChange={(event) => setForm({ ...form, aRendre: event.target.checked })} /><span>Il faudra le rendre<small>C&apos;est un prêt, pas de l&apos;argent gagné.</small></span></label>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={Number(form.montant) > 0 ? `Ajouter ${formatMoney(form.montant)} ${PAID_BY[payment.mode]}` : "Ajouter l'entrée"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
