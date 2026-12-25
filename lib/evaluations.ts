import { localDay } from "@/lib/periods";
import { dayWords } from "@/lib/staff";

// L'évaluation du personnel : des questions, une note de 1 à 10 que chacun se
// donne, puis celle de son responsable. Les mêmes mots sur tous les écrans.

export type SheetLine = { id: string; texte: string; detail: string | null };
export type Section = { id: string; titre: string; lignes: SheetLine[]; source?: string };
export type Mark = { note: number | null; commentaire: string | null };
export type Marks = Record<string, Mark>;
export type SheetKind = "poste" | "objectifs" | "competences";
export type Sheet = { titulaire: string; fonction: string; superieur: string | null; poste: Section[]; objectifs: Section[]; competences: Section[] };
export type Round = { id: string; periode: string; annee: number; dateDebut: string; dateFin: string; statut: string; etat: "A_VENIR" | "EN_COURS" | "TERMINEE" | "CLOTUREE" };
export type EvaluationRecord = {
  id: string;
  titulaire: string;
  fonction: string;
  grille: Section[];
  notesEmploye: Marks;
  commentaireEmploye: string | null;
  employeLe: string | null;
  employeParNom: string | null;
  notesResponsable: Marks;
  commentaireResponsable: string | null;
  responsableLe: string | null;
  responsableParNom: string | null;
  compteLie: boolean;
  campagne: Round;
};
/** `nomListe` : le nom d'abord, comme dans la liste des employés. */
export type Member = Sheet & { nomListe?: string; employeId: string; categorie: string; compteLie: boolean; moi: boolean; metier: string };
export type Summary = { id: string; employeId: string | null; titulaire: string; fonction: string; employeLe: string | null; responsableLe: string | null; moyenneEmploye: number | null; moyenneResponsable: number | null };
export type FullRound = Round & { evaluations: Summary[] };
export type Board = { personnel: Member[]; campagnes: FullRound[]; modeles: Array<{ cle: string; fonction: string }> };

export const EVALUATIONS = "/evaluations-personnel";
export const KINDS: SheetKind[] = ["poste", "objectifs", "competences"];
/** Les trois parties d'une fiche : ce qu'on fait, ce qu'on doit atteindre, comment on travaille. */
export const BLOCKS: Record<SheetKind, { title: string; mine: string; part: string; line: string; add: string; example: string }> = {
  poste: { title: "Ses missions", mine: "Mes missions", part: "Missions", line: "Une mission", add: "Ajouter une mission", example: "Accueillir les étudiants et les parents" },
  objectifs: { title: "Ses objectifs", mine: "Mes objectifs", part: "Objectifs", line: "Un objectif", add: "Ajouter un objectif", example: "Répondre à chaque appel le jour même" },
  competences: { title: "Sa façon de travailler", mine: "Ma façon de travailler", part: "Façon de travailler", line: "Une question", add: "Ajouter une question", example: "Ponctualité" },
};
export const SOURCES: Record<string, string> = { POSTE: "Missions", OBJECTIFS: "Objectifs", COMPETENCES: "Façon de travailler" };

type Named = { periode: string; annee: number };
/** « Fin d'année 2026 » */
export const roundName = ({ periode, annee }: Named) => `${periode === "MI_ANNEE" ? "Milieu d'année" : "Fin d'année"} ${annee}`;
/** « Évaluation de fin d'année 2026 » */
export const roundTitle = (round: Named) => `Évaluation de ${roundName(round).replace(/^./, (letter) => letter.toLowerCase())}`;

export const questionsOf = (sections: Section[]) => sections.flatMap((section) => section.lignes);
export const hasQuestions = (sheet: Sheet) => KINDS.some((kind) => questionsOf(sheet[kind]).length > 0);
export const withoutMark = (marks: Marks, sections: Section[]) => questionsOf(sections).filter((line) => !marks[line.id]?.note);
export function average(marks: Marks, sections: Section[]): number | null {
  const values = questionsOf(sections).flatMap((line) => (marks[line.id]?.note ? [marks[line.id].note as number] : []));
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}
/** Une moyenne telle qu'on la dit : « 7,5 sur 10 ». */
export const outOfTen = (value: number | null) => (value === null ? "Sans note" : `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} sur 10`);

// ---------- Où en est chacun ----------

export type Step = "noter" | "feuille" | "attente" | "avenir" | "fait" | "sansnote" | "questions";
/** La seule chose à faire maintenant pour cette personne. */
export function stepOf(member: Pick<Member, "compteLie" | "moi">, round: Round | undefined, evaluation: Summary | undefined): Step {
  if (!round || !evaluation) return "questions";
  if (evaluation.responsableLe) return "fait";
  if (round.etat === "CLOTUREE") return "sansnote";
  if (round.etat === "A_VENIR") return "avenir";
  if (evaluation.employeLe || round.etat === "TERMINEE") return member.moi ? "attente" : "noter";
  return member.compteLie ? "attente" : "feuille";
}
export const until = (round: Round) => `jusqu'au ${dayWords(round.dateFin)}`;

/** Les évaluations qu'on peut encore commencer, celle du moment d'abord. */
export function nextRounds(existing: Named[], day = localDay()): Named[] {
  const [year, month] = day.split("-").map(Number);
  const all: Named[] = [-1, 0, 1].flatMap((shift) => [{ periode: "MI_ANNEE", annee: year + shift }, { periode: "FIN_ANNEE", annee: year + shift }]);
  // De janvier à février, on termine encore l'année d'avant ; à partir de septembre, celle-ci.
  const first = month <= 2 ? 1 : month <= 8 ? 2 : 3;
  return all.slice(first).filter((item) => !existing.some((round) => round.periode === item.periode && round.annee === item.annee)).slice(0, 2);
}
