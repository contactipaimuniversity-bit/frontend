"use client";

import { FormEvent, useState } from "react";
import { FileText } from "lucide-react";
import { BudgetFixModal } from "@/components/budget-windows";
import { ExpenseEntry } from "@/components/expense-entry";
import { ExpenseRequest } from "@/components/expense-request";
import { askReason, toast } from "@/components/feedback";
import { FileField } from "@/components/file-field";
import { PaymentFields, inCash, paymentBody } from "@/components/payment-fields";
import { Marks } from "@/components/student-rows";
import { Facts, LoadingBlock, Modal, dateTime, send, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { printPurchaseOrder } from "@/lib/expense-docs";
import { AWAITING_APPROVAL, expenseMark, expenseSteps, keepsFinances, lineTotal, waitingText } from "@/lib/expenses";
import { localDay } from "@/lib/periods";
import { ExpenseDetail, PAID_BY, User, formatDate, formatMoney, paymentModeLabel } from "@/lib/types";

// Une dépense, dans une seule fenêtre du début à la fin : où elle en est, ce
// qu'il y a à faire et le bouton pour le faire. « Valider » demande aussitôt
// quel jour et comment elle est payée : valider, c'est payer.

const PAPERS: Record<string, string> = {
  LETTRE_DEMANDE: "Lettre de demande",
  DEVIS: "Devis",
  BON_LIVRAISON: "Bon de livraison",
  FACTURE: "Facture",
  PREUVE_PAIEMENT: "Preuve de paiement",
  AUTRE: "Autre papier",
};

/** Demander une dépense, ou en ajouter une déjà payée. */
export const NEW_EXPENSE = "demande";
export const ADD_EXPENSE = "ajout";
/** Le premier geste de chacun : qui tient les finances note ce qui est payé, les autres demandent. */
export const startOf = (user: User | null) => (keepsFinances(user) ? ADD_EXPENSE : hasAccess(user, "expenses", "edit") ? NEW_EXPENSE : null);

/** Ce qu'ouvre chaque écran de dépenses : une nouvelle, ou une dépense existante. */
export function ExpenseHost({ user, openId, onOpen, onChanged }: {
  user: User | null;
  /** NEW_EXPENSE pour demander, ADD_EXPENSE pour noter une dépense payée, sinon la dépense à ouvrir. */
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** La dépense telle qu'elle est maintenant : la liste derrière se met à jour aussitôt. */
  onChanged: (expense?: ExpenseDetail, added?: boolean) => void;
}) {
  if (!openId) return null;
  if (openId === NEW_EXPENSE) return <ExpenseRequest user={user} onClose={() => onOpen(null)} onSaved={(expense) => onChanged(expense)} />;
  if (openId === ADD_EXPENSE) return <ExpenseEntry user={user} onClose={() => onOpen(null)} onRequest={hasAccess(user, "expenses", "edit") ? () => onOpen(NEW_EXPENSE) : undefined} onSaved={(expense) => onChanged(expense, true)} />;
  return <ExpenseWindow key={openId} user={user} id={openId} onClose={() => onOpen(null)} onChanged={(expense) => onChanged(expense)} />;
}

function ExpenseWindow({ user, id, onClose, onChanged }: { user: User | null; id: string; onClose: () => void; onChanged: (expense?: ExpenseDetail) => void }) {
  const loaded = useLoad<ExpenseDetail>(`/depenses/${id}`);
  const [over, setOver] = useState<"paiement" | "budget" | null>(null);
  const action = useAction();
  const expense = loaded.data;
  if (!expense)
    return <Modal title="Dépense" onClose={onClose}>{loaded.error ? <p className="form-error">{loaded.error}</p> : <LoadingBlock lines={6} />}</Modal>;
  // Une demande pas encore envoyée se termine dans son formulaire.
  if (expense.statut === "BROUILLON" && expense.actions.modifier) return <ExpenseRequest user={user} expense={expense} onClose={onClose} onSaved={onChanged} />;

  const { actions } = expense;
  const own = expense.initiateurId === user?.id;
  const update = (next: ExpenseDetail) => { loaded.setData(next); onChanged(next); };
  const post = (path: string, body: unknown, done: (next: ExpenseDetail) => void) => void action.run(async () => {
    try {
      const next = await send<ExpenseDetail>(`/depenses/${id}/${path}`, "POST", body, true);
      update(next);
      done(next);
    } catch (failure) {
      // Quelqu'un d'autre vient peut-être de la traiter : la fenêtre montre où elle en est.
      loaded.reload();
      throw failure;
    }
  });
  // Le premier de deux accords ne paie rien : la deuxième personne validera et paiera.
  const agree = () => post("valider", {}, (next) => { toast(`Votre accord est noté. ${waitingText(next) ?? ""}`); onClose(); });
  const refuse = async () => {
    const motif = await askReason({ title: "Refuser cette demande ?", message: `${expense.initiateurNom} verra votre réponse et pourra corriger la demande.`, confirmLabel: "Refuser", danger: true, reason: { label: "Pourquoi ?", minLength: 10, placeholder: "Ex. Le prix est trop élevé, demandez un autre devis." } });
    if (motif) post("rejeter", { motif }, () => { toast("Demande refusée."); onClose(); });
  };
  const paid = expense.decaissements.length > 0;
  const noun = paid ? "dépense" : "demande";
  const cancel = async () => {
    const motif = await askReason({
      title: `Annuler cette ${noun} ?`,
      message: `${paid ? "Elle disparaîtra du livre des comptes, comme si rien n'avait été payé. " : ""}Elle restera dans la liste, marquée « Annulée ».`,
      confirmLabel: `Annuler la ${noun}`,
      danger: true,
      reason: { label: "Pourquoi ?", minLength: 10, placeholder: paid ? "Ex. Elle a été notée deux fois." : undefined },
    });
    if (motif) post("annuler", { motif }, () => { toast(paid ? "Dépense annulée : elle n'est plus dans le livre des comptes." : "Demande annulée."); onClose(); });
  };

  const stopped = ["REJETEE", "ANNULEE"].includes(expense.statut);
  const awaiting = AWAITING_APPROVAL.includes(expense.statut);
  const remaining = expense.budget ? Number(expense.budget.disponibleAvant) - Number(expense.montant) : null;
  const refusedBy = expense.historique.filter((line) => line.statut === "REJETEE").at(-1)?.utilisateurNom;
  const way = stopped ? [] : expenseSteps(expense);
  // Sa propre demande s'annule ; celle d'un autre se refuse. Deux façons de dire non se confondraient.
  const refuses = actions.valider && !own && !paid;
  return (
    <>
      <Modal title={expense.objet} onClose={onClose}>
        <div className="entity-form expense-sheet">
          <div className="expense-head">
            <p className="big-money"><strong>{formatMoney(expense.montantFacture ?? expense.montant)}</strong> {expense.fournisseur ? `à ${expense.fournisseur.nom}` : ""}</p>
            <Marks marks={[expenseMark(expense)]} />
          </div>
          {way.length > 0 && (
            <ol className="way" aria-label="Où en est la dépense">
              {way.map((item) => <li key={item.label} className={item.state} aria-current={item.state === "now" ? "step" : undefined}><span>{item.label}</span>{item.detail && <small>{item.detail}</small>}</li>)}
            </ol>
          )}
          {expense.statut === "REJETEE" && <p className="notice warn"><span>{refusedBy ? `Refusée par ${refusedBy}` : "Refusée"} : {expense.motifRejet}</span></p>}
          {expense.statut === "ANNULEE" && <p className="notice"><span>Annulée : {expense.motifAnnulation}</span></p>}
          {awaiting && !actions.valider && <p className="notice"><span>{actions.blocageValidation ? `${actions.blocageValidation}. ` : ""}{waitingText(expense)}</span></p>}
          {awaiting && remaining !== null && (remaining < 0 ? (
            <div className="notice warn">
              <span>{Number(expense.budget?.budget) > 0 ? `Cette dépense dépasse de ${formatMoney(-remaining)} l'argent prévu pour « ${expense.categorie.nom} ».` : `Rien n'est prévu au budget pour « ${expense.categorie.nom} ».`}</span>
              {hasAccess(user, "finance-settings", "edit") && <button type="button" className="link-button" onClick={() => setOver("budget")}>Changer le budget</button>}
            </div>
          ) : actions.valider && <p className="quiet-note">Après cette dépense, il restera {formatMoney(remaining)} pour « {expense.categorie.nom} ».</p>)}
          {actions.valider && !actions.validerPaie && <p className="quiet-note">Une deuxième personne devra aussi donner son accord : c&apos;est elle qui dira comment la dépense est payée.</p>}
          <ExpenseContent expense={expense} dated={!way.length} />
          {((expense.numeroBonCommande && expense.statut !== "ANNULEE") || (actions.annuler && !actions.valider)) && (
            <div className="sheet-links">
              {expense.numeroBonCommande && expense.statut !== "ANNULEE" && <button type="button" className="link-button" onClick={() => void printPurchaseOrder(expense)}>Imprimer le bon de commande</button>}
              {actions.annuler && !actions.valider && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void cancel()}>Annuler la {noun}</button>}
            </div>
          )}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <div className="form-actions">
            {actions.valider ? (
              <>
                {(refuses || actions.annuler) && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void (refuses ? refuse() : cancel())}>{refuses ? "Refuser" : `Annuler la ${noun}`}</button>}
                <button type="button" className="primary-button compact" disabled={action.busy} onClick={actions.validerPaie ? () => setOver("paiement") : agree}>{actions.validerPaie ? "Valider" : "Donner mon accord"}</button>
              </>
            ) : (
              <>
                <button type="button" className={actions.reprendre ? "secondary-button" : "primary-button compact"} onClick={onClose}>Fermer</button>
                {actions.reprendre && <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => post("reprendre", undefined, () => undefined)}>Corriger la demande</button>}
              </>
            )}
          </div>
        </div>
      </Modal>
      {over === "paiement" && <PaymentWindow expense={expense} own={own} onClose={() => setOver(null)} onFailed={loaded.reload} onSaved={(next) => { onChanged(next); toast("Dépense validée : elle est écrite dans le livre des comptes."); onClose(); }} />}
      {over === "budget" && expense.exercice && <BudgetFixModal yearId={expense.exercice.id} categoryId={expense.categorieId} missing={Math.max(0, -(remaining ?? 0))} onClose={() => setOver(null)} onSaved={loaded.reload} />}
    </>
  );
}

/** Valider, c'est payer : quel jour et comment l'argent est sorti. S'ouvre par-dessus la dépense, à chaque fois. */
function PaymentWindow({ expense, own, onClose, onFailed, onSaved }: {
  expense: ExpenseDetail;
  /** Sa propre demande : l'argent est sorti le jour où elle l'a notée. */
  own: boolean;
  onClose: () => void;
  onFailed: () => void;
  onSaved: (expense: ExpenseDetail) => void;
}) {
  const [payment, setPayment] = useState(() => inCash(own && expense.dateSoumission ? localDay(expense.dateSoumission) : undefined));
  const [file, setFile] = useState<File | null>(null);
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      try {
        onSaved(await apiFetch<ExpenseDetail>(`/depenses/${expense.id}/valider`, { method: "POST", body: paymentBody({}, payment, file), silent: true }));
      } catch (failure) {
        onFailed();
        throw failure;
      }
    });
  };
  return (
    <Modal title="Valider et payer" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="big-money"><strong>{formatMoney(expense.resteAPayer)}</strong> pour « {expense.objet} »</p>
        <PaymentFields value={payment} onChange={setPayment} note={own ? "Le jour où vous l'avez notée. Changez-le si l'argent est sorti un autre jour." : "Elle sera écrite à ce jour dans le livre des comptes."} />
        <FileField label="Reçu ou facture (si vous l'avez)" file={file} onChange={setFile} />
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" disabled={action.busy} onClick={onClose}>Retour</button>
          <button className="primary-button compact" disabled={action.busy}>{action.busy ? "Enregistrement…" : `Valider ${formatMoney(expense.resteAPayer)} ${PAID_BY[payment.mode]}`}</button>
        </div>
      </form>
    </Modal>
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
