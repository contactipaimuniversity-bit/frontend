"use client";

import { FormEvent, useState } from "react";
import { askConfirm, toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { Facts, FormActions, LoadingBlock, Modal, PillChoice, send, useAction, useLoad } from "@/components/ui-kit";
import { canAccessView } from "@/lib/access";
import { budgetYearName, nextBudgetYear } from "@/lib/expenses";
import { localDay } from "@/lib/periods";
import { navigateTo, pathForView } from "@/lib/routes";
import { currentUser } from "@/lib/session";
import { BudgetReport, ExpenseCategory, FiscalYear, formatDate, formatMoney } from "@/lib/types";

// Les fenêtres du budget. Elles s'ouvrent depuis le budget, les réglages, ou
// la demande de dépense qu'un budget manquant bloque.

export type BudgetLine = BudgetReport["lignes"][number];

/** Ouvrir l'année de budget suivante ; terminer ou rouvrir une année. */
export function BudgetYearModal({ year, known, onClose, onSaved }: { year?: FiscalYear; known: FiscalYear[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(() => (year ? { dateDebut: localDay(year.dateDebut), dateFin: localDay(year.dateFin) } : nextBudgetYear(known)));
  const [copy, setCopy] = useState(true);
  const action = useAction();
  const name = year?.libelle ?? budgetYearName(form.dateDebut, form.dateFin);
  const before = year ? undefined : [...known].sort((a, b) => b.dateFin.localeCompare(a.dateFin)).find((item) => localDay(item.dateFin) < form.dateDebut);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      // Les bornes partent à l'heure de l'école : du premier matin au dernier soir.
      await send("/finances/exercices", "POST", { libelle: name, dateDebut: new Date(`${form.dateDebut}T00:00:00`).toISOString(), dateFin: new Date(`${form.dateFin}T23:59:59`).toISOString(), reprendre: Boolean(before) && copy }, true);
      toast(`Le budget ${name} est ouvert.`);
      onSaved();
      onClose();
    });
  };
  // Des dépenses ne sont pas finies : on le dit dès qu'on veut terminer l'année, avec le bouton pour les voir.
  const waiting = year?.depensesEnCours ?? 0;
  const [tooSoon, setTooSoon] = useState(false);
  const setClosed = async (cloture: boolean) => {
    if (cloture && waiting) return setTooSoon(true);
    if (cloture && !(await askConfirm({ title: `Terminer le budget ${name} ?`, message: "On ne pourra plus y mettre de dépense, et ses montants ne changeront plus.", confirmLabel: "Terminer", danger: true }))) return;
    void action.run(async () => {
      await send(`/finances/exercices/${year!.id}`, "PATCH", { cloture }, true);
      toast(cloture ? `Le budget ${name} est terminé.` : `Le budget ${name} est de nouveau ouvert.`);
      onSaved();
      onClose();
    });
  };
  if (year)
    return (
      <Modal title={`Budget ${name}`} onClose={onClose}>
        <div className="entity-form">
          <Facts items={[["Commence le", formatDate(year.dateDebut)], ["Finit le", formatDate(year.dateFin)], ["État", year.cloture ? "Terminé" : "Ouvert"]]} />
          {tooSoon && (
            <div className="notice warn" role="alert">
              <span>Avant de terminer l&apos;année, il reste {waiting > 1 ? `${waiting} dépenses` : "une dépense"} à payer ou à annuler.</span>
              {canAccessView(currentUser(), "États de besoin") && <button type="button" className="secondary-button" onClick={() => { onClose(); navigateTo(pathForView("États de besoin")); }}>Voir les dépenses</button>}
            </div>
          )}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <div className="form-actions">
            {(year.cloture || localDay(year.dateDebut) <= localDay()) && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void setClosed(!year.cloture)}>{year.cloture ? "Rouvrir cette année" : "Terminer cette année"}</button>}
            <button type="button" className="primary-button compact" onClick={onClose}>Fermer</button>
          </div>
        </div>
      </Modal>
    );
  return (
    <Modal title="Ouvrir une année de budget" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="big-money"><strong>Budget {name || "…"}</strong></p>
        <div className="form-grid">
          <label>Commence le<input required type="date" value={form.dateDebut} onChange={(event) => setForm({ ...form, dateDebut: event.target.value })} /></label>
          <label>Finit le<input required type="date" min={form.dateDebut} value={form.dateFin} onChange={(event) => setForm({ ...form, dateFin: event.target.value })} /></label>
        </div>
        {before && <label className="check-line"><input type="checkbox" checked={copy} onChange={(event) => setCopy(event.target.checked)} /><span>Reprendre les montants prévus en {before.libelle}<small>Vous pourrez ensuite les changer un par un.</small></span></label>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={`Ouvrir ${name}`} onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Une ligne du budget : où est passé l'argent, et le montant prévu. */
export function BudgetLineModal({ line, year, canEdit, missing = 0, onClose, onSaved }: {
  line: BudgetLine;
  year: FiscalYear;
  canEdit: boolean;
  /** Ce qu'il manque pour faire passer une demande : le montant est proposé d'avance. */
  missing?: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  // On ne prévoit pas moins que ce qui est déjà pris.
  const taken = Math.max(0, Number(line.budget) - Number(line.disponible));
  const [amount, setAmount] = useState(() => String(Math.round(Math.max(Number(line.budget) + missing, taken)) || ""));
  const action = useAction();
  const editable = canEdit && !year.cloture;
  const some = (value: string) => (Number(value) > 0 ? formatMoney(value) : null);
  const facts = <Facts items={[["Prévu", formatMoney(line.budget)], ["Déjà payé", some(line.paye)], ["Commandé, pas encore payé", some(line.engage)], ["Attend un accord", some(line.reserve)], [Number(line.disponible) < 0 ? "Dépassé de" : "Reste", formatMoney(Math.abs(Number(line.disponible)))]]} />;
  if (!editable)
    return (
      <Modal title={line.categorie} onClose={onClose}>
        <div className="entity-form">{facts}<div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>Fermer</button></div></div>
      </Modal>
    );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/finances/budget", "PUT", { exerciceId: year.id, categorieId: line.categorieId, montant: amount }, true);
      toast(`${formatMoney(amount)} prévus pour ${line.categorie}.`);
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={line.categorie} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {facts}
        <label>Montant prévu pour {year.libelle} (F)<MoneyInput required autoFocus min={taken} value={amount} onChange={setAmount} onFocus={(event) => event.target.select()} /></label>
        {missing > 0 && <p className="quiet-note">Le montant proposé suffit pour cette demande.</p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Changer l'argent prévu sans quitter la dépense qui en a besoin. */
export function BudgetFixModal({ yearId, categoryId, missing, onClose, onSaved }: { yearId: string; categoryId: string; missing: number; onClose: () => void; onSaved: () => void }) {
  const report = useLoad<BudgetReport>(`/finances/budget?exerciceId=${yearId}`);
  const line = report.data?.lignes.find((item) => item.categorieId === categoryId);
  if (!line || !report.data?.exercice) return <Modal title="Budget" onClose={onClose}>{report.error ? <p className="form-error">{report.error}</p> : <LoadingBlock lines={4} />}</Modal>;
  return <BudgetLineModal line={line} year={report.data.exercice} canEdit missing={missing} onClose={onClose} onSaved={onSaved} />;
}

/** Une catégorie de dépense. Ajoutée depuis le budget, elle reçoit aussitôt son montant. */
export function CategoryModal({ category, year, onClose, onSaved }: { category?: ExpenseCategory; year?: FiscalYear | null; onClose: () => void; onSaved: (category: ExpenseCategory) => void }) {
  const [form, setForm] = useState({ nom: category?.nom ?? "", livraison: category?.livraisonRequise === false ? "non" : "oui", compte: category?.compteNumero ?? "", montant: "" });
  const action = useAction();
  const withAmount = !category && Boolean(year) && !year?.cloture;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const body = { nom: form.nom, livraisonRequise: form.livraison === "oui" };
      const saved = category
        ? await send<ExpenseCategory>(`/finances/categories/${category.id}`, "PATCH", { ...body, compteNumero: form.compte }, true)
        : await send<ExpenseCategory>("/finances/categories", "POST", body, true);
      if (withAmount && year && Number(form.montant) > 0) await send("/finances/budget", "PUT", { exerciceId: year.id, categorieId: saved.id, montant: form.montant }, true);
      toast(category ? "Catégorie enregistrée." : `Catégorie ajoutée : ${saved.nom}.`);
      onSaved(saved);
      onClose();
    });
  };
  const setActive = (actif: boolean) => void action.run(async () => {
    const saved = await send<ExpenseCategory>(`/finances/categories/${category!.id}`, "PATCH", { actif }, true);
    toast(actif ? "Cette catégorie est de nouveau proposée." : "Cette catégorie n'est plus proposée.");
    onSaved(saved);
    onClose();
  });
  return (
    <Modal title={category ? category.nom : "Ajouter une catégorie de dépense"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Nom<input required autoFocus={!category} minLength={2} maxLength={120} placeholder="Ex. Fournitures de bureau" value={form.nom} onChange={(event) => setForm({ ...form, nom: event.target.value })} /></label>
        {withAmount && <label>Montant prévu pour {year?.libelle} (F)<MoneyInput value={form.montant} onChange={(montant) => setForm({ ...form, montant })} /></label>}
        <PillChoice label="Y a-t-il une livraison à recevoir ?" value={form.livraison} onChange={(livraison) => setForm({ ...form, livraison })}
          choices={[{ value: "oui", label: "Oui", detail: "Du matériel, des fournitures" }, { value: "non", label: "Non", detail: "Un loyer, une facture d'eau" }]} />
        {category && (
          <details className="sheet-more">
            <summary>Pour la comptabilité</summary>
            <label>Numéro du compte<input maxLength={12} inputMode="numeric" placeholder={category.compteApplique ? `Automatique : ${category.compteApplique}` : "Automatique"} value={form.compte} onChange={(event) => setForm({ ...form, compte: event.target.value })} /></label>
            {!category.compteNumero && category.compteAppliqueLibelle && <p className="quiet-note">Les dépenses vont dans le compte {category.compteApplique}, {category.compteAppliqueLibelle}.</p>}
          </details>
        )}
        {category && <div className="sheet-links"><button type="button" className={`link-button${category.actif ? " danger" : ""}`} disabled={action.busy} onClick={() => setActive(!category.actif)}>{category.actif ? "Ne plus proposer cette catégorie" : "Proposer de nouveau cette catégorie"}</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={category ? "Enregistrer" : "Ajouter"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
