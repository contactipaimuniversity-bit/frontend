"use client";

import { FormEvent, useState } from "react";
import { ChevronLeft, ChevronRight, FileSpreadsheet, Printer, Wallet } from "lucide-react";
import { toast } from "@/components/feedback";
import { Badge, FormActions, Modal, PageIntro, messageOf, send, today, useAction, useForm, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { type Cell, type SheetColumn, officeLogo, saveOffice, xlsxFile } from "@/lib/office-docs";
import { tablePdf } from "@/lib/pdf-docs";
import { navigateTo, pathForView } from "@/lib/routes";
import { PAYMENT_MODE_LABELS, User, ViewName, formatDate, formatMoney } from "@/lib/types";

type Operation = { id: string; date: string; sens: "ENTREE" | "SORTIE"; nature: string; libelle: string; detail: string | null; mode: string | null; reference: string | null; parNom: string | null; montant: number; aConfirmer: boolean; nonRecu: boolean };
type Journal = {
  operations: Operation[];
  totalEntrees: number;
  totalSorties: number;
  solde: number;
  report: number | null;
  soldeFin: number | null;
  depart: { date: string; caisse: number; autres: number; saisiParNom: string } | null;
  aConfirmer: number;
  depensesNonPayees: { nombre: number; aValider: number; montant: number; liste: Unpaid[] };
};
type Unpaid = { id: string; numero: string; objet: string; statut: string; categorie: string; livraisonRequise: boolean; demandeParNom: string; date: string; montant: number; reste: number };
type Scale = "jour" | "semaine" | "mois" | "annee";

const SCALES: Array<[Scale, string]> = [["jour", "Jour"], ["semaine", "Semaine"], ["mois", "Mois"], ["annee", "Année"]];
const pad = (value: number) => String(value).padStart(2, "0");
const iso = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const at = (date: string) => new Date(`${date}T12:00:00`);
const long = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", options).format(at(date));

// La période qui contient le jour choisi : la semaine va du lundi au dimanche.
function period(scale: Scale, date: string) {
  const day = at(date);
  if (scale === "jour") return { debut: date, fin: date, label: long(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) };
  if (scale === "semaine") {
    const monday = new Date(day);
    monday.setDate(day.getDate() - ((day.getDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const [debut, fin] = [iso(monday), iso(sunday)];
    return { debut, fin, label: `Semaine du ${long(debut, { day: "numeric", month: "long" })} au ${long(fin, { day: "numeric", month: "long", year: "numeric" })}` };
  }
  if (scale === "mois") return { debut: `${date.slice(0, 7)}-01`, fin: iso(new Date(day.getFullYear(), day.getMonth() + 1, 0)), label: long(date, { month: "long", year: "numeric" }) };
  return { debut: `${date.slice(0, 4)}-01-01`, fin: `${date.slice(0, 4)}-12-31`, label: `Année ${date.slice(0, 4)}` };
}
function step(scale: Scale, date: string, by: number) {
  const day = at(date);
  if (scale === "jour") day.setDate(day.getDate() + by);
  if (scale === "semaine") day.setDate(day.getDate() + 7 * by);
  if (scale === "mois") return iso(new Date(day.getFullYear(), day.getMonth() + by, 1));
  if (scale === "annee") return `${day.getFullYear() + by}-01-01`;
  return iso(day);
}
// Où en est une dépense, et l'écran où on la fait avancer.
const UNPAID_STEPS: Record<string, [string, ViewName]> = {
  SOUMISE: ["À valider", "Validation des dépenses"],
  VALIDATION_FINALE: ["À valider (validation finale)", "Validation des dépenses"],
  VALIDEE: ["Validée · à réceptionner ou facturer", "Exécution des dépenses"],
  RECEPTIONNEE: ["Livrée · à facturer", "Exécution des dépenses"],
  FACTUREE: ["Facturée · à payer", "Exécution des dépenses"],
  PAYEE_PARTIELLEMENT: ["Payée en partie", "Exécution des dépenses"],
};

// Les dépenses demandées mais pas encore payées, d'un clic depuis l'alerte.
function UnpaidExpenses({ items, total, onClose }: { items: Unpaid[]; total: number; onClose: () => void }) {
  return (
    <Modal wide title={`${items.length} dépense(s) pas encore payée(s) · ${formatMoney(total)}`} onClose={onClose}>
      <p className="panel-subtitle">Elles entreront dans les dépenses du journal une fois payées. « Ouvrir » mène à l&apos;écran où on la fait avancer.</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>N°</th><th>Objet</th><th>Demandée</th><th>Où elle en est</th><th className="ledger-amount">Reste à payer</th><th /></tr></thead>
          <tbody>
            {items.map((item) => {
              const [step, view] = UNPAID_STEPS[item.statut] ?? [item.statut, "États de besoin" as ViewName];
              return (
                <tr key={item.id}>
                  <td>{item.numero}</td>
                  <td className="strong-cell">{item.objet}<small className="cell-detail">{item.categorie}</small></td>
                  <td>{formatDate(item.date)}<small className="cell-detail">par {item.demandeParNom}</small></td>
                  <td><Badge tone={view === "Validation des dépenses" ? "wait" : "run"}>{step}</Badge></td>
                  <td className="ledger-amount strong-cell">{formatMoney(item.reste)}</td>
                  <td className="action-group"><button className="row-action" onClick={() => navigateTo(`${pathForView(view)}?depense=${encodeURIComponent(item.id)}`)}>Ouvrir</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

const modeLabel = (mode: string | null) => (mode ? PAYMENT_MODE_LABELS[mode] ?? mode : "—");

// L'argent au départ : le journal reporte les soldes à partir de lui.
function OpeningForm({ current, onClose, onSaved }: { current: Journal["depart"]; onClose: () => void; onSaved: () => void }) {
  const form = useForm({ date: current?.date.slice(0, 10) ?? `${today().slice(0, 7)}-01`, caisse: String(current?.caisse ?? ""), autres: String(current?.autres ?? "") });
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/rapports/journal-operations/solde-depart", "PUT", form.values, true);
      toast("Solde de départ enregistré.");
      onSaved();
    });
  };
  return (
    <Modal title="Solde de départ" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="panel-subtitle">L&apos;argent que l&apos;université avait le matin de ce jour, avant toute opération. Les soldes des périodes suivantes en partent.</p>
        <label>Date<input required type="date" max={today()} {...form.bind("date")} /></label>
        <div className="form-grid">
          <label>En caisse (espèces)<input required type="number" min="0" step="1" inputMode="numeric" {...form.bind("caisse")} /></label>
          <label>En banque et mobile money<input type="number" min="0" step="1" inputMode="numeric" {...form.bind("autres")} /></label>
        </div>
        {action.error && <p className="form-error">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

function Side({ title, tone, items, total }: { title: string; tone: "in" | "out"; items: Operation[]; total: number }) {
  return (
    <section className={`ledger-side ledger-${tone}`}>
      <h3>{title}</h3>
      <div className="ledger-scroll">
        <table>
          <thead><tr><th>Date</th><th>Libellé</th><th>Mode</th><th className="ledger-amount">Montant</th></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={`${item.nature}-${item.id}`}>
                <td>{formatDate(item.date)}</td>
                <td><span className="strong-cell">{item.libelle}</span>{item.aConfirmer && <> <Badge tone="wait">À confirmer</Badge></>}{item.nonRecu && <> <Badge tone="bad">Non reçu</Badge></>}<small className="cell-detail">{[item.nature, item.detail].filter(Boolean).join(" · ")}</small></td>
                <td>{modeLabel(item.mode)}</td>
                <td className="ledger-amount strong-cell">{formatMoney(item.montant)}</td>
              </tr>
            ))}
            {!items.length && <tr><td colSpan={4} className="empty-state">Aucune opération.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="ledger-total"><span>Total</span><strong>{formatMoney(total)}</strong></p>
    </section>
  );
}

// Les entrées à gauche, les dépenses à droite, sur la période choisie.
export function MoneyJournalPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const [scale, setScale] = useState<Scale>("mois");
  const [date, setDate] = useState(today());
  const [cash, setCash] = useState(false);
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unpaidOpen, setUnpaidOpen] = useState(false);
  const { debut, fin, label } = period(scale, date);
  const journal = useLoad<Journal>(`/rapports/journal-operations?debut=${debut}&fin=${fin}${cash ? "&especes=1" : ""}`, refreshSignal);
  const data = journal.data;
  const canEdit = hasAccess(user, "accounting", "edit");
  const entries = (data?.operations ?? []).filter((item) => item.sens === "ENTREE");
  const expenses = (data?.operations ?? []).filter((item) => item.sens === "SORTIE");
  const scope = cash ? "Espèces seulement" : "Caisse, banque et mobile money";
  const balance = (value: number | null) => (value === null ? "Non calculé" : formatMoney(value));
  const summary = data ? `Solde au début ${balance(data.report)} · entrées ${formatMoney(data.totalEntrees)} · dépenses ${formatMoney(data.totalSorties)} · solde à la fin ${balance(data.soldeFin)}` : "";
  const fileName = `journal-${scale}-${debut}${cash ? "-especes" : ""}`;
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (failure) {
      toast(messageOf(failure, "Le document n'a pas pu être généré."), "error");
    } finally {
      setBusy(false);
    }
  };
  // Les deux colonnes côte à côte, ligne par ligne, comme sur le registre papier.
  const printPdf = () =>
    run(async () => {
      if (!data) return;
      const lines = Math.max(entries.length, expenses.length);
      const cells = (item: Operation | undefined) => (item ? [formatDate(item.date), item.libelle, formatMoney(item.montant)] : ["", "", ""]);
      await tablePdf({
        title: "JOURNAL DES ENTRÉES ET DÉPENSES",
        subtitle: `${label} · ${scope}`,
        fileName: `${fileName}.pdf`,
        columns: [
          { label: "Date", width: 22 },
          { label: "Entrées", width: 81 },
          { label: "Montant", width: 30, align: "right" },
          { label: "Date", width: 22 },
          { label: "Dépenses", width: 82 },
          { label: "Montant", width: 30, align: "right" },
        ],
        rows: [
          ...Array.from({ length: lines }, (_, index) => [...cells(entries[index]), ...cells(expenses[index])]),
          ["", "TOTAL DES ENTRÉES", formatMoney(data.totalEntrees), "", "TOTAL DES DÉPENSES", formatMoney(data.totalSorties)],
          ["", "SOLDE AU DÉBUT", balance(data.report), "", "SOLDE À LA FIN", balance(data.soldeFin)],
        ],
      });
    });
  const exportExcel = () =>
    run(async () => {
      if (!data) return;
      const columns: SheetColumn[] = [{ label: "N°", center: true }, { label: "Date", center: true }, { label: "Libellé", bold: true }, { label: "Nature" }, { label: "Détail" }, { label: "Mode", center: true }, { label: "Montant", center: true }];
      const rows = (items: Operation[]): Cell[][] => items.map((item, index) => [index + 1, formatDate(item.date), item.libelle, item.nature, item.detail, modeLabel(item.mode), item.montant]);
      saveOffice(
        xlsxFile({
          title: "Journal des entrées et dépenses",
          subtitle: `${label} · ${scope}`,
          total: summary,
          sheets: [{ name: "Entrées", columns, rows: rows(entries) }, { name: "Dépenses", columns, rows: rows(expenses) }],
          logo: await officeLogo(),
        }),
        fileName,
        "xlsx",
      );
      toast("Fichier Excel téléchargé.");
    });
  return (
    <div className="content-scroll">
      <PageIntro eyebrow="Finances" title="Journal des entrées et dépenses" text="Les entrées à gauche, les dépenses à droite. Elles s'ajoutent toutes seules : inscriptions, scolarité, dépenses payées, salaires.">
        {canEdit && <button className="secondary-button compact" onClick={() => setOpening(true)}><Wallet size={15} aria-hidden="true" /> Solde de départ</button>}
      </PageIntro>
      <div className="report-toolbar ledger-toolbar">
        <div className="segmented compact">
          <div className="segmented-options" role="radiogroup" aria-label="Période">
            {SCALES.map(([key, text]) => <button key={key} type="button" role="radio" aria-checked={scale === key} className="segmented-option" onClick={() => setScale(key)}>{text}</button>)}
          </div>
        </div>
        <div className="toolbar">
          <button type="button" className="outline-button small" aria-label="Période précédente" onClick={() => setDate(step(scale, date, -1))}><ChevronLeft size={15} aria-hidden="true" /></button>
          <input type="date" className="expense-select" aria-label="Un jour de la période" value={date} onChange={(event) => event.target.value && setDate(event.target.value)} />
          <button type="button" className="outline-button small" aria-label="Période suivante" onClick={() => setDate(step(scale, date, 1))}><ChevronRight size={15} aria-hidden="true" /></button>
          <label className="check-row ledger-cash"><input type="checkbox" checked={cash} onChange={(event) => setCash(event.target.checked)} /> Espèces seulement</label>
          <button className="outline-button small" disabled={!data || busy} onClick={() => void exportExcel()}><FileSpreadsheet size={14} aria-hidden="true" /> Excel</button>
          <button className="outline-button small" disabled={!data || busy} onClick={() => void printPdf()}><Printer size={14} aria-hidden="true" /> Imprimer</button>
        </div>
      </div>
      {journal.error && <p className="form-error">{journal.error}</p>}
      <div className="ledger-balance">
        <h2>{label}<small>{scope}</small></h2>
        <div className="ledger-balance-line">
          <div><span>Solde au début</span><strong>{data ? balance(data.report) : "…"}</strong></div>
          <b aria-hidden="true">+</b>
          <div className="money-in"><span>Entrées</span><strong>{data ? formatMoney(data.totalEntrees) : "…"}</strong></div>
          <b aria-hidden="true">−</b>
          <div className="money-out"><span>Dépenses</span><strong>{data ? formatMoney(data.totalSorties) : "…"}</strong></div>
          <b aria-hidden="true">=</b>
          <div className="ledger-end"><span>Solde à la fin</span><strong>{data ? balance(data.soldeFin) : "…"}</strong></div>
        </div>
        {data && data.report === null && (
          <p className="panel-subtitle">
            {data.depart ? `Le solde de départ est au ${formatDate(data.depart.date)} : choisissez une période qui commence après.` : "Saisissez le solde de départ (l'argent que vous aviez un jour donné) pour voir les soldes."}
            {!data.depart && canEdit && <> <button type="button" className="text-button" onClick={() => setOpening(true)}>Saisir le solde de départ</button></>}
          </p>
        )}
        {data?.depart && data.report !== null && <p className="panel-subtitle">Calculé à partir du solde de départ du {formatDate(data.depart.date)}.{data.aConfirmer ? ` Dont ${formatMoney(data.aConfirmer)} d'encaissements à confirmer par les finances.` : ""}</p>}
      </div>
      {Boolean(data?.depensesNonPayees.nombre) && data && (
        <button type="button" className="payment-alert" onClick={() => setUnpaidOpen(true)}>
          {data.depensesNonPayees.nombre} dépense(s) demandée(s), {formatMoney(data.depensesNonPayees.montant)}, ne sont pas encore payées{data.depensesNonPayees.aValider ? ` (${data.depensesNonPayees.aValider} à valider)` : ""}. Elles entreront dans les dépenses une fois payées. <b>Voir la liste</b>
        </button>
      )}
      <div className="ledger">
        <Side title="Entrées" tone="in" items={entries} total={data?.totalEntrees ?? 0} />
        <Side title="Dépenses" tone="out" items={expenses} total={data?.totalSorties ?? 0} />
      </div>
      {unpaidOpen && data && <UnpaidExpenses items={data.depensesNonPayees.liste} total={data.depensesNonPayees.montant} onClose={() => setUnpaidOpen(false)} />}
      {opening && <OpeningForm current={data?.depart ?? null} onClose={() => setOpening(false)} onSaved={() => { setOpening(false); journal.reload(); }} />}
    </div>
  );
}
