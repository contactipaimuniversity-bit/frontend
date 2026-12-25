import type { Remark } from "@/lib/students";

// Le résultat d'un semestre ou d'une année, dit de la même façon à l'école et dans l'appli des étudiants.
const DECISIONS: Record<string, Remark> = {
  VALIDE: { text: "Semestre validé", tone: "ok" },
  NON_VALIDE: { text: "Semestre non validé", tone: "bad" },
  INCOMPLET: { text: "Notes manquantes", tone: "wait" },
  ADMIS: { text: "Année réussie", tone: "ok" },
  ADMIS_AVEC_DETTES: { text: "Réussie, avec rattrapage", tone: "wait" },
  AJOURNE: { text: "Année à refaire", tone: "bad" },
};
export const decisionMark = (decision: string): Remark => DECISIONS[decision] ?? { text: "Pas encore de résultat", tone: "off" };
