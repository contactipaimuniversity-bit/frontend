"use client";

import { FormEvent, useState } from "react";
import { Plus, X } from "lucide-react";
import { BudgetLineModal, BudgetYearModal, CategoryModal } from "@/components/budget-windows";
import { askConfirm, toast } from "@/components/feedback";
import { FileField } from "@/components/file-field";
import { MoneyInput } from "@/components/money-input";
import { FormActions, LoadingBlock, Modal, send, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { LETTER_FILE, requestLetter, showLetter } from "@/lib/expense-docs";
import { ExpenseLine, either, expenseName, lineTotal, yearAt } from "@/lib/expenses";
import { BudgetReport, ExpenseCategory, ExpenseDetail, Supplier, User, formatMoney } from "@/lib/types";
import { de } from "@/lib/words";

// Demander une dépense, du besoin à l'envoi, sans quitter la fenêtre : le
// fournisseur, la catégorie et l'argent du budget s'ajoutent d'ici, et le
// système écrit la lettre de demande.

const NEW = "__nouveau";
const emptyLine = (): ExpenseLine => ({ designation: "", quantite: "1", prixUnitaire: "" });
const multipart = (type: string, file: File) => {
  const form = new FormData();
  form.append("type", type);
  form.append("fichier", file);
  return form;
};

export function ExpenseRequest({ user, expense, onClose, onSaved }: { user: User | null; expense?: ExpenseDetail; onClose: () => void; onSaved: (expense?: ExpenseDetail) => void }) {
  const [saved, setSaved] = useState(expense);
  // Une ancienne demande peut porter un titre choisi à la main : il reste modifiable.
  const [title, setTitle] = useState(() => (expense && expense.objet !== expenseName(expense.lignes) ? expense.objet : null));
  const [form, setForm] = useState({ justification: expense?.justification ?? "", categorieId: expense?.categorieId ?? "", fournisseurId: expense?.fournisseurId ?? "" });
  const [lines, setLines] = useState<ExpenseLine[]>(() => expense?.lignes.map((line) => ({ designation: line.designation, quantite: String(Number(line.quantite)), prixUnitaire: String(Number(line.prixUnitaire)) })) ?? [emptyLine()]);
  const [quote, setQuote] = useState<File | null>(null);
  const [letter, setLetter] = useState<File | null>(null);
  const [ownLetter, setOwnLetter] = useState(() => Boolean(expense?.pieces.some((piece) => piece.type === "LETTRE_DEMANDE" && piece.nom !== LETTER_FILE)));
  const [asked, setAsked] = useState(false);
  const [adding, setAdding] = useState<"fournisseur" | "categorie" | "annee" | "budget" | null>(null);
  const categories = useLoad<ExpenseCategory[]>("/finances/categories");
  const suppliers = useLoad<Supplier[]>("/finances/fournisseurs");
  const budget = useLoad<BudgetReport>("/finances/budget");
  const action = useAction();

  const manages = hasAccess(user, "finance-settings", "edit");
  const total = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const category = categories.data?.find((item) => item.id === form.categorieId);
  const supplier = suppliers.data?.find((item) => item.id === form.fournisseurId);
  const paper = (type: string) => saved?.pieces.find((piece) => piece.type === type) ?? null;
  const changeLine = (index: number, change: Partial<ExpenseLine>) => setLines((current) => current.map((line, position) => (position === index ? { ...line, ...change } : line)));

  // Ce qui bloquerait l'envoi se voit dès la saisie, avec de quoi le régler ici.
  const report = budget.data;
  const year = report ? yearAt(report.exercices) : undefined;
  const planned = report?.lignes.find((line) => line.categorieId === form.categorieId);
  const available = Number(planned?.disponible ?? 0);
  const noYear = Boolean(report && !year);
  const short = Boolean(report?.bloquant && year && category && total > available);
  const blocked = noYear || short;
  const askWho = report?.gestionnaires.length ? either(report.gestionnaires) : "un administrateur";

  const letterContent = () => ({ author: expense?.initiateurNom ?? (user ? `${user.prenom ?? ""} ${user.nom ?? ""}`.trim() : ""), lines, reason: form.justification, supplier: supplier?.nom ?? "", category: category?.nom ?? "" });
  const giveUp = async () => {
    if (!(await askConfirm({ title: "Abandonner cette demande ?", message: "Elle ne sera pas envoyée. Elle restera dans « Terminées », marquée « Annulée ».", confirmLabel: "Abandonner", danger: true }))) return;
    void action.run(async () => {
      const result = await send<ExpenseDetail>(`/depenses/${saved!.id}/annuler`, "POST", { motif: "Abandonnée avant d'être envoyée" }, true);
      toast("Demande abandonnée.");
      onSaved(result);
      onClose();
    });
  };

  const save = (sendNow: boolean) => void action.run(async () => {
    const body = { objet: title?.trim() || expenseName(lines), ...form, fournisseurId: form.fournisseurId || null, lignes: lines };
    // Sans connexion, chaque étape attend sur l'appareil et part dans l'ordre au
    // retour du serveur : la demande, ses papiers, puis son envoi.
    let queued = false;
    let current = saved;
    const keep = (result: ExpenseDetail | null) => {
      if ((result as { _offline?: boolean } | null)?._offline) return void (queued = true);
      if (!result?.numero) return;
      current = result;
      setSaved(result);
    };
    const draft = saved ? await send<ExpenseDetail>(`/depenses/${saved.id}`, "PATCH", body, true) : await send<ExpenseDetail>("/depenses", "POST", body, true);
    keep(draft);
    const id = saved?.id ?? draft.id;
    // Les papiers partent un à un : ce qui est déjà envoyé reste si la suite échoue.
    const attach = async (type: string, file: File) => keep(await apiFetch<ExpenseDetail>(`/depenses/${id}/pieces`, { method: "POST", body: multipart(type, file), silent: true }));
    if (quote) {
      await attach("DEVIS", quote);
      setQuote(null);
    }
    if (ownLetter && letter) {
      await attach("LETTRE_DEMANDE", letter);
      setLetter(null);
    } else if (sendNow && !(ownLetter && paper("LETTRE_DEMANDE"))) await attach("LETTRE_DEMANDE", await requestLetter(letterContent()));
    const missing = sendNow && !queued ? current?.manques ?? [] : [];
    if (missing.length) {
      onSaved(current);
      budget.reload();
      throw new Error(`La demande est gardée, mais pas encore envoyée. ${missing.map((item) => item.texte).join(". ")}.`);
    }
    if (sendNow) keep(await send<ExpenseDetail | null>(`/depenses/${id}/soumettre`, "POST", undefined, true));
    const next = either(current?.attend ?? []);
    // Sans connexion, l'appareil l'a déjà annoncé.
    if (!queued) toast(!sendNow ? "Demande gardée. Vous pourrez la terminer plus tard." : next ? `Demande envoyée. Elle attend l'accord ${de(next)}.` : "Demande envoyée.");
    onSaved(current);
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (blocked) return save(false);
    setAsked(true);
    if (!form.fournisseurId || !(quote || paper("DEVIS")) || (ownLetter && !letter && !paper("LETTRE_DEMANDE"))) return;
    save(true);
  };

  if ((!categories.data || !suppliers.data) && !(categories.error || suppliers.error))
    return <Modal title="Demander une dépense" onClose={onClose}><LoadingBlock lines={6} /></Modal>;
  const missingSupplier = asked && !form.fournisseurId;
  const missingQuote = asked && !quote && !paper("DEVIS");
  return (
    <>
      <Modal title={!expense ? "Demander une dépense" : expense.motifRejet ? "Corriger la demande" : "Terminer la demande"} onClose={onClose}>
        <form className="entity-form expense-request" onSubmit={submit}>
          {expense?.motifRejet && <p className="notice warn"><span>Refusée : {expense.motifRejet}</span></p>}
          {title !== null && <label>Titre<input required minLength={3} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>}
          <div className="field">
            <span className="field-label">Que faut-il acheter ou payer ?</span>
            <ul className="buy-lines">
              {lines.map((line, index) => (
                <li key={index}>
                  <label><span>Quoi</span><input required minLength={2} maxLength={200} autoFocus={!expense && index === lines.length - 1} aria-label={`Quoi, ligne ${index + 1}`} placeholder={index ? "" : "Ex. Chaise"} value={line.designation} onChange={(event) => changeLine(index, { designation: event.target.value })} /></label>
                  <label><span>Combien</span><input required type="number" min="0.01" step="0.01" inputMode="decimal" aria-label={`Combien, ligne ${index + 1}`} value={line.quantite} onChange={(event) => changeLine(index, { quantite: event.target.value })} /></label>
                  <label><span>Prix de chacun (F)</span><MoneyInput required min={1} aria-label={`Prix de chacun, ligne ${index + 1}`} value={line.prixUnitaire} onChange={(prixUnitaire) => changeLine(index, { prixUnitaire })} /></label>
                  <b>{lineTotal(line) > 0 ? formatMoney(lineTotal(line)) : ""}</b>
                  {lines.length > 1 && <button type="button" aria-label={`Retirer la ligne ${index + 1}`} onClick={() => setLines((current) => current.filter((_, position) => position !== index))}><X size={18} aria-hidden="true" /></button>}
                </li>
              ))}
            </ul>
            <div className="buy-total">
              <button type="button" className="link-button" onClick={() => setLines((current) => [...current, emptyLine()])}><Plus size={17} aria-hidden="true" /> Ajouter autre chose</button>
              {total > 0 && <p className="big-money">En tout <strong>{formatMoney(total)}</strong></p>}
            </div>
          </div>
          <label>Pourquoi ?<textarea required minLength={10} maxLength={1000} rows={2} placeholder="Ex. Il manque des chaises dans la salle B." value={form.justification} onChange={(event) => setForm({ ...form, justification: event.target.value })} /></label>
          <div className="form-grid">
            <div className="field">
              <label>Catégorie
                <select required value={form.categorieId} onChange={(event) => (event.target.value === NEW ? setAdding("categorie") : setForm({ ...form, categorieId: event.target.value }))}>
                  <option value="">Choisir…</option>
                  {(categories.data ?? []).filter((item) => item.actif || item.id === form.categorieId).map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
                  {manages && <option value={NEW}>+ Ajouter une catégorie</option>}
                </select>
              </label>
            </div>
            <div className="field">
              <label>À qui payer ?
                <select value={form.fournisseurId} aria-invalid={missingSupplier || undefined} onChange={(event) => (event.target.value === NEW ? setAdding("fournisseur") : setForm({ ...form, fournisseurId: event.target.value }))}>
                  <option value="">Choisir…</option>
                  {(suppliers.data ?? []).filter((item) => item.actif || item.id === form.fournisseurId).map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
                  <option value={NEW}>+ Ajouter un fournisseur</option>
                </select>
              </label>
              {missingSupplier && <p className="form-error" role="alert">Choisissez le fournisseur ou la personne à payer.</p>}
            </div>
          </div>
          {blocked && (
            <div className="notice warn" role="status">
              <span>
                {noYear ? "Aucune année de budget n'est ouverte aujourd'hui." : Number(planned?.budget ?? 0) === 0 ? `Aucun argent n'est prévu pour « ${category?.nom} » dans le budget ${year?.libelle}.` : `Il ne reste que ${formatMoney(Math.max(0, available))} pour « ${category?.nom} ».`}
                {!manages && ` Gardez la demande, puis demandez à ${askWho} ${noYear ? "d'ouvrir l'année" : "de prévoir l'argent"}. Vous l'enverrez ensuite.`}
              </span>
              {manages && <button type="button" className="link-button" onClick={() => setAdding(noYear ? "annee" : "budget")}>{noYear ? "Ouvrir l'année" : "Prévoir l'argent"}</button>}
            </div>
          )}
          <FileField label="Devis" hint={missingQuote ? undefined : "Le papier du fournisseur avec son prix."} file={quote} current={paper("DEVIS")} onChange={setQuote} />
          {missingQuote && <p className="form-error" role="alert">Ajoutez le devis : une photo suffit.</p>}
          {ownLetter ? (
            <>
              <FileField label="Lettre de demande" file={letter} current={paper("LETTRE_DEMANDE")} onChange={setLetter} />
              {asked && !letter && !paper("LETTRE_DEMANDE") && <p className="form-error" role="alert">Ajoutez votre lettre, ou laissez le système l&apos;écrire.</p>}
              <button type="button" className="link-button" onClick={() => { setOwnLetter(false); setLetter(null); }}>Laisser le système écrire la lettre</button>
            </>
          ) : (
            <div className="field">
              <span className="field-label">Lettre de demande</span>
              <p className="quiet-note">Le système l&apos;écrit avec ce que vous avez tapé.</p>
              <div className="sheet-links">
                <button type="button" className="link-button" disabled={action.busy || !total} onClick={() => void action.run(() => showLetter(letterContent()))}>Voir la lettre</button>
                <button type="button" className="link-button" onClick={() => setOwnLetter(true)}>Joindre la mienne</button>
              </div>
            </div>
          )}
          {saved && <div className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void giveUp()}>Abandonner cette demande</button></div>}
          {(action.error || categories.error || suppliers.error) && <p className="form-error" role="alert">{action.error || categories.error || suppliers.error}</p>}
          <div className="form-actions">
            {!blocked && <button type="button" className="secondary-button" disabled={action.busy} onClick={(event) => { if (event.currentTarget.form?.reportValidity()) save(false); }}>Garder pour plus tard</button>}
            {blocked && <button type="button" className="secondary-button" onClick={onClose}>Annuler</button>}
            <button className="primary-button compact" disabled={action.busy}>{action.busy ? "Enregistrement…" : blocked ? "Garder la demande" : "Envoyer la demande"}</button>
          </div>
        </form>
      </Modal>
      {adding === "fournisseur" && <SupplierModal onClose={() => setAdding(null)} onSaved={(created) => { suppliers.setData([...(suppliers.data ?? []), created].sort((a, b) => a.nom.localeCompare(b.nom))); setForm((current) => ({ ...current, fournisseurId: created.id })); }} />}
      {adding === "categorie" && <CategoryModal year={year} onClose={() => setAdding(null)} onSaved={(created) => { categories.setData([...(categories.data ?? []), created].sort((a, b) => a.nom.localeCompare(b.nom))); setForm((current) => ({ ...current, categorieId: created.id })); budget.reload(); }} />}
      {adding === "annee" && report && <BudgetYearModal known={report.exercices} onClose={() => setAdding(null)} onSaved={budget.reload} />}
      {adding === "budget" && planned && year && <BudgetLineModal line={planned} year={year} canEdit missing={total - available} onClose={() => setAdding(null)} onSaved={budget.reload} />}
    </>
  );
}

/** Un fournisseur : son nom suffit, le reste peut attendre. */
export function SupplierModal({ supplier, onClose, onSaved }: { supplier?: Supplier; onClose: () => void; onSaved: (supplier: Supplier) => void }) {
  const [form, setForm] = useState({ nom: supplier?.nom ?? "", telephone: supplier?.telephone ?? "", email: supplier?.email ?? "", adresse: supplier?.adresse ?? "", identifiantFiscal: supplier?.identifiantFiscal ?? "" });
  const action = useAction();
  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }) });
  const store = (body: Partial<typeof form> & { actif?: boolean }, done: string) => void action.run(async () => {
    const result = supplier ? await send<Supplier>(`/finances/fournisseurs/${supplier.id}`, "PATCH", body, true) : await send<Supplier>("/finances/fournisseurs", "POST", body, true);
    toast(done);
    onSaved(result);
    onClose();
  });
  return (
    <Modal title={supplier ? supplier.nom : "Ajouter un fournisseur"} onClose={onClose}>
      <form className="entity-form" onSubmit={(event) => { event.preventDefault(); store(form, supplier ? "Fournisseur enregistré." : `Fournisseur ajouté : ${form.nom.trim()}.`); }}>
        <label>Nom<input required autoFocus={!supplier} minLength={2} maxLength={160} placeholder="Ex. Librairie du Centre" {...field("nom")} /></label>
        <label>Téléphone (si vous l&apos;avez)<input type="tel" maxLength={40} {...field("telephone")} /></label>
        <details className="sheet-more" open={Boolean(supplier?.email || supplier?.adresse || supplier?.identifiantFiscal)}>
          <summary>Adresse, email, numéro fiscal</summary>
          <div className="entity-form">
            <label>Adresse<input maxLength={200} {...field("adresse")} /></label>
            <label>Adresse email<input type="email" maxLength={160} {...field("email")} /></label>
            <label>Numéro fiscal<input maxLength={80} {...field("identifiantFiscal")} /></label>
          </div>
        </details>
        {supplier && <div className="sheet-links"><button type="button" className={`link-button${supplier.actif ? " danger" : ""}`} disabled={action.busy} onClick={() => store({ actif: !supplier.actif }, supplier.actif ? "Ce fournisseur n'est plus proposé." : "Ce fournisseur est de nouveau proposé.")}>{supplier.actif ? "Ne plus proposer ce fournisseur" : "Proposer de nouveau ce fournisseur"}</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={supplier ? "Enregistrer" : "Ajouter"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
