"use client";

import { FormEvent, ReactNode, useState } from "react";
import { FileText } from "lucide-react";
import { BudgetFixModal } from "@/components/budget-windows";
import { ExpenseEntry } from "@/components/expense-entry";
import { ExpenseRequest } from "@/components/expense-request";
import { askReason, toast } from "@/components/feedback";
import { FileField } from "@/components/file-field";
import { MoneyInput } from "@/components/money-input";
import { PaymentFields, inCash, paymentBody } from "@/components/payment-fields";
import { Marks } from "@/components/student-rows";
import { Facts, LoadingBlock, Modal, PillChoice, dateTime, send, today, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { printPurchaseOrder } from "@/lib/expense-docs";
import { ACCEPTED, ACTION_LABELS, AWAITING_APPROVAL, Delivery, expenseMark, expenseSteps, keepsFinances, lineTotal, nextAction, waitingText } from "@/lib/expenses";
import { localDay } from "@/lib/periods";
import { ExpenseDetail, PAID_BY, User, formatDate, formatMoney, paymentModeLabel } from "@/lib/types";

// Une dépense, dans une seule fenêtre du début à la fin : où elle en est, ce
// qu'il y a à faire maintenant et le bouton pour le faire. La personne qui
// tient les finances la valide et dit comment elle est payée d'un seul geste.

const PAPERS: Record<string, string> = {
  LETTRE_DEMANDE: "Lettre de demande",
  DEVIS: "Devis",
  BON_LIVRAISON: "Bon de livraison",
  FACTURE: "Facture",
  PREUVE_PAIEMENT: "Preuve de paiement",
  AUTRE: "Autre papier",
};
const IN_BOOK = "Elle est dans le livre des comptes.";

/** Demander une dépense, ou en ajouter une déjà payée. */
export const NEW_EXPENSE = "demande";
export const ADD_EXPENSE = "ajout";
/** Le premier geste de chacun : qui tient les finances note ce qui est payé, les autres demandent. */
export const startOf = (user: User | null) => (keepsFinances(user) ? ADD_EXPENSE : hasAccess(user, "expenses", "edit") ? NEW_EXPENSE : null);

/** Ce qu'ouvre chaque écran de dépenses : une nouvelle, ou une dépense existante. */
export function ExpenseHost({ user, openId, direct, onOpen, onChanged }: {
  user: User | null;
  /** NEW_EXPENSE pour demander, ADD_EXPENSE pour noter une dépense payée, sinon la dépense à ouvrir. */
  openId: string | null;
  /** Ouvre aussitôt sur ce qu'il y a à faire. */
  direct?: boolean;
  onOpen: (id: string | null) => void;
  /** La dépense telle qu'elle est maintenant : la liste derrière se met à jour aussitôt. */
  onChanged: (expense?: ExpenseDetail, added?: boolean) => void;
}) {
  if (!openId) return null;
  if (openId === NEW_EXPENSE) return <ExpenseRequest user={user} onClose={() => onOpen(null)} onSaved={(expense) => onChanged(expense)} />;
  if (openId === ADD_EXPENSE) return <ExpenseEntry user={user} onClose={() => onOpen(null)} onRequest={hasAccess(user, "expenses", "edit") ? () => onOpen(NEW_EXPENSE) : undefined} onSaved={(expense) => onChanged(expense, true)} />;
  return <ExpenseWindow key={openId} user={user} id={openId} direct={direct} onClose={() => onOpen(null)} onChanged={(expense) => onChanged(expense)} />;
}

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
  const own = expense.initiateurId === user?.id;
  const step = doing === "rien" ? null : doing ?? nextAction(actions);
  const update = (next: ExpenseDetail) => { loaded.setData(next); onChanged(next); };
  const post = (path: string, body: unknown, done: (next: ExpenseDetail) => void) => void action.run(async () => {
    const next = await send<ExpenseDetail>(`/depenses/${id}/${path}`, "POST", body, true);
    update(next);
    done(next);
  });
  const accept = () => post("valider", {}, (next) => {
    // Le dernier accord vient de la personne qui paie : elle continue ici.
    if (next.actions.payer) {
      toast("Dépense acceptée. Il reste à la payer.");
      return setDoing("paiement");
    }
    toast(next.statut === "VALIDATION_FINALE" ? `Votre accord est noté. ${waitingText(next) ?? ""}` : "Dépense acceptée.");
    onClose();
  });
  const payLater = () => post("valider", {}, () => { toast("Demande acceptée. Elle reste dans « À valider » jusqu'au paiement."); onClose(); });
  const refuse = async () => {
    const motif = await askReason({ title: "Refuser cette demande ?", message: `${expense.initiateurNom} verra votre réponse et pourra corriger la demande.`, confirmLabel: "Refuser", danger: true, reason: { label: "Pourquoi ?", minLength: 10, placeholder: "Ex. Le prix est trop élevé, demandez un autre devis." } });
    if (motif) post("rejeter", { motif }, () => { toast("Demande refusée."); onClose(); });
  };
  const paid = expense.decaissements.length > 0;
  const noun = paid || ACCEPTED.includes(expense.statut) ? "dépense" : "demande";
  const cancel = async () => {
    const motif = await askReason({
      title: `Annuler cette ${noun} ?`,
      message: `${paid ? "Elle disparaîtra du livre des comptes, comme si rien n'avait été payé. " : ""}Elle restera dans la liste, marquée « Annulée ».`,
      confirmLabel: `Annuler la ${noun}`,
      danger: true,
      reason: { label: "Pourquoi ?", minLength: 10, placeholder: paid ? "Ex. Elle a été notée deux fois." : undefined },
    });
    if (motif) post("annuler", { motif }, () => { toast(paid ? "Dépense annulée : elle n'est plus dans le livre des comptes." : `${noun === "demande" ? "Demande" : "Dépense"} annulée.`); onClose(); });
  };

  const due = nextAction(actions);
  const stopped = ["REJETEE", "ANNULEE"].includes(expense.statut);
  const awaiting = AWAITING_APPROVAL.includes(expense.statut);
  const blocked = awaiting ? actions.blocageValidation : actions.blocagePaiement;
  const remaining = expense.budget ? Number(expense.budget.disponibleAvant) - Number(expense.montant) : null;
  const refusedBy = expense.historique.filter((line) => line.statut === "REJETEE").at(-1)?.utilisateurNom;
  const way = stopped ? [] : expenseSteps(expense);
  const head = (
    <>
      <div className="expense-head">
        <p className="big-money"><strong>{formatMoney(expense.montantFacture ?? expense.montant)}</strong> {expense.fournisseur ? `à ${expense.fournisseur.nom}` : ""}</p>
        <Marks marks={[expenseMark(expense)]} />
      </div>
      {way.length > 0 && (
        <ol className="way" aria-label="Où en est la dépense">
          {way.map((item) => <li key={item.label} className={item.state} aria-current={item.state === "now" ? "step" : undefined}><span>{item.label}</span>{item.detail && <small>{item.detail}</small>}</li>)}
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
  // Tant qu'il faut décider, « Refuser » suffit : deux façons de dire non se confondraient.
  const cancelLink = actions.annuler && !actions.valider;
  const sheet = (
    <>
      {head}
      {expense.statut === "REJETEE" && <p className="notice warn"><span>{refusedBy ? `Refusée par ${refusedBy}` : "Refusée"} : {expense.motifRejet}</span></p>}
      {expense.statut === "ANNULEE" && <p className="notice"><span>Annulée : {expense.motifAnnulation}</span></p>}
      {expense.receptionConforme === false && expense.statut === "VALIDEE" && <p className="notice warn"><span>La dernière livraison a été refusée : {expense.receptionCommentaire}</span></p>}
      {!actions.valider && !due && !stopped && waitingText(expense) && <p className="notice"><span>{blocked ? `${blocked}. ` : ""}{waitingText(expense)}</span></p>}
      {awaiting && remaining !== null && (remaining < 0 ? (
        <div className="notice warn">
          <span>{Number(expense.budget?.budget) > 0 ? `Cette dépense dépasse de ${formatMoney(-remaining)} l'argent prévu pour « ${expense.categorie.nom} ».` : `Rien n'est prévu au budget pour « ${expense.categorie.nom} ».`}</span>
          {hasAccess(user, "finance-settings", "edit") && <button type="button" className="link-button" onClick={() => setBudgetOpen(true)}>Changer le budget</button>}
        </div>
      ) : actions.valider && <p className="quiet-note">Après cette dépense, il restera {formatMoney(remaining)} pour « {expense.categorie.nom} ».</p>)}
      {actions.valider && !actions.validerPaie && expense.statut === "SOUMISE" && expense.niveauxRequis === 2 && <p className="quiet-note">Vu le montant, une deuxième personne devra aussi donner son accord.</p>}
      <ExpenseContent expense={expense} dated={!way.length} />
      {(expense.numeroBonCommande || cancelLink) && expense.statut !== "ANNULEE" && (
        <div className="sheet-links">
          {expense.numeroBonCommande && <button type="button" className="link-button" onClick={() => void printPurchaseOrder(expense)}>Imprimer le bon de commande</button>}
          {cancelLink && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void cancel()}>Annuler la {noun}</button>}
        </div>
      )}
    </>
  );
  return (
    <>
      <Modal title={expense.objet} onClose={onClose}>
        {actions.validerPaie ? (
          <ValidateForm expense={expense} own={own} busy={action.busy} error={action.error} onRefuse={() => void (own ? cancel() : refuse())} onLater={own ? undefined : payLater} onSaved={(next) => { update(next); toast(`Dépense validée. ${IN_BOOK}`); onClose(); }}>{sheet}</ValidateForm>
        ) : (
          <div className="entity-form expense-sheet">
            {sheet}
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
        )}
      </Modal>
      {budgetOpen && expense.exercice && <BudgetFixModal yearId={expense.exercice.id} categoryId={expense.categorieId} missing={Math.max(0, -(remaining ?? 0))} onClose={() => setBudgetOpen(false)} onSaved={loaded.reload} />}
    </>
  );
}

/** Ce qu'il faut savoir d'une dépense : pourquoi, pour qui, ses papiers et ce qui est déjà payé. */
function ExpenseContent({ expense, dated }: { expense: ExpenseDetail; /** Le chemin de la dépense ne se montre pas : le jour de la demande se lit ici. */ dated: boolean }) {
  // Une seule chose, déjà écrite dans le titre : la liste ne dirait rien de plus.
  const listed = expense.lignes.length > 1 || expense.lignes.some((line) => Number(line.quantite) !== 1 || line.designation.trim() !== expense.objet.trim());
  const direct = !expense.dateSoumission && expense.decaissements.length > 0;
  return (
    <>
      <Facts items={[["Pourquoi", expense.justification], [direct ? "Notée par" : "Demandée par", dated && expense.dateSoumission ? `${expense.initiateurNom}, le ${formatDate(expense.dateSoumission)}` : expense.initiateurNom], ["Catégorie", expense.categorie.nom], ["Reste à payer", Number(expense.totalPaye) > 0 && Number(expense.resteAPayer) > 0 ? formatMoney(expense.resteAPayer) : null]]} />
      {listed && (
        <ul className="unit-lines money">
          {expense.lignes.map((line) => <li key={line.id}><span><strong>{line.designation}</strong>{Number(line.quantite) !== 1 && <small>{Number(line.quantite).toLocaleString("fr-FR")} à {formatMoney(line.prixUnitaire)}</small>}</span><b>{formatMoney(lineTotal(line))}</b></li>)}
        </ul>
      )}
      {expense.pieces.length > 0 && (
        <div className="field">
          <span className="field-label">Papiers</span>
          <div className="papers">{expense.pieces.map((piece) => <a key={piece.id} href={piece.url} target="_blank" rel="noreferrer"><FileText size={18} aria-hidden="true" /> {PAPERS[piece.type] ?? piece.nom}</a>)}</div>
        </div>
      )}
      {expense.decaissements.length > 0 && (
        <div className="field">
          <span className="field-label">{expense.statut === "ANNULEE" ? "Payé avant l'annulation" : "Payé"}</span>
          <ul className="unit-lines money">{expense.decaissements.map((payment) => <li key={payment.id}><span><strong>{paymentModeLabel(payment.mode)}</strong><small>{[`le ${formatDate(payment.datePaiement)}`, `par ${payment.payeParNom}`, payment.reference].filter(Boolean).join(", ")}</small></span><b>{formatMoney(payment.montant)}</b></li>)}</ul>
        </div>
      )}
      <details className="sheet-more">
        <summary>Voir plus</summary>
        <Facts items={[["Numéro", expense.numero], ["Bon de commande", expense.numeroBonCommande], ["Bon de livraison", expense.numeroBonLivraison && `${expense.numeroBonLivraison}, le ${formatDate(expense.dateReception ?? undefined)}`], ["Facture", expense.numeroFacture && `${expense.numeroFacture}, le ${formatDate(expense.dateFacture ?? undefined)}`], ["Année de budget", expense.exercice?.libelle]]} />
        <ul className="note-list">{expense.historique.map((line) => <li key={line.id}><strong>{line.action}</strong>{line.commentaire && <p>{line.commentaire}</p>}<small>{line.utilisateurNom}, {dateTime(line.date)}</small></li>)}</ul>
      </details>
    </>
  );
}

/** Valider, c'est dire que l'argent est sorti : quel jour et comment. La demande se lit à côté, ou au-dessus sur un petit écran. */
function ValidateForm({ expense, own, busy, error, onRefuse, onLater, onSaved, children }: {
  expense: ExpenseDetail;
  /** Sa propre demande : elle l'annule au lieu de la refuser, et l'argent est sorti le jour où elle l'a notée. */
  own: boolean;
  busy: boolean;
  error: string;
  onRefuse: () => void;
  onLater?: () => void;
  onSaved: (expense: ExpenseDetail) => void;
  children: ReactNode;
}) {
  const [payment, setPayment] = useState(() => inCash(own && expense.dateSoumission ? localDay(expense.dateSoumission) : undefined));
  const [file, setFile] = useState<File | null>(null);
  const action = useAction();
  const waiting = busy || action.busy;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => onSaved(await apiFetch<ExpenseDetail>(`/depenses/${expense.id}/valider`, { method: "POST", body: paymentBody({}, payment, file), silent: true })));
  };
  return (
    <form className="entity-form expense-sheet decide" onSubmit={submit}>
      <div className="entity-form">{children}</div>
      <div className="entity-form boxed">
        <PaymentFields value={payment} onChange={setPayment} note={own ? "Le jour où vous l'avez notée. Changez-le si l'argent est sorti un autre jour." : "Elle sera écrite à ce jour dans le livre des comptes."} />
        <details className="sheet-more"><summary>Ajouter le reçu</summary><FileField label="Reçu ou facture" file={file} onChange={setFile} /></details>
        {onLater && <p className="quiet-note">Pas encore payée ? <button type="button" className="link-button" disabled={waiting} onClick={onLater}>Accepter sans payer</button></p>}
      </div>
      {(action.error || error) && <p className="form-error" role="alert">{action.error || error}</p>}
      <div className="form-actions">
        {/* Sur un petit écran, le jour et la façon de payer sont plus bas : on ne valide pas sans les avoir vus. */}
        <button type="button" className="link-button decide-day" onClick={(event) => event.currentTarget.form?.querySelector('input[type="date"]')?.scrollIntoView({ block: "center" })}>Payée le {formatDate(payment.date)}, {PAID_BY[payment.mode]}</button>
        <button type="button" className="secondary-button" disabled={waiting} onClick={onRefuse}>{own ? "Annuler la demande" : "Refuser"}</button>
        <button className="primary-button compact" disabled={waiting}>{action.busy ? "Enregistrement…" : <span>Valider {formatMoney(expense.montant)}<span className="decide-mode"> {PAID_BY[payment.mode]}</span></span>}</button>
      </div>
    </form>
  );
}

const DONE: Record<Delivery, string> = { livraison: "Livraison notée.", facture: "Facture ajoutée.", paiement: "Paiement noté." };

/** Noter la livraison, ajouter la facture, payer : une seule de ces choses à la fois. */
function StepForm({ expense, step, head, onRequest, onSaved }: { expense: ExpenseDetail; step: Delivery; head: ReactNode; onRequest?: () => void; onSaved: (expense: ExpenseDetail, message: string) => void }) {
  const paying = step === "paiement";
  const [form, setForm] = useState({ numero: "", date: today(), montant: String(Number(paying ? expense.resteAPayer : expense.montant)), conforme: "oui", commentaire: "" });
  const [payment, setPayment] = useState(inCash);
  const [file, setFile] = useState<File | null>(null);
  const action = useAction();
  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }) });
  const refused = step === "livraison" && form.conforme === "non";
  const body = () => {
    if (paying) return paymentBody({ montant: form.montant }, payment, file);
    const fields: Record<string, string> = step === "livraison"
      ? { numeroBonLivraison: form.numero, dateReception: form.date, conforme: String(!refused), commentaire: form.commentaire }
      : { numeroFacture: form.numero, dateFacture: form.date, montantFacture: form.montant };
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    if (file) data.append("fichier", file);
    return data;
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const next = await apiFetch<ExpenseDetail>(`/depenses/${expense.id}/${{ livraison: "reception", facture: "facture", paiement: "decaissements" }[step]}`, { method: "POST", body: body(), silent: true });
      onSaved(next, refused ? "Livraison refusée, c'est noté." : paying && next.statut === "PAYEE" ? `Dépense payée. ${IN_BOOK}` : DONE[step]);
    });
  };
  const label = refused ? "Refuser la livraison" : paying ? (Number(form.montant) > 0 ? `Payer ${formatMoney(form.montant)} ${PAID_BY[payment.mode]}` : "Payer") : ACTION_LABELS[step];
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
      {paying && (
        <>
          <PaymentFields value={payment} onChange={setPayment}>
            <label>Montant payé (F)<MoneyInput required min={1} max={Number(expense.resteAPayer)} tooMuch={`Il reste seulement ${formatMoney(expense.resteAPayer)} à payer.`} value={form.montant} onChange={(montant) => setForm({ ...form, montant })} /></label>
          </PaymentFields>
          <FileField label="Reçu ou facture (si vous l'avez)" file={file} onChange={setFile} />
        </>
      )}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {onRequest && <button type="button" className="secondary-button" onClick={onRequest}>Voir la demande</button>}
        <button className={refused ? "danger-solid-button" : "primary-button compact"} disabled={action.busy}>{action.busy ? "Enregistrement…" : label}</button>
      </div>
    </form>
  );
}
