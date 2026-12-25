import { hasAccess, type AccessArea } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { pathForView } from "@/lib/routes";
import { User, ViewName } from "@/lib/types";

/** Un réglage sans lequel quelqu'un sera bloqué dans son travail. */
export type Missing = { key: string; label: string; why: string; action: string; path: string };
type Probe = { areas: AccessArea[] | "admin"; load: () => Promise<Array<Missing | false>> };

const at = (view: ViewName, vue: string, create = false) => `${pathForView(view)}?vue=${vue}${create ? "&nouveau=1" : ""}`;
const covers = (period: { dateDebut: string; dateFin: string }) => {
  const now = Date.now();
  return new Date(period.dateDebut).getTime() <= now && new Date(period.dateFin).getTime() >= now;
};

// Chaque ligne n'apparaît que si elle manque vraiment, avec le bouton qui la règle.
const PROBES: Probe[] = [
  {
    areas: ["academics"],
    load: async () => {
      const [years, programs] = await Promise.all([
        apiFetch<Array<{ dateDebut: string; dateFin: string; _count?: { classes: number } }>>("/academique/annees"),
        apiFetch<Array<{ actif: boolean }>>("/academique/filieres"),
      ]);
      const current = years.find(covers);
      return [
        !current && { key: "annee", label: "L'année scolaire n'est pas ouverte", why: "Sans elle, on ne peut ni créer de classe ni inscrire.", action: "Ouvrir l'année", path: at("Structure académique", "annees", true) },
        !programs.some((item) => item.actif) && { key: "filieres", label: "Aucune filière", why: "Il en faut une pour inscrire un étudiant.", action: "Ajouter une filière", path: at("Structure académique", "filieres", true) },
        Boolean(current && !current._count?.classes) && { key: "classes", label: "Aucune classe cette année", why: "Il en faut pour les cours, l'appel et les notes.", action: "Créer une classe", path: `${pathForView("Classes et étudiants")}?nouveau=1` },
      ];
    },
  },
  {
    areas: ["tuition-settings"],
    load: async () => {
      type Settings = { annee: string; annees: Array<{ libelle: string; dateDebut: string; dateFin: string }>; mois: unknown[]; tarifs: unknown[] };
      const latest = await apiFetch<Settings>("/frais-scolarite/parametres");
      // C'est l'année en cours qui compte : celle d'après se prépare plus tard.
      const current = latest.annees.find(covers);
      if (!current) return [];
      const settings = current.libelle === latest.annee ? latest : await apiFetch<Settings>(`/frais-scolarite/parametres?annee=${encodeURIComponent(current.libelle)}`);
      return [
        !settings.tarifs.length && { key: "prix", label: "Aucun prix de scolarité", why: "Le système ne peut pas dire ce que doit un étudiant.", action: "Écrire les prix", path: at("Frais de scolarité", "tarifs") },
        !settings.mois.length && { key: "mois", label: `Les mois à payer de ${settings.annee} ne sont pas écrits`, why: "Personne n'apparaîtra en retard de paiement.", action: "Écrire les mois", path: at("Frais de scolarité", "tarifs") },
      ];
    },
  },
  {
    areas: ["references"],
    load: async () => {
      const elements = await apiFetch<unknown[]>("/elements-requis");
      return [!elements.length && { key: "pieces", label: "Aucune pièce ni frais d'inscription", why: "Le système ne demandera rien à un nouvel étudiant.", action: "Ajouter", path: at("Référentiels", "dossiers", true) }];
    },
  },
  {
    areas: ["finance-settings"],
    load: async () => {
      const [categories, years, budget] = await Promise.all([
        apiFetch<Array<{ actif: boolean }>>("/finances/categories"),
        apiFetch<Array<{ dateDebut: string; dateFin: string; cloture: boolean }>>("/finances/exercices"),
        apiFetch<{ lignes?: Array<{ budget: string | number }> }>("/finances/budget").catch(() => null),
      ]);
      const open = years.some((year) => !year.cloture && covers(year));
      return [
        !categories.some((item) => item.actif) && { key: "categories", label: "Aucune catégorie de dépense", why: "Il en faut une pour demander une dépense.", action: "Ajouter une catégorie", path: at("Paramètres finances", "categories", true) },
        !open && { key: "exercice", label: "Aucune année de budget ouverte", why: "Aucune demande de dépense ne peut partir.", action: "Ouvrir l'année", path: at("Paramètres finances", "exercices", true) },
        open && !budget?.lignes?.some((line) => Number(line.budget) > 0) && { key: "budget", label: "Le budget est vide", why: "Écrivez combien l'école peut dépenser par catégorie.", action: "Remplir le budget", path: pathForView("Budget") },
      ];
    },
  },
  {
    areas: "admin",
    load: async () => {
      const [jobs, users, copies] = await Promise.all([
        apiFetch<unknown[]>("/utilisateurs/postes"),
        apiFetch<unknown[]>("/utilisateurs"),
        apiFetch<{ enRetard: boolean }>("/sauvegardes"),
      ]);
      return [
        !jobs.length && users.length <= 1 && { key: "comptes", label: "Vous êtes seul à avoir un compte", why: "Chaque collègue se connecte avec le sien.", action: "Ajouter un compte", path: "/parametres/utilisateurs?nouveau=1" },
        copies.enRetard && { key: "copies", label: "Pas de copie de sécurité récente", why: "En cas de panne, les dernières données seraient perdues.", action: "Faire une copie", path: pathForView("Sauvegardes") },
      ];
    },
  },
];

/** Ce qui manque à cet utilisateur pour que tout fonctionne. */
export async function missingSettings(user: User | null): Promise<Missing[]> {
  const mine = PROBES.filter((probe) => (probe.areas === "admin" ? user?.role === "admin" : probe.areas.some((area) => hasAccess(user, area, "edit"))));
  const found = await Promise.all(mine.map((probe) => probe.load().catch(() => [])));
  return found.flat().filter((item): item is Missing => Boolean(item));
}
