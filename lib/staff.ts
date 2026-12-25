import { dayText, localDay } from "@/lib/periods";
import type { Remark } from "@/lib/students";
import { formatMoney } from "@/lib/types";

// Le personnel, dit avec les mots de l'école : ce que chacun fait, ce qu'il
// gagne, ses congés. Les mêmes mots sur la liste, sur la fiche et dans la paie.

export type ContractType = "CDI" | "CDD" | "STAGE" | "VACATION";
export type Contract = { id: string; type: ContractType; dateDebut: string; dateFin?: string | null; salaireBase: string; tauxHoraire: string; tarifMontant: string; tarifMinutes: number; periodicitePaie: string; statut: string; motifFin?: string | null };
export type Leave = { id: string; type: string; dateDebut: string; dateFin: string; jours: number; motif?: string | null; statut: string; demandeParNom: string; decideParNom?: string | null; commentaireDecision?: string | null; employe?: StaffRow };
export type StaffRow = { id: string; matricule: string; nom: string; prenom: string; categorie: string; fonction: string; service?: string | null; statut: string; telephone?: string | null; contrats?: Contract[]; conges?: Array<Pick<Leave, "id" | "statut" | "type" | "dateFin">> };
export type StaffAbsence = { id: string; date: string; jours: string; justifiee: boolean; motif?: string | null; saisieParNom: string };
export type Rubric = { id: string; code: string; libelle: string; type: "GAIN" | "RETENUE" | "PATRONALE"; mode: "FIXE" | "POURCENTAGE_BASE" | "POURCENTAGE_BRUT" | "VARIABLE"; valeur: string; plafond?: string | null; categories: string[]; compteNumero?: string | null; ordre: number; actif: boolean };
export type Staff = Omit<StaffRow, "contrats" | "conges"> & {
  sexe?: string | null;
  dateNaissance?: string | null;
  email?: string | null;
  adresse?: string | null;
  dateEmbauche: string;
  dateSortie?: string | null;
  motifSortie?: string | null;
  numeroCnss?: string | null;
  modePaiement: string;
  coordonneesPaiement?: string | null;
  utilisateurId?: string | null;
  utilisateur?: { id: string; nom: string; prenom?: string | null; email: string } | null;
  contrats: Contract[];
  conges: Leave[];
  absences: StaffAbsence[];
  rubriques: Array<{ rubriqueId: string; valeur: string; rubrique: Rubric }>;
  bulletins: Array<{ id: string; numero: string; net: string; periode: { annee: number; mois: number; statut: string; datePaiement?: string | null } }>;
  cours: Array<{ id: string; matiere: { nom: string }; classe: { niveau: string; groupe: string; filiere: { code: string } }; creneaux?: Array<{ heureDebut: string; heureFin: string }> }>;
  soldeConges: { acquis: number; pris: number; enAttente: number; disponible: number };
};

/** Sa paie de ce mois est faite : une absence ne s'y ajoute ni ne s'y efface plus. */
export const monthPaid = (staff: Pick<Staff, "bulletins">, day: string) =>
  staff.bulletins.some(({ periode }) => periode.statut !== "OUVERTE" && day.slice(0, 7) === `${periode.annee}-${String(periode.mois).padStart(2, "0")}`);

export const CATEGORIES: Record<string, string> = {
  ENSEIGNANT_VACATAIRE: "Professeur payé à l'heure",
  ENSEIGNANT_PERMANENT: "Professeur payé au mois",
  ADMINISTRATIF: "Administration",
  TECHNIQUE: "Entretien et technique",
};
export const teaches = (categorie: string) => categorie.startsWith("ENSEIGNANT");

/** La matière d'un professeur, tirée de sa fonction : « Enseignant · Physique » donne « Physique ». */
export const subjectOf = (fonction: string) => fonction.replace(/^\s*(?:enseignante?|professeure?|prof)\b\s*(?:vacataire|permanente?)?\s*(?:[·:,-]\s*|(?:de|en)\s+|d['’])?/i, "").trim().replace(/^./, (letter) => letter.toUpperCase());
/** Ce que fait une personne, en une ligne. */
export const jobOf = (person: Pick<StaffRow, "categorie" | "fonction" | "service">) =>
  (teaches(person.categorie) ? [CATEGORIES[person.categorie], subjectOf(person.fonction)] : [person.fonction, person.service]).filter(Boolean).join(" · ");

export const CONTRACTS: Record<ContractType, string> = { CDI: "CDI", CDD: "CDD", STAGE: "Stage", VACATION: "À l'heure de cours" };
export const RHYTHMS: Record<string, string> = { MENSUEL: "Chaque mois", BIMESTRIEL: "Tous les 2 mois", TRIMESTRIEL: "Tous les 3 mois", SEMESTRIEL: "À la fin du semestre" };
export const LESSON_LENGTHS: Array<[string, string]> = [["60", "1 heure"], ["90", "1 h 30"], ["120", "2 heures"], ["150", "2 h 30"], ["180", "3 heures"], ["240", "4 heures"]];
const lengthText = (minutes: number) => LESSON_LENGTHS.find(([value]) => Number(value) === minutes)?.[1] ?? `${minutes} minutes`;

/** La paye telle qu'elle a été convenue. */
export const payText = (contract: Pick<Contract, "type" | "tauxHoraire" | "tarifMontant" | "tarifMinutes" | "salaireBase">) => {
  if (contract.type === "VACATION") return Number(contract.tarifMontant) > 0 ? `${formatMoney(contract.tarifMontant)} pour ${lengthText(contract.tarifMinutes)} de cours` : `${formatMoney(contract.tauxHoraire)} l'heure de cours`;
  return Number(contract.salaireBase) > 0 ? `${formatMoney(contract.salaireBase)} par mois` : "Sans salaire";
};

// ---------- Les dates, comme on les dit ----------

const DAY = 86_400_000;
const near = (day: string) => Math.abs(new Date(`${day}T12:00:00`).getTime() - Date.now()) < 200 * DAY;
const SHORT: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" };
/** Une date sans son année quand elle est proche : « 5 janvier », « 1er octobre 2024 ». */
export const dayWords = (value: string) => { const day = localDay(value); return dayText(day, near(day) ? SHORT : undefined); };
export const fullDay = (value: string) => dayText(localDay(value));
/** « du 4 au 10 janvier » ; l'année est dite dès qu'une des deux dates est loin. */
export const rangeWords = (from: string, to: string, withYear = false) => {
  const [first, last] = [localDay(from), localDay(to)];
  const full = withYear || !near(first) || !near(last);
  const end = dayText(last, full ? undefined : SHORT);
  if (first === last) return `le ${end}`;
  if (first.slice(0, 7) === last.slice(0, 7)) return `du ${dayText(first, SHORT).split(" ")[0]} au ${end}`;
  return `du ${dayText(first, full && first.slice(0, 4) !== last.slice(0, 4) ? undefined : SHORT)} au ${end}`;
};
const utc = (day: string) => { const [year, month, date] = day.split("-").map(Number); return new Date(Date.UTC(year, month - 1, date)); };
const text = (date: Date) => date.toISOString().slice(0, 10);
export const addDays = (day: string, days: number) => text(new Date(utc(day).getTime() + days * DAY));
/** Le dernier jour d'une durée en mois : un mois depuis le 26 octobre finit le 25 novembre. */
export const lastDayOf = (start: string, months: number) => {
  const from = utc(start);
  const end = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months + 1, 0));
  return text(new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), Math.min(from.getUTCDate(), end.getUTCDate())) - DAY));
};
/** Jours de congé entre deux dates, dimanches non comptés, comme les compte l'école. */
export const leaveDays = (from: string, to: string) => {
  if (!from || !to || to < from) return 0;
  let days = 0;
  for (let time = utc(from).getTime(); time <= utc(to).getTime(); time += DAY) if (new Date(time).getUTCDay() !== 0) days += 1;
  return days;
};
export const daysText = (days: number) => `${days.toLocaleString("fr-FR")} ${days >= 2 ? "jours" : "jour"}`;

// ---------- Où en est un contrat ----------

export type ContractState = { kind: "aucun" | "fini" | "bientot" | "ok"; contract?: Contract };
export function contractState(contracts: Contract[]): ContractState {
  const contract = contracts.find((item) => item.statut === "ACTIF");
  if (!contract) return { kind: "aucun" };
  if (!contract.dateFin) return { kind: "ok", contract };
  const end = localDay(contract.dateFin);
  return { kind: end < localDay() ? "fini" : end <= addDays(localDay(), 30) ? "bientot" : "ok", contract };
}
const RAISE = "Révision de la rémunération";
/** Le premier jour du contrat : une augmentation le continue, elle n'en commence pas un autre. */
export function contractStart(contract: Contract, all: Contract[]): string {
  const start = localDay(contract.dateDebut);
  const before = all.find((item) => item !== contract && item.motifFin?.startsWith(RAISE) && item.dateFin && addDays(localDay(item.dateFin), 1) === start);
  return before ? contractStart(before, all) : start;
}
export const contractText = (contract: Contract, all: Contract[] = []) => {
  const start = contractStart(contract, all);
  return `${CONTRACTS[contract.type]}, ${contract.dateFin ? rangeWords(start, contract.dateFin, true) : `depuis le ${fullDay(start)}`}`;
};
/** Pourquoi un contrat ou une paye s'est arrêté, sans les mots de l'administration. */
export const endReason = (contract: Contract) => contract.motifFin?.replace(`${RAISE} : `, "") ?? "";

// ---------- Congés ----------

export const LEAVES: Record<string, string> = { ANNUEL: "Congé annuel", MALADIE: "Maladie", MATERNITE: "Maternité", PERMISSION: "Permission", SANS_SOLDE: "Sans salaire" };
export const leaveText = (leave: Leave) => `${LEAVES[leave.type] ?? leave.type}, ${rangeWords(leave.dateDebut, leave.dateFin)}`;
export const leaveMark = (leave: Leave): Remark =>
  leave.statut === "DEMANDE" ? { text: "À accepter", tone: "wait" } : leave.statut === "REFUSE" ? { text: "Refusé", tone: "bad" } : leave.statut === "ANNULE" ? { text: "Annulé", tone: "off" } : { text: "Accordé", tone: "ok" };

/** Ce qu'il y a à remarquer sur une ligne de la liste. */
export function staffMarks(row: StaffRow): Remark[] {
  if (row.statut === "SORTI") return [{ text: "A quitté l'école", tone: "off" }];
  const marks: Remark[] = [];
  if (row.contrats) {
    const { kind, contract } = contractState(row.contrats);
    if (kind === "aucun") marks.push({ text: "Pas de contrat", tone: "bad" });
    if (kind === "fini") marks.push({ text: `Contrat fini le ${dayWords(contract?.dateFin ?? "")}`, tone: "bad" });
    if (kind === "bientot") marks.push({ text: `Contrat jusqu'au ${dayWords(contract?.dateFin ?? "")}`, tone: "wait" });
  }
  for (const leave of row.conges ?? []) marks.push(leave.statut === "DEMANDE" ? { text: "Congé demandé", tone: "wait" } : { text: `En congé jusqu'au ${dayWords(leave.dateFin)}`, tone: "off" });
  return marks;
}
/** Un contrat à faire ou à renouveler. */
export const toSettle = (row: StaffRow) => row.statut !== "SORTI" && Boolean(row.contrats) && contractState(row.contrats ?? []).kind !== "ok";

// ---------- Primes, retenues, cotisations ----------

export const RUBRIC_TYPES: Record<Rubric["type"], { label: string; many: string; detail: string }> = {
  GAIN: { label: "Une prime", many: "Primes", detail: "S'ajoute au salaire" },
  RETENUE: { label: "Une retenue", many: "Retenues", detail: "Enlevée du salaire" },
  PATRONALE: { label: "Une cotisation de l'école", many: "Cotisations payées par l'école", detail: "En plus du salaire" },
};
const percent = (value: string | number) => `${Number(value).toLocaleString("fr-FR")} %`;
/** Combien, dit simplement : « 10 000 F », « 4 % du salaire brut ». */
export const rubricValue = (rubric: Pick<Rubric, "mode">, value: string | number) => (rubric.mode === "FIXE" || rubric.mode === "VARIABLE" ? formatMoney(value) : percent(value));
export const rubricText = (rubric: Rubric) =>
  rubric.mode === "VARIABLE" ? "Montant à taper chaque mois"
  : rubric.mode === "FIXE" ? (Number(rubric.valeur) > 0 ? `${formatMoney(rubric.valeur)} par mois` : "Montant propre à chaque personne")
  : `${percent(rubric.valeur)} du salaire ${rubric.mode === "POURCENTAGE_BASE" ? "de base" : "brut"}${rubric.plafond ? `, compté jusqu'à ${formatMoney(rubric.plafond)}` : ""}`;
