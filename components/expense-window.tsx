"use client";

import { FormEvent, ReactNode, useState } from "react";
import { FileText } from "lucide-react";
import { BudgetFixModal } from "@/components/budget-windows";
import { ExpenseRequest } from "@/components/expense-request";
import { askReason, toast } from "@/components/feedback";
import { FileField } from "@/components/file-field";
import { MoneyInput } from "@/components/money-input";
import { Marks } from "@/components/student-rows";
import { Facts, LoadingBlock, Modal, PillChoice, dateTime, send, today, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { printPurchaseOrder } from "@/lib/expense-docs";
import { ACTION_LABELS, AWAITING_APPROVAL, Delivery, expenseMark, expenseSteps, lineTotal, nextAction, waitingText } from "@/lib/expenses";
import { ExpenseDetail, PAYMENT_MODE_LABELS, User, formatDate, formatMoney, paymentModeLabel } from "@/lib/types";

// Une dépense, dans une seule fenêtre du début à la fin : où elle en est, ce
// qu'il y a à faire maintenant et le bouton pour le faire. La livraison, la
// facture et le paiement s'enchaînent ici.

const PAPERS: Record<string, string> = {
  LETTRE_DEMANDE: "Lettre de demande",
  DEVIS: "Devis",
  BON_LIVRAISON: "Bon de livraison",
  FACTURE: "Facture",
  PREUVE_PAIEMENT: "Preuve de paiement",
  AUTRE: "Autre papier",
};

/** Ce qu'ouvre chaque écran de dépenses : une nouvelle demande, ou une dépense existante. */
export function ExpenseHost({ user, openId, direct, onOpen, onChanged }: {
  user: User | null;
  /** « nouvelle » pour demander, sinon la dépense à ouvrir. */
  openId: string | null;
  /** Ouvre aussitôt sur ce qu'il y a à faire. */
  direct?: boolean;
  onOpen: (id: string | null) => void;
  /** La dépense telle qu'elle est maintenant : la liste derrière se met à jour aussitôt. */
  onChanged: (expense?: ExpenseDetail) => void;
}) {
  if (!openId) return null;
  if (openId === NEW_EXPENSE) return <ExpenseRequest user={user} onClose={() => onOpen(null)} onSaved={onChanged} />;
  return <ExpenseWindow key={openId} user={user} id={openId} direct={direct} onClose={() => onOpen(null)} onChanged={onChanged} />;
}

export const NEW_EXPENSE = "nouvelle";

function ExpenseWindow({ user, id, direct, onClose, onChanged }: { user: User | null; id: string; direct?: boolean; onClose: () => void; onChanged: (expense?: ExpenseDetail) => void }) {
  const loaded = useLoad<ExpenseDetail>(`/depenses/${id}`);
  // Sans choix de la personne, la fenêtre s'ouvre sur la prochaine chose à faire.
  const [doing, setDoing] = useState<Delivery | "rien" | null>(direct ? null : "rien");
  const [budgetOpen, setBudgetOpen] = useState(false);
  const action = useAction();
  const expense = loaded.data;
  if (!expense)
    return <Modal title="Dépense" onClose={onClose}>{loaded.error ? <p className="form-error">{loaded.error}</p> : <LoadingBlock lines={6} />}</Modal>;
  // Une demande pas encore envoyée se termine dans son formulaire.
  if (expense.statut === "BROUILLON" && expense.actions.modifier) return <ExpenseRequest user={user} expense={expense} onClose={onClose} onSaved={onChanged} />;

  const { actions } = expense;
  const step = doing === "rien" ? null : doing ?? nextAction(actions);
  const update = (next: ExpenseDetail) => { loaded.setData(next); onChanged(next); };
  const post = (path: string, body: unknown, done: (next: ExpenseDetail) => void) => void action.run(async () => {
    const next = await send<ExpenseDetail>(`/depenses/${id}/${path}`, "POST", body, true);
    update(next);
    done(next);
  });
  const accept = () => post("valider", {}, (next) => { toast(next.statut === "VALIDATION_FINALE" ? `Votre accord est noté. ${waitingText(next) ?? ""}` : "Dépense acceptée."); onClose(); });
  const refuse = async () => {
    const motif = await askReason({ title: "Refuser cette demande ?", message: `${expense.initiateurNom} verra votre réponse et pourra corriger la demande.`, confirmLabel: "Refuser", danger: true, reason: { label: "Pourquoi ?", minLength: 10, placeholder: "Ex. Le prix est trop élevé, demandez un autre devis." } });
    if (motif) post("rejeter", { motif }, () => { toast("Demande refusée."); onClose(); });
  };
  const cancel = async () => {
    const motif = await askReason({ title: "Annuler cette demande ?", message: "Elle restera dans la liste, marquée « Annulée ».", confirmLabel: "Annuler la demande", danger: true, reason: { label: "Pourquoi ?", minLength: 10 } });
    if (motif) post("annuler", { motif }, () => { toast("Demande annulée."); onClose(); });
  };

  const due = nextAction(actions);
  const stopped = ["REJETEE", "ANNULEE"].includes(expense.statut);
  const awaiting = AWAITING_APPROVAL.includes(expense.statut);
  const blocked = awaiting ? actions.blocageValidation : actions.blocagePaiement;
  const remaining = expense.budget ? Number(expense.budget.disponibleAvant) - Number(expense.montant) : null;
  const refusedBy = expense.historique.filter((line) => line.statut === "REJETEE").at(-1)?.utilisateurNom;
  const head = (
    <>
      <div className="expense-head">
        <p className="big-money"><strong>{formatMoney(expense.montantFacture ?? expense.montant)}</strong> {expense.fournisseur ? `à ${expense.fournisseur.nom}` : ""}</p>
        <Marks marks={[expenseMark(expense)]} />
      </div>
      {!stopped && (
        <ol className="way" aria-label="Où en est la dépense">
          {expenseSteps(expense).map((item) => <li key={item.label} className={item.state} aria-current={item.state === "now" ? "step" : undefined}><span>{item.label}</span>{item.detail && <small>{item.detail}</small>}</li>)}
        </ol>
      )}
    </>
  );

  if (step)
    return (
      <Modal title={expense.objet} onClose={onClose} onBack={doing ? () => setDoing("rien") : undefined}>
        <StepForm key={step} expense={expense} step={step} head={head} onRequest={doing ? undefined : () => setDoing("rien")} onSaved={(next, message) => {
          update(next);
          toast(message);
          // La suite se fait dans la foulée quand c'est possible.
          const following = nextAction(next.actions);
          if (following) setDoing(following);
          else onClose();
        }} />
      </Modal>
    );
  return (
    <>
      <Modal title={expense.objet} onClose={onClose}>
        <div className="entity-form expense-sheet">
          {head}
          {expense.statut === "REJETEE" && <p className="notice warn"><span>{refusedBy ? `Refusée par ${refusedBy}` : "Refusée"} : {expense.motifRejet}</span></p>}
          {expense.statut === "ANNULEE" && <p className="notice"><span>Annulée : {expense.motifAnnulation}</span></p>}
          {expense.receptionConforme === false && expense.statut === "VALIDEE" && <p className="notice warn"><span>La dernière livraison a été refusée : {expense.receptionCommentaire}</span></p>}
          {!actions.valider && !due && !stopped && waitingText(expense) && <p className="notice"><span>{blocked ? `${blocked}. ` : ""}{waitingText(expense)}</span></p>}
          {awaiting && remaining !== null && (remaining < 0 ? (
            <div className="notice warn">
              <span>Cette dépense dépasse de {formatMoney(-remaining)} l&apos;argent prévu pour « {expense.categorie.nom} ».</span>
              {hasAccess(user, "finance-settings", "edit") && <button type="button" className="link-button" onClick={() => setBudgetOpen(true)}>Changer le budget</button>}
            </div>
          ) : actions.valider && <p className="quiet-note">Après cette dépense, il restera {formatMoney(remaining)} pour « {expense.categorie.nom} ».</p>)}
          {actions.valider && expense.statut === "SOUMISE" && expense.niveauxRequis === 2 && <p className="quiet-note">Vu le montant, une deuxième personne devra aussi donner son accord.</p>}
          <Facts items={[["Pourquoi", expense.justification], ["Demandée par", expense.initiateurNom], ["Catégorie", expense.categorie.nom], ["Reste à payer", Number(expense.totalPaye) > 0 && Number(expense.resteAPayer) > 0 ? formatMoney(expense.resteAPayer) : null]]} />
          <ul className="unit-lines money">
            {expense.lignes.map((line) => <li key={line.id}><span><strong>{line.designation}</strong>{Number(line.quantite) !== 1 && <small>{Number(line.quantite).toLocaleString("fr-FR")} à {formatMoney(line.prixUnitaire)}</small>}</span><b>{formatMoney(lineTotal(line))}</b></li>)}
          </ul>
          {expense.pieces.length > 0 && (
            <div className="field">
              <span className="field-label">Papiers</span>
              <div className="papers">{expense.pieces.map((piece) => <a key={piece.id} href={piece.url} target="_blank" rel="noreferrer"><FileText size={18} aria-hidden="true" /> {PAPERS[piece.type] ?? piece.nom}</a>)}</div>
            </div>
          )}
          {expense.decaissements.length > 0 && (
            <div className="field">
              <span className="field-label">Payé</span>
              <ul className="unit-lines money">{expense.decaissements.map((payment) => <li key={payment.id}><span><strong>{paymentModeLabel(payment.mode)}</strong><small>{[`le ${formatDate(payment.datePaiement)}`, `par ${payment.payeParNom}`, payment.reference].filter(Boolean).join(", ")}</small></span><b>{formatMoney(payment.montant)}</b></li>)}</ul>
            </div>
          )}
          <details className="sheet-more">
            <summary>Voir plus</summary>
            <Facts items={[["Numéro", expense.numero], ["Bon de commande", expense.numeroBonCommande], ["Bon de livraison", expense.numeroBonLivraison && `${expense.numeroBonLivraison}, le ${formatDate(expense.dateReception ?? undefined)}`], ["Facture", expense.numeroFacture && `${expense.numeroFacture}, le ${formatDate(expense.dateFacture ?? undefined)}`], ["Année de budget", expense.exercice?.libelle]]} />
            <ul className="note-list">{expense.historique.map((line) => <li key={line.id}><strong>{line.action}</strong>{line.commentaire && <p>{line.commentaire}</p>}<small>{line.utilisateurNom}, {dateTime(line.date)}</small></li>)}</ul>
          </details>
          {(expense.numeroBonCommande || actions.annuler) && expense.statut !== "ANNULEE" && (
            <div className="sheet-links">
              {expense.numeroBonCommande && <button type="button" className="link-button" onClick={() => void printPurchaseOrder(expense)}>Imprimer le bon de commande</button>}
              {actions.annuler && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void cancel()}>Annuler la demande</button>}
            </div>
          )}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <div className="form-actions">
            {actions.valider ? (
              <>
                <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void refuse()}>Refuser</button>
                <button type="button" className="primary-button compact" disabled={action.busy} onClick={accept}>Accepter</button>
              </>
            ) : (
              <>
                <button type="button" className={due || actions.reprendre ? "secondary-button" : "primary-button compact"} onClick={onClose}>Fermer</button>
                {due && <button type="button" className="primary-button compact" onClick={() => setDoing(due)}>{ACTION_LABELS[due]}</button>}
                {actions.reprendre && <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => post("reprendre", undefined, () => undefined)}>Corriger la demande</button>}
              </>
            )}
          </div>
        </div>
      </Modal>
      {budgetOpen && expense.exercice && <BudgetFixModal yearId={expense.exercice.id} categoryId={expense.categorieId} missing={Math.max(0, -(remaining ?? 0))} onClose={() => setBudgetOpen(false)} onSaved={loaded.reload} />}
    </>
  );
}

const DONE: Record<Delivery, string> = { livraison: "Livraison notée.", facture: "Facture ajoutée.", paiement: "Paiement noté." };

/** Noter la livraison, ajouter la facture, payer : une seule de ces choses à la fois. */
function StepForm({ expense, step, head, onRequest, onSaved }: { expense: ExpenseDetail; step: Delivery; head: ReactNode; onRequest?: () => void; onSaved: (expense: ExpenseDetail, message: string) => void }) {
  const [form, setForm] = useState({ numero: "", date: today(), montant: String(Number(step === "paiement" ? expense.resteAPayer : expense.montant)), conforme: "oui", commentaire: "", mode: "ESPECES", reference: "" });
  const [file, setFile] = useState<File | null>(null);
  const action = useAction();
  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }) });
  const refused = step === "livraison" && form.conforme === "non";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const [path, fields]: [string, Record<string, string>] =
        step === "livraison" ? ["reception", { numeroBonLivraison: form.numero, dateReception: form.date, conforme: String(!refused), commentaire: form.commentaire }]
          : step === "facture" ? ["facture", { numeroFacture: form.numero, dateFacture: form.date, montantFacture: form.montant }]
            : ["decaissements", { montant: form.montant, mode: form.mode, reference: form.reference, datePaiement: form.date }];
      const body = new FormData();
      for (const [key, value] of Object.entries(fields)) body.append(key, value);
      if (file) body.append("fichier", file);
      const next = await apiFetch<ExpenseDetail>(`/depenses/${expense.id}/${path}`, { method: "POST", body, silent: true });
      onSaved(next, refused ? "Livraison refusée, c'est noté." : step === "paiement" && next.statut === "PAYEE" ? "Dépense payée en entier." : DONE[step]);
    });
  };
  return (
    <form className="entity-form" onSubmit={submit}>
      {head}
      {step === "livraison" && (
        <>
          <PillChoice label="Tout est arrivé comme prévu ?" value={form.conforme} onChange={(conforme) => setForm({ ...form, conforme })} choices={[{ value: "oui", label: "Oui" }, { value: "non", label: "Non, on refuse la livraison" }]} />
          {refused && <label>Qu&apos;est-ce qui ne va pas ?<textarea required autoFocus minLength={10} maxLength={500} rows={2} placeholder="Ex. Il manque 5 chaises." {...field("commentaire")} /></label>}
          <div className="form-grid">
            <label>Numéro du bon de livraison<input required maxLength={80} {...field("numero")} /></label>
            <label>Reçue le<input required type="date" max={today()} {...field("date")} /></label>
          </div>
          <FileField required label="Bon de livraison" file={file} onChange={setFile} />
        </>
      )}
      {step === "facture" && (
        <>
          <div className="form-grid">
            <label>Numéro de la facture<input required autoFocus maxLength={80} {...field("numero")} /></label>
            <label>Date de la facture<input required type="date" max={today()} {...field("date")} /></label>
          </div>
          <label>Montant de la facture (F)<MoneyInput required min={1} max={Number(expense.montant)} tooMuch={`Pas plus de ${formatMoney(expense.montant)}, le montant accepté.`} value={form.montant} onChange={(montant) => setForm({ ...form, montant })} /></label>
          <p className="quiet-note">Pas plus de {formatMoney(expense.montant)}, le montant accepté.</p>
          <FileField required label="Facture" file={file} onChange={setFile} />
        </>
      )}
      {step === "paiement" && (
        <>
          <div className="form-grid">
            <label>Montant payé (F)<MoneyInput required min={1} max={Number(expense.resteAPayer)} tooMuch={`Il reste seulement ${formatMoney(expense.resteAPayer)} à payer.`} value={form.montant} onChange={(montant) => setForm({ ...form, montant })} /></label>
            <label>Payé le<input required type="date" max={today()} {...field("date")} /></label>
          </div>
          <PillChoice label="Payé comment ?" value={form.mode} onChange={(mode) => setForm({ ...form, mode })} choices={Object.entries(PAYMENT_MODE_LABELS).map(([value, label]) => ({ value, label }))} />
          {form.mode !== "ESPECES" && <label>Numéro de l&apos;opération<input required maxLength={120} placeholder={form.mode === "CHEQUE" ? "Numéro du chèque" : "Numéro écrit sur le reçu"} {...field("reference")} /></label>}
          <FileField label="Reçu ou preuve (si vous l'avez)" file={file} onChange={setFile} />
        </>
      )}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {onRequest && <button type="button" className="secondary-button" onClick={onRequest}>Voir la demande</button>}
        <button className={refused ? "danger-solid-button" : "primary-button compact"} disabled={action.busy}>{action.busy ? "Enregistrement…" : refused ? "Refuser la livraison" : step === "paiement" ? "Enregistrer le paiement" : ACTION_LABELS[step]}</button>
      </div>
    </form>
  );
}
