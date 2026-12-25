"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ExpenseHost, NEW_EXPENSE } from "@/components/expense-window";
import { toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { Filters, LoadingBlock, PageActions, SearchBox, useAllPages, useAutoOpen, useKept, useLoad, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { ACCEPTED, AWAITING_APPROVAL, DUE, TO_FINISH, expenseMark, expensesPath, seesAllExpenses } from "@/lib/expenses";
import { searchIn } from "@/lib/search-match";
import type { Remark } from "@/lib/students";
import { ExpenseSummary, User, formatDate, formatMoney } from "@/lib/types";

// Les dépenses, vues par chacun : ce que je demande, ce qui attend mon accord,
// ce que je dois payer. Une ligne s'ouvre toujours dans la même fenêtre.

type Expense = ExpenseSummary & { _offline?: boolean };
type Group = { title: string; rows: Expense[] };

/** Remplace une dépense dans la liste affichée, sans attendre la relecture. */
const replaced = (rows: Expense[] | null, next?: Expense) => rows && (next ? rows.map((expense) => (expense.id === next.id ? next : expense)) : rows);
const day = (expense: Expense) => formatDate(expense.dateSoumission ?? expense.dateCreation);
const amount = (expense: Expense) => (DUE.includes(expense.statut) ? expense.resteAPayer : expense.montantFacture ?? expense.montant);

function ExpenseRows({ rows, marks, detail, onOpen }: { rows: Expense[]; marks?: (expense: Expense) => Remark[]; detail: (expense: Expense) => string; onOpen: (expense: Expense) => void }) {
  return <ListRows faces={false} empty="" onOpen={onOpen} items={rows.map((expense): ListItem<Expense> => ({
    key: expense.id, name: expense.objet, detail: detail(expense), amount: formatMoney(amount(expense)),
    marks: expense._offline ? [{ text: "Pas encore partie", tone: "wait" }] : marks?.(expense) ?? [expenseMark(expense)], row: expense,
  }))} />;
}

/** Des groupes nommés ; un groupe vide ne se montre pas. */
function Groups({ groups, children }: { groups: Group[]; children: (group: Group) => React.ReactNode }) {
  return groups.filter((group) => group.rows.length).map((group) => <section key={group.title} className="list-group"><h2>{group.title} <b>{group.rows.length}</b></h2>{children(group)}</section>);
}

/** Demandes de dépense : demander, puis suivre où en est chaque demande. */
export function ExpensesPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const seesAll = seesAllExpenses(user);
  const canAsk = hasAccess(user, "expenses", "edit");
  const [finished, setFinished] = useKept("depenses-terminees", false);
  const [mine, setMine] = useKept("depenses-miennes", false);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  useAutoOpen("nouveau", () => setOpenId(NEW_EXPENSE));
  useAutoOpen("depense", setOpenId);
  const list = useAllPages<Expense>(expensesPath(!seesAll || mine, finished), refreshSignal);
  const isMine = (expense: Expense) => expense.initiateurId === user?.id;
  const { rows, near } = searchIn(list.rows, query, (expense) => [expense.objet, expense.numero, expense.initiateurNom, expense.fournisseur?.nom, expense.categorie.nom], true);
  const groups: Group[] = !rows ? [] : finished ? [{ title: "Terminées", rows: rows.filter((expense) => expense.statut !== "REJETEE" || !isMine(expense)) }] : [
    { title: "À envoyer ou à corriger", rows: rows.filter((expense) => TO_FINISH.includes(expense.statut) && isMine(expense)) },
    { title: "En attente d'accord", rows: rows.filter((expense) => AWAITING_APPROVAL.includes(expense.statut)) },
    { title: "Acceptées", rows: rows.filter((expense) => ACCEPTED.includes(expense.statut)) },
  ];
  const open = (expense: Expense) => (expense._offline ? toast("Cette demande partira toute seule dès que la connexion revient.", "info") : setOpenId(expense.id));
  const ask = canAsk && <button type="button" className="primary-button compact" onClick={() => setOpenId(NEW_EXPENSE)}><Plus size={18} aria-hidden="true" /> Demander une dépense</button>;
  return (
    <div className="content-scroll">
      <PageActions>{ask}</PageActions>
      <div className="list-tools">
        <Filters label="Demandes à montrer" value={finished ? "terminees" : "en-cours"} onChange={(value) => setFinished(value === "terminees")} choices={[{ value: "en-cours", label: "En cours" }, { value: "terminees", label: "Terminées" }]} />
        {(query || (list.rows?.length ?? 0) > 8) && <SearchBox value={query} onChange={setQuery} placeholder="Chercher une dépense" near={near} />}
        {seesAll && canAsk && <label className="check-line inline"><input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} /><span>Seulement les miennes</span></label>}
      </div>
      {list.error && <p className="notice warn">{list.error}</p>}
      {!rows && !list.error && <LoadingBlock lines={8} />}
      <Groups groups={groups}>{(group) => <ExpenseRows rows={group.rows} onOpen={open} detail={(expense) => [expense.categorie.nom, isMine(expense) ? null : `demandée par ${expense.initiateurNom}`, day(expense)].filter(Boolean).join(", ")} />}</Groups>
      {rows && !groups.some((group) => group.rows.length) && <div className="list-empty"><p>{query ? "Aucune dépense à ce nom." : finished ? "Aucune demande terminée pour l'instant." : "Aucune demande en cours."}</p>{!query && !finished && ask}</div>}
      <ExpenseHost user={user} openId={openId} onOpen={setOpenId} onChanged={(next) => { list.setRows(replaced(list.rows, next)); list.reload(); }} />
    </div>
  );
}

/** À valider : les demandes qui attendent un accord, d'abord celles que je peux décider. */
export function ExpenseApprovalPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const [openId, setOpenId] = useState<string | null>(null);
  useAutoOpen("depense", setOpenId);
  const queue = useLoad<Expense[]>("/depenses/a-valider", refreshSignal);
  const rows = (queue.data ?? []).filter((expense) => AWAITING_APPROVAL.includes(expense.statut));
  const mine = rows.filter((expense) => expense.actions.valider);
  const groups: Group[] = [{ title: "À vous de décider", rows: mine }, { title: "Attendent quelqu'un d'autre", rows: rows.filter((expense) => !expense.actions.valider) }];
  const marks = (expense: Expense): Remark[] => [
    ...(expense.horsBudget ? [{ text: "Dépasse le budget", tone: "bad" as const }] : []),
    ...(expense.statut === "VALIDATION_FINALE" ? [{ text: "Deuxième accord", tone: "wait" as const }] : []),
  ];
  return (
    <div className="content-scroll">
      {queue.error && <p className="notice warn">{queue.error}</p>}
      {!queue.data && !queue.error && <LoadingBlock lines={6} />}
      {queue.data && !mine.length && <div className="list-empty"><p>Aucune demande n&apos;attend votre accord.</p></div>}
      <Groups groups={groups}>{(group) => <ExpenseRows rows={group.rows} marks={marks} onOpen={(expense) => setOpenId(expense.id)} detail={(expense) => (expense.actions.valider ? `Demandée par ${expense.initiateurNom}, ${expense.categorie.nom}, ${day(expense)}` : expense.actions.blocageValidation ?? `Demandée par ${expense.initiateurNom}`)} />}</Groups>
      <ExpenseHost user={user} openId={openId} onOpen={setOpenId} onChanged={(next) => { queue.setData(replaced(queue.data, next)); queue.reload(); }} />
    </div>
  );
}

/** À payer : ce qui est accepté, rangé par ce qu'il reste à faire. Une ligne s'ouvre sur cette chose à faire. */
export function ExpenseExecutionPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const [section, setSection] = useSection(["a-faire", "payees"]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  useAutoOpen("depense", setOpenId);
  const queue = useLoad<Expense[]>("/depenses/a-executer", refreshSignal);
  const paid = useAllPages<Expense>(section === "payees" ? "/depenses?vue=toutes&statut=PAYEE" : null, refreshSignal);
  const waiting = queue.data?.filter((expense) => ACCEPTED.includes(expense.statut)) ?? null;
  const all = section === "payees" ? paid.rows : waiting;
  const error = section === "payees" ? paid.error : queue.error;
  const { rows, near } = searchIn(all, query, (expense) => [expense.objet, expense.numero, expense.initiateurNom, expense.fournisseur?.nom, expense.categorie.nom], true);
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
      <ExpenseHost user={user} openId={openId} direct={section === "a-faire"} onOpen={setOpenId} onChanged={(next) => { queue.setData(replaced(queue.data, next)); queue.reload(); paid.reload(); }} />
    </div>
  );
}
