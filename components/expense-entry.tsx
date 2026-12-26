"use client";

import { FormEvent, useState } from "react";
import { CategoryModal } from "@/components/budget-windows";
import { SupplierModal } from "@/components/expense-request";
import { toast } from "@/components/feedback";
import { FileField } from "@/components/file-field";
import { MoneyInput } from "@/components/money-input";
import { PaymentFields, inCash, paymentBody } from "@/components/payment-fields";
import { FormActions, Modal, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { ExpenseCategory, ExpenseDetail, PAID_BY, Supplier, User, formatMoney } from "@/lib/types";

// Une dépense déjà payée (le loyer, les professeurs, un achat), notée par la
// personne qui tient les finances : elle n'attend l'accord de personne et
// s'écrit tout de suite dans le livre des comptes.

const NEW = "__nouveau";
const byName = <T extends { nom: string }>(items: T[]) => [...items].sort((a, b) => a.nom.localeCompare(b.nom));

export function ExpenseEntry({ user, onClose, onRequest, onSaved }: {
  user: User | null;
  onClose: () => void;
  /** L'argent n'est pas encore sorti : la même personne peut envoyer une demande. */
  onRequest?: () => void;
  onSaved: (expense: ExpenseDetail) => void;
}) {
  const [form, setForm] = useState({ objet: "", montant: "", categorieId: "", fournisseurId: "" });
  const [payment, setPayment] = useState(inCash);
  const [file, setFile] = useState<File | null>(null);
  const [adding, setAdding] = useState<"categorie" | "fournisseur" | null>(null);
  const categories = useLoad<ExpenseCategory[]>("/finances/categories");
  const suppliers = useLoad<Supplier[]>("/finances/fournisseurs");
  const action = useAction();
  const set = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));
  const category = categories.data?.find((item) => item.id === form.categorieId);
  // Les salaires versés depuis la paie sont au livre : notés ici aussi, ils compteraient deux fois.
  const wages = /salaire|\bpaie\b|professeur|enseignant|personnel|employé/i.test(`${form.objet} ${category?.nom ?? ""}`) || category?.compteApplique?.startsWith("66");
  const sets = hasAccess(user, "finance-settings", "edit");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const saved = await apiFetch<ExpenseDetail>("/depenses/deja-payee", { method: "POST", body: paymentBody(form, payment, file), silent: true });
      toast(`${formatMoney(saved.montant)} ajoutés au livre des comptes.`);
      onSaved(saved);
      onClose();
    });
  };
  const error = action.error || categories.error;
  return (
    <>
      <Modal title="Ajouter une dépense" onClose={onClose}>
        <form className="entity-form" onSubmit={submit}>
          <label>C&apos;est pour quoi ?<input required autoFocus minLength={3} maxLength={200} placeholder="Ex. Loyer de décembre" value={form.objet} onChange={(event) => set({ objet: event.target.value })} /></label>
          <div className="form-grid">
            <label>Combien ? (F)<MoneyInput required min={1} value={form.montant} onChange={(montant) => set({ montant })} /></label>
            <label>Catégorie
              <select required value={form.categorieId} onChange={(event) => (event.target.value === NEW ? setAdding("categorie") : set({ categorieId: event.target.value }))}>
                <option value="">Choisir…</option>
                {(categories.data ?? []).filter((item) => item.actif).map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
                {sets && <option value={NEW}>+ Ajouter une catégorie</option>}
              </select>
            </label>
          </div>
          {wages && <p className="notice"><span>Les salaires versés dans « Paie » s&apos;écrivent déjà tout seuls : ne les ajoutez pas une deuxième fois.</span></p>}
          <PaymentFields value={payment} onChange={setPayment} />
          <details className="sheet-more">
            <summary>Ajouter à qui elle est payée, ou le reçu</summary>
            <div className="entity-form">
              <label>Payée à
                <select value={form.fournisseurId} onChange={(event) => (event.target.value === NEW ? setAdding("fournisseur") : set({ fournisseurId: event.target.value }))}>
                  <option value="">Personne en particulier</option>
                  {(suppliers.data ?? []).filter((item) => item.actif).map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
                  {(sets || hasAccess(user, "expenses", "edit")) && <option value={NEW}>+ Ajouter un fournisseur</option>}
                </select>
              </label>
              <FileField label="Reçu ou facture" file={file} onChange={setFile} />
            </div>
          </details>
          {onRequest && <p className="quiet-note">Elle n&apos;est pas encore payée ? <button type="button" className="link-button" onClick={onRequest}>Envoyer une demande</button></p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <FormActions busy={action.busy} label={Number(form.montant) > 0 ? `Ajouter ${formatMoney(form.montant)} ${PAID_BY[payment.mode]}` : "Ajouter la dépense"} onCancel={onClose} />
        </form>
      </Modal>
      {adding === "categorie" && <CategoryModal onClose={() => setAdding(null)} onSaved={(created) => { categories.setData(byName([...(categories.data ?? []), created])); set({ categorieId: created.id }); }} />}
      {adding === "fournisseur" && <SupplierModal onClose={() => setAdding(null)} onSaved={(created) => { suppliers.setData(byName([...(suppliers.data ?? []), created])); set({ fournisseurId: created.id }); }} />}
    </>
  );
}
