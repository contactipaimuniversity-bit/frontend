import { afterStep, leaveScreen } from "@/lib/phone-back";
import { ViewName } from "@/lib/types";

export type DossierRoute = { type: "demande-bourse" | "inscription"; id: string };
export type SettingsSection = "postes" | "utilisateurs";
export type HelpedView = Exclude<ViewName, "Manuel d'utilisation">;
export type ClassSection = "etudiants" | "cours" | "assiduite";
export type AppRoute = { view: ViewName; dossier: DossierRoute | null; auditUserId: string | null; settingsSection?: SettingsSection | null; classId?: string | null; classSection?: ClassSection | null; personId?: string | null; employeeId?: string | null; evaluatedId?: string | null; studentId?: string | null; newStudent?: boolean; newApplication?: boolean; gradeCourseId?: string | null; resultsClassId?: string | null; gradeEvaluationId?: string | null };

// Chaque écran a son adresse : actualiser, revenir en arrière et partager un
// lien vers un dossier fonctionnent comme dans n'importe quel site.
const VIEW_PATHS: Record<Exclude<ViewName, "Fiche dossier">, string> = {
  "Vue d'ensemble": "/",
  "Demandes de bourse": "/demandes",
  Étudiants: "/academique/etudiants",
  Inscriptions: "/inscriptions",
  Certificats: "/certificats",
  Paiements: "/paiements",
  "Validation des encaissements": "/paiements/validation",
  "États de besoin": "/etats-de-besoin",
  Budget: "/budget",
  "Paramètres finances": "/finances/parametres",
  "Frais de scolarité": "/finances/scolarite",
  Annonces: "/annonces",
  "Fiches d'accès": "/acces-etudiants",
  "Site vitrine": "/site-vitrine",
  "Formations des étudiants": "/formations-etudiants",
  "Évaluation du personnel": "/evaluation-personnel",
  "Mon évaluation": "/mon-evaluation",
  Assistant: "/assistant",
  "Journal des entrées et dépenses": "/journal",
  Prospects: "/prospects",
  "Futurs étudiants": "/futurs-etudiants",
  Personnes: "/personnes",
  Recrutement: "/recrutement",
  Référentiels: "/referentiels",
  Synchronisation: "/synchronisation",
  Rapports: "/rapports",
  Corbeille: "/corbeille",
  Suggestions: "/suggestions",
  Impressions: "/impressions",
  "Tableau de bord académique": "/academique/tableau-de-bord",
  "Structure académique": "/academique/structure",
  "Classes et étudiants": "/academique/classes",
  "Contrôle des cartes": "/cartes/controle",
  Enseignement: "/academique/enseignement",
  "Évaluations et notes": "/academique/notes",
  Délibérations: "/academique/deliberations",
  "Statistiques académiques": "/academique/statistiques",
  Personnel: "/personnel",
  Paie: "/paie",
  Comptabilité: "/comptabilite",
  Sauvegardes: "/sauvegardes",
  Audit: "/audit",
  Profil: "/profil",
  Paramètres: "/parametres",
  "À propos du SGI": "/a-propos",
  "Résumé de la journée": "/journee",
  "Manuel d'utilisation": "/guide",
};

const PATH_VIEWS = new Map([
  ...Object.entries(VIEW_PATHS).map(([view, path]) => [path, view as ViewName] as const),
  // Anciennes adresses, gardées pour les liens déjà partagés.
  ["/depenses", "États de besoin"] as const,
  ["/depenses/execution", "États de besoin"] as const,
  ["/depenses/validation", "États de besoin"] as const,
  ["/inscriptions", "Étudiants"] as const,
]);

export function pathForView(view: ViewName): string {
  return view === "Fiche dossier" ? "/demandes" : VIEW_PATHS[view];
}

// Les anciennes pages de cartes : un lien gardé mène au premier écran du même sujet.
const OLD_SPACES: Record<string, ViewName> = {
  admissions: "Demandes de bourse",
  academique: "Évaluations et notes",
  finances: "Paiements",
  "ressources-humaines": "Personnel",
  administration: "Paramètres",
};

export function pathForDossier(dossier: DossierRoute): string {
  return `/${dossier.type === "demande-bourse" ? "demandes" : "inscriptions"}/${encodeURIComponent(dossier.id)}`;
}

export function parsePath(pathname: string | null): AppRoute {
  const path = (pathname ?? "/").replace(/\/+$/, "") || "/";
  if (path === NEW_APPLICATION_PATH) return { view: "Demandes de bourse", dossier: null, auditUserId: null, newApplication: true };
  const dossier = path.match(/^\/(demandes|inscriptions)\/([^/]+)$/);
  if (dossier) {
    return {
      view: "Fiche dossier",
      dossier: {
        type: dossier[1] === "demandes" ? "demande-bourse" : "inscription",
        id: decodeURIComponent(dossier[2]),
      },
      auditUserId: null,
    };
  }
  // L'aide s'ouvre maintenant sur l'écran lui-même : une ancienne adresse d'aide mène à l'écran concerné.
  const help = path.match(/^\/aide\/pages(\/.+)$/);
  if (help) return { view: PATH_VIEWS.get(help[1]) ?? "Vue d'ensemble", dossier: null, auditUserId: null };
  if (path.startsWith("/manuel/")) return { view: "Manuel d'utilisation", dossier: null, auditUserId: null };
  const space = path.match(/^\/espace\/([^/]+)$/);
  if (space) return { view: OLD_SPACES[space[1]] ?? "Vue d'ensemble", dossier: null, auditUserId: null };
  // Chaque rubrique des paramètres a sa propre page.
  if (path === "/parametres/apparence") return { view: "Profil", dossier: null, auditUserId: null };
  if (path === "/parametres/mise-en-route") return { view: "Paramètres", dossier: null, auditUserId: null };
  const settings = path.match(/^\/parametres\/(postes|utilisateurs)$/);
  if (settings) return { view: "Paramètres", dossier: null, auditUserId: null, settingsSection: settings[1] as SettingsSection };
  // Page dédiée au profil d'activité d'un utilisateur dans l'audit.
  const auditUser = path.match(/^\/audit\/utilisateurs\/([^/]+)$/);
  if (auditUser) return { view: "Audit", dossier: null, auditUserId: decodeURIComponent(auditUser[1]) };
  // Une classe a sa page, et chacune de ses rubriques la sienne.
  const classe = path.match(/^\/academique\/classes\/([^/]+)(?:\/(etudiants|cours|assiduite))?$/);
  if (classe) return { view: "Classes et étudiants", dossier: null, auditUserId: null, classId: decodeURIComponent(classe[1]), classSection: (classe[2] as ClassSection | undefined) ?? null };
  // Fiche unique d'une personne : identité, dossiers, paiements et scolarité.
  const person = path.match(/^\/personnes\/([^/]+)$/);
  if (person) return { view: "Personnes", dossier: null, auditUserId: null, personId: decodeURIComponent(person[1]) };
  // Inscrire un étudiant, puis la fiche de chacun : tout ce qui le concerne, au même endroit.
  if (path === NEW_STUDENT_PATH) return { view: "Étudiants", dossier: null, auditUserId: null, newStudent: true };
  const student = path.match(/^\/academique\/etudiants\/([^/]+)$/);
  if (student) return { view: "Étudiants", dossier: null, auditUserId: null, studentId: decodeURIComponent(student[1]) };
  // Une personne à évaluer : ses notes, ses missions et ses questions.
  const evaluated = path.match(/^\/evaluation-personnel\/([^/]+)$/);
  if (evaluated) return { view: "Évaluation du personnel", dossier: null, auditUserId: null, evaluatedId: decodeURIComponent(evaluated[1]) };
  // La fiche d'un employé.
  const employee = path.match(/^\/personnel\/employes\/([^/]+)$/);
  if (employee) return { view: "Personnel", dossier: null, auditUserId: null, employeeId: decodeURIComponent(employee[1]) };
  // Notes d'une matière, puis d'une de ses évaluations.
  const grades = path.match(/^\/academique\/notes\/cours\/([^/]+)(?:\/evaluations\/([^/]+))?$/);
  if (grades) return { view: "Évaluations et notes", dossier: null, auditUserId: null, gradeCourseId: decodeURIComponent(grades[1]), gradeEvaluationId: grades[2] ? decodeURIComponent(grades[2]) : null };
  const results = path.match(/^\/academique\/deliberations\/([^/]+)$/);
  if (results) return { view: "Délibérations", dossier: null, auditUserId: null, resultsClassId: decodeURIComponent(results[1]) };
  return { view: PATH_VIEWS.get(path) ?? "Vue d'ensemble", dossier: null, auditUserId: null };
}

export function pathForGrades(courseId: string, evaluationId?: string | null): string {
  return `/academique/notes/cours/${encodeURIComponent(courseId)}${evaluationId ? `/evaluations/${encodeURIComponent(evaluationId)}` : ""}`;
}

/** Les résultats d'une classe : semestre 1, semestre 2, ou 0 pour l'année entière. */
export function pathForResults(classId: string, period: number): string {
  return `/academique/deliberations/${encodeURIComponent(classId)}?semestre=${period}`;
}

export function pathForClass(classId: string, section?: ClassSection | null): string {
  return `/academique/classes/${encodeURIComponent(classId)}${section ? `/${section}` : ""}`;
}

export function pathForPerson(personId: string): string {
  return `/personnes/${encodeURIComponent(personId)}`;
}

export function pathForEmployee(id: string): string {
  return `/personnel/employes/${encodeURIComponent(id)}`;
}

/** L'évaluation d'un employé ; sans précision, la plus récente. */
export function pathForEvaluation(employeeId: string, evaluationId?: string): string {
  return `/evaluation-personnel/${encodeURIComponent(employeeId)}${evaluationId ? `?evaluation=${encodeURIComponent(evaluationId)}` : ""}`;
}

/** Paramètre de l'adresse affichée (?employe=..., ?q=...), lu à l'ouverture d'un écran. */
export function queryParam(name: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name);
}

export const NEW_STUDENT_PATH = "/academique/etudiants/nouveau";
export const NEW_APPLICATION_PATH = "/demandes/nouvelle";

export function pathForStudent(personId: string): string {
  return `/academique/etudiants/${encodeURIComponent(personId)}`;
}

export const LOCATION_EVENT = "ipaim-location";

// Où l'on en était sur chaque écran quitté : « Précédent » y ramène au même endroit.
const positions = new Map<string, number>();
const scroller = () => document.querySelector(".content-area");
export function restorePosition() {
  const top = positions.get(window.location.pathname + window.location.search) ?? 0;
  // La liste se redessine d'abord : on attend l'image suivante.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    scroller()?.scrollTo({ top });
    window.scrollTo({ top });
  }));
}

/** L'écran de l'application d'où l'on vient ; rien quand on arrive par un lien ou une adresse tapée. */
export const cameFrom = (): string | null => (typeof window === "undefined" ? null : (window.history.state as { from?: string } | null)?.from ?? null);

/** Change l'adresse sans ajouter d'étape au bouton « Retour » : un onglet dans une fiche, un filtre. */
export function replaceAddress(path: string) {
  if (afterStep(() => replaceAddress(path))) return;
  window.history.replaceState({ from: cameFrom() }, "", path);
  window.dispatchEvent(new Event(LOCATION_EVENT));
}

/** L'écran où ramène « Retour » : celui d'où l'on vient. Une saisie terminée, elle, ne se rouvre pas. */
export function origin(): string | null {
  const from = cameFrom();
  const path = from?.split("?")[0];
  return path === NEW_STUDENT_PATH || path === NEW_APPLICATION_PATH ? null : from;
}

/** Quitter une fiche : vers l'écran d'où l'on vient, retrouvé où on l'avait laissé, sinon vers sa liste. */
export function goBack(to: string) {
  if (afterStep(() => goBack(to))) return;
  if (origin()) return leaveScreen();
  // On remonte sans ajouter d'étape : « Retour » ne ramènerait pas à la fiche qu'on quitte.
  window.history.replaceState({ from: null }, "", to);
  window.dispatchEvent(new Event(LOCATION_EVENT));
}

export function navigateTo(path: string) {
  if (typeof window === "undefined" || afterStep(() => navigateTo(path))) return;
  const here = window.location.pathname + window.location.search;
  if (here !== path) {
    positions.set(here, Math.max(scroller()?.scrollTop ?? 0, window.scrollY));
    window.history.pushState({ from: here }, "", path);
    // Prévient les pages qui lisent l'adresse (rubrique ouverte, fiche à afficher...).
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }
  window.scrollTo({ top: 0 });
  // Sur ordinateur, c'est le cadre du contenu qui défile.
  scroller()?.scrollTo({ top: 0 });
}

export function pathForAuditUser(userId: string): string {
  return `/audit/utilisateurs/${encodeURIComponent(userId)}`;
}
