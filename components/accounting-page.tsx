"use client";

import { useState } from "react";
import { Plus, Printer, SlidersHorizontal } from "lucide-react";
import { AccountWindow, EntryForm, EntryWindow, NewAccountWindow } from "@/components/accounting-windows";
import { toast } from "@/components/feedback";
import { WhoOwesPanel } from "@/components/payments-page";
import { PeriodPicker } from "@/components/period-picker";
import { ListItem, ListRows } from "@/components/student-rows";
import { Filters, LoadingBlock, PageActions, PageBar, SearchBox, messageOf, useAutoOpen, useKept, useLoad, useSection, useTyped } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { ACCOUNT_GROUPS, Account, AccountAmount, Balance, Entry, EntryPage, PLACES, Statements, accountTexts, entryName, entryTotal, owes, plainBalance, rangeQuery, yearPeriods } from "@/lib/accounting";
import { budgetYearName } from "@/lib/expenses";
import { tablePdf } from "@/lib/pdf-docs";
import { Scale, dayText, localDay, periodOf } from "@/lib/periods";
import { searchIn } from "@/lib/search-match";
import { FiscalYear, User, formatMoney } from "@/lib/types";

// La comptabilité : les écritures une par une, les comptes avec ce qu'il y a
// dedans, et le résultat de l'école. Presque tout s'écrit seul.

type Section = "journal" | "comptes" | "etats" | "balance" | "livre" | "plan" | "recouvrement";

export function AccountingPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const [section] = useSection<Section>(["journal", "comptes", "etats", "balance", "livre", "plan", "recouvrement"]);
  return (
    <div className="content-scroll" key={section}>
      {section === "journal" ? <EntriesPanel user={user} signal={refreshSignal} />
        : section === "etats" ? <ResultPanel signal={refreshSignal} />
        : section === "recouvrement" ? <WhoOwesPanel user={user} refreshSignal={refreshSignal} onChanged={onChanged} />
        : <AccountsPanel user={user} signal={refreshSignal} />}
    </div>
  );
}

const printing = (task: Promise<unknown>) => void task.catch((failure) => toast(messageOf(failure, "Le document n'a pas pu être préparé."), "error"));

/** Le mois ou l'année qu'on regarde ; le même choix pour les comptes et le résultat. */
function useSpan(signal: number) {
  const years = useLoad<FiscalYear[]>("/finances/exercices", signal);
  const [choice, setChoice] = useKept<{ scale: Scale; day: string }>("compta:periode", { scale: "annee", day: localDay() });
  const known = yearPeriods(years.data);
  const period = periodOf(choice.scale, choice.day, known);
  const name = choice.scale === "annee" ? budgetYearName(period.debut, period.fin) : period.label;
  return { period, name, picker: <PeriodPicker scale={choice.scale} day={choice.day} scales={["mois", "annee"]} years={known} onChange={(scale, day) => setChoice({ scale, day })} /> };
}

// ---------- Écritures ----------

function EntriesPanel({ user, signal }: { user: User | null; signal: number }) {
  const canEdit = hasAccess(user, "accounting", "edit");
  const [state, setState] = useKept<"" | "BROUILLON">("ecritures:etat", "");
  const [query, setQuery] = useKept("ecritures:recherche", "");
  const [filters, setFilters] = useState(false);
  const [place, setPlace] = useState("");
  const [range, setRange] = useState<[string, string]>(["", ""]);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Entry | null>(null);
  const [adding, setAdding] = useState(false);
  useAutoOpen("etat", () => { setQuery(""); setState("BROUILLON"); });
  const search = useTyped(query, () => setPage(1));
  const params = new URLSearchParams({ page: String(page), limit: "40" });
  if (state) params.set("statut", state);
  if (search) params.set("q", search);
  if (place) params.set("journal", place);
  if (range[0]) params.set("du", new Date(`${range[0]}T00:00:00`).toISOString());
  if (range[1]) params.set("au", new Date(`${range[1]}T23:59:59.999`).toISOString());
  const entries = useLoad<EntryPage>(`/comptabilite/journal?${params}`, signal);
  const drafts = useLoad<EntryPage>("/comptabilite/journal?statut=BROUILLON&page=1&limit=1", signal);
  const waiting = drafts.data?.meta.total ?? 0;
  const reload = () => { entries.reload(); drafts.reload(); };
  const reset = (apply: () => void) => { setPage(1); apply(); };
  const meta = entries.data?.meta;
  const busy = entries.pending || query.trim() !== search;
  const { near } = searchIn(busy ? null : entries.data?.data, search, (entry) => [entryName(entry.libelle), entry.numero, entry.reference]);
  const rows = entries.data?.data.map((entry): ListItem<Entry> => ({
    key: entry.id,
    lead: dayText(localDay(entry.date), { day: "numeric", month: "short" }),
    name: entryName(entry.libelle),
    detail: `${PLACES[entry.journal] ?? entry.journal} · n° ${entry.numero}`,
    marks: entry.statut === "BROUILLON" ? [{ text: "À valider", tone: "wait" }] : entry.extourneParId ? [{ text: "Annulée", tone: "off" }] : [],
    amount: formatMoney(entryTotal(entry)),
    row: entry,
  })) ?? null;
  return (
    <>
      <PageActions>{canEdit && <button type="button" className="primary-button compact" onClick={() => setAdding(true)}><Plus size={18} aria-hidden="true" /> Ajouter une écriture</button>}</PageActions>
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Nom, numéro ou pièce" near={near} busy={busy} />
        {(waiting > 0 || state) && <Filters label="Lesquelles ?" value={state} onChange={(value) => reset(() => setState(value))} choices={[{ value: "", label: "Toutes" }, { value: "BROUILLON", label: "À valider", count: waiting }]} />}
        <button type="button" className="secondary-button" aria-expanded={filters} onClick={() => { setFilters(!filters); if (filters) reset(() => { setPlace(""); setRange(["", ""]); }); }}><SlidersHorizontal size={17} aria-hidden="true" /> {filters ? "Moins de choix" : "Plus de choix"}</button>
      </div>
      {filters && (
        <div className="list-filters">
          <div className="form-grid three">
            <label>Où l&apos;argent a bougé<select value={place} onChange={(event) => reset(() => setPlace(event.target.value))}><option value="">Partout</option>{Object.entries(PLACES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
            <label>Du<input type="date" max={range[1] || undefined} value={range[0]} onChange={(event) => reset(() => setRange([event.target.value, range[1]]))} /></label>
            <label>Au<input type="date" min={range[0] || undefined} value={range[1]} onChange={(event) => reset(() => setRange([range[0], event.target.value]))} /></label>
          </div>
        </div>
      )}
      {entries.error && !entries.data && <p className="notice warn">{entries.error}</p>}
      <ListRows key={`${params}`} items={entries.error && !rows ? [] : rows} onOpen={setOpen} faces={false} step={40}
        empty={<p>{search ? `Aucune écriture ne correspond à « ${search} ».` : state ? "Il n'y a plus rien à valider." : "Aucune écriture pour l'instant : elles s'écrivent seules à chaque paiement, dépense ou paie."}</p>} />
      {meta && <PageBar page={meta.page} pageCount={meta.totalPages} total={meta.total} noun="écritures" onPage={setPage} />}
      {open && <EntryWindow user={user} entry={open} canEdit={canEdit} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); reload(); }} />}
      {adding && <EntryForm onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
    </>
  );
}

// ---------- Comptes ----------

type Line = Account & { debit: number; credit: number; solde: number; used: boolean };

function AccountsPanel({ user, signal }: { user: User | null; signal: number }) {
  const canEdit = hasAccess(user, "accounting", "edit");
  const { period, name, picker } = useSpan(signal);
  const accounts = useLoad<Account[]>("/comptabilite/comptes", signal);
  const balance = useLoad<Balance>(`/comptabilite/balance?${rangeQuery(period)}`, signal);
  const [query, setQuery] = useKept("comptes:recherche", "");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const totals = balance.data?.totaux;
  const uneven = Boolean(totals && Math.abs(totals.debit - totals.credit) >= 0.01);
  const lineOf = new Map((balance.data?.lignes ?? []).map((line) => [line.compteId, line]));
  const all = accounts.data && balance.data
    ? accounts.data.map((account): Line => {
        const line = lineOf.get(account.id);
        return { ...account, debit: line?.debit ?? 0, credit: line?.credit ?? 0, solde: (line?.soldeDebiteur ?? 0) - (line?.soldeCrediteur ?? 0), used: Boolean(line) };
      })
    : null;
  const typed = query.trim();
  const { rows: matches, near } = searchIn(all, typed, accountTexts, true);
  const found = typed ? matches : null;
  const itemOf = (line: Line): ListItem<Line> => ({
    key: line.id,
    name: line.libelle,
    detail: `Compte ${line.numero}`,
    marks: line.actif ? [] : [{ text: "Plus utilisé", tone: "off" }],
    amount: line.used ? formatMoney(plainBalance(line.classe, line.solde)) : "",
    side: owes(line.classe, line.solde),
    row: line,
  });
  const group = (lines: Line[]) => <ListRows items={lines.map(itemOf)} onOpen={(line) => setOpenId(line.id)} faces={false} empty={<p>Aucun compte.</p>} />;
  const quiet = all?.filter((line) => !line.used) ?? [];
  const opened = all?.find((line) => line.id === openId);
  const print = () => balance.data && printing(tablePdf({
    title: "BALANCE DES COMPTES",
    subtitle: period.label,
    fileName: `balance-${period.debut}.pdf`,
    columns: [{ label: "Compte", width: 18 }, { label: "Nom", width: 62 }, { label: "Débit", width: 25, align: "right" }, { label: "Crédit", width: 25, align: "right" }, { label: "Solde débiteur", width: 25, align: "right" }, { label: "Solde créditeur", width: 25, align: "right" }],
    rows: [
      ...balance.data.lignes.map((line) => [line.numero, line.libelle, formatMoney(line.debit), formatMoney(line.credit), line.soldeDebiteur ? formatMoney(line.soldeDebiteur) : "", line.soldeCrediteur ? formatMoney(line.soldeCrediteur) : ""]),
      ["", "TOTAL", formatMoney(balance.data.totaux.debit), formatMoney(balance.data.totaux.credit), formatMoney(balance.data.totaux.soldeDebiteur), formatMoney(balance.data.totaux.soldeCrediteur)],
    ],
  }));
  const error = accounts.error || balance.error;
  return (
    <>
      <PageActions>
        <button type="button" className="secondary-button" disabled={!balance.data?.lignes.length} onClick={print}><Printer size={18} aria-hidden="true" /> Imprimer la balance</button>
        {canEdit && <button type="button" className="secondary-button" onClick={() => setAdding(true)}><Plus size={18} aria-hidden="true" /> Ajouter un compte</button>}
      </PageActions>
      <div className="list-tools">
        {picker}
        <SearchBox value={query} onChange={setQuery} placeholder="Nom ou numéro du compte" near={near} />
      </div>
      {error && !all && <p className="notice warn">{error}</p>}
      {uneven && totals && <p className="notice warn"><span>Les débits ({formatMoney(totals.debit)}) et les crédits ({formatMoney(totals.credit)}) ne sont pas égaux : une écriture est à revoir.</span></p>}
      {!all ? !error && <LoadingBlock lines={8} /> : found ? group(found) : (
        <>
          {ACCOUNT_GROUPS.map(({ classe, nom }) => {
            const lines = all.filter((line) => line.used && line.classe === classe);
            return lines.length > 0 && <section className="list-group" key={classe}><h2>{nom} <b>{lines.length}</b></h2>{group(lines)}</section>;
          })}
          {quiet.length === all.length && <p className="quiet-note">Aucun compte n&apos;a bougé en {name}.</p>}
          {quiet.length > 0 && <details className="sheet-more"><summary>Comptes qui n&apos;ont pas servi ({quiet.length})</summary>{group(quiet)}</details>}
        </>
      )}
      {opened && <AccountWindow account={opened} period={period} canEdit={canEdit} onClose={() => setOpenId(null)} onChanged={accounts.reload} />}
      {adding && <NewAccountWindow known={accounts.data ?? []} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); accounts.reload(); }} />}
    </>
  );
}

// ---------- Résultat et bilan ----------

const Amounts = ({ items, total, name }: { items: AccountAmount[]; total: number; name: string }) => (
  <ul className="unit-lines money">
    {items.map((item) => <li key={`${item.numero}${item.libelle}`}><span><strong>{item.libelle}</strong><small>Compte {item.numero}</small></span><b>{formatMoney(item.montant)}</b></li>)}
    <li className="total"><span><strong>{name}</strong></span><b>{formatMoney(total)}</b></li>
  </ul>
);

function ResultPanel({ signal }: { signal: number }) {
  const { period, name, picker } = useSpan(signal);
  const statements = useLoad<Statements>(`/comptabilite/etats?${rangeQuery(period)}`, signal);
  const data = statements.data;
  if (!data) return <><div className="list-tools">{picker}</div>{statements.error ? <p className="notice warn">{statements.error}</p> : <LoadingBlock lines={7} />}</>;
  const { resultat, bilan, tresorerie } = data;
  const cash = tresorerie.caisse + tresorerie.banque + tresorerie.mobileMoney;
  const debts = ([["Fournisseurs", tresorerie.dettesFournisseurs], ["Salaires", tresorerie.dettesPersonnel], ["Cotisations et impôts", tresorerie.dettesSociales]] as Array<[string, number]>).filter(([, value]) => Math.abs(value) >= 1);
  const due = debts.reduce((total, [, value]) => total + value, 0);
  const passif = [...bilan.passif, { numero: "13", libelle: bilan.resultat < 0 ? "Perte de la période" : "Bénéfice de la période", montant: bilan.resultat }];
  const print = () => {
    const parts: Array<[string, AccountAmount[], string, number]> = [
      ["RECETTES", resultat.produits, "TOTAL DES RECETTES", resultat.totalProduits],
      ["DÉPENSES", resultat.charges, "TOTAL DES DÉPENSES", resultat.totalCharges],
      ["CE QUE L'ÉCOLE POSSÈDE (ACTIF)", bilan.actif, "TOTAL DE L'ACTIF", bilan.totalActif],
      ["CE QU'ELLE DOIT, ET SON RÉSULTAT (PASSIF)", passif, "TOTAL DU PASSIF", bilan.totalPassif],
    ];
    const rows: string[][] = [];
    const groupRows: number[] = [];
    for (const [title, items, totalName, total] of parts) {
      groupRows.push(rows.length);
      rows.push([title]);
      rows.push(...items.map((item) => [item.numero, item.libelle, formatMoney(item.montant)]), ["", totalName, formatMoney(total)]);
    }
    printing(tablePdf({
      title: "RÉSULTAT ET BILAN",
      subtitle: `${period.label} · ${resultat.resultat < 0 ? "perte" : "bénéfice"} de ${formatMoney(Math.abs(resultat.resultat))}`,
      fileName: `resultat-${period.debut}.pdf`,
      columns: [{ label: "Compte", width: 22 }, { label: "Nom", width: 118 }, { label: "Montant", width: 40, align: "right" }],
      rows,
      groupRows,
    }));
  };
  return (
    <>
      <PageActions><button type="button" className="secondary-button" onClick={print}><Printer size={18} aria-hidden="true" /> Imprimer</button></PageActions>
      <div className="list-tools">{picker}</div>
      <p className="big-money">{period.fin >= localDay() ? "Depuis le" : "Du"} {dayText(period.debut, { day: "numeric", month: "long" })}{period.fin >= localDay() ? "" : ` au ${dayText(period.fin)}`}, l&apos;école a {resultat.resultat < 0 ? "perdu" : "gagné"} <strong className={resultat.resultat < 0 ? "tone-bad" : undefined}>{formatMoney(Math.abs(resultat.resultat))}</strong></p>
      <ul className="unit-lines money">
        <li><span><strong>Recettes</strong><small>Ce que les étudiants ont payé, et le reste</small></span><b>{formatMoney(resultat.totalProduits)}</b></li>
        <li><span><strong>Dépenses</strong><small>Achats, factures et salaires</small></span><b>− {formatMoney(resultat.totalCharges)}</b></li>
        <li className="total"><span><strong>{resultat.resultat < 0 ? "Perte" : "Bénéfice"}</strong></span><b>{formatMoney(Math.abs(resultat.resultat))}</b></li>
      </ul>
      <section className="sheet-part">
        <h2>{period.fin >= localDay() ? "L'argent disponible aujourd'hui" : `L'argent disponible à la fin de ${name}`}</h2>
        <ul className="unit-lines money">
          <li><span><strong>Caisse</strong></span><b>{formatMoney(tresorerie.caisse)}</b></li>
          <li><span><strong>Banque</strong></span><b>{formatMoney(tresorerie.banque)}</b></li>
          <li><span><strong>Mobile money</strong></span><b>{formatMoney(tresorerie.mobileMoney)}</b></li>
          <li className="total"><span><strong>En tout</strong></span><b>{formatMoney(cash)}</b></li>
        </ul>
        {debts.length > 0 && (
          <>
            <p className="quiet-note">Mais l&apos;école doit encore payer {formatMoney(due)} :</p>
            <ul className="unit-lines money">{debts.map(([label, value]) => <li key={label}><span><strong>{label}</strong></span><b>{formatMoney(value)}</b></li>)}</ul>
          </>
        )}
      </section>
      <details className="sheet-more">
        <summary>Voir le détail, compte par compte</summary>
        <section className="sheet-part"><h2>Recettes</h2><Amounts items={resultat.produits} total={resultat.totalProduits} name="Total des recettes" /></section>
        <section className="sheet-part"><h2>Dépenses</h2><Amounts items={resultat.charges} total={resultat.totalCharges} name="Total des dépenses" /></section>
        <section className="sheet-part"><h2>Ce que l&apos;école possède (actif)</h2><Amounts items={bilan.actif} total={bilan.totalActif} name="Total de l'actif" /></section>
        <section className="sheet-part"><h2>Ce qu&apos;elle doit, et son résultat (passif)</h2><Amounts items={passif} total={bilan.totalPassif} name="Total du passif" /></section>
      </details>
    </>
  );
}
