import { Banknote, Coins, type LucideIcon, ReceiptText, School, ShieldCheck, Users } from "lucide-react";
import { canOpenView } from "@/lib/navigation";
import { pathForView } from "@/lib/routes";
import { User, ViewName } from "@/lib/types";

// Tous les réglages au même endroit. Ce qui va ensemble est sur la même page :
// les mois et leur prix, les bourses et leurs conditions, les filières et leurs pôles.
// Ce qui ne regarde que soi (affichage, mot de passe) est dans « Mon compte ».

export type Setting = {
  label: string;
  hint: string;
  view: ViewName;
  vue?: string;
  /** Adresse, quand ce n'est pas celle de l'écran et de sa rubrique. */
  path?: string;
  when?: (user: User | null) => boolean;
};
export type SettingGroup = { label: string; icon: LucideIcon; items: Setting[] };

const admin = (user: User | null) => user?.role === "admin";

export const SETTING_GROUPS: SettingGroup[] = [
  {
    label: "L'école",
    icon: School,
    items: [
      { label: "Années scolaires", hint: "ouvrir clôturer terminer année académique rentrée changer", view: "Structure académique", vue: "annees" },
      { label: "Filières et pôles", hint: "filière pôle parcours formation tronc commun", view: "Structure académique", vue: "filieres" },
      { label: "Niveaux", hint: "L1 L2 L3 licence master cycle", view: "Structure académique", vue: "niveaux" },
      { label: "Matières et coefficients", hint: "maquette unité crédit programme matière coefficient", view: "Structure académique", vue: "maquettes" },
      { label: "Salles", hint: "salle capacité bâtiment", view: "Structure académique", vue: "salles" },
      { label: "Règles de passage", hint: "moyenne validation crédits compensation absences bulletin", view: "Structure académique", vue: "regles" },
      { label: "Site internet", hint: "site vitrine carrousel image photo actualité nouvelle question internet page", view: "Site vitrine" },
      { label: "Formations des étudiants", hint: "cours en ligne certification certificat Microsoft Cisco Google application lien adresse", view: "Formations des étudiants" },
    ],
  },
  {
    label: "Argent des étudiants",
    icon: Coins,
    items: [
      { label: "Prix de la scolarité", hint: "mois calendrier tarif mensualité prix niveau filière", view: "Frais de scolarité", vue: "tarifs" },
      { label: "Pièces et frais d'inscription", hint: "dossier document fourniture frais pièce à fournir", view: "Référentiels", vue: "dossiers" },
      { label: "Bourses", hint: "type de bourse réduction moyenne échéance", view: "Frais de scolarité", vue: "bourses" },
      { label: "Autres frais", hint: "tenue polo badge sortie frais annexe", view: "Frais de scolarité", vue: "annexes" },
    ],
  },
  {
    label: "Dépenses",
    icon: ReceiptText,
    items: [
      { label: "Catégories de dépense", hint: "catégorie ligne budgétaire", view: "Paramètres finances", vue: "categories" },
      { label: "Fournisseurs", hint: "fournisseur bénéficiaire", view: "Paramètres finances", vue: "fournisseurs" },
      { label: "Années de budget", hint: "exercice budgétaire ouvrir clôturer terminer", view: "Paramètres finances", vue: "exercices" },
      { label: "Accord pour les dépenses", hint: "qui doit valider accepter règle seuil double validation deux accords budget bloquant", view: "Paramètres finances", vue: "regles" },
    ],
  },
  {
    label: "Paie",
    icon: Banknote,
    items: [
      { label: "Primes, retenues et cotisations", hint: "rubrique prime retenue cotisation CNSS impôt", view: "Paie", vue: "rubriques" },
      { label: "Congés et jours travaillés", hint: "congé jours ouvrés budget paie", view: "Paie", vue: "reglages" },
    ],
  },
  {
    label: "Collègues",
    icon: Users,
    items: [
      { label: "Comptes des collègues", hint: "utilisateur collègue mot de passe oublié créer supprimer compte", view: "Paramètres", path: "/parametres/utilisateurs", when: admin },
      { label: "Postes et droits", hint: "poste métier droit accès autorisation permission collègue utilisateur", view: "Paramètres", path: "/parametres/postes", when: admin },
    ],
  },
  {
    label: "Suivi",
    icon: ShieldCheck,
    items: [
      { label: "Qui a fait quoi", hint: "historique des actions audit activité supprimé modifié changé collègue paiement note étudiant", view: "Audit" },
      { label: "Corbeille", hint: "supprimé effacé erreur restaurer récupérer remettre", view: "Corbeille" },
      { label: "Documents imprimés", hint: "impression document imprimé reçu carte", view: "Impressions" },
      { label: "Copies de sécurité", hint: "sauvegarde sauvegarder base données restauration perdre", view: "Sauvegardes" },
      { label: "Idées reçues", hint: "suggestion remarque problème signalé", view: "Suggestions" },
    ],
  },
];

/** Ce qui ne regarde que soi : trouvé par la recherche, ouvert dans « Mon compte ». */
export const PERSONAL_SETTINGS: Setting[] = [
  { label: "Mode sombre et taille du texte", hint: "affichage apparence couleur police style écran nuit clair grand petit agrandir lettres caractères lire", view: "Profil", path: "/profil" },
  { label: "Changer mon mot de passe", hint: "photo profil email compte", view: "Profil", path: "/profil" },
  { label: "Entrer avec mon empreinte ou mon visage", hint: "face id touch id windows hello biométrie doigt déverrouiller connexion", view: "Profil", path: "/profil" },
  { label: "Se déconnecter", hint: "déconnexion quitter sortir fermer session", view: "Profil", path: "/profil" },
  { label: "Installer le logiciel sur cet appareil", hint: "application icône téléphone ordinateur raccourci bureau", view: "Profil", path: "/profil" },
  { label: "Travail sans internet", hint: "hors connexion synchronisation attente envoi", view: "Synchronisation" },
  { label: "À propos du logiciel", hint: "version logiciel", view: "À propos du SGI" },
];

export const pathForSetting = (item: Setting) => item.path ?? `${pathForView(item.view)}${item.vue ? `?vue=${item.vue}` : ""}`;

/** Les réglages ouverts à cet utilisateur, groupe par groupe. */
export function visibleSettings(user: User | null): SettingGroup[] {
  return SETTING_GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => (item.when ? item.when(user) : canOpenView(user, item.view))) })).filter((group) => group.items.length > 0);
}

/** Cette rubrique est-elle un réglage ? */
export const isSetting = (view: ViewName, vue: string) => SETTING_GROUPS.some((group) => group.items.some((item) => item.view === view && item.vue === vue));

/** Le réglage correspondant à l'écran affiché, pour son titre et son retour. */
export function settingAt(view: ViewName, vue: string | null, path: string): Setting | null {
  const items = SETTING_GROUPS.flatMap((group) => group.items);
  if (view === "Paramètres") return items.find((item) => item.path === path) ?? null;
  return items.find((item) => item.view === view && item.vue === (vue ?? undefined)) ?? items.find((item) => item.view === view) ?? null;
}
