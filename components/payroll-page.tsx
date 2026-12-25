"use client";

import { FormEvent, useState } from "react";
import { BadgeCheck, BookOpen, FileText, HandCoins, Undo2 } from "lucide-react";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { PayRules, Rubrics } from "@/components/payroll-settings";
import { PeriodPicker } from "@/components/period-picker";
import { ContractFor } from "@/components/staff-windows";
import { ListItem, ListRows } from "@/components/student-rows";
import { ActionMenu, Facts, FormActions, LoadingBlock, Modal, PageActions, PillChoice, personName, send, today, useAction, useAutoOpen, useLoad, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { PayMonth, Payroll, RubricRow, Slip, appliesTo, monthName, ofMonth, printSlips } from "@/lib/payroll";
import { monthLabel, tablePdf } from "@/lib/pdf-docs";
import { localDay, periodOf, stepPeriod } from "@/lib/periods";
import { printTask } from "@/lib/print-progress";
import { navigateTo, pathForEmployee } from "@/lib/routes";
import { RHYTHMS, dayWords, daysText, jobOf } from "@/lib/staff";
import { PAYMENT_MODE_LABELS, User, formatMoney, fullName, paymentModeLabel } from "@/lib/types";
import { de } from "@/lib/words";

// La paie, un mois à la fois : on la prépare, une autre personne la valide,
// puis on note le versement. L'écran s'ouvre sur le mois qui attend quelque chose.

type Section = "periodes" | "rubriques" | "reglages";

export function PayrollPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const [section] = useSection<Section>(["periodes", "rubriques", "reglages"]);
  return (
    <div className="content-scroll">
      {section === "periodes" && <MonthPay user={user} signal={refreshSignal} onChanged={onChanged} />}
      {section === "rubriques" && <Rubrics user={user} signal={refreshSignal} />}
      {section === "reglages" && <PayRules user={user} signal={refreshSignal} />}
    </div>
  );
}

const monthDay = (row: { annee: number; mois: number }) => `${row.annee}-${String(row.mois).padStart(2, "0")}-01`;
/** Le plus ancien mois pas encore versé ; sinon le suivant à préparer. */
function waitingMonth(rows: PayMonth[]) {
  const now = `${localDay().slice(0, 7)}-01`;
  const unpaid = rows.filter((row) => row.statut !== "PAYEE").map(monthDay).sort()[0];
  const last = rows.map(monthDay).sort().at(-1);
  if (unpaid || !last) return unpaid ?? now;
  const next = stepPeriod("mois", last, 1);
  return next < now ? next : now;
}
const people = (count: number) => `${count} ${count > 1 ? "personnes" : "personne"}`;
const STATE = { OUVERTE: { text: "En préparation", tone: "wait" }, VALIDEE: { text: "À verser", tone: "wait" }, PAYEE: { text: "Versée", tone: "ok" } } as const;

function MonthPay({ user, signal, onChanged }: { user: User | null; signal: number; onChanged: () => void }) {
  const canEdit = hasAccess(user, "payroll", "edit");
  const canApprove = hasAccess(user, "payroll-approval", "edit");
  const canHire = hasAccess(user, "hr", "edit");
  const list = useLoad<PayMonth[]>("/paie/periodes", signal);
  const [picked, setPicked] = useState<string | null>(null);
  // Venu du résumé du jour ou du journal : la paie de ce mois-là.
  const [asked, setAsked] = useState<string | null>(null);
  useAutoOpen("paie", (value) => { setPicked(null); setAsked(value); });
  const wanted = asked ? list.data?.find((item) => item.id === asked) : undefined;
  const day = picked ?? (wanted ? monthDay(wanted) : list.data ? waitingMonth(list.data) : null);
  const row = day ? list.data?.find((item) => monthDay(item) === day) : undefined;
  const detail = useLoad<Payroll>(row ? `/paie/periodes/${row.id}` : null, signal);
  const [slipId, setSlipId] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [contractOf, setContractOf] = useState<string | null>(null);
  const action = useAction();

  if (!list.data || !day) return list.error ? <p className="notice warn">{list.error}</p> : <LoadingBlock lines={7} />;
  const [annee, mois] = day.split("-").map(Number);
  const pay = row && detail.data?.id === row.id ? detail.data : null;
  const open = pay?.statut === "OUVERTE";
  const mine = Boolean(pay && pay.prepareParId === user?.id);
  const apply = (next: Payroll) => { setPicked(monthDay(next)); detail.setData(next); list.reload(); onChanged(); };
  const post = (path: string, body: unknown, done: string) =>
    action.run(async () => { if (!pay) return; apply(await send<Payroll>(`/paie/periodes/${pay.id}/${path}`, "POST", body, true)); toast(done); });
  const prepare = () =>
    action.run(async () => {
      const created = await send<Payroll>("/paie/periodes", "POST", { annee, mois }, true);
      setPicked(day);
      list.setData([{ id: created.id, annee, mois, statut: created.statut, prepareParNom: created.prepareParNom, _count: { bulletins: created.bulletins.length }, bulletins: created.bulletins }, ...(list.data ?? [])]);
      onChanged();
      toast(`La paie ${ofMonth(annee, mois)} est prête à vérifier.`);
    });
  const validate = async () => {
    if (pay && (await askConfirm({ title: `Valider la paie ${ofMonth(annee, mois)} ?`, message: `${formatMoney(pay.totaux.net)} pour ${people(pay.bulletins.length)}. Les montants ne changeront plus.`, confirmLabel: "Valider la paie" }))) void post("valider", undefined, "Paie validée. Il reste à verser l'argent.");
  };
  const reopen = async () => {
    const motif = await askReason({ title: "Corriger cette paie ?", message: "Elle redevient en préparation. Il faudra la valider de nouveau.", confirmLabel: "Corriger", danger: true, reason: { label: "Qu'y a-t-il à corriger ?", minLength: 10, placeholder: "Une absence oubliée…" } });
    if (motif) void post("rouvrir", { motif }, "La paie peut être corrigée.");
  };
  const ledger = () =>
    pay && void printTask("Préparation du livre de paie…", () =>
      tablePdf({
        title: "LIVRE DE PAIE",
        subtitle: monthLabel(annee, mois),
        columns: [{ label: "Matricule", width: 23 }, { label: "Nom et prénom", width: 47 }, { label: "Travail", width: 47 }, { label: "Base", width: 23, align: "right" }, { label: "Heures", width: 16, align: "right" }, { label: "Absences", width: 18, align: "right" }, { label: "Brut", width: 23, align: "right" }, { label: "Retenues", width: 22, align: "right" }, { label: "À payer", width: 23, align: "right" }, { label: "Part école", width: 24, align: "right" }],
        rows: [
          ...pay.bulletins.map((slip) => [slip.employe.matricule, personName(slip.employe), jobOf({ ...slip, service: null }), ...[slip.salaireBase, slip.heuresVacation, slip.joursAbsence, slip.brut, slip.totalRetenues, slip.net, slip.chargesPatronales].map((value) => Number(value).toLocaleString("fr-FR"))]),
          ["", "TOTAL", "", "", "", "", ...[pay.totaux.brut, pay.totaux.retenues, pay.totaux.net, pay.totaux.chargesPatronales].map((value) => value.toLocaleString("fr-FR"))],
        ],
        fileName: `livre-de-paie-${day.slice(0, 7)}.pdf`,
      })).catch(() => undefined);

  const period = periodOf("mois", day);
  const slip = pay?.bulletins.find((item) => item.id === slipId);
  const steps = pay && [
    { label: "Préparée", detail: `par ${pay.prepareParNom}`, state: "done" },
    { label: pay.statut === "OUVERTE" ? "À valider" : "Validée", detail: pay.valideParNom ? `par ${pay.valideParNom}` : "par une autre personne", state: open ? "now" : "done" },
    { label: pay.statut === "PAYEE" ? "Versée" : "À verser", detail: pay.datePaiement ? `le ${dayWords(pay.datePaiement)}` : "", state: pay.statut === "PAYEE" ? "done" : pay.statut === "VALIDEE" ? "now" : undefined },
  ];
  return (
    <>
      <PageActions>
        {pay && pay.bulletins.length > 0 && (
          <ActionMenu label="Autres actions" actions={[
            { label: "Imprimer les bulletins", hint: "Une page par personne", icon: FileText, onClick: () => void action.run(async () => { await printSlips(pay.bulletins, pay); }) },
            { label: "Imprimer le livre de paie", hint: "Tous les salaires du mois sur un tableau", icon: BookOpen, onClick: ledger },
            ...(pay.statut === "VALIDEE" && canApprove ? [{ label: "Corriger cette paie", hint: "Avant que l'argent soit versé", icon: Undo2, onClick: () => void reopen() }] : []),
          ]} />
        )}
        {pay && open && canApprove && !mine && pay.bulletins.length > 0 && <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => void validate()}><BadgeCheck size={18} aria-hidden="true" /> Valider la paie</button>}
        {pay?.statut === "VALIDEE" && canEdit && <button type="button" className="primary-button compact" onClick={() => setPaying(true)}><HandCoins size={18} aria-hidden="true" /> Noter le versement</button>}
      </PageActions>
      <PeriodPicker scale="mois" scales={["mois"]} day={day} onChange={(_, next) => { action.setError(""); setPicked(`${next.slice(0, 7)}-01`); }} />
      {action.error && !paying && !slip && <p className="form-error" role="alert">{action.error}</p>}
      {!row && (
        <section className="big-action pay-start">
          <p><strong>La paie {ofMonth(annee, mois)} n&apos;est pas encore préparée.</strong></p>
          {canEdit ? (
            <>
              <button type="button" className="primary-button" disabled={action.busy} onClick={() => void prepare()}>{action.busy ? "Calcul des salaires…" : `Préparer la paie ${ofMonth(annee, mois)}`}</button>
              <p className="quiet-note">Le système calcule tout seul les salaires, les heures de cours et les absences. Vous vérifiez, et rien n&apos;est versé avant l&apos;accord d&apos;une autre personne.</p>
            </>
          ) : <p className="quiet-note">C&apos;est à la personne qui s&apos;occupe de la paie de la préparer.</p>}
        </section>
      )}
      {row && !pay && (detail.error ? <p className="notice warn">{detail.error}</p> : <LoadingBlock lines={7} />)}
      {pay && steps && (
        <>
          <ol className="way" aria-label="Où en est cette paie">
            {steps.map((step) => <li key={step.label} className={step.state} aria-current={step.state === "now" ? "step" : undefined}><span>{step.label}</span>{step.detail && <small>{step.detail}</small>}</li>)}
          </ol>
          <p className="big-money"><strong>{formatMoney(pay.totaux.net)}</strong> {pay.statut === "PAYEE" ? "versés" : "à verser"} à {people(pay.bulletins.length)}</p>
          {open && pay.bulletins.length > 0 && (!canApprove || mine) && (
            <p className="notice"><span>{pay.validateurs.length ? `${mine ? "Vous avez préparé cette paie : c'est" : "C'est"} à ${new Intl.ListFormat("fr", { type: "disjunction" }).format(pay.validateurs.slice(0, 3))} de la valider.` : "Personne d'autre ne peut encore valider cette paie. Il faut donner le droit « Valider la paie » à une autre personne."}</span>{!pay.validateurs.length && user?.role === "admin" && <button type="button" className="secondary-button" onClick={() => navigateTo("/parametres/utilisateurs")}>Donner ce droit</button>}</p>
          )}
          {open && period.fin >= localDay() && <p className="quiet-note">Le mois n&apos;est pas fini : les heures de cours et les absences à venir s&apos;ajouteront toutes seules.</p>}
          {open && pay.aVerifier.length > 0 && (
            <section className="list-group">
              <h2>À régler <b>{pay.aVerifier.length}</b></h2>
              <ul className="todo-cards">
                {pay.aVerifier.map((point) => (
                  <li key={`${point.type}${point.employe.id}`} className="alert">
                    <i aria-hidden="true" />
                    <span><strong>{point.type === "SANS_CONTRAT" ? `${fullName(point.employe)} n'a pas de contrat ce mois-là` : `Les retenues dépassent le salaire ${de(fullName(point.employe))}`}</strong><small>{point.type === "SANS_CONTRAT" ? "Aucun salaire n'est donc calculé." : "Diminuez la retenue pour pouvoir valider."}</small></span>
                    {point.type === "SANS_CONTRAT"
                      ? canHire && <button type="button" className="secondary-button" onClick={() => setContractOf(point.employe.id)}>Faire son contrat</button>
                      : canEdit && <button type="button" className="secondary-button" onClick={() => setSlipId(point.bulletinId)}>Corriger</button>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {open && pay.echeances.length > 0 && (
            <section className="list-group">
              <h2>Heures de cours gardées pour plus tard</h2>
              <ListRows faces={false} items={pay.echeances.map((item): ListItem<Payroll["echeances"][number]> => ({ key: item.employe.id, name: personName(item.employe), detail: `${item.heures.toLocaleString("fr-FR")} h depuis le ${dayWords(item.depuis)}. Payé : ${(RHYTHMS[item.periodicitePaie] ?? "").toLowerCase()}`, marks: item.avancee ? [{ text: "Payé ce mois-ci", tone: "ok" }] : [], amount: formatMoney(item.montant), row: item }))}
                tail={(item) => canEdit ? <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void post("echeances", { employeId: item.employe.id, payer: !item.avancee }, item.avancee ? "Ces heures attendront." : "Ces heures sont ajoutées à cette paie.")}>{item.avancee ? "Attendre" : "Payer ce mois-ci"}</button> : null}
                empty={null} />
            </section>
          )}
          <section className="list-group">
            <h2>Salaires</h2>
            <ListRows onOpen={(item) => setSlipId(item.id)}
              items={pay.bulletins.map((item): ListItem<Slip> => ({ key: item.id, name: personName(item.employe), detail: pay.statut === "VALIDEE" ? [paymentModeLabel(item.employe.modePaiement), (item.employe as { coordonneesPaiement?: string | null }).coordonneesPaiement].filter(Boolean).join(", ") : [jobOf({ ...item, service: null }), Number(item.heuresVacation) > 0 ? `${Number(item.heuresVacation).toLocaleString("fr-FR")} h de cours` : "", Number(item.joursAbsence) > 0 ? `${daysText(Number(item.joursAbsence))} d'absence` : ""].filter(Boolean).join(", "), amount: formatMoney(item.net), row: item }))}
              empty={<p>Personne n&apos;est à payer ce mois-là : aucun contrat, aucune heure de cours.</p>} />
          </section>
          {pay.bulletins.length > 0 && (
            <details className="sheet-more">
              <summary>Voir ce que cette paie coûte à l&apos;école</summary>
              <Facts items={[["Salaires avant retenues", formatMoney(pay.totaux.brut)], ["Retenues sur les salaires", formatMoney(pay.totaux.retenues)], ["Cotisations payées par l'école", formatMoney(pay.totaux.chargesPatronales)], ["Coût total pour l'école", <strong key="total">{formatMoney(pay.totaux.coutTotal)}</strong>]]} />
            </details>
          )}
        </>
      )}
      {list.data.length > 1 && (
        <details className="sheet-more">
          <summary>Voir les autres mois</summary>
          <ListRows faces={false} step={12} onOpen={(item) => setPicked(monthDay(item))}
            items={list.data.filter((item) => item !== row).map((item): ListItem<PayMonth> => ({ key: item.id, name: monthLabel(item.annee, item.mois), detail: people(item._count.bulletins), marks: [STATE[item.statut]], amount: formatMoney(item.bulletins.reduce((sum, bulletin) => sum + Number(bulletin.net), 0)), row: item }))} empty={null} />
        </details>
      )}
      {pay && slip && <SlipWindow slip={slip} pay={pay} canEdit={Boolean(open && canEdit)} canOpenSheet={hasAccess(user, "hr")} onClose={() => setSlipId(null)} onSaved={apply} />}
      {pay && paying && <PaidWindow pay={pay} onClose={() => setPaying(false)} onSaved={apply} />}
      {contractOf && <ContractFor id={contractOf} onClose={() => setContractOf(null)} onSaved={() => { detail.reload(); onChanged(); }} />}
    </>
  );
}

// ---------- Le bulletin d'une personne ----------

const LINE_WORDS: Record<string, string> = { VACATION: "Heures de cours", ABSENCE: "Absences non excusées" };

function SlipWindow({ slip, pay, canEdit, canOpenSheet, onClose, onSaved }: { slip: Slip; pay: Payroll; canEdit: boolean; canOpenSheet: boolean; onClose: () => void; onSaved: (pay: Payroll) => void }) {
  const rubrics = useLoad<RubricRow[]>(canEdit ? "/paie/rubriques" : null);
  // Trop de retenues : on arrive tout de suite sur la plus grosse, à diminuer.
  const [adding, setAdding] = useState<{ code: string; value: string } | null>(() => {
    if (!canEdit || Number(slip.net) >= 0) return null;
    const biggest = slip.lignes.filter((line) => line.type === "RETENUE" && Number(slip.ajustements[line.code]) > 0).sort((first, second) => second.montant - first.montant)[0];
    return biggest ? { code: biggest.code, value: String(slip.ajustements[biggest.code]) } : null;
  });
  const action = useAction();
  const variables = (rubrics.data ?? []).filter((rubric) => rubric.mode === "VARIABLE" && appliesTo(rubric, { id: slip.employeId, categorie: slip.categorie }));
  const lines = slip.lignes.filter((line) => line.type !== "PATRONALE");
  const school = slip.lignes.filter((line) => line.type === "PATRONALE");
  const hint = (line: Slip["lignes"][number]) =>
    line.code === "VACATION" ? `${Number(line.base).toLocaleString("fr-FR")} h à ${formatMoney(line.taux ?? 0)}`
    : line.code === "ABSENCE" ? daysText(Number(line.base))
    : line.base !== null && line.taux !== null ? `${line.taux.toLocaleString("fr-FR")} % de ${formatMoney(line.base)}` : "";
  const amount = (line: Slip["lignes"][number]) => (line.type === "RETENUE" ? `- ${formatMoney(line.montant)}` : line.montant < 0 ? `- ${formatMoney(-line.montant)}` : formatMoney(line.montant));
  const save = (code: string, value: string) =>
    action.run(async () => {
      onSaved(await send<Payroll>(`/paie/bulletins/${slip.id}`, "PATCH", { ajustements: { ...slip.ajustements, [code]: value } }, true));
      toast(Number(value) > 0 ? "Montant ajouté à cette paie." : "Montant retiré de cette paie.");
      setAdding(null);
    });
  const title = `${fullName(slip.employe)}, ${monthName(pay.annee, pay.mois)}`;
  if (adding && canEdit) {
    const chosen = variables.find((rubric) => rubric.code === adding.code);
    const before = Number(slip.ajustements[adding.code] ?? 0);
    const room = Number(slip.net) + before;
    const removed = chosen?.type === "RETENUE";
    return (
      <Modal title={title} onClose={onClose}>
        <form className="entity-form" onSubmit={(event) => { event.preventDefault(); void save(adding.code, adding.value); }}>
          {rubrics.data ? <PillChoice label="Quoi ?" value={adding.code} onChange={(code) => setAdding({ code, value: String(slip.ajustements[code] ?? "") })} choices={variables.map((rubric) => ({ value: rubric.code, label: rubric.libelle, detail: rubric.type === "GAIN" ? "en plus" : "enlevé" }))} /> : <LoadingBlock lines={2} />}
          {adding.code && <label>Combien pour ce mois ?<MoneyInput key={adding.code} required autoFocus min={0} max={removed ? Math.max(0, room) : undefined} tooMuch={`Son salaire ne permet pas d'enlever plus de ${formatMoney(Math.max(0, room))}.`} value={adding.value} onChange={(value) => setAdding({ ...adding, value })} /></label>}
          {removed && <p className={`quiet-note${Number(adding.value) > room ? " tone-bad" : ""}`}>{Number(adding.value) > room ? `C'est plus que son salaire : pas plus de ${formatMoney(Math.max(0, room))}.` : `Il restera ${formatMoney(room - Number(adding.value))} à lui verser.`}</p>}
          {before > 0 && <div className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void save(adding.code, "")}>Retirer ce montant</button></div>}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <FormActions busy={action.busy} disabled={!adding.code || (removed && Number(adding.value) > room)} onCancel={() => { action.setError(""); setAdding(null); }} />
        </form>
      </Modal>
    );
  }
  return (
    <Modal title={title} onClose={onClose}>
      <div className="entity-form">
        <ul className="unit-lines money">
          {lines.map((line) => (
            <li key={line.code}>
              <span><strong>{LINE_WORDS[line.code] ?? line.libelle}</strong>{hint(line) && <small>{hint(line)}</small>}</span>
              {canEdit && variables.some((rubric) => rubric.code === line.code) && <button type="button" className="link-button" onClick={() => setAdding({ code: line.code, value: String(slip.ajustements[line.code] ?? line.montant) })}>Changer</button>}
              <b>{amount(line)}</b>
            </li>
          ))}
          <li className="total"><span><strong>À payer</strong></span><b className={Number(slip.net) < 0 ? "tone-bad" : undefined}>{formatMoney(slip.net)}</b></li>
        </ul>
        {school.length > 0 && (
          <details className="sheet-more">
            <summary>Voir ce que l&apos;école paie en plus</summary>
            <ul className="unit-lines money">{school.map((line) => <li key={line.code}><span><strong>{line.libelle}</strong><small>{hint(line)}</small></span><b>{formatMoney(line.montant)}</b></li>)}</ul>
          </details>
        )}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="form-actions">
          {canOpenSheet && <button type="button" className="secondary-button" onClick={() => navigateTo(pathForEmployee(slip.employeId))}>Ouvrir sa fiche</button>}
          <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void action.run(async () => { await printSlips([slip], pay); })}>Imprimer</button>
          {canEdit && <button type="button" className="primary-button compact" disabled={!variables.length} onClick={() => setAdding({ code: "", value: "" })}>Ajouter une prime ou une avance</button>}
        </div>
      </div>
    </Modal>
  );
}

// ---------- Le versement ----------

function PaidWindow({ pay, onClose, onSaved }: { pay: Payroll; onClose: () => void; onSaved: (pay: Payroll) => void }) {
  const modes = ["ESPECES", "MOBILE_MONEY", "VIREMENT"];
  const parts = modes.map((mode) => { const rows = pay.bulletins.filter((slip) => (slip.employe.modePaiement ?? "ESPECES") === mode); return { mode, count: rows.length, total: rows.reduce((sum, slip) => sum + Number(slip.net), 0) }; }).filter((part) => part.count);
  const [draft, setDraft] = useState({ datePaiement: today(), modePaiement: [...parts].sort((first, second) => second.total - first.total)[0]?.mode ?? "ESPECES" });
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onSaved(await send<Payroll>(`/paie/periodes/${pay.id}/payer`, "POST", draft, true));
      toast(`Salaires ${ofMonth(pay.annee, pay.mois)} versés.`);
      onClose();
    });
  };
  return (
    <Modal title={`Versement des salaires ${ofMonth(pay.annee, pay.mois)}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <ul className="unit-lines money">
          {parts.map((part) => <li key={part.mode}><span><strong>{PAYMENT_MODE_LABELS[part.mode]}</strong><small>{people(part.count)}</small></span><b>{formatMoney(part.total)}</b></li>)}
          <li className="total"><span><strong>Total</strong></span><b>{formatMoney(pay.totaux.net)}</b></li>
        </ul>
        <label>Versé le<input required type="date" max={today()} value={draft.datePaiement} onChange={(event) => setDraft({ ...draft, datePaiement: event.target.value })} /></label>
        {parts.length !== 1 && <PillChoice label="Surtout en" value={draft.modePaiement} onChange={(modePaiement) => setDraft({ ...draft, modePaiement })} choices={modes.map((value) => ({ value, label: PAYMENT_MODE_LABELS[value] }))} />}
        <p className="quiet-note">À noter quand tout le monde a reçu son salaire : cette paie ne pourra plus être corrigée.</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label="C'est versé" onCancel={onClose} />
      </form>
    </Modal>
  );
}
