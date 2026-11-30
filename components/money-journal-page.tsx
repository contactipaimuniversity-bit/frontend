"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { Badge, Empty, PageBar, PageIntro, Panel, downloadPdf, today, useLoad, usePaged } from "@/components/ui-kit";
import { PAYMENT_MODE_LABELS, formatDate, formatMoney } from "@/lib/types";

type Operation = { id: string; date: string; sens: "ENTREE" | "SORTIE"; nature: string; libelle: string; detail: string | null; mode: string | null; reference: string | null; parNom: string | null; montant: number; aConfirmer: boolean; nonRecu: boolean };
type Journal = { operations: Operation[]; totalEntrees: number; totalSorties: number; solde: number; aConfirmer: number; depensesNonPayees: { nombre: number; aValider: number; montant: number } };
type Scale = "jour" | "mois";

const pad = (value: number) => String(value).padStart(2, "0");
const iso = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// Le jour ou le mois affiché, et celui d'avant ou d'après.
function period(scale: Scale, date: string) {
  const [year, month] = date.split("-").map(Number);
  if (scale === "jour") return { debut: date, fin: date, label: new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${date}T12:00:00`)) };
  return { debut: `${date.slice(0, 7)}-01`, fin: iso(new Date(year, month, 0)), label: new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(new Date(`${date.slice(0, 7)}-01T12:00:00`)) };
}
function step(scale: Scale, date: string, by: number) {
  const [year, month, day] = date.split("-").map(Number);
  return iso(scale === "jour" ? new Date(year, month - 1, day + by) : new Date(year, month - 1 + by, 1));
}

// Journal unique : tout l'argent entré et sorti, un jour ou un mois.
export function MoneyJournalPage({ refreshSignal }: { refreshSignal: number }) {
  const [scale, setScale] = useState<Scale>("mois");
  const [date, setDate] = useState(today());
  const [sens, setSens] = useState<"" | "ENTREE" | "SORTIE">("");
  const { debut, fin, label } = period(scale, date);
  const journal = useLoad<Journal>(`/rapports/journal-operations?debut=${debut}&fin=${fin}`, refreshSignal);
  const data = journal.data;
  const shown = (data?.operations ?? []).filter((item) => !sens || item.sens === sens);
  const paged = usePaged(shown, 30);
  const change = (next: () => void) => { paged.setPage(1); next(); };
  const mode = (item: Operation) => (item.mode ? PAYMENT_MODE_LABELS[item.mode as keyof typeof PAYMENT_MODE_LABELS] ?? item.mode : "—");
  const print = () =>
    data &&
    downloadPdf(`journal-${scale === "jour" ? debut : debut.slice(0, 7)}.pdf`, "Journal des entrées et des sorties", label, [
      ["Date", "Nature", "Libellé", "Détail", "Mode", "Référence", "Entrée", "Sortie"],
      ...shown.map((item) => [formatDate(item.date), item.nature, item.libelle, item.detail, mode(item), item.reference, item.sens === "ENTREE" ? formatMoney(item.montant) : "", item.sens === "SORTIE" ? formatMoney(item.montant) : ""]),
      ["", "TOTAL", "", "", "", "", sens === "SORTIE" ? "" : formatMoney(data.totalEntrees), sens === "ENTREE" ? "" : formatMoney(data.totalSorties)],
      ...(sens ? [] : [["", "TOTAL", "Entrées moins sorties", "", "", "", formatMoney(data.solde), ""]]),
    ]);
  return (
    <div className="content-scroll">
      <PageIntro eyebrow="Finances" title="Journal des entrées et sorties" text="Inscriptions, scolarité, dépenses, salaires : toutes les opérations d'argent au même endroit, avec leur date. Elles s'ajoutent toutes seules." />
      <div className="report-toolbar">
        <div className="segmented compact">
          <div className="segmented-options" role="radiogroup" aria-label="Période">
            {([["jour", "Un jour"], ["mois", "Un mois"]] as const).map(([key, text]) => <button key={key} type="button" role="radio" aria-checked={scale === key} className="segmented-option" onClick={() => change(() => setScale(key))}>{text}</button>)}
          </div>
        </div>
        <div className="toolbar">
          <button type="button" className="outline-button small" aria-label="Période précédente" onClick={() => change(() => setDate(step(scale, date, -1)))}><ChevronLeft size={15} aria-hidden="true" /></button>
          {scale === "jour"
            ? <input type="date" className="expense-select" aria-label="Jour" value={date} onChange={(event) => event.target.value && change(() => setDate(event.target.value))} />
            : <input type="month" className="expense-select" aria-label="Mois" value={date.slice(0, 7)} onChange={(event) => event.target.value && change(() => setDate(`${event.target.value}-01`))} />}
          <button type="button" className="outline-button small" aria-label="Période suivante" onClick={() => change(() => setDate(step(scale, date, 1)))}><ChevronRight size={15} aria-hidden="true" /></button>
        </div>
      </div>
      {journal.error && <p className="form-error">{journal.error}</p>}
      <div className="stats-grid money-totals">
        <article className="stat-card mint"><span>Total des entrées</span><strong className="money-in">{data ? formatMoney(data.totalEntrees) : "…"}</strong><p>{data?.aConfirmer ? `dont ${formatMoney(data.aConfirmer)} à confirmer par les finances` : "annulations déduites"}</p></article>
        <article className="stat-card orange"><span>Total des sorties</span><strong className="money-out">{data ? formatMoney(data.totalSorties) : "…"}</strong><p>dépenses payées, salaires, remboursements</p></article>
        <article className="stat-card blue"><span>Entrées moins sorties</span><strong>{data ? formatMoney(data.solde) : "…"}</strong><p>{label}</p></article>
      </div>
      {Boolean(data?.depensesNonPayees.nombre) && data && (
        <p className="payment-alert" role="status">
          {data.depensesNonPayees.nombre} dépense(s) demandée(s), {formatMoney(data.depensesNonPayees.montant)}, ne sont pas encore payées{data.depensesNonPayees.aValider ? ` (${data.depensesNonPayees.aValider} à valider)` : ""}. Elles entreront dans les sorties une fois payées.
        </p>
      )}
      <Panel
        eyebrow={label}
        title={data ? `${shown.length} opération(s)` : "Chargement…"}
        actions={<>
          <select className="expense-select" aria-label="Sens" value={sens} onChange={(event) => change(() => setSens(event.target.value as typeof sens))}><option value="">Entrées et sorties</option><option value="ENTREE">Entrées seulement</option><option value="SORTIE">Sorties seulement</option></select>
          <button className="outline-button small" disabled={!shown.length} onClick={print}><Printer size={14} aria-hidden="true" /> Imprimer</button>
        </>}
      >
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Nature</th><th>Libellé</th><th>Mode</th><th>Enregistré par</th><th>Entrée</th><th>Sortie</th></tr></thead>
            <tbody>
              {paged.items.map((item) => (
                <tr key={`${item.nature}-${item.id}`}>
                  <td>{formatDate(item.date)}</td>
                  <td>{item.nature}{item.aConfirmer && <> <Badge tone="wait">À confirmer</Badge></>}{item.nonRecu && <> <Badge tone="bad">Non reçu</Badge></>}</td>
                  <td className="strong-cell">{item.libelle}{(item.detail || item.reference) && <small className="cell-detail">{[item.detail, item.reference].filter(Boolean).join(" · ")}</small>}</td>
                  <td>{mode(item)}</td>
                  <td>{item.parNom ?? "—"}</td>
                  <td className="strong-cell money-in">{item.sens === "ENTREE" ? formatMoney(item.montant) : ""}</td>
                  <td className="strong-cell money-out">{item.sens === "SORTIE" ? formatMoney(item.montant) : ""}</td>
                </tr>
              ))}
              {!shown.length && <Empty columns={7} loading={!data && !journal.error}>Aucune opération sur cette période.</Empty>}
            </tbody>
          </table>
        </div>
        <PageBar page={paged.page} pageCount={paged.pageCount} total={paged.total} noun="opération(s)" onPage={paged.setPage} />
      </Panel>
    </div>
  );
}
