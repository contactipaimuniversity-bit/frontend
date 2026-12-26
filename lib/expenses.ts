import { hasAccess } from "@/lib/access";
import { localDay } from "@/lib/periods";
import type { Remark } from "@/lib/students";
import { ExpenseActions, ExpenseDetail, ExpenseSummary, FiscalYear, User, formatDate } from "@/lib/types";
import { de } from "@/lib/words";

// Une dépense, de la demande au paiement : où elle en est, qui doit agir, et
// la seule chose à faire maintenant. Tous les écrans de dépenses lisent ceci.

/** Où en est la dépense, en deux ou trois mots ; quand c'est à cette personne d'agir, ce qu'elle a à faire. */
export function expenseMark({ statut, actions }: Pick<ExpenseSummary, "statut"> & { actions?: ExpenseActions }): Remark {
  switch (statut) {
    case "BROUILLON": return { text: "Pas envoyée", tone: "off" };
    case "SOUMISE": return { text: actions?.valider ? "À valider" : "Attend un accord", tone: "wait" };
    case "VALIDATION_FINALE": return { text: actions?.valider ? "À valider" : "Attend un 2e accord", tone: "wait" };
    case "PAYEE_PARTIELLEMENT": return { text: "Payée en partie", tone: "bad" };
    case "PAYEE": return { text: "Payée", tone: "ok" };
    case "REJETEE": return { text: "Refusée", tone: "bad" };
    case "ANNULEE": return { text: "Annulée", tone: "off" };
    default: return actions?.payer ? { text: "À payer", tone: "bad" } : actions?.receptionner ? { text: "Livraison à noter", tone: "wait" } : actions?.facturer ? { text: "Facture à ajouter", tone: "wait" } : { text: "Pas encore payée", tone: "wait" };
  }
}

export const AWAITING_APPROVAL = ["SOUMISE", "VALIDATION_FINALE"];
export const ACCEPTED = ["VALIDEE", "RECEPTIONNEE", "FACTUREE", "PAYEE_PARTIELLEMENT"];
export const TO_FINISH = ["BROUILLON", "REJETEE"];
export const DUE = ["FACTUREE", "PAYEE_PARTIELLEMENT"];

export type ExpenseState = "en-cours" | "payees" | "refusees";
const STATES: Record<ExpenseState, string[]> = { "en-cours": [...TO_FINISH, ...AWAITING_APPROVAL, ...ACCEPTED], payees: ["PAYEE"], refusees: ["REJETEE", "ANNULEE"] };
/** Les dépenses, selon où elles en sont. La même adresse sert à l'écran et à la copie gardée sur l'appareil. */
export const expensesPath = (mine: boolean, state: ExpenseState = "en-cours") => `/depenses?vue=${mine ? "mes" : "toutes"}&statut=${STATES[state].join(",")}`;

/** Voir les demandes de tout le monde va avec un rôle de contrôle. */
export const seesAllExpenses = (user: User | null) => (["expense-approval", "expense-final-approval", "expense-payment", "finance-settings"] as const).some((area) => hasAccess(user, area));

/** La personne qui tient les finances donne l'accord et paie : ce qu'elle valide est payé, et ce qu'elle note n'attend personne. */
export const keepsFinances = (user: User | null) => hasAccess(user, "expense-approval", "edit") && hasAccess(user, "expense-payment", "edit");

export type Delivery = "livraison" | "facture" | "paiement";
/** Ce que cette personne peut faire maintenant pour une dépense acceptée : payer d'abord, si elle le peut déjà. */
export const nextAction = (actions: ExpenseActions): Delivery | null => (actions.payer ? "paiement" : actions.receptionner ? "livraison" : actions.facturer ? "facture" : null);
export const ACTION_LABELS: Record<Delivery, string> = { livraison: "Noter la livraison", facture: "Ajouter la facture", paiement: "Payer" };

/** « A », « A ou B », « A, B ou 3 autres personnes ». */
export function either(names: string[]) {
  if (names.length < 2) return names[0] ?? "";
  if (names.length < 4) return `${names.slice(0, -1).join(", ")} ou ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(", ")} ou ${names.length - 2} autres personnes`;
}

export type ExpenseStep = { label: string; detail?: string; state: "done" | "now" | "later" };

/**
 * Le chemin d'une dépense : ce qui est fait, ce qui se passe maintenant, ce qui
 * vient après. Vide quand il n'y a rien à suivre : elle a été notée déjà payée,
 * ou cette personne décide et paie d'un seul coup.
 */
export function expenseSteps(expense: ExpenseDetail): ExpenseStep[] {
  const day = (value?: string | null) => (value ? formatDate(value) : undefined);
  const { statut, actions } = expense;
  const paid = statut === "PAYEE";
  if ((paid && !expense.dateSoumission) || actions.validerPaie) return [];
  const accepted = paid || ACCEPTED.includes(statut);
  const paidOn = paid ? day(expense.decaissements.at(-1)?.datePaiement) : undefined;
  // La livraison et la facture ne se montrent que si elles sont notées, ou si c'est à cette personne de le faire.
  const task = nextAction(actions);
  // « doing » dit l'étape en cours : « Acceptée » se lirait comme déjà fait.
  const steps: Array<{ label: string; doing?: string; done: boolean; detail?: string }> = [
    { label: "Demandée", done: !TO_FINISH.includes(statut), detail: day(expense.dateSoumission) },
    ...(paid && !expense.numeroBonCommande ? [{ label: "Validée et payée", done: true, detail: paidOn }] : [
      { label: "Acceptée", doing: actions.valider ? "Attend votre accord" : statut === "VALIDATION_FINALE" ? "Attend un deuxième accord" : "Attend un accord", done: accepted, detail: day(expense.dateValidation2 ?? (expense.niveauxRequis === 2 ? null : expense.dateValidation1)) },
      ...(expense.dateReception || task === "livraison" ? [{ label: "Livrée", doing: "Livraison à noter", done: accepted && statut !== "VALIDEE", detail: day(expense.dateReception) }] : []),
      ...(expense.dateFacture || task === "facture" ? [{ label: "Facture reçue", doing: "Facture à ajouter", done: paid || DUE.includes(statut), detail: day(expense.dateFacture) }] : []),
      { label: "Payée", doing: "À payer", done: paid, detail: paidOn },
    ]),
  ];
  const current = steps.findIndex((step) => !step.done);
  return steps.map(({ label, doing, done, detail }, index) => ({ label: (index === current && doing) || label, detail, state: done ? "done" : index === current ? "now" : "later" }));
}

/** Ce qui se passe maintenant, en une phrase, quand ce n'est pas à cette personne d'agir. */
export function waitingText(expense: ExpenseDetail): string | null {
  const who = either(expense.attend ?? []);
  const nobody = " Personne n'a encore ce droit : un administrateur doit le donner à quelqu'un.";
  if (AWAITING_APPROVAL.includes(expense.statut)) {
    if (!who) return `${expense.statut === "SOUMISE" ? "La demande attend un accord." : "Il manque un deuxième accord."}${nobody}`;
    return expense.statut === "SOUMISE" ? `La demande attend l'accord ${de(who)}.` : `Il manque le deuxième accord, celui ${de(who)}.`;
  }
  if (!ACCEPTED.includes(expense.statut)) return null;
  const [what, task] = expense.etape === "LIVRAISON" ? ["La livraison est à noter", "noter la livraison"] : expense.etape === "FACTURE" ? ["La facture est à ajouter", "ajouter la facture"] : ["Il reste à payer", "payer"];
  return who ? `C'est à ${who} ${de(task)}.` : `${what}.${nobody}`;
}

/** Les lignes d'une demande suffisent à la nommer : « Chaise (20), Table (5) ». */
export function expenseName(lines: Array<{ designation: string; quantite: string | number }>) {
  const name = lines.filter((line) => line.designation.trim()).map((line) => (Number(line.quantite) > 1 ? `${line.designation.trim()} (${Number(line.quantite).toLocaleString("fr-FR")})` : line.designation.trim())).join(", ");
  return (name.length < 3 ? `Achat : ${name}` : name).slice(0, 200);
}

export type ExpenseLine = { designation: string; quantite: string; prixUnitaire: string };
export const lineTotal = (line: { quantite: string | number; prixUnitaire: string | number }) => (Number(line.quantite) || 0) * (Number(line.prixUnitaire) || 0);

// ---------- Années de budget ----------

/** « 2027 » quand l'année tient dans l'année civile, sinon « 2026-2027 ». */
export const budgetYearName = (start: string, end: string) => (!start || !end ? "" : start.slice(0, 4) === end.slice(0, 4) ? start.slice(0, 4) : `${start.slice(0, 4)}-${end.slice(0, 4)}`);

/** L'année ouverte qui contient ce jour. */
export const yearAt = (years: FiscalYear[], day = new Date()) => years.find((year) => !year.cloture && new Date(year.dateDebut) <= day && new Date(year.dateFin) >= day);

/** L'année à ouvrir ensuite : elle commence le lendemain de la dernière et dure un an. */
export function nextBudgetYear(years: FiscalYear[]) {
  const now = new Date();
  const last = [...years].sort((a, b) => b.dateFin.localeCompare(a.dateFin))[0];
  if (!last) return { dateDebut: `${now.getFullYear()}-01-01`, dateFin: `${now.getFullYear()}-12-31` };
  const start = new Date(last.dateFin);
  start.setDate(start.getDate() + 1);
  for (;;) {
    const end = new Date(start.getFullYear() + 1, start.getMonth(), start.getDate() - 1);
    if (end >= now) return { dateDebut: localDay(start), dateFin: localDay(end) };
    start.setFullYear(start.getFullYear() + 1);
  }
}
