import type { Remark } from "@/lib/students";
import { formatDate } from "@/lib/types";

// Les devoirs, les examens et leurs notes : les mots et les règles, partagés
// par la matière, la feuille de notes et les dates des examens.

export type WorkType = "CONTROLE" | "EXAMEN" | "RATTRAPAGE";
export const WORK_NAMES: Record<string, string> = { CONTROLE: "Devoir", EXAMEN: "Examen", RATTRAPAGE: "Rattrapage" };

export type Work = {
  id: string;
  type: string;
  libelle: string;
  date?: string | null;
  heureDebut?: string | null;
  heureFin?: string | null;
  salle?: { id?: string; nom: string } | null;
  surveillant?: string | null;
  bareme: string;
  statut: string;
  anonyme: boolean;
  notesSaisies: number;
  valideParNom?: string | null;
};
export type GradedStudent = {
  inscriptionId: string;
  personne: { nom: string; prenom: string; matricule?: string | null };
  notes: Array<{ evaluationId: string; valeur: number | null; absent: boolean; masquee?: boolean }>;
  moyenne: number | null;
  complet: boolean;
  /** La matière est déjà acquise d'une année précédente : pas de note à mettre. */
  dispense?: boolean;
};
export type Grid = {
  cours: { id: string; classeId: string; matiere: { nom: string; code: string }; classeNom: string; annee: string; enseignant: string | null };
  /** Semestre terminé ou année fermée : les notes ne changent plus. */
  verrouille: boolean;
  peutValider: boolean;
  /** La scolarité qui ne corrige pas cette matière : elle seule voit quel code va avec quel nom. */
  gereAnonymat?: boolean;
  anonymatObligatoire?: boolean;
  poidsControleContinu: number;
  evaluations: Work[];
  etudiants: GradedStudent[];
};
export type Copies = { evaluation: { id: string; libelle: string; bareme: number }; copies: Array<{ code: string; valeur: number | null; absent: boolean }> };

/** Quand a lieu l'épreuve, écrit comme on le dit. */
export const whenOf = (work: Pick<Work, "date" | "heureDebut" | "heureFin">) =>
  work.date ? `${formatDate(work.date)}${work.heureDebut ? ` de ${work.heureDebut} à ${work.heureFin}` : ""}` : "Pas encore de date";

/** Où en est un devoir ou un examen, en trois mots. */
export function workState(work: Work, expected: number, needsCodes: boolean): Remark {
  if (work.statut === "VALIDEE") return { text: "Terminé", tone: "ok" };
  const complete = work.type === "RATTRAPAGE" ? work.notesSaisies > 0 : expected > 0 && work.notesSaisies >= expected;
  if (complete) return { text: "À valider", tone: "wait" };
  if (needsCodes && !work.anonyme) return { text: "Codes à préparer", tone: "wait" };
  return work.notesSaisies ? { text: `${work.notesSaisies} ${work.notesSaisies > 1 ? "notes" : "note"} sur ${expected}`, tone: "wait" } : { text: "Pas encore de notes", tone: "off" };
}

/** 14.5 s'écrit « 14,5 ». */
export const noteText = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value).replace(".", ","));
export const noteValue = (text: string) => (text.trim() ? Number(text.trim().replace(",", ".")) : null);

/** Ce qui ne va pas dans une note tapée ; rien quand elle est bonne. */
export function noteProblem(text: string, max: number): string {
  const typed = text.trim().replace(",", ".");
  if (!typed) return "";
  if (!/^\d+(\.\d*)?$/.test(typed)) return "Ce n'est pas une note";
  if (Number(typed) > max) return `La note va de 0 à ${max}`;
  return /^\d+(\.\d{0,2})?$/.test(typed) ? "" : "Deux chiffres au plus après la virgule";
}
