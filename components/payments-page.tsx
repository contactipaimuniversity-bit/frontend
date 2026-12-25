"use client";

import { useState } from "react";
import { HandCoins, SlidersHorizontal } from "lucide-react";
import { toast } from "@/components/feedback";
import { CollectModal } from "@/components/collect-modal";
import { PeriodPicker } from "@/components/period-picker";
import { paidFor, receiptNumber } from "@/components/receipt";
import { PaymentLine, ReceiptWindow } from "@/components/student-money";
import { ListItem, ListRows } from "@/components/student-rows";
import { Filters, LoadingBlock, Modal, PageActions, PrintButton, SearchBox, messageOf, personName, send, useAction, useAutoOpen, useKept, useLoad, useSection } from "@/components/ui-kit";
import { canAccessView, hasAccess } from "@/lib/access";
import { PaymentRow, moneyMoved, paymentCount, paymentRows, paymentSource } from "@/lib/payments";
import { tablePdf } from "@/lib/pdf-docs";
import { Scale, dayText, localDay, periodOf } from "@/lib/periods";
import { navigateTo, pathForDossier, pathForPerson } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { StudentRow, StudentsList, left, studentsPath } from "@/lib/students";
import { openCollect } from "@/lib/tasks";
import { ApplicationFinance, PaymentTransaction, RequiredElement, UnassignedPayment, User, formatDate, formatMoney, fullName, paymentModeLabel } from "@/lib/types";
import { de, phoneText } from "@/lib/words";

// L'argent des étudiants : ce qui a été reçu, qui doit encore payer, et ce que
// chaque caissier a dans sa caisse.

export function PaymentsPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const [section] = useSection(["journal", "mensualites", "caisse", "affectation", "retards"] as const);
  return (
    <div className="content-scroll" key={section}>
      {section === "caisse" ? <CashPanel refreshSignal={refreshSignal} />
        : section === "mensualites" || section === "retards" ? <WhoOwesPanel user={user} refreshSignal={refreshSignal} onChanged={onChanged} />
        : <ReceivedPanel user={user} refreshSignal={refreshSignal} onChanged={onChanged} />}
    </div>
  );
}

/** Une somme payée puis annulée dans la période montrée ne compte pas. */
const sum = (rows: PaymentRow[]) => rows.reduce((total, { payment, nothing }) => total + (nothing ? 0 : Number(payment.montant)), 0);
/** Ce qui est entré, puis ce qui a été rendu s'il y en a. */
function Received({ rows, word }: { rows: PaymentRow[]; word: string }) {
  const { received, refunded } = moneyMoved(rows);
  const back = refunded > 0 && <><strong>{formatMoney(refunded)}</strong> rendus</>;
  if (!received && back) return back;
  return <><strong>{formatMoney(Math.abs(received))}</strong> {received < 0 ? "en moins : un paiement d'avant a été annulé" : word}{back && <> · {back}</>}</>;
}
const sign = (payment: PaymentTransaction) => (payment.typePaiement === "ANNULATION" ? "Paiement annulé" : payment.typePaiement === "REMBOURSEMENT" ? "Argent rendu" : paidFor(payment));

// ---------- Paiements reçus ----------

type When = "jour" | "mois" | "tout";

function ReceivedPanel({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const list = useLoad<PaymentTransaction[]>("/paiements?ordreDate=desc", refreshSignal);
  const canCollect = hasAccess(user, "payments", "edit");
  const canCancel = hasAccess(user, "payment-cancellation", "edit");
  const loose = useLoad<UnassignedPayment[]>("/paiements/non-affectes", refreshSignal);
  const [when, setWhen] = useKept<When>("paiements:quand", "jour");
  const [query, setQuery] = useKept("paiements:recherche", "");
  const [filters, setFilters] = useState(false);
  const [mode, setMode] = useState("");
  const [cashier, setCashier] = useState("");
  const [range, setRange] = useState<[string, string]>(["", ""]);
  const [shown, setShown] = useState(40);
  const [receipt, setReceipt] = useState<PaymentTransaction | null>(null);
  const [sorting, setSorting] = useState(false);
  useAutoOpen("q", (value) => { setQuery(value); setWhen("tout"); });
  const today = localDay();
  // Seul l'argent qui entre ou sort est dans cette liste ; passé d'un frais à un autre, il se voit sur la fiche.
  const all = (list.data ?? []).filter((payment) => payment.typePaiement !== "REPORT");
  const cashiers = [...new Set(all.flatMap((payment) => (payment.saisiParNom ? [payment.saisiParNom] : [])))].sort((a, b) => a.localeCompare(b, "fr"));
  const modes = [...new Set(all.map((payment) => payment.modePaiement ?? "ESPECES"))];
  const dated = Boolean(range[0] || range[1]);
  const inTime = (payment: PaymentTransaction, value: When) => {
    const day = localDay(payment.datePaiement);
    return value === "tout" || (value === "jour" ? day === today : day.slice(0, 7) === today.slice(0, 7));
  };
  const typed = query.trim();
  // Une recherche regarde tous les paiements ; des dates choisies remplacent « aujourd'hui » et « ce mois-ci ».
  const period = all.filter((payment) => {
    const day = localDay(payment.datePaiement);
    return dated ? (!range[0] || day >= range[0]) && (!range[1] || day <= range[1]) : Boolean(typed) || inTime(payment, when);
  });
  const chosen = period.filter((payment) => { const source = paymentSource(payment, all); return (!mode || (source.modePaiement ?? "ESPECES") === mode) && (!cashier || source.saisiParNom === cashier); });
  const { rows: found, near } = searchIn(chosen, typed, (payment) => { const source = paymentSource(payment, all); return [`${source.personne?.prenom ?? ""} ${source.personne?.nom ?? ""}`, source.personne?.telephone, source.personne?.matricule, source.numeroRecu, payment.motif, paidFor(source)]; }, true);
  const rows = paymentRows(found, all);
  const count = paymentCount(rows);
  const changed = () => { list.reload(); loose.reload(); onChanged(); };
  const reset = (apply: () => void) => { setShown(40); apply(); };
  const about = dated ? `${range[0] ? `du ${formatDate(range[0])} ` : ""}${range[1] ? `au ${formatDate(range[1])}` : "à aujourd'hui"}` : typed ? `« ${typed} »` : when === "jour" ? dayText(today) : when === "mois" ? dayText(today, { month: "long", year: "numeric" }) : "tous les paiements";
  const print = () => void tablePdf({
    title: "PAIEMENTS REÇUS",
    subtitle: `${about} · ${count} paiement${count > 1 ? "s" : ""} · ${formatMoney(moneyMoved(rows).received)}${moneyMoved(rows).refunded ? ` reçus · ${formatMoney(moneyMoved(rows).refunded)} rendus` : ""}`,
    fileName: `paiements-${today}.pdf`,
    columns: [{ label: "Date", width: 24 }, { label: "Reçu n°", width: 34 }, { label: "Étudiant", width: 60 }, { label: "Pour", width: 57 }, { label: "Payé en", width: 28 }, { label: "Reçu par", width: 36 }, { label: "Montant", width: 28, align: "right" }],
    rows: [...rows.map(({ payment, nothing }) => [formatDate(payment.datePaiement), receiptNumber(payment), personName(payment.personne), sign(payment), paymentModeLabel(payment.modePaiement), payment.saisiParNom ?? "", nothing ? "annulé" : formatMoney(payment.montant)]), ["", "", moneyMoved(rows).refunded ? "TOTAL, argent rendu enlevé" : "TOTAL", "", "", "", formatMoney(sum(rows))]],
  }).catch((failure) => toast(messageOf(failure, "La liste n'a pas pu être préparée."), "error"));
  return (
    <>
      <PageActions>
        <PrintButton what="cette liste" disabled={!rows.length} onClick={print} />
        {canCollect && <button type="button" className="primary-button compact" onClick={() => openCollect()}><HandCoins size={18} aria-hidden="true" /> Encaisser un paiement</button>}
      </PageActions>
      {canCollect && Boolean(loose.data?.length) && <p className="notice warn">{loose.data!.length > 1 ? `${loose.data!.length} paiements ne disent pas ce qui a été payé.` : "Un paiement ne dit pas ce qui a été payé."} <button type="button" className="secondary-button" onClick={() => setSorting(true)}>Le préciser</button></p>}
      <div className="list-tools">
        <SearchBox value={query} onChange={(value) => reset(() => setQuery(value))} placeholder="Nom, téléphone ou numéro de reçu" near={near} />
        {!dated && <Filters label="Quand ?" value={typed ? "tout" : when} onChange={(value) => reset(() => { setWhen(value); setQuery(""); })} choices={[{ value: "jour", label: "Aujourd'hui" }, { value: "mois", label: "Ce mois-ci" }, { value: "tout", label: "Tous" }]} />}
        <button type="button" className="secondary-button" aria-expanded={filters} onClick={() => { setFilters(!filters); if (filters) { setMode(""); setCashier(""); setRange(["", ""]); } }}><SlidersHorizontal size={17} aria-hidden="true" /> {filters ? "Moins de choix" : "Plus de choix"}</button>
      </div>
      {filters && (
        <div className="list-filters">
          <div className="form-grid">
            <label>Payé en<select value={mode} onChange={(event) => reset(() => setMode(event.target.value))}><option value="">Tout</option>{modes.map((code) => <option key={code} value={code}>{paymentModeLabel(code)}</option>)}</select></label>
            {cashiers.length > 1 && <label>Reçu par<select value={cashier} onChange={(event) => reset(() => setCashier(event.target.value))}><option value="">Tout le monde</option>{cashiers.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>}
            <label>Du<input type="date" max={range[1] || today} value={range[0]} onChange={(event) => reset(() => setRange([event.target.value, range[1]]))} /></label>
            <label>Au<input type="date" min={range[0]} max={today} value={range[1]} onChange={(event) => reset(() => setRange([range[0], event.target.value]))} /></label>
          </div>
        </div>
      )}
      {list.error && !list.data && <p className="notice warn">{list.error}</p>}
      {!list.data && !list.error && <LoadingBlock lines={8} />}
      {list.data && (
        <>
          {rows.length > 0 && <div className="list-head"><p><Received rows={rows} word={count > 1 ? `en ${count} paiements` : count ? "en un paiement" : ""} /></p></div>}
          {rows.length ? <ul className="pay-lines list">{rows.slice(0, shown).map((row) => <PaymentLine key={row.payment.id} row={row} showPerson hideDate={when === "jour" && !typed && !dated} onOpen={row.payment.personne ? () => navigateTo(pathForPerson(row.payment.personne!.id)) : undefined} onReceipt={() => setReceipt(row.payment)} />)}</ul>
            : <div className="list-empty"><p>{typed ? `Aucun paiement ne correspond à « ${typed} ».` : when === "jour" && !dated ? "Aucun paiement reçu aujourd'hui." : "Aucun paiement sur cette période."}</p>{canCollect && !typed && <button type="button" className="primary-button compact" onClick={() => openCollect()}>Encaisser un paiement</button>}</div>}
          {rows.length > shown && <button type="button" className="list-more" onClick={() => setShown(shown + 120)}>Voir les {rows.length - shown} autres</button>}
        </>
      )}
      {receipt && <ReceiptWindow payment={receipt} canCancel={canCancel} onClose={() => setReceipt(null)} onChanged={changed} />}
      {sorting && <SortPaymentsModal payments={loose.data ?? []} onClose={() => setSorting(false)} onSaved={changed} />}
    </>
  );
}

type Target = { id: string; nom: string; reste: number };

/** D'anciens paiements saisis sans dire pour quoi : on le précise ici, l'un après l'autre. */
function SortPaymentsModal({ payments, onClose, onSaved }: { payments: UnassignedPayment[]; onClose: () => void; onSaved: () => void }) {
  const payment = payments[0];
  if (!payment) return <Modal title="Préciser un paiement" onClose={onClose}><p className="all-paid" role="status">Tous les paiements disent maintenant ce qui a été payé.</p><div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>Fermer</button></div></Modal>;
  return <Modal title="Qu'est-ce qui a été payé ?" onClose={onClose}><SortPayment key={payment.id} payment={payment} left={payments.length} onSaved={onSaved} /></Modal>;
}

function SortPayment({ payment, left: remaining, onSaved }: { payment: UnassignedPayment; left: number; onSaved: () => void }) {
  const file = `${payment.dossierType === "demande-bourse" ? "demandes-bourse" : "inscriptions"}/${payment.dossierId}`;
  const elements = useLoad<RequiredElement[]>(`/${file}/elements`);
  const finance = useLoad<ApplicationFinance>(elements.error || elements.data?.length === 0 ? `/${file}/finance` : null);
  const action = useAction();
  const targets: Target[] | null = elements.data?.length
    ? elements.data.filter((item) => item.montantAttendu !== null && item.montantAttendu !== undefined).map((item) => ({ id: item.id, nom: item.elementRequis.nom, reste: Number(item.montantAttendu) - (item.paiements ?? []).reduce((total, line) => total + Number(line.montant), 0) }))
    : finance.data ? finance.data.obligations.map((item) => ({ id: item.id, nom: item.nom, reste: Number(item.montantAttendu) - Number(item.montantPaye) })) : null;
  const open = targets?.filter((item) => item.reste > 0) ?? [];
  const choose = (id: string) => void action.run(async () => { await send(`/paiements/${payment.id}/affectation`, "PATCH", { elementDossierId: id }, true); toast("C'est noté."); onSaved(); });
  return (
    <>
      <p className="pick-chosen"><span><strong>{fullName(payment.personne)}</strong><small>{formatMoney(payment.montant)} reçus le {formatDate(payment.datePaiement)}</small></span></p>
      {!targets && !finance.error && <LoadingBlock lines={3} />}
      {finance.error && <p className="form-error">{finance.error}</p>}
      {targets && (open.length
        ? <div className="choice-lines">{open.map((item) => <button key={item.id} type="button" disabled={action.busy} onClick={() => choose(item.id)}><span><strong>{item.nom}</strong></span><em>Reste {formatMoney(item.reste)}</em></button>)}</div>
        : <p className="quiet-note">Tout est déjà payé dans ce dossier. Ouvrez la fiche pour rendre ou garder cette somme.</p>)}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {remaining > 1 && <p className="quiet-note">Encore {remaining - 1} après celui-ci.</p>}
        {payment.personne && <button type="button" className="secondary-button" onClick={() => navigateTo(pathForPerson(payment.personne!.id))}>Ouvrir la fiche</button>}
      </div>
    </>
  );
}

// ---------- Qui doit payer ----------

type Month = { id: string; libelle: string; dateLimite: string };
type MonthLine = { inscriptionId: string; niveau: string; filiere: string; personne: { id: string; nom: string; prenom: string; matricule: string | null; telephone: string | null; tuteurTelephone: string | null }; attendu: number; paye: number; reste: number; moisNonSoldes: string[]; statut: "PAYE" | "PARTIEL" | "NON_PAYE" | "RIEN_A_PAYER" };
type MonthlyFollowUp = { mois: Month | null; calendrier: Month[]; depasse: boolean; etudiants: MonthLine[] };
type Owing = { key: string; personId: string; inscriptionId: string; nom: string; prenom: string; matricule: string | null; classe: string; telephone: string | null; parent: string | null; reste: number; detail: string; paid: boolean };

const NOW = "aujourdhui";
const REGISTRATION = "inscription";

/** Qui doit de l'argent, combien, et le bouton pour l'encaisser. Sert aussi dans les rapports. */
export function WhoOwesPanel({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const readsStudents = canAccessView(user, "Étudiants");
  const readsMonths = (["payments", "reports", "payment-validation", "accounting"] as const).some((area) => hasAccess(user, area));
  const [subject, setSubject] = useKept("doit:quoi", readsStudents ? NOW : "");
  const [paid, setPaid] = useKept<"non" | "oui">("doit:paye", "non");
  const [query, setQuery] = useKept("doit:recherche", "");
  const [classe, setClasse] = useKept("doit:classe", "");
  const [collecting, setCollecting] = useState<string | null>(null);
  const students = useLoad<StudentsList>(readsStudents ? studentsPath() : null, refreshSignal);
  const byMonth = subject !== NOW && subject !== REGISTRATION;
  const months = useLoad<MonthlyFollowUp>(readsMonths ? `/rapports/mensualites${byMonth && subject ? `?mois=${subject}` : ""}` : null, refreshSignal);
  const canCollect = hasAccess(user, "payments", "edit");
  const rowOf = new Map((students.data?.etudiants ?? []).map((row) => [row.inscriptionId, row]));
  const className = (row?: StudentRow) => row?.classe?.nom ?? (row ? `${row.niveau} · ${row.filiere}` : "");
  const fromStudent = (row: StudentRow): Owing => {
    const due = subject === REGISTRATION ? row.argent?.inscription ?? 0 : row.argent?.aujourdhui ?? 0;
    const parts = subject === REGISTRATION ? [] : [(row.argent?.inscription ?? 0) > 0 ? "inscription" : "", (row.argent?.echeancesEnRetard ?? 0) > 0 ? "scolarité" : ""].filter(Boolean);
    return { key: row.inscriptionId, personId: row.personneId, inscriptionId: row.inscriptionId, nom: row.nom, prenom: row.prenom, matricule: row.matricule, classe: className(row), telephone: row.telephone, parent: row.tuteurTelephone, reste: due, detail: parts.join(" et "), paid: due <= 0 };
  };
  const fromMonth = (line: MonthLine): Owing => ({ key: line.inscriptionId, personId: line.personne.id, inscriptionId: line.inscriptionId, nom: line.personne.nom, prenom: line.personne.prenom, matricule: line.personne.matricule, classe: className(rowOf.get(line.inscriptionId)) || `${line.niveau} · ${line.filiere}`, telephone: line.personne.telephone, parent: line.personne.tuteurTelephone, reste: line.reste, detail: line.moisNonSoldes.join(", "), paid: line.statut === "PAYE" });
  const source = byMonth ? months : students;
  const everyone: Owing[] | null = byMonth
    ? months.data ? months.data.etudiants.filter((line) => line.statut !== "RIEN_A_PAYER").map(fromMonth) : null
    : students.data ? students.data.etudiants.filter((row) => !left(row) && row.argent).map(fromStudent) : null;
  const classes = [...new Set((everyone ?? []).map((item) => item.classe))].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  const group = (everyone ?? []).filter((item) => !classe || item.classe === classe);
  const owing = group.filter((item) => !item.paid);
  const { rows, near } = searchIn(query.trim() ? group : group.filter((item) => item.paid === (paid === "oui")), query, (item) => [`${item.prenom} ${item.nom}`, item.matricule, item.telephone, item.parent], true);
  // Pendant une recherche, le total est celui des personnes à l'écran.
  const counted = query.trim() ? rows.filter((item) => !item.paid) : owing;
  const total = counted.reduce((amount, item) => amount + item.reste, 0);
  const month = months.data?.mois;
  const monthName = byMonth ? month?.libelle ?? "" : "";
  const limit = month && byMonth ? ` avant le ${formatDate(month.dateLimite)}` : "";
  const items = rows.map((item): ListItem<Owing> => ({
    key: item.key,
    name: `${item.nom} ${item.prenom}`,
    detail: [item.classe, item.parent ? `parent ${phoneText(item.parent)}` : phoneText(item.telephone)].filter(Boolean).join(" · "),
    marks: [item.paid ? { text: "Payé", tone: "ok" } : { text: `Doit ${formatMoney(item.reste)}`, tone: "bad" }],
    row: item,
  }));
  const print = () => void tablePdf({
    title: paid === "oui" ? "ÉTUDIANTS QUI ONT PAYÉ" : "ÉTUDIANTS QUI DOIVENT PAYER",
    subtitle: [byMonth ? monthName : subject === REGISTRATION ? "Frais d'inscription" : "Tout ce qui est dû à ce jour", classe, `${rows.length} étudiant${rows.length > 1 ? "s" : ""}`, paid === "non" ? formatMoney(rows.reduce((amount, item) => amount + item.reste, 0)) : ""].filter(Boolean).join(" · "),
    fileName: `qui-doit-payer-${localDay()}.pdf`,
    columns: [{ label: "N°", width: 11 }, { label: "Nom et prénom", width: 47 }, { label: "Matricule", width: 22 }, { label: "Classe", width: 28 }, { label: "Téléphone", width: 24 }, { label: "Parent", width: 24 }, { label: "Doit", width: 24, align: "right" }],
    rows: rows.map((item, index) => [String(index + 1), `${item.nom} ${item.prenom}`, item.matricule ?? "", item.classe, phoneText(item.telephone), phoneText(item.parent), item.paid ? "Payé" : formatMoney(item.reste)]),
  }).catch((failure) => toast(messageOf(failure, "La liste n'a pas pu être préparée."), "error"));
  const refresh = () => { students.reload(); months.reload(); onChanged(); };
  return (
    <>
      <PageActions><PrintButton what="cette liste" disabled={!rows.length} onClick={print} /></PageActions>
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Nom, matricule ou téléphone" near={near} />
        <select aria-label="Payer quoi ?" value={byMonth ? month?.id ?? subject : subject} onChange={(event) => setSubject(event.target.value)}>
          {readsStudents && <option value={NOW}>Tout ce qui est dû aujourd&apos;hui</option>}
          {readsStudents && <option value={REGISTRATION}>Frais d&apos;inscription</option>}
          {!readsStudents && !months.data?.calendrier.length && <option value="">Aucun mois</option>}
          {(months.data?.calendrier ?? []).map((item) => <option key={item.id} value={item.id}>Scolarité {de(item.libelle)}</option>)}
        </select>
        {classes.length > 1 && <select aria-label="Classe" value={classe} onChange={(event) => setClasse(event.target.value)}><option value="">Toutes les classes</option>{classes.map((name) => <option key={name} value={name}>{name}</option>)}</select>}
        <Filters label="Payé ou non" value={query.trim() ? "" : paid} onChange={(value) => { setPaid(value); setQuery(""); }} choices={[{ value: "non", label: "Doivent payer", count: everyone ? owing.length : null }, { value: "oui", label: "Ont payé", count: everyone ? group.length - owing.length : null }]} />
      </div>
      {source.error && !source.data && <p className="notice warn">{source.error}</p>}
      {everyone && counted.length > 0 && <div className="list-head"><p><strong>{formatMoney(total)}</strong> {months.data?.depasse && byMonth ? "à recouvrer" : "à recevoir"}{monthName ? ` pour ${monthName}` : ""}{limit}</p></div>}
      <ListRows key={`${subject}|${paid}|${classe}|${query}`} items={everyone ? items : source.error ? [] : null}
        onOpen={readsStudents ? (item) => navigateTo(pathForDossier({ type: "inscription", id: item.inscriptionId })) : undefined}
        tail={(item) => (canCollect && !item.paid ? <button type="button" className="secondary-button" onClick={() => setCollecting(item.personId)}>Encaisser</button> : null)}
        empty={<p>{query ? `Personne ne correspond à « ${query} ».` : byMonth && !months.data?.calendrier.length ? "Les mois à payer ne sont pas encore fixés." : paid === "non" ? "Personne ne doit d'argent : tout est payé." : "Personne n'a encore payé."}</p>} />
      {collecting && <CollectModal user={user} personId={collecting} onClose={() => setCollecting(null)} onSaved={refresh} />}
    </>
  );
}

// ---------- Caisse ----------

/** Ce que quelqu'un a fait dans sa caisse : « 12 paiements, 5 000 F rendus ». */
const drawerText = (rows: PaymentRow[]) => {
  const [count, { received, refunded }] = [paymentCount(rows), moneyMoved(rows)];
  return [count ? `${count} paiement${count > 1 ? "s" : ""}` : received < 0 ? "Un paiement d'avant annulé" : "", refunded ? `${formatMoney(refunded)} rendus` : ""].filter(Boolean).join(", ");
};

function CashPanel({ refreshSignal }: { refreshSignal: number }) {
  const list = useLoad<PaymentTransaction[]>("/paiements?ordreDate=desc", refreshSignal);
  const [choice, setChoice] = useKept<{ scale: Scale; day: string }>("caisse:periode", { scale: "jour", day: localDay() });
  const period = periodOf(choice.scale, choice.day);
  const all = (list.data ?? []).filter((payment) => payment.typePaiement !== "REPORT");
  const inside = paymentRows(all.filter((payment) => { const day = localDay(payment.datePaiement); return day >= period.debut && day <= period.fin; }), all).filter((row) => !row.nothing);
  const cashiers = new Map<string, { rows: PaymentRow[]; total: number; modes: Map<string, number> }>();
  for (const row of inside) {
    const { payment } = row;
    // Un paiement annulé se retire de la caisse de la personne qui l'avait reçu.
    const name = paymentSource(payment, all).saisiParNom ?? "Caissier inconnu";
    const line = cashiers.get(name) ?? { rows: [], total: 0, modes: new Map<string, number>() };
    line.rows.push(row);
    line.total += Number(payment.montant);
    line.modes.set(payment.modePaiement ?? "ESPECES", (line.modes.get(payment.modePaiement ?? "ESPECES") ?? 0) + Number(payment.montant));
    cashiers.set(name, line);
  }
  // Combien reçu chaque mois : la question que tout le monde pose, avec le même montant que dans les rapports.
  const months = new Map<string, number>();
  for (const payment of all) {
    if (payment.typePaiement === "REMBOURSEMENT") continue;
    const month = localDay(payment.datePaiement).slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + Number(payment.montant));
  }
  const history = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12);
  const highest = Math.max(1, ...history.map(([, total]) => total));
  return (
    <>
      <PeriodPicker scale={choice.scale} day={choice.day} onChange={(scale, day) => setChoice({ scale, day })} />
      {list.error && !list.data && <p className="notice warn">{list.error}</p>}
      {!list.data ? !list.error && <LoadingBlock lines={5} /> : (
        <>
          <p className="big-money"><Received rows={inside} word="reçus" /></p>
          {cashiers.size ? (
            <ul className="cash-lines">
              {[...cashiers.entries()].sort((a, b) => b[1].total - a[1].total).map(([name, line]) => (
                <li key={name}>
                  <span><strong>{name}</strong><small>{drawerText(line.rows)}</small></span>
                  <span className="cash-modes">{[...line.modes.entries()].map(([mode, total]) => <em key={mode}>{paymentModeLabel(mode)}{line.modes.size > 1 && <> <b>{formatMoney(total)}</b></>}</em>)}</span>
                  <b>{formatMoney(line.total)}</b>
                </li>
              ))}
            </ul>
          ) : <p className="quiet-note">Aucun argent reçu sur cette période.</p>}
          {cashiers.size > 0 && <p className="quiet-note">Le soir, comptez les billets de chacun : ils doivent faire la somme écrite à côté de « Espèces ».</p>}
          {history.length > 1 && (
            <section className="sheet-part">
              <h2>Mois par mois</h2>
              <ul className="month-bars">
                {history.map(([month, total]) => (
                  <li key={month}>
                    <button type="button" onClick={() => setChoice({ scale: "mois", day: `${month}-01` })}>
                      <span>{dayText(`${month}-01`, { month: "long", year: "numeric" })}</span>
                      <i aria-hidden="true"><i style={{ width: `${Math.max(2, (total / highest) * 100)}%` }} /></i>
                      <b>{formatMoney(total)}</b>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
