"use client";

import { FormEvent, useState } from "react";
import { toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { RefundReceipt } from "@/components/refund-receipt";
import { FormActions, Modal, PillChoice, send, useAction } from "@/components/ui-kit";
import { ApplicationFinance, PAYMENT_MODE_LABELS, PaymentTransaction, formatMoney } from "@/lib/types";

// Ce qui a été payé en trop : l'étudiant choisit de payer autre chose avec, ou
// de reprendre son argent.

type Due = ApplicationFinance["obligations"][number];

export const surplusOf = (item: Due) => Math.max(0, Math.round((Number(item.montantPaye) - Number(item.montantAttendu)) * 100) / 100);

export function SurplusPanel({ obligations, onChanged }: { obligations: Due[]; onChanged: () => void }) {
  const [open, setOpen] = useState<{ what: "payer" | "rendre"; due: Due } | null>(null);
  const [receipt, setReceipt] = useState<PaymentTransaction | null>(null);
  const others = (due: Due) => obligations.filter((item) => item.id !== due.id && Number(item.resteAPayer) > 0);
  const close = () => setOpen(null);
  return (
    <>
      {obligations.filter((item) => surplusOf(item) > 0).map((due) => (
        <div className="notice warn" key={due.id}>
          <span><strong>{formatMoney(surplusOf(due))} payés en trop</strong> pour « {due.nom} ». Demandez à l&apos;étudiant ce qui l&apos;arrange.</span>
          {others(due).length > 0 && <button type="button" className="secondary-button" onClick={() => setOpen({ what: "payer", due })}>Payer autre chose avec</button>}
          <button type="button" className="secondary-button" onClick={() => setOpen({ what: "rendre", due })}>Rendre l&apos;argent</button>
        </div>
      ))}
      {open?.what === "payer" && <UseWindow due={open.due} others={others(open.due)} onClose={close} onDone={() => { close(); onChanged(); }} />}
      {open?.what === "rendre" && <GiveBackWindow due={open.due} onClose={close} onDone={(refund) => { close(); setReceipt(refund); onChanged(); }} />}
      {receipt && <RefundReceipt refund={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}

function UseWindow({ due, others, onClose, onDone }: { due: Due; others: Due[]; onClose: () => void; onDone: () => void }) {
  const surplus = surplusOf(due);
  const most = (item: Due) => Math.min(surplus, Number(item.resteAPayer));
  const [target, setTarget] = useState(others[0]);
  const [amount, setAmount] = useState(String(most(others[0])));
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/paiements/reports", "POST", { elementDossierId: due.id, cibleElementDossierId: target.id, montant: amount }, true);
      toast(`${formatMoney(amount)} payés pour « ${target.nom} ».`);
      onDone();
    });
  };
  return (
    <Modal title="Payer autre chose avec l'argent en trop" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <PillChoice label="Que payer avec ?" value={target.id} onChange={(id) => { const next = others.find((item) => item.id === id); if (next) { setTarget(next); setAmount(String(most(next))); } }}
          choices={others.map((item) => ({ value: item.id, label: item.nom, detail: `Reste ${formatMoney(item.resteAPayer)}` }))} />
        <label>Combien ?<MoneyInput required min={1} max={most(target)} tooMuch={`${formatMoney(most(target))} au plus.`} value={amount} onChange={setAmount} /></label>
        <p className="quiet-note">L&apos;argent reste dans la caisse.</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label="Payer" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function GiveBackWindow({ due, onClose, onDone }: { due: Due; onClose: () => void; onDone: (refund: PaymentTransaction) => void }) {
  const surplus = surplusOf(due);
  const [amount, setAmount] = useState(String(surplus));
  const [mode, setMode] = useState("ESPECES");
  const [reason, setReason] = useState("");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const refund = await send<PaymentTransaction>("/paiements/remboursements", "POST", { elementDossierId: due.id, montant: amount, motif: reason.trim(), modePaiement: mode }, true);
      toast(`${formatMoney(amount)} rendus. Faites signer le reçu.`);
      onDone(refund);
    });
  };
  return (
    <Modal title="Rendre l'argent payé en trop" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Combien ?<MoneyInput required min={1} max={surplus} tooMuch={`${formatMoney(surplus)} au plus.`} value={amount} onChange={setAmount} /></label>
        <PillChoice label="Comment ?" value={mode} onChange={setMode} choices={Object.entries(PAYMENT_MODE_LABELS).map(([value, label]) => ({ value, label }))} />
        <label>Pourquoi y en avait-il trop ?<textarea required minLength={5} maxLength={300} rows={2} placeholder="Exemple : inscrit par erreur en L2" value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <p className="quiet-note">Un reçu s&apos;affiche ensuite : faites-le signer.</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} danger label={Number(amount) > 0 ? `Rendre ${formatMoney(amount)}` : "Rendre l'argent"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
