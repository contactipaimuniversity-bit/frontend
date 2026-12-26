"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ADD_EXPENSE, ExpenseHost, startOf } from "@/components/expense-window";
import { toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { Filters, PageActions, SearchBox, useAllPages, useAutoOpen, useKept } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { ExpenseFilter, decidesExpenses, expenseMark, expensesPath, inFilter, seesAllExpenses } from "@/lib/expenses";
import { localDay } from "@/lib/periods";
import { searchIn } from "@/lib/search-match";
import { ExpenseSummary, User, formatDate, formatMoney } from "@/lib/types";

// Les dépenses : une seule liste, validées ou pas. L'étiquette de couleur dit où
// en est chacune, et le tri au-dessus ne garde que celles qu'on cherche.

type Expense = ExpenseSummary & { _offline?: boolean };

/** Le jour écrit sur la ligne : celui du paiement si elle est validée, sinon celui de la demande. */
const dayOf = (expense: Expense) => (expense.statut === "PAYEE" && expense.decaissements?.at(-1)?.datePaiement) || expense.dateSoumission || expense.dateCreation;

const EMPTY: Record<ExpenseFilter, string> = {
  toutes: "Aucune dépense ici.",
  "a-valider": "Rien à valider : toutes les demandes ont eu leur réponse.",
  validees: "Aucune dépense validée pour l'instant.",
  refusees: "Aucune dépense refusée ni annulée.",
};

/** Les dépenses de tout le monde pour qui les contrôle, les siennes pour les autres. */
export function ExpensesPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; /** Ce qui attend a changé : les chiffres du menu suivent. */ onChanged: () => void }) {
  const list = useAllPages<Expense>(expensesPath(user), refreshSignal);
  const [filter, setFilter] = useKept<ExpenseFilter>("depenses:tri", "toutes");
  const [query, setQuery] = useKept("depenses:recherche", "");
  const [mine, setMine] = useKept("depenses:miennes", false);
  const [openId, setOpenId] = useState<string | null>(null);
  const show = (next: ExpenseFilter) => { setFilter(next); setQuery(""); };
  const start = startOf(user);
  useAutoOpen("nouveau", () => start && setOpenId(start));
  useAutoOpen("depense", setOpenId);
  useAutoOpen("etat", (value) => { if (value in EMPTY) show(value as ExpenseFilter); });

  const decides = decidesExpenses(user);
  const isMine = (expense: Expense) => expense.initiateurId === user?.id;
  // Ce qu'un collègue n'a pas encore envoyé ne regarde que lui.
  const all = (list.rows ?? [])
    .filter((expense) => isMine(expense) || (!mine && expense.statut !== "BROUILLON"))
    .sort((a, b) => localDay(dayOf(b)).localeCompare(localDay(dayOf(a))));
  // Une recherche regarde partout, comme dans les autres listes.
  const searching = Boolean(query.trim());
  const { rows, near } = searchIn(searching ? all : all.filter((expense) => inFilter(filter, expense.statut)), query, (expense) => [expense.objet, expense.numero, expense.initiateurNom, expense.fournisseur?.nom, expense.categorie.nom], true);
  // « À valider » compte ce que cette personne peut décider : le même nombre que sur l'onglet.
  const count = (key: ExpenseFilter) => (list.rows ? all.filter((expense) => (key === "a-valider" && decides ? expense.actions.valider : inFilter(key, expense.statut))).length : null);
  const grouped = filter === "a-valider" && !searching;
  const groups = !grouped ? [] : [
    { title: "À vous de décider", rows: rows.filter((expense) => expense.actions.valider) },
    { title: "À envoyer", rows: rows.filter((expense) => expense.statut === "BROUILLON") },
    { title: decides ? "Attendent quelqu'un d'autre" : "En attente d'accord", rows: rows.filter((expense) => expense.statut !== "BROUILLON" && !expense.actions.valider) },
  ].filter((group) => group.rows.length);
  const items = (expenses: Expense[]) => expenses.map((expense): ListItem<Expense> => ({
    key: expense.id,
    name: expense.objet,
    detail: [
      expense.categorie.nom,
      isMine(expense) ? null : `${expense.dateSoumission ? "demandée" : "notée"} par ${expense.initiateurNom}`,
      expense.statut === "VALIDATION_FINALE" && expense.actions.valider ? "premier accord donné" : null,
      `${expense.statut === "PAYEE" ? "payée le " : ""}${formatDate(dayOf(expense))}`,
    ].filter(Boolean).join(", "),
    marks: expense._offline ? [{ text: "Pas encore partie", tone: "wait" }] : [
      ...(grouped && decides && expense.horsBudget && expense.statut !== "BROUILLON" ? [{ text: "Dépasse le budget", tone: "bad" as const }] : []),
      expenseMark(expense),
    ],
    amount: formatMoney(expense.montantFacture ?? expense.montant),
    row: expense,
  }));
  const open = (expense: Expense) => (expense._offline ? toast("Cette demande partira toute seule dès que la connexion revient.", "info") : setOpenId(expense.id));
  const add = start && <button type="button" className="primary-button compact" onClick={() => setOpenId(start)}><Plus size={18} aria-hidden="true" /> {start === ADD_EXPENSE ? "Ajouter une dépense" : "Demander une dépense"}</button>;
  const nothing = searching ? `Aucune dépense ne correspond à « ${query.trim()} ».` : !list.rows?.length ? "Aucune dépense pour l'instant." : filter === "a-valider" && !decides ? "Toutes vos demandes ont eu leur réponse." : EMPTY[filter];
  return (
    <div className="content-scroll">
      <PageActions>{add}</PageActions>
      <div className="list-tools">
        {(searching || (list.rows?.length ?? 0) > 8) && <SearchBox value={query} onChange={setQuery} placeholder="Chercher une dépense" near={near} />}
        <Filters label="Lesquelles ?" value={searching ? "" : filter} onChange={show} choices={[{ value: "toutes", label: "Toutes", count: count("toutes") }, { value: "a-valider", label: decides ? "À valider" : "Pas encore validées", count: count("a-valider") }, { value: "validees", label: "Validées", count: count("validees") }, { value: "refusees", label: "Refusées ou annulées", count: count("refusees") }]} />
        {seesAllExpenses(user) && hasAccess(user, "expenses", "edit") && <label className="check-line inline"><input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} /><span>Seulement les miennes</span></label>}
      </div>
      {list.error && <p className="notice warn">{list.error}</p>}
      {groups.length > 0 ? groups.map((group) => (
        <section key={group.title} className="list-group"><h2>{group.title} <b>{group.rows.length}</b></h2><ListRows faces={false} items={items(group.rows)} onOpen={open} empty={null} /></section>
      )) : (list.rows || !list.error) && (
        <ListRows key={`${filter}|${query}|${mine}`} faces={false} items={list.rows && items(rows)} onOpen={open} empty={<><p>{nothing}</p>{!searching && !list.rows?.length && add}</>} />
      )}
      <ExpenseHost user={user} openId={openId} onOpen={setOpenId} onChanged={(next) => {
        // Ce qu'on vient d'ajouter doit se voir : la liste se montre en entier.
        if (next && !list.rows?.some((expense) => expense.id === next.id)) show("toutes");
        // La ligne change aussitôt de couleur, sans attendre la relecture.
        if (next && list.rows) list.setRows(list.rows.map((expense) => (expense.id === next.id ? next : expense)));
        list.reload();
        onChanged();
      }} />
    </div>
  );
}
