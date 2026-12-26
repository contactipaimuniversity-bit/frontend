import { Calculator, ChartColumn, GraduationCap, IdCard, type LucideIcon, NotebookPen, ReceiptText, Settings, UserPlus, Wallet } from "lucide-react";
import { canAccessView, hasAccess } from "@/lib/access";
import { parsePath, pathForView } from "@/lib/routes";
import { User, ViewName } from "@/lib/types";

// Le menu suit ce que l'on vient faire. Une entrée par sujet ; ses écrans sont
// des onglets, tous visibles au même endroit. Une chose n'a qu'une seule place.

export type NavTab = {
  view: ViewName;
  /** Rubrique de l'écran (?vue=...) quand il en réunit plusieurs. */
  vue?: string;
  /** Autres rubriques du même écran qui gardent cet onglet allumé. */
  aussi?: string[];
  label: string;
  /** Ce qu'on y fait, dit simplement : sert à la recherche et au menu « Plus ». */
  hint: string;
  /** Moins souvent utile : rangé derrière « Plus ». */
  more?: boolean;
  /** Condition en plus du droit d'ouvrir l'écran. */
  when?: (user: User | null) => boolean;
  /** Les travaux dont le nombre s'affiche sur l'onglet : quelqu'un attend une réponse ici. */
  waiting?: string[];
};
export type NavSection = { key: string; label: string; icon: LucideIcon; tabs: NavTab[] };

const ADMIN_VIEWS: ViewName[] = ["Corbeille", "Audit", "Suggestions", "Impressions", "Sauvegardes"];

/** L'écran s'ouvre-t-il pour cet utilisateur ? Mêmes règles que le serveur. */
export const canOpenView = (user: User | null, view: ViewName) => (ADMIN_VIEWS.includes(view) ? user?.role === "admin" : canAccessView(user, view));

export const NAV_SECTIONS: NavSection[] = [
  {
    key: "etudiants",
    label: "Étudiants",
    icon: GraduationCap,
    tabs: [
      { view: "Étudiants", label: "Tous les étudiants", hint: "Chercher un étudiant, ouvrir sa fiche, en ajouter un" },
      { view: "Classes et étudiants", label: "Classes", hint: "Les classes de l'année et leurs étudiants" },
      { view: "Fiches d'accès", label: "Cartes et codes d'accès", hint: "Imprimer les cartes, et les codes pour l'application étudiant" },
      { view: "Certificats", label: "Certificats", hint: "Imprimer un certificat d'inscription ou de scolarité" },
      { view: "Contrôle des cartes", label: "Vérifier une carte", hint: "Scanner la carte d'un étudiant à l'entrée", more: true },
      { view: "Annonces", label: "Annonces", hint: "Écrire un message que les étudiants lisent dans leur application", more: true },
    ],
  },
  {
    key: "candidats",
    label: "Candidats",
    icon: UserPlus,
    tabs: [
      { view: "Demandes de bourse", label: "Demandes de bourse", hint: "Enregistrer une demande, fixer l'entretien, décider" },
      { view: "Prospects", label: "Personnes intéressées", hint: "Ceux qui se sont renseignés et qu'il faut rappeler" },
      { view: "Futurs étudiants", label: "Lycéens du site", hint: "Ceux qui ont laissé leurs coordonnées sur internet" },
      { view: "Personnes", label: "Toutes les personnes", hint: "Tout le monde, inscrit ou non", more: true },
    ],
  },
  {
    key: "paiements",
    label: "Paiements",
    icon: Wallet,
    tabs: [
      { view: "Paiements", vue: "journal", aussi: ["affectation"], label: "Paiements reçus", hint: "Encaisser, retrouver un paiement, réimprimer un reçu" },
      { view: "Paiements", vue: "mensualites", aussi: ["retards"], label: "Qui doit payer", hint: "Les étudiants qui n'ont pas encore payé" },
      { view: "Paiements", vue: "caisse", label: "Caisse", hint: "L'argent reçu chaque jour par chaque caissier" },
      { view: "Validation des encaissements", label: "Argent remis", hint: "Confirmer l'argent remis par la caisse", waiting: ["encaissements-a-valider"] },
      { view: "Frais de scolarité", vue: "confirmer", label: "Bourses à confirmer", hint: "Les boursiers dont la moyenne est trop basse", more: true },
    ],
  },
  {
    key: "cours",
    label: "Cours et notes",
    icon: NotebookPen,
    tabs: [
      { view: "Évaluations et notes", label: "Notes et devoirs", hint: "Créer un devoir ou un examen et mettre les notes" },
      { view: "Enseignement", vue: "emploi", label: "Emploi du temps", hint: "La semaine d'une classe, d'un professeur ou d'une salle" },
      { view: "Enseignement", vue: "cahier", label: "Cours et appel", hint: "Dire si le professeur est venu et qui est absent" },
      { view: "Délibérations", label: "Bulletins et résultats", hint: "Les moyennes, les bulletins et le passage en année supérieure" },
      { view: "Tableau de bord académique", label: "À terminer", hint: "Les notes qui manquent et les devoirs à valider", more: true },
      { view: "Enseignement", vue: "emargement", label: "Heures de cours", hint: "Les heures de cours du mois et ce qu'il faut payer", more: true },
    ],
  },
  {
    key: "depenses",
    label: "Dépenses",
    icon: ReceiptText,
    tabs: [
      { view: "États de besoin", label: "Liste des dépenses", hint: "Ce qui est demandé, payé ou refusé ; en ajouter ou en demander une" },
      { view: "Validation des dépenses", label: "À valider", hint: "Valider, refuser ou annuler une dépense", waiting: ["depenses-a-valider", "depenses-a-executer"] },
      { view: "Exécution des dépenses", label: "À payer", hint: "Livraison, facture puis paiement du fournisseur", waiting: ["depenses-a-executer"], when: (user) => !canAccessView(user, "Validation des dépenses") },
      { view: "Budget", label: "Budget", hint: "Ce qui est prévu et ce qui reste par catégorie" },
    ],
  },
  {
    key: "personnel",
    label: "Personnel",
    icon: IdCard,
    tabs: [
      { view: "Personnel", vue: "dossiers", label: "Employés", hint: "La fiche, le contrat et les congés de chacun" },
      { view: "Personnel", vue: "pointage", aussi: ["scan"], label: "Présences", hint: "L'heure d'arrivée et de départ du personnel" },
      { view: "Paie", vue: "periodes", label: "Paie", hint: "Préparer, valider et verser les salaires du mois" },
      { view: "Personnel", vue: "emargement", label: "Heures de cours", hint: "Les heures de cours du mois et ce qu'il faut payer", more: true, when: (user) => !canAccessView(user, "Enseignement") },
      { view: "Recrutement", label: "Candidatures", hint: "Les personnes qui veulent travailler à l'école", more: true },
      { view: "Évaluation du personnel", label: "Évaluations du personnel", hint: "Noter le travail des employés", more: true },
    ],
  },
  {
    key: "comptabilite",
    label: "Comptabilité",
    icon: Calculator,
    tabs: [
      { view: "Journal des entrées et dépenses", label: "Livre des comptes", hint: "Les entrées d'un côté, les dépenses de l'autre, mois par mois ; ajouter une entrée" },
      { view: "Comptabilité", vue: "journal", label: "Écritures", hint: "Les écritures comptables, dans l'ordre" },
      { view: "Comptabilité", vue: "comptes", aussi: ["balance", "livre", "plan"], label: "Comptes", hint: "Balance, grand livre et plan comptable : ce qu'il y a dans chaque compte" },
      { view: "Comptabilité", vue: "etats", label: "Résultat et bilan", hint: "Ce que l'école a gagné et ce qu'elle possède" },
      { view: "Comptabilité", vue: "recouvrement", label: "Qui doit payer", hint: "Les étudiants qui n'ont pas encore payé", more: true, when: (user) => !hasAccess(user, "payments") },
    ],
  },
  {
    key: "rapports",
    label: "Rapports",
    icon: ChartColumn,
    tabs: [
      { view: "Résumé de la journée", label: "La journée", hint: "Tout ce qui a été fait dans la journée, et par qui" },
      { view: "Rapports", vue: "activite", label: "Chiffres", hint: "L'argent encaissé, les inscrits et les demandes, par mois ou entre deux dates" },
      { view: "Rapports", vue: "pieces", label: "Pièces à apporter", hint: "Les étudiants à qui il manque une pièce", when: (user) => hasAccess(user, "reports") && !canAccessView(user, "Étudiants") },
      { view: "Rapports", vue: "recouvrement", label: "Qui doit payer", hint: "Les étudiants qui n'ont pas encore payé", when: (user) => hasAccess(user, "reports") && !hasAccess(user, "payments") },
      { view: "Statistiques académiques", label: "Résultats des études", hint: "La réussite par classe et par filière", more: true },
    ],
  },
];

export const SETTINGS_ICON = Settings;

export const pathForTab = (tab: Pick<NavTab, "view" | "vue">) => `${pathForView(tab.view)}${tab.vue ? `?vue=${tab.vue}` : ""}`;

export type VisibleSection = Omit<NavSection, "tabs"> & { tabs: NavTab[] };

/** Le nom d'une rubrique dans le menu : quand une seule page secondaire est permise, c'est elle qu'on nomme. */
export const sectionName = (section: VisibleSection) => (section.tabs.length === 1 && section.tabs[0].label !== NAV_SECTIONS.find((item) => item.key === section.key)?.tabs[0].label ? section.tabs[0].label : section.label);

/** Les entrées du menu et les onglets ouverts à cet utilisateur. */
export function visibleSections(user: User | null): VisibleSection[] {
  return NAV_SECTIONS.map((section) => ({ ...section, tabs: section.tabs.filter((tab) => canOpenView(user, tab.view) && (!tab.when || tab.when(user))) })).filter((section) => section.tabs.length > 0);
}

// Un écran sans rubrique dans l'adresse montre sa première rubrique permise.
const matches = (tab: NavTab, view: ViewName, vue: string | null) => tab.view === view && (!tab.vue || (vue !== null && (tab.vue === vue || Boolean(tab.aussi?.includes(vue)))));

/** L'entrée du menu et l'onglet d'un écran ; null si l'écran n'est pas dans le menu. */
export function locate(user: User | null, view: ViewName, vue: string | null): { section: VisibleSection; tab: NavTab } | null {
  // Les prix de la scolarité sont un réglage ; seule leur rubrique « à confirmer » est dans le menu.
  if (vue === null && view === "Frais de scolarité") return null;
  const sections = visibleSections(user);
  for (const section of sections) {
    const tab = section.tabs.find((item) => matches(item, view, vue));
    if (tab) return { section, tab };
  }
  if (vue !== null) return null;
  for (const section of sections) {
    const tab = section.tabs.find((item) => item.view === view);
    if (tab) return { section, tab };
  }
  return null;
}

/** Un onglet qui existe mais que cette personne n'a pas dans son menu : elle a déjà mieux ailleurs. */
export function hiddenTab(view: ViewName, vue: string | null) {
  if (vue === null) return null;
  for (const section of NAV_SECTIONS) {
    const tab = section.tabs.find((item) => item.view === view && (item.vue === vue || Boolean(item.aussi?.includes(vue))));
    if (tab) return { section, tab };
  }
  return null;
}

/** Le nom de l'écran tel qu'il est écrit dans le menu et les réglages. */
export function screenLabel(view: ViewName): string {
  const tab = NAV_SECTIONS.flatMap((section) => section.tabs).find((item) => item.view === view);
  return SCREEN_LABELS[view] ?? tab?.label ?? view;
}

/** Comment nommer une adresse sur un bouton « Retour » : l'onglet, l'écran, ou la fiche. */
export function placeName(path: string): string {
  const [address, search = ""] = path.split("?");
  const route = parsePath(address);
  if (route.resultsClassId) return "Résultats de la classe";
  if (route.gradeCourseId) return route.gradeEvaluationId ? "Feuille de notes" : "Notes de la matière";
  if (route.classId) return "La classe";
  if (route.evaluatedId) return "Son évaluation";
  if (route.studentId || route.personId || route.dossier || route.employeeId) return "Sa fiche";
  const vue = new URLSearchParams(search).get("vue");
  const tabs = NAV_SECTIONS.flatMap((section) => section.tabs).filter((item) => item.view === route.view);
  const tab = tabs.find((item) => vue && (item.vue === vue || item.aussi?.includes(vue))) ?? (tabs.length === 1 ? tabs[0] : undefined);
  return tab?.label ?? screenLabel(route.view);
}

// Les écrans qui réunissent plusieurs onglets, ou rangés dans les réglages.
const SCREEN_LABELS: Partial<Record<ViewName, string>> = {
  "Vue d'ensemble": "Accueil",
  Inscriptions: "Étudiants",
  Paiements: "Paiements",
  Enseignement: "Emploi du temps et cours faits",
  Personnel: "Personnel",
  Comptabilité: "Comptabilité",
  Rapports: "Rapports",
  "Fiche dossier": "Dossier",
  Profil: "Mon compte",
  Paramètres: "Réglages",
  Référentiels: "Pièces et frais d'inscription",
  "Structure académique": "Années, filières et matières",
  "Frais de scolarité": "Prix de la scolarité",
  "Paramètres finances": "Réglages des dépenses",
  Synchronisation: "Travail sans internet",
  Corbeille: "Corbeille",
  Audit: "Qui a fait quoi",
  Suggestions: "Idées reçues",
  Impressions: "Documents imprimés",
  Sauvegardes: "Copies de sécurité",
  "Site vitrine": "Site internet",
  "À propos du SGI": "À propos du logiciel",
  "Manuel d'utilisation": "Guide",
};
