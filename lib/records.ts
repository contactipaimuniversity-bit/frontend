import { canAccessView, canOpenSheet } from "@/lib/access";
import { pathForClass, pathForEmployee, pathForGrades, pathForPerson, pathForView } from "@/lib/routes";
import { User, ViewName } from "@/lib/types";

// D'une ligne (résumé du jour, argent, écriture) à la fiche où tout est écrit.

export type RecordLink =
  | { genre: "personne" | "employe" | "depense" | "paie" | "classe" | "cours"; id: string }
  | { genre: "devoir"; id: string; coursId: string }
  | { genre: "evaluation"; id: string; employeId: string };

const EXPENSE_VIEWS: ViewName[] = ["États de besoin", "Validation des dépenses", "Exécution des dépenses"];

/** L'adresse de la fiche et le nom du bouton ; rien si elle n'est pas ouverte à cet utilisateur. */
export function recordPlace(user: User | null, link: RecordLink | null | undefined): { path: string; label: string } | null {
  if (!link) return null;
  const when = (allowed: boolean, path: string, label: string) => (allowed ? { path, label } : null);
  switch (link.genre) {
    case "personne":
      return when(canOpenSheet(user), pathForPerson(link.id), "Ouvrir sa fiche");
    case "employe":
      return when(canAccessView(user, "Personnel"), pathForEmployee(link.id), "Ouvrir sa fiche");
    case "depense": {
      const view = EXPENSE_VIEWS.find((item) => canAccessView(user, item));
      return view ? { path: `${pathForView(view)}?depense=${link.id}`, label: "Voir la dépense" } : null;
    }
    case "paie":
      return when(canAccessView(user, "Paie"), `${pathForView("Paie")}?vue=periodes&paie=${link.id}`, "Voir la paie du mois");
    case "classe":
      return when(canAccessView(user, "Classes et étudiants"), pathForClass(link.id), "Ouvrir la classe");
    case "cours":
      return when(canAccessView(user, "Évaluations et notes"), pathForGrades(link.id), "Voir les notes de la matière");
    case "devoir":
      return when(canAccessView(user, "Évaluations et notes"), pathForGrades(link.coursId, link.id), "Ouvrir la feuille de notes");
    case "evaluation":
      return when(canAccessView(user, "Évaluation du personnel"), `${pathForView("Évaluation du personnel")}/${link.employeId}?evaluation=${link.id}`, "Voir son évaluation");
  }
}
