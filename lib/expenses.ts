import { hasAccess } from "@/lib/access";
import { localDay } from "@/lib/periods";
import type { Remark } from "@/lib/students";
import { ExpenseActions, ExpenseDetail, ExpenseSummary, FiscalYear, User, formatDate } from "@/lib/types";
import { de } from "@/lib/words";

// Une dépense, de la demande à la validation : où elle en est, et qui doit
// agir. Valider, c'est payer : une fois validée, il ne reste rien à faire. Tous
// les écrans de dépenses lisent ceci.

/** Où en est la dépense, en deux ou trois mots ; quand c'est à cette personne d'agir, ce qu'elle a à faire. */
export function expenseMark({ statut, actions }: Pick<ExpenseSummary, "statut"> & { actions?: ExpenseActions }): Remark {
  switch (statut) {
    case "BROUILLON": return { text: "Pas envoyée", tone: "off" };
    case "PAYEE": return { text: "Validée", tone: "ok" };
    case "REJETEE": return { text: "Refusée", tone: "bad" };
    case "ANNULEE": return { text: "Annulée", tone: "off" };
    default: return { text: actions?.valider ? "À valider" : statut === "VALIDATION_FINALE" ? "Attend un 2e accord" : "Attend un accord", tone: "wait" };
  }
}

/** À valider. Les quatre derniers états datent d'avant, quand on acceptait sans payer : ils se valident comme les autres. */
export const AWAITING_APPROVAL = ["SOUMISE", "VALIDATION_FINALE", "VALIDEE", "RECEPTIONNEE", "FACTUREE", "PAYEE_PARTIELLEMENT"];

/** Le tri de la liste. Ce qui n'est pas encore envoyé n'est pas encore validé non plus. */
export type ExpenseFilter = "toutes" | "a-valider" | "validees" | "refusees";
const FILTERS: Record<Exclude<ExpenseFilter, "toutes">, string[]> = { "a-valider": ["BROUILLON", ...AWAITING_APPROVAL], validees: ["PAYEE"], refusees: ["REJETEE", "ANNULEE"] };
export const inFilter = (filter: ExpenseFilter, statut: string) => filter === "toutes" || FILTERS[filter].includes(statut);

/** Voir les demandes de tout le monde va avec un rôle de contrôle. */
export const seesAllExpenses = (user: User | null) => (["expense-approval", "expense-final-approval", "expense-payment", "finance-settings"] as const).some((area) => hasAccess(user, area));
/** Donner son accord aux dépenses des autres : le premier, ou le deuxième des grosses dépenses. */
export const decidesExpenses = (user: User | null) => hasAccess(user, "expense-approval", "edit") || hasAccess(user, "expense-final-approval", "edit");
/** Toutes les dépenses que cette personne peut voir. La même adresse sert à l'écran et à la copie gardée sur l'appareil. */
export const expensesPath = (user: User | null) => `/depenses?vue=${seesAllExpenses(user) ? "toutes" : "mes"}`;

/** La personne qui tient les finances valide pour tout le monde et pour elle : ce qu'elle note est déjà payé et n'attend personne. */
export const keepsFinances = (user: User | null) => hasAccess(user, "expense-approval", "edit") && hasAccess(user, "expense-payment", "edit");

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
 * ou c'est à cette personne de la valider.
 */
export function expenseSteps({ statut, actions, niveauxRequis, dateSoumission, dateValidation1, dateValidation2, decaissements }: ExpenseDetail): ExpenseStep[] {
  if (!dateSoumission || actions.validerPaie) return [];
  const day = (value?: string | null) => (value ? formatDate(value) : undefined);
  const paid = statut === "PAYEE";
  // Une seule personne a suffi : la sienne propre, pour qui tient les finances.
  const two = niveauxRequis === 2 && (!paid || Boolean(dateValidation2));
  // « doing » dit l'étape en cours : « Validée » se lirait comme déjà fait.
  const steps: Array<{ label: string; doing?: string; done: boolean; detail?: string }> = [
    { label: "Demandée", done: statut !== "BROUILLON", detail: day(dateSoumission) },
    ...(two ? [{ label: "Premier accord", doing: actions.valider ? "Attend votre accord" : "Attend un accord", done: paid || statut === "VALIDATION_FINALE", detail: day(dateValidation1) }] : []),
    { label: "Validée et payée", doing: two ? "Attend un deuxième accord" : "Attend un accord", done: paid, detail: paid ? day(decaissements.at(-1)?.datePaiement) : undefined },
  ];
  const current = steps.findIndex((step) => !step.done);
  return steps.map(({ label, doing, done, detail }, index) => ({ label: (index === current && doing) || label, detail, state: done ? "done" : index === current ? "now" : "later" }));
}

/** Ce qui se passe maintenant, en une phrase, quand ce n'est pas à cette personne d'agir. */
export function waitingText({ statut, attend }: ExpenseDetail): string | null {
  if (!AWAITING_APPROVAL.includes(statut)) return null;
  const who = either(attend ?? []);
  const second = statut === "VALIDATION_FINALE";
  if (!who) return `${second ? "Il manque un deuxième accord." : "La demande attend un accord."} Personne n'a encore ce droit : un administrateur doit le donner à quelqu'un.`;
  return second ? `Il manque le deuxième accord, celui ${de(who)}.` : `La demande attend l'accord ${de(who)}.`;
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
