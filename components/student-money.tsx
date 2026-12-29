"use client";

import { useEffect, useState } from "react";
import { Check, Plus, SlidersHorizontal } from "lucide-react";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { CollectModal } from "@/components/collect-modal";
import { DueNow, wholeLate } from "@/components/due-now";
import { askAgain, makeFree } from "@/components/free-fee";
import { PaymentReceipt, cancellablePaymentTypes, paidFor, paymentLabels } from "@/components/receipt";
import { RefundReceipt } from "@/components/refund-receipt";
import { SurplusPanel, surplusOf } from "@/components/surplus-panel";
import { MissingPrice } from "@/components/tuition-page";
import { ArrangementWindow } from "@/components/tuition-plan";
import { LoadingBlock, Modal, messageOf, personName, send, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { isOffline } from "@/lib/connectivity";
import { Due, duesOfApplication, duesOfPlan, duesWithoutPlan } from "@/lib/dues";
import { PaymentRow, paymentRows } from "@/lib/payments";
import { SheetApplication, SheetEnrollment, left } from "@/lib/students";
import { ApplicationFinance, PaymentTransaction, Person, TuitionPlan, User, formatDate, formatMoney, fullName, paymentModeLabel, tuitionExceptionLabel } from "@/lib/types";

// L'argent d'une personne : ce qu'il reste à payer, ce qui a été payé, et les
// arrangements, rangés à part pour ceux qui en ont le droit.

/** Annule un paiement saisi par erreur : rien ne s'efface, une ligne contraire est ajoutée. */
async function cancelPayment(payment: PaymentTransaction) {
  const motif = await askReason({
    title: `Annuler ce paiement de ${formatMoney(payment.montant)} ?`,
    message: `${fullName(payment.personne)}, ${paidFor(payment)}. La somme redevient à payer. Si l'argent a vraiment été reçu, rendez-le.`,
    confirmLabel: "Annuler ce paiement",
    danger: true,
    reason: { label: "Pourquoi l'annuler ?", minLength: 5, placeholder: "Par exemple : saisi pour le mauvais étudiant" },
  });
  if (!motif) return false;
  try {
    await send(`/paiements/${payment.id}/annulation`, "POST", { motif }, true);
    toast("Paiement annulé. Enregistrez le bon paiement s'il le faut.");
    return true;
  } catch (failure) {
    toast(messageOf(failure, "L'annulation n'a pas marché."), "error");
    return false;
  }
}

/** Une ligne d'argent reçu ou rendu : la date, pour quoi, combien, et ce qu'on peut en faire. */
export function PaymentLine({ row, showPerson, hideDate, onReceipt, onOpen }: { row: PaymentRow; showPerson?: boolean; hideDate?: boolean; onReceipt: () => void; onOpen?: () => void }) {
  const { payment, moved, cancels, cancelledOn } = row;
  const reversal = payment.typePaiement === "ANNULATION";
  const refund = payment.typePaiement === "REMBOURSEMENT";
  const move = payment.typePaiement === "REPORT";
  const amount = move ? Math.abs(Number(payment.montant)) : Number(payment.montant);
  const title = reversal ? "Paiement annulé" : refund ? "Argent rendu" : move ? paymentLabels.REPORT : paidFor(payment);
  const who = showPerson ? personName(payment.personne) : title;
  const about = moved ? `${moved.from} → ${moved.to}` : cancels ? `reçu le ${formatDate(cancels.datePaiement)}` : null;
  const by = payment.saisiParNom ? `${reversal ? "annulé" : refund ? "rendu" : move ? "fait" : "reçu"} par ${payment.saisiParNom}` : null;
  const details = [showPerson ? title : null, about, hideDate ? null : formatDate(payment.datePaiement), move || reversal ? null : paymentModeLabel(payment.modePaiement), by].filter(Boolean).join(" · ");
  return (
    <li className={row.nothing ? "pay-line cancelled" : "pay-line"}>
      {onOpen ? <button type="button" className="pay-who" onClick={onOpen}><strong>{who}</strong><small>{details}</small></button> : <span className="pay-who"><strong>{who}</strong><small>{details}</small></span>}
      {payment.annule && <em className="mark off">Annulé{cancelledOn ? ` le ${formatDate(cancelledOn)}` : ""}</em>}
      {payment._offline && <em className="mark wait">Pas encore envoyé</em>}
      {payment.statutRemise === "NON_RECU" && <em className="mark bad">Argent non remis</em>}
      <b>{formatMoney(amount)}</b>
      {!reversal && !move && !payment.annule && <button type="button" className="secondary-button" onClick={onReceipt}>Actions</button>}
    </li>
  );
}

/** Le reçu, à imprimer de nouveau. Une erreur de saisie s'annule aussi ici : on a le paiement sous les yeux. */
export function ReceiptWindow({ payment, canCancel, onClose, onChanged }: { payment: PaymentTransaction; canCancel: boolean; onClose: () => void; onChanged: () => void }) {
  if (payment.typePaiement === "REMBOURSEMENT") return <RefundReceipt refund={payment} onClose={onClose} />;
  const cancellable = canCancel && !payment.annule && !payment._offline && cancellablePaymentTypes.includes(payment.typePaiement);
  const cancel = () => void cancelPayment(payment).then((ok) => { if (ok) { onClose(); onChanged(); } });
  return <PaymentReceipt payment={payment} onCancel={cancellable ? cancel : undefined} onClose={onClose} />;
}

type Fee = ApplicationFinance["obligations"][number];
type Overpaid = { key: string; obligations: Fee[] };
type FileMoney = { dues: Due[]; /** Les frais des demandes de bourse, payés, à payer ou gratuits. */ fees: Array<{ applicationId: string; fee: Fee }>; overpaid: Overpaid[]; finance: ApplicationFinance | null };

export function MoneyTab({ person, enrollment, applications, user, signal, onChanged }: { person: Person; enrollment?: SheetEnrollment; applications: SheetApplication[]; user: User | null; signal: number; onChanged: () => void }) {
  const base = enrollment ? `/frais-scolarite/inscriptions/${enrollment.inscriptionId}` : null;
  const plan = useLoad<TuitionPlan>(base, signal);
  const payments = useLoad<PaymentTransaction[]>(`/paiements?personneId=${person.id}`, signal);
  const [other, setOther] = useState<FileMoney>({ dues: [], fees: [], overpaid: [], finance: null });
  const [version, setVersion] = useState(0);
  const [collecting, setCollecting] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PaymentTransaction | null>(null);
  const [open, setOpen] = useState<"mois" | "arrangements" | "frais" | "prix" | null>(null);
  const action = useAction();
  const canCollect = hasAccess(user, "payments", "edit");
  const canAdjust = hasAccess(user, "tuition-adjustments", "edit");
  const canCancel = hasAccess(user, "payment-cancellation", "edit");
  const canPrice = hasAccess(user, "tuition-settings", "edit");
  // Les frais de dépôt des demandes, et les sommes payées en trop sur chaque dossier.
  const files = [...applications.map((item) => `demandes-bourse/${item.id}`), ...(enrollment ? [`inscriptions/${enrollment.inscriptionId}`] : [])].join(",");
  useEffect(() => {
    if (!files) return;
    let active = true;
    void Promise.all(files.split(",").map((file) => apiFetch<ApplicationFinance>(`/${file}/finance`).then((finance) => ({ file, finance })).catch(() => null))).then((list) => {
      if (!active) return;
      const found = list.filter((item) => item !== null);
      const requests = found.flatMap(({ file, finance }) => {
        const application = applications.find((item) => file === `demandes-bourse/${item.id}`);
        return application && application.statut !== "REFUSEE" ? [{ application, finance }] : [];
      });
      setOther({
        finance: found.find(({ file }) => file.startsWith("inscriptions"))?.finance ?? null,
        dues: requests.flatMap(({ application, finance }) => duesOfApplication(application, finance)),
        fees: requests.flatMap(({ application, finance }) => finance.obligations.map((fee) => ({ applicationId: application.id, fee }))),
        overpaid: found.filter(({ finance }) => finance.obligations.some((item) => surplusOf(item) > 0)).map(({ file, finance }) => ({ key: file, obligations: finance.obligations })),
      });
    });
    return () => { active = false; };
    // Les demandes changent avec « files ».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, signal, version]);

  const gone = enrollment ? left(enrollment) : false;
  // Sans connexion, la copie du détail peut être ancienne : on s'appuie sur la liste, qui compte les paiements en attente.
  const local = isOffline() || Boolean(plan.error && !plan.data);
  const own = !enrollment || gone ? [] : local ? duesWithoutPlan(enrollment, other.finance) : plan.data ? duesOfPlan(plan.data, enrollment.filiere) : [];
  const dues = [...own, ...other.dues];
  const free = other.fees.filter(({ fee }) => fee.exception && Number(fee.resteAPayer) <= 0);
  const owedNow = enrollment?.argent && !gone ? enrollment.argent.aujourdhui : 0;
  const total = dues.reduce((sum, due) => sum + due.reste, 0);
  const list = [...(payments.data ?? [])].sort((first, second) => second.datePaiement.localeCompare(first.datePaiement));
  const loading = Boolean(base) && !plan.data && !plan.error;
  const unpriced = Boolean(enrollment && !gone && plan.data && !plan.data.mensualites.length);
  const lastTuition = list.find((item) => ["MENSUALITE", "ECHEANCE_BOURSE"].includes(item.typePaiement) && !item.annule);
  const changed = () => { plan.reload(); payments.reload(); setVersion((current) => current + 1); onChanged(); };
  const offer = async (due: Due) => { if (await makeFree(person, due.dossierId, { feeId: due.key, left: due.reste, paid: Number(other.fees.find(({ fee }) => fee.id === due.key)?.fee.montantPaye ?? 0) })) changed(); };
  const addFee = (id: string) => void action.run(async () => { await send(`${base}/annexes`, "POST", { fraisAnnexeId: id }, true); setOpen(null); toast("Frais ajouté : il est maintenant à payer."); changed(); });
  const removeFee = async (fee: { id: string; libelle: string }) => {
    if (await askConfirm({ title: `Enlever « ${fee.libelle} » ?`, message: "Ce frais ne sera plus à payer.", confirmLabel: "Enlever", danger: true }))
      void action.run(async () => { await send(`${base}/lignes/${fee.id}`, "DELETE", undefined, true); toast("Frais enlevé."); changed(); });
  };
  return (
    <>
      {plan.error && !isOffline() && <p className="notice warn">{plan.error}</p>}
      <section className="sheet-part">
        <h2>À payer</h2>
        {loading ? <LoadingBlock lines={3} /> : dues.length ? (
          <>
            <p className="big-money">{owedNow > 0 ? <><strong className="tone-bad">{formatMoney(owedNow)}</strong> à payer aujourd&apos;hui{total > owedNow ? `, ${formatMoney(total)} en tout` : ""}</> : <><strong>{formatMoney(total)}</strong> à payer en tout, rien en retard</>}</p>
            <ul className="due-lines">
              {dues.map((due) => (
                <li key={due.key}>
                  <span><strong>{due.label}</strong>{due.detail && <small className={due.retard ? "tone-bad" : undefined}>{due.detail}</small>}</span>
                  <b className={wholeLate(due) ? "tone-bad" : undefined}>{formatMoney(due.reste)}<DueNow due={due} /></b>
                  {canAdjust && due.dossierType === "demande-bourse" && <button type="button" className="link-button" onClick={() => void offer(due)}>Rendre gratuit</button>}
                  {canCollect && <button type="button" className="secondary-button" onClick={() => setCollecting(due.key)}>Encaisser</button>}
                </li>
              ))}
            </ul>
          </>
        ) : unpriced ? null : <p className="todo-done"><Check size={20} aria-hidden="true" /> {gone ? "Rien à payer : cette personne a quitté l'école." : free.length ? "Rien à payer." : "Tout est payé."}</p>}
        {free.length > 0 && (
          <ul className="due-lines">
            {free.map(({ applicationId, fee }) => <FreeLine key={fee.id} fee={fee} onUndo={canAdjust ? () => void askAgain(person, applicationId, fee).then((done) => { if (done) changed(); }) : undefined} />)}
          </ul>
        )}
        {!loading && unpriced && (
          <div className="notice warn">
            <span>La scolarité n&apos;est pas encore comptée : son prix n&apos;est pas écrit pour {enrollment!.filiere}, {enrollment!.niveau}.{canPrice ? "" : " La direction doit l'écrire."}</span>
            {canPrice && <button type="button" className="primary-button compact" onClick={() => setOpen("prix")}>Écrire le prix</button>}
          </div>
        )}
        {(plan.data?.tropPercu ?? 0) > 0 && (
          <div className="notice warn">
            <span><strong>{formatMoney(plan.data!.tropPercu)} payés en trop</strong> sur la scolarité.{lastTuition && canCancel ? " Pour rendre cet argent : annulez le dernier paiement, puis encaissez le bon montant." : ""}</span>
            {lastTuition && canCancel && <button type="button" className="secondary-button" onClick={() => setReceipt(lastTuition)}>Ouvrir le dernier paiement</button>}
          </div>
        )}
        {canCollect && other.overpaid.map((item) => <SurplusPanel key={item.key} obligations={item.obligations} onChanged={changed} />)}
        <div className="sheet-links">
          {plan.data && plan.data.mensualites.length > 0 && <button type="button" className="link-button" aria-expanded={open === "mois"} onClick={() => setOpen(open === "mois" ? null : "mois")}>{open === "mois" ? "Cacher le détail des mois" : "Voir le détail des mois"}</button>}
          {plan.data && !gone && plan.data.annexesDisponibles.length + plan.data.annexes.length > 0 && (canCollect || canAdjust) && <button type="button" className="link-button" onClick={() => setOpen("frais")}><Plus size={17} aria-hidden="true" /> Ajouter un frais</button>}
          {plan.data && !gone && canAdjust && <button type="button" className="link-button" onClick={() => setOpen("arrangements")}><SlidersHorizontal size={17} aria-hidden="true" /> Faire un arrangement</button>}
        </div>
        {open === "mois" && plan.data && <MonthsTable plan={plan.data} />}
      </section>
      <section className="sheet-part">
        <h2>Déjà payé</h2>
        {payments.error && !payments.data ? <p className="form-error">{payments.error}</p> : !payments.data ? <LoadingBlock lines={3} /> : list.length ? (
          <ul className="pay-lines">{paymentRows(list).map((row) => <PaymentLine key={row.payment.id} row={row} onReceipt={() => setReceipt(row.payment)} />)}</ul>
        ) : <p className="quiet-note">Aucun paiement pour l&apos;instant.</p>}
      </section>

      {collecting && <CollectModal user={user} personId={person.id} dueKey={collecting} onClose={() => setCollecting(null)} onSaved={changed} />}
      {receipt && <ReceiptWindow payment={receipt} canCancel={canCancel} onClose={() => setReceipt(null)} onChanged={changed} />}
      {open === "frais" && plan.data && (
        <Modal title="Ajouter un frais" onClose={() => setOpen(null)}>
          <p className="quiet-note">Choisissez ce que {person.prenom} doit payer en plus.</p>
          <ul className="reason-list">
            {plan.data.annexesDisponibles.map((item) => <li key={item.id}><span><strong>{item.nom}</strong><small>{formatMoney(item.montant)}</small></span><button type="button" className="secondary-button" disabled={action.busy} onClick={() => addFee(item.id)}>Ajouter</button></li>)}
            {plan.data.annexes.map((item) => <li key={item.id}><span><strong>{item.libelle}</strong><small>{formatMoney(item.montant)}, déjà ajouté</small></span>{item.paye <= 0 && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void removeFee(item)}>Enlever</button>}</li>)}
          </ul>
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
        </Modal>
      )}
      {open === "prix" && enrollment && <MissingPrice enrollment={enrollment} onClose={() => setOpen(null)} onSaved={changed} />}
      {open === "arrangements" && plan.data && <ArrangementWindow name={person.prenom} plan={plan.data} onClose={() => setOpen(null)} onChanged={changed} />}
    </>
  );
}

/** Un frais qu'on ne fait pas payer à cette personne : pourquoi, et qui l'a accordé. */
function FreeLine({ fee, onUndo }: { fee: Fee; onUndo?: () => void }) {
  const { id, motif, parNom, le } = fee.exception!;
  const paid = Number(fee.montantPaye);
  return (
    <li>
      <span><strong>{fee.nom}</strong><small>{paid > 0 ? `${formatMoney(paid)} payés, le reste est offert. ` : ""}{motif}{parNom ? `. Accordé par ${parNom} le ${formatDate(le)}.` : ""}</small></span>
      <b className="tone-ok">Gratuit</b>
      {/* Pas encore envoyé au serveur : on ne peut pas encore revenir en arrière. */}
      {onUndo && id && <button type="button" className="link-button" onClick={onUndo}>Remettre à payer</button>}
    </li>
  );
}

/** Tous les mois de l'année, payés ou non. */
function MonthsTable({ plan }: { plan: TuitionPlan }) {
  const now = new Date();
  const lines = [...plan.fraisInscription, ...plan.mensualites, ...plan.annexes];
  return (
    <div className="table-wrap"><table className="plain-table">
      <thead><tr><th>Pour</th><th>Avant le</th><th>Prix</th><th>Payé</th><th>Situation</th></tr></thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.id}>
            <td className="strong-cell">{line.libelle}{line.exception && <small className="cell-detail">{tuitionExceptionLabel(line.exception)} : {line.exception.motif}</small>}</td>
            <td>{line.dateLimite ? formatDate(line.dateLimite) : "—"}</td>
            <td>{formatMoney(line.montant)}</td>
            <td>{formatMoney(line.paye)}</td>
            <td>{line.reste <= 0 ? <em className="mark ok">Payé</em> : line.dateLimite && new Date(line.dateLimite) < now ? <em className="mark bad">En retard</em> : <em className="mark off">{line.paye > 0 ? "Payé en partie" : "À payer"}</em>}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}
