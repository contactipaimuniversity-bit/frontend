"use client";

import { ReactNode, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { ADD_EXPENSE, ExpenseHost, startOf } from "@/components/expense-window";
import { toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { Filters, LoadingBlock, PageActions, SearchBox, useAllPages, useAutoOpen, useKept, useLoad, useSection } from "@/components/ui-kit";
import { canAccessView, hasAccess } from "@/lib/access";
import { ACCEPTED, AWAITING_APPROVAL, DUE, ExpenseState, TO_FINISH, expenseMark, expensesPath, seesAllExpenses } from "@/lib/expenses";
import { pathForView, queryParam, replaceAddress } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import type { Remark } from "@/lib/students";
import { ExpenseSummary, User, formatDate, formatMoney } from "@/lib/types";

// Les dépenses : la liste de toutes, et celles qui attendent une décision ou
// un paiement. Une ligne s'ouvre toujours dans la même fenêtre.

type Expense = ExpenseSummary & { _offline?: boolean };
type Group = { title: string; rows: Expense[] };

/** Remplace une dépense dans la liste affichée, sans attendre la relecture. */
const replaced = (rows: Expense[] | null, next?: Expense) => rows && (next ? rows.map((expense) => (expense.id === next.id ? next : expense)) : rows);
type PageProps = { user: User | null; refreshSignal: number; /** Ce qui attend a changé : les pastilles du menu suivent. */ onChanged: () => void };
const day = (expense: Expense) => formatDate(expense.dateSoumission ?? expense.dateCreation);
const paidOn = (expense: Expense) => expense.decaissements?.at(-1)?.datePaiement ?? expense.dateCreation;
const amount = (expense: Expense) => (DUE.includes(expense.statut) ? expense.resteAPayer : expense.montantFacture ?? expense.montant);
const search = (rows: Expense[] | null, query: string) => searchIn(rows, query, (expense) => [expense.objet, expense.numero, expense.initiateurNom, expense.fournisseur?.nom, expense.categorie.nom], true);

function ExpenseRows({ rows, marks, detail, onOpen }: { rows: Expense[]; marks?: (expense: Expense) => Remark[]; detail: (expense: Expense) => string; onOpen: (expense: Expense) => void }) {
  return <ListRows faces={false} empty="" onOpen={onOpen} items={rows.map((expense): ListItem<Expense> => ({
    key: expense.id, name: expense.objet, detail: detail(expense), amount: formatMoney(amount(expense)),
    marks: expense._offline ? [{ text: "Pas encore partie", tone: "wait" }] : marks?.(expense) ?? [expenseMark(expense)], row: expense,
  }))} />;
}

/** Des groupes nommés ; un groupe vide ne se montre pas. */
function Groups({ groups, children }: { groups: Group[]; children: (group: Group) => ReactNode }) {
  return groups.filter((group) => group.rows.length).map((group) => <section key={group.title} className="list-group"><h2>{group.title} <b>{group.rows.length}</b></h2>{children(group)}</section>);
}

const EMPTY: Record<ExpenseState, string> = { "en-cours": "Aucune dépense en cours.", payees: "Aucune dépense payée pour l'instant.", refusees: "Aucune dépense refusée ni annulée." };

/** Toutes les dépenses, où qu'elles en soient : celles de tout le monde pour qui les contrôle, les siennes pour les autres. */
export function ExpensesPage({ user, refreshSignal, onChanged }: PageProps) {
  const seesAll = seesAllExpenses(user);
  const canAsk = hasAccess(user, "expenses", "edit");
  const start = startOf(user);
  const [chosen, setChosen] = useKept<ExpenseState | null>("depenses-etat", null);
  const [mine, setMine] = useKept("depenses-miennes", false);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  useAutoOpen("nouveau", () => start && setOpenId(start));
  useAutoOpen("depense", setOpenId);
  const isMine = (expense: Expense) => expense.initiateurId === user?.id;
  const running = useAllPages<Expense>(expensesPath(!seesAll || mine), refreshSignal);
  // Ce qu'un collègue n'a pas encore envoyé, ou doit corriger, ne regarde que lui.
  const current = running.rows?.filter((expense) => !TO_FINISH.includes(expense.statut) || isMine(expense)) ?? null;
  // Rien en cours : les dépenses payées valent mieux qu'une page vide.
  const state = chosen ?? (current && !current.length ? "payees" : "en-cours");
  const past = useAllPages<Expense>(state === "en-cours" ? null : expensesPath(!seesAll || mine, state), refreshSignal);
  const list = state === "en-cours" ? running : past;
  const all = state === "en-cours" ? current : state === "payees" ? past.rows && [...past.rows].sort((a, b) => paidOn(b).localeCompare(paidOn(a))) : past.rows;
  const { rows, near } = search(all, query);
  const groups: Group[] = !rows ? [] : state === "payees" ? [{ title: "Payées", rows }] : state === "refusees" ? [{ title: "Refusées ou annulées", rows }] : [
    { title: "À envoyer ou à corriger", rows: rows.filter((expense) => TO_FINISH.includes(expense.statut)) },
    { title: "À valider", rows: rows.filter((expense) => AWAITING_APPROVAL.includes(expense.statut) && expense.actions.valider) },
    { title: "En attente d'accord", rows: rows.filter((expense) => AWAITING_APPROVAL.includes(expense.statut) && !expense.actions.valider) },
    { title: "Acceptées, pas encore payées", rows: rows.filter((expense) => ACCEPTED.includes(expense.statut)) },
  ];
  const detail = (expense: Expense) => [
    expense.categorie.nom,
    isMine(expense) ? null : `${expense.dateSoumission || expense.statut !== "PAYEE" ? "demandée" : "notée"} par ${expense.initiateurNom}`,
    state === "payees" ? `payée le ${formatDate(paidOn(expense))}` : day(expense),
  ].filter(Boolean).join(", ");
  const open = (expense: Expense) => (expense._offline ? toast("Cette demande partira toute seule dès que la connexion revient.", "info") : setOpenId(expense.id));
  const add = start && <button type="button" className="primary-button compact" onClick={() => setOpenId(start)}><Plus size={18} aria-hidden="true" /> {start === ADD_EXPENSE ? "Ajouter une dépense" : "Demander une dépense"}</button>;
  return (
    <div className="content-scroll">
      <PageActions>{add}</PageActions>
      <div className="list-tools">
        <Filters label="Dépenses à montrer" value={state} onChange={setChosen} choices={[{ value: "en-cours", label: "En cours", count: current?.length || null }, { value: "payees", label: "Payées" }, { value: "refusees", label: "Refusées ou annulées" }]} />
        {(query || (all?.length ?? 0) > 8) && <SearchBox value={query} onChange={setQuery} placeholder="Chercher une dépense" near={near} />}
        {seesAll && canAsk && <label className="check-line inline"><input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} /><span>Seulement les miennes</span></label>}
      </div>
      {list.error && <p className="notice warn">{list.error}</p>}
      {!rows && !list.error && <LoadingBlock lines={8} />}
      <Groups groups={groups}>{(group) => <ExpenseRows rows={group.rows} onOpen={open} detail={detail} marks={state === "payees" ? () => [] : undefined} />}</Groups>
      {rows && !groups.some((group) => group.rows.length) && <div className="list-empty"><p>{query ? "Aucune dépense à ce nom." : EMPTY[state]}</p>{!query && state !== "refusees" && add}</div>}
      <ExpenseHost user={user} openId={openId} onOpen={setOpenId} onChanged={(next, added) => {
        // Une dépense ajoutée est déjà payée : on montre la liste où elle vient d'arriver.
        if (added) setChosen("payees");
        running.setRows(replaced(running.rows, next));
        past.setRows(replaced(past.rows, next));
        running.reload();
        past.reload();
        onChanged();
      }} />
    </div>
  );
}

/** À valider : ce qui attend une décision, puis ce qui est accepté mais pas encore payé. */
export function ExpenseApprovalPage({ user, refreshSignal, onChanged }: PageProps) {
  const pays = hasAccess(user, "expense-payment", "edit");
  const [openId, setOpenId] = useState<string | null>(null);
  useAutoOpen("depense", setOpenId);
  const queue = useLoad<Expense[]>("/depenses/a-valider", refreshSignal);
  const accepted = useLoad<Expense[]>(pays ? "/depenses/a-executer" : null, refreshSignal);
  const error = queue.error || accepted.error;
  const ready = Boolean(queue.data && (!pays || accepted.data));
  const rows = (queue.data ?? []).filter((expense) => AWAITING_APPROVAL.includes(expense.statut));
  const groups: Group[] = !ready ? [] : [
    { title: "À vous de décider", rows: rows.filter((expense) => expense.actions.valider) },
    { title: "Déjà acceptées, à payer", rows: (accepted.data ?? []).filter((expense) => ACCEPTED.includes(expense.statut) && expense.actions.payer) },
    { title: "Attendent quelqu'un d'autre", rows: rows.filter((expense) => !expense.actions.valider) },
  ];
  const marks = (expense: Expense): Remark[] => [
    ...(expense.horsBudget && AWAITING_APPROVAL.includes(expense.statut) ? [{ text: "Dépasse le budget", tone: "bad" as const }] : []),
    ...(expense.statut === "VALIDATION_FINALE" ? [{ text: "Deuxième accord", tone: "wait" as const }] : []),
    ...(expense.statut === "PAYEE_PARTIELLEMENT" ? [expenseMark(expense)] : []),
  ];
  const detail = (expense: Expense) => (AWAITING_APPROVAL.includes(expense.statut) && !expense.actions.valider && expense.actions.blocageValidation) || `Demandée par ${expense.initiateurId === user?.id ? "vous" : expense.initiateurNom}, ${expense.categorie.nom}, ${day(expense)}`;
  return (
    <div className="content-scroll">
      {error && <p className="notice warn">{error}</p>}
      {!ready && !error && <LoadingBlock lines={6} />}
      {ready && !groups[0].rows.length && !groups[1].rows.length && <div className="list-empty"><p>Aucune dépense n&apos;attend votre décision.</p></div>}
      <Groups groups={groups}>{(group) => <ExpenseRows rows={group.rows} marks={marks} onOpen={(expense) => setOpenId(expense.id)} detail={detail} />}</Groups>
      <ExpenseHost user={user} openId={openId} direct onOpen={setOpenId} onChanged={(next) => {
        queue.setData(replaced(queue.data, next));
        accepted.setData(replaced(accepted.data, next));
        queue.reload();
        accepted.reload();
        onChanged();
      }} />
    </div>
  );
}

/** À payer, pour qui paie sans donner les accords. Les autres paient depuis « À valider » : une chose n'a qu'une seule place. */
export function ExpenseExecutionPage({ user, refreshSignal, onChanged }: PageProps) {
  const elsewhere = canAccessView(user, "Validation des dépenses");
  const asked = queryParam("depense");
  useEffect(() => { if (elsewhere) replaceAddress(`${pathForView("Validation des dépenses")}${asked ? `?depense=${asked}` : ""}`); }, [elsewhere, asked]);
  return elsewhere ? <LoadingBlock lines={6} /> : <PaymentQueue user={user} refreshSignal={refreshSignal} onChanged={onChanged} />;
}

/** Ce qui est accepté, rangé par ce qu'il reste à faire. Une ligne s'ouvre sur cette chose à faire. */
function PaymentQueue({ user, refreshSignal, onChanged }: PageProps) {
  const [section, setSection] = useSection(["a-faire", "payees"]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  useAutoOpen("depense", setOpenId);
  const queue = useLoad<Expense[]>("/depenses/a-executer", refreshSignal);
  const paid = useAllPages<Expense>(section === "payees" ? expensesPath(false, "payees") : null, refreshSignal);
  const waiting = queue.data?.filter((expense) => ACCEPTED.includes(expense.statut)) ?? null;
  const all = section === "payees" ? paid.rows : waiting;
  const error = section === "payees" ? paid.error : queue.error;
  const { rows, near } = search(all, query);
  const waitsDelivery = (expense: Expense) => expense.statut === "VALIDEE" && expense.categorie.livraisonRequise;
  const groups: Group[] = !rows ? [] : section === "payees" ? [{ title: "Payées", rows }] : [
    { title: "À payer", rows: rows.filter((expense) => DUE.includes(expense.statut)) },
    { title: "Facture à ajouter", rows: rows.filter((expense) => !DUE.includes(expense.statut) && !waitsDelivery(expense)) },
    { title: "Livraison à noter", rows: rows.filter(waitsDelivery) },
  ];
  const due = (waiting ?? []).filter((expense) => DUE.includes(expense.statut)).reduce((sum, expense) => sum + Number(expense.resteAPayer), 0);
  return (
    <div className="content-scroll">
      <div className="list-tools">
        <Filters label="Dépenses à montrer" value={section} onChange={setSection} choices={[{ value: "a-faire", label: "À faire" }, { value: "payees", label: "Payées" }]} />
        {(query || (all?.length ?? 0) > 8) && <SearchBox value={query} onChange={setQuery} placeholder="Chercher une dépense" near={near} />}
      </div>
      {error && <p className="notice warn">{error}</p>}
      {!rows && !error && <LoadingBlock lines={6} />}
      {section === "a-faire" && due > 0 && !query && <p className="big-money"><strong>{formatMoney(due)}</strong> à payer aux fournisseurs</p>}
      <Groups groups={groups}>{(group) => <ExpenseRows rows={group.rows} marks={(expense) => (expense.statut === "PAYEE_PARTIELLEMENT" ? [expenseMark(expense)] : [])} onOpen={(expense) => setOpenId(expense.id)} detail={(expense) => [expense.fournisseur?.nom, `demandée par ${expense.initiateurNom}`, day(expense)].filter(Boolean).join(", ")} />}</Groups>
      {rows && !rows.length && <div className="list-empty"><p>{query ? "Aucune dépense à ce nom." : section === "payees" ? "Aucune dépense payée pour l'instant." : "Rien à recevoir ni à payer."}</p></div>}
      <ExpenseHost user={user} openId={openId} direct={section === "a-faire"} onOpen={setOpenId} onChanged={(next) => { queue.setData(replaced(queue.data, next)); queue.reload(); paid.reload(); onChanged(); }} />
    </div>
  );
}
