import { AccessArea, AccessPermission, DASHBOARD_FIGURE_AREAS, DASHBOARD_WORKLIST_AREAS } from "@/lib/access";

// Les droits, dits avec les mots du menu. Un droit peut réunir plusieurs
// rubriques du serveur : on ne les règle jamais une par une.

export type Level = "rien" | "voir" | "modifier";
export type Right = {
  key: string;
  label: string;
  /** Le mot court, pour résumer un poste en une ligne. */
  short: string;
  hint?: string;
  areas: readonly AccessArea[];
  /** « voir » : rien à y modifier. « faire » : seule l'action compte. */
  only?: "voir" | "faire";
  /** Le droit sans lequel « Modifier » ne sert à rien ici : les deux se donnent et se retirent ensemble. */
  needs?: string;
};
export type RightGroup = { label: string; rights: Right[] };

export const RIGHT_GROUPS: RightGroup[] = [
  {
    label: "Étudiants",
    rights: [
      { key: "enrollments", label: "Inscriptions, dossiers et cartes", short: "inscriptions", areas: ["enrollments"] },
      { key: "people", label: "Coordonnées, photos et codes d'accès", short: "coordonnées", areas: ["people"] },
      { key: "certificates", label: "Certificats", short: "certificats", areas: ["certificates"] },
      { key: "card-scan", label: "Vérifier une carte à l'entrée", short: "cartes à l'entrée", areas: ["card-scan"], only: "voir" },
      { key: "announcements", label: "Annonces aux étudiants", short: "annonces", areas: ["announcements"] },
    ],
  },
  {
    label: "Candidats",
    rights: [
      { key: "scholarships", label: "Demandes de bourse", short: "demandes de bourse", areas: ["scholarships"] },
      { key: "prospects", label: "Personnes intéressées et lycéens", short: "personnes intéressées", areas: ["prospects"] },
    ],
  },
  {
    label: "Paiements",
    rights: [
      { key: "payments", label: "Paiements des étudiants", short: "encaissements", hint: "Modifier : encaisser", areas: ["payments"] },
      { key: "payment-cancellation", label: "Annuler un paiement", short: "annulations", areas: ["payment-cancellation"], only: "faire" },
      { key: "payment-validation", label: "Argent remis par la caisse", short: "argent remis", hint: "Modifier : le compter et le confirmer", areas: ["payment-validation"] },
      { key: "tuition-adjustments", label: "Réduction ou autres dates pour un étudiant", short: "arrangements", hint: "Peut aussi rendre gratuite une demande de bourse", areas: ["tuition-adjustments"], only: "faire" },
    ],
  },
  {
    label: "Cours et notes",
    rights: [
      { key: "academics", label: "Classes, matières et professeurs", short: "classes", areas: ["academics"] },
      { key: "teaching", label: "Emploi du temps, cours et appel", short: "emploi du temps et appel", areas: ["teaching"] },
      { key: "grades", label: "Notes et devoirs", short: "notes", areas: ["grades"] },
      { key: "deliberations", label: "Bulletins, résultats et passage", short: "résultats", areas: ["deliberations"] },
      { key: "academic-stats", label: "Chiffres des études", short: "chiffres des études", areas: ["academic-stats"], only: "voir" },
    ],
  },
  {
    label: "Dépenses",
    rights: [
      { key: "expenses", label: "Demander une dépense", short: "demandes", areas: ["expenses"] },
      { key: "expense-approval", label: "Valider les dépenses", short: "validation", hint: "Ce que les autres demandent. Valider, c'est payer.", areas: ["expense-approval"] },
      { key: "expense-final-approval", label: "Donner le deuxième accord", short: "deuxième accord", hint: "Pour les grosses dépenses", areas: ["expense-final-approval"] },
      { key: "expense-payment", label: "Tenir les finances", short: "finances", hint: "Valide aussi ses propres demandes, ajoute une dépense déjà payée, annule une dépense payée", areas: ["expense-payment"], needs: "expense-approval" },
      { key: "finance-settings", label: "Budget et règles des dépenses", short: "budget", areas: ["finance-settings"] },
    ],
  },
  {
    label: "Personnel",
    rights: [
      { key: "hr", label: "Employés, congés et présences", short: "employés", areas: ["hr"] },
      { key: "payroll", label: "Préparer et payer les salaires", short: "salaires", areas: ["payroll"] },
      { key: "payroll-approval", label: "Valider la paie", short: "accord sur la paie", areas: ["payroll-approval"] },
      { key: "recruiting", label: "Candidatures", short: "candidatures", areas: ["recruiting"] },
      { key: "evaluations", label: "Évaluations du personnel", short: "évaluations", areas: ["evaluations"] },
    ],
  },
  {
    label: "Comptabilité et rapports",
    rights: [
      { key: "accounting", label: "Comptabilité", short: "comptabilité", areas: ["accounting"] },
      { key: "daily-summary", label: "Ce qui a été fait dans la journée", short: "la journée", areas: ["daily-summary"], only: "voir" },
      { key: "figures", label: "Les chiffres de l'école", short: "chiffres", areas: DASHBOARD_FIGURE_AREAS, only: "voir" },
      { key: "reports", label: "Le détail des chiffres", short: "détail des chiffres", hint: "Encaissements, inscriptions et retards, avec les noms", areas: ["reports"], only: "voir" },
      { key: "worklists", label: "Rappels et dossiers à suivre", short: "rappels", hint: "Sur l'accueil : personnes à rappeler, entretiens, pièces manquantes", areas: DASHBOARD_WORKLIST_AREAS, only: "voir" },
    ],
  },
  {
    label: "Réglages",
    rights: [
      { key: "tuition-settings", label: "Prix de la scolarité et bourses", short: "prix et bourses", areas: ["tuition-settings"] },
      { key: "references", label: "Pièces et frais d'inscription", short: "pièces demandées", areas: ["references"] },
      { key: "website", label: "Site internet et formations des étudiants", short: "site internet et formations", areas: ["website"] },
    ],
  },
];

const RIGHTS = RIGHT_GROUPS.flatMap((group) => group.rights);

export function levelOf(right: Right, permissions: readonly string[]): Level {
  const has = (mode: "view" | "edit") => right.areas.some((area) => permissions.includes(`${mode}:${area}`));
  if (right.only === "voir") return has("view") || has("edit") ? "voir" : "rien";
  if (right.only === "faire") return has("edit") ? "modifier" : "rien";
  return has("edit") ? "modifier" : has("view") ? "voir" : "rien";
}

/** Change un droit ; les autres restent exactement comme ils étaient, sauf celui qui va avec. */
export function withLevel(right: Right, level: Level, permissions: readonly string[]): string[] {
  const own = new Set<string>(right.areas.flatMap((area): AccessPermission[] => [`view:${area}`, `edit:${area}`]));
  const others = permissions.filter((permission) => !own.has(permission));
  const next = level === "rien" ? others : [...others, ...right.areas.flatMap((area): AccessPermission[] => (level === "modifier" ? [`view:${area}`, `edit:${area}`] : [`view:${area}`]))];
  const linked = RIGHTS.find((item) => (level === "modifier" ? item.key === right.needs : item.needs === right.key));
  const follows = !linked || (levelOf(linked, next) === "modifier") === (level === "modifier");
  return follows ? next : withLevel(linked, level, next);
}

/** Les choix possibles d'un droit, avec le mot qui convient. */
export const levelsOf = (right: Right): Array<{ value: Level; label: string }> =>
  right.only === "voir" ? [{ value: "rien", label: "Non" }, { value: "voir", label: "Oui" }]
  : right.only === "faire" ? [{ value: "rien", label: "Non" }, { value: "modifier", label: "Oui" }]
  : [{ value: "rien", label: "Rien" }, { value: "voir", label: "Voir" }, { value: "modifier", label: "Modifier" }];

const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} et ${words[words.length - 1]}` : words[0] ?? "");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Ce qu'un groupe de droits permet, en une phrase. */
export function groupSummary(group: RightGroup, permissions: readonly string[]): string {
  const at = (level: Level) => group.rights.filter((right) => levelOf(right, permissions) === level).map((right) => right.short);
  const full = group.rights.filter((right) => right.only !== "voir");
  if (full.length && group.rights.every((right) => levelOf(right, permissions) !== "rien") && full.every((right) => levelOf(right, permissions) === "modifier")) return "Tout";
  const edits = at("modifier");
  const reads = at("voir");
  if (!edits.length && !reads.length) return "Rien";
  return [edits.length ? capital(list(edits)) : "", reads.length ? `${edits.length ? "voir" : "Voir"} : ${list(reads)}` : ""].filter(Boolean).join(" ; ");
}

/** Les rubriques où un poste travaille, pour le reconnaître dans une liste. */
export function rightsSummary(permissions: readonly string[]): string {
  const edits = RIGHT_GROUPS.filter((group) => group.rights.some((right) => levelOf(right, permissions) === "modifier")).map((group) => group.label);
  if (edits.length) return edits.join(", ");
  return RIGHTS.some((right) => levelOf(right, permissions) === "voir") ? "Regarde seulement, sans rien modifier" : "Aucun droit";
}

export const hasAnyRight = (permissions: readonly string[]) => RIGHTS.some((right) => levelOf(right, permissions) !== "rien");

// ---------- Des postes déjà réglés ----------

const build = (edits: string[], reads: string[]) =>
  [...edits.map((key) => ({ key, level: "modifier" as const })), ...reads.map((key) => ({ key, level: "voir" as const }))].reduce<string[]>((all, { key, level }) => {
    const right = RIGHTS.find((item) => item.key === key);
    return right ? withLevel(right, level, all) : all;
  }, []);

/** Les métiers d'une école : on part du plus proche, puis on ajuste. */
export const JOB_MODELS: Array<{ name: string; permissions: string[] }> = [
  { name: "Secrétariat", permissions: build(["enrollments", "people", "certificates", "scholarships", "prospects", "payments", "expenses"], ["worklists"]) },
  { name: "Caisse", permissions: build(["payments", "expenses"], ["enrollments", "scholarships"]) },
  { name: "Scolarité", permissions: build(["academics", "teaching", "grades", "deliberations", "announcements", "expenses"], ["enrollments", "academic-stats", "card-scan"]) },
  { name: "Professeur", permissions: build(["teaching", "grades"], []) },
  { name: "Finances", permissions: build(["payment-validation", "payment-cancellation", "tuition-settings", "tuition-adjustments", "expenses", "expense-approval", "expense-payment", "finance-settings", "payroll-approval", "accounting"], ["payments", "enrollments", "scholarships", "daily-summary", "figures", "reports"]) },
  { name: "Personnel et paie", permissions: build(["hr", "payroll", "recruiting", "evaluations", "expenses"], []) },
  { name: "Accueil", permissions: build(["prospects"], ["card-scan"]) },
  { name: "Direction", permissions: build(["expense-approval", "expense-final-approval", "payroll-approval", "evaluations"], RIGHTS.filter((right) => !["expense-approval", "expense-final-approval", "payroll-approval", "evaluations"].includes(right.key) && right.only !== "faire").map((right) => right.key)) },
];

// ---------- Un premier mot de passe ----------

/** Facile à lire et à taper : trois syllabes puis quatre chiffres. */
export function easyPassword(): string {
  const consonants = "bdfgkmnprstvz";
  const vowels = "aeiou";
  const draw = new Uint32Array(10);
  crypto.getRandomValues(draw);
  const syllables = Array.from({ length: 3 }, (_, index) => consonants[draw[index * 2] % consonants.length] + vowels[draw[index * 2 + 1] % vowels.length]).join("");
  return `${syllables}-${Array.from({ length: 4 }, (_, index) => draw[6 + index] % 10).join("")}`;
}
