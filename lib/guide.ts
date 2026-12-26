import { hasAccess, opens } from "@/lib/access";
import { keepsFinances } from "@/lib/expenses";
import { TEACHER_SPACE } from "@/lib/teacher-space";
import { User } from "@/lib/types";

/** Ce qui bloque le plus souvent, et le geste qui le règle. « words » : d'autres mots pour le retrouver. */
export type Problem = { question: string; answer: string; words?: string; path?: string; button?: string; when?: (user: User | null) => boolean };

const sees = (...areas: Parameters<typeof hasAccess>[1][]) => opens("view", ...areas);
const admin = (user: User | null) => user?.role === "admin";
/** Un professeur sans autre fonction : il note ses cours, mais ne gère ni les classes ni le personnel. */
export const teacherOnly = (user: User | null) => hasAccess(user, "teaching", "edit") && !sees("academics", "deliberations", "hr")(user);

export const PROBLEMS: Problem[] = [
  {
    question: "J'ai encaissé un mauvais montant",
    answer: "Retrouvez le paiement dans « Paiements reçus », ouvrez-le et touchez « Annuler ce paiement ». Encaissez ensuite le bon montant. L'annulation reste écrite dans l'historique : c'est normal.",
    words: "annuler supprimer effacer corriger paiement encaissement reçu erreur trompé argent",
    path: "/paiements?vue=journal", button: "Voir les paiements reçus", when: sees("payments"),
  },
  {
    question: "Un étudiant n'apparaît pas quand je mets les notes",
    answer: "Il n'a pas encore de classe. Touchez son nom dans la liste des étudiants sans classe : « Mettre en classe » est en haut de sa fiche.",
    words: "manque liste appel classe absent",
    path: "/academique/etudiants?classe=aucune", button: "Voir les étudiants sans classe", when: sees("grades", "academics", "enrollments", "deliberations"),
  },
  {
    question: "La carte d'un étudiant ne s'imprime pas",
    words: "matricule manque bloquée impossible",
    answer: "Il lui manque son matricule ou sa classe. Ouvrez sa fiche : ce qui manque est écrit en haut, avec le bouton pour le compléter. La photo est conseillée, mais la carte s'imprime aussi sans elle.",
    path: "/academique/etudiants", button: "Ouvrir la liste des étudiants", when: sees("enrollments", "academics"),
  },
  {
    question: "Un étudiant n'arrive pas à ouvrir son application",
    answer: "Ouvrez sa fiche, « Autres actions », puis « Donner un code d'accès ». Il scanne le carré de sa petite fiche avec son téléphone et choisit un nouveau mot de passe. L'ancien code ne marche plus.",
    words: "code perdu mot de passe oublié connexion téléphone",
    path: "/academique/etudiants", button: "Ouvrir la liste des étudiants", when: sees("people", "enrollments"),
  },
  {
    question: "J'ai ajouté deux fois la même personne",
    answer: "Ouvrez la fiche en trop, puis « Autres actions » : « Supprimer cette inscription », ou « Supprimer cette personne » si elle n'est pas inscrite. Tout va dans la corbeille : un administrateur peut le remettre.",
    words: "double doublon supprimer effacer erreur",
    path: "/academique/etudiants", button: "Ouvrir la liste des étudiants", when: opens("edit", "people", "enrollments"),
  },
  {
    question: "Je ne peux pas valider les résultats",
    answer: "L'écran dit ce qui manque, avec le bouton pour le faire. Quand il ne manque plus rien, « Valider les résultats » est prêt.",
    path: "/academique/deliberations", button: "Voir les résultats", when: sees("deliberations"),
  },
  {
    question: "Une matière n'a pas de professeur",
    answer: "« À terminer » montre les matières sans professeur : choisissez le nom dans la liste, c'est tout.",
    path: "/academique/tableau-de-bord", button: "Voir ce qui reste à terminer", when: sees("academics"),
  },
  {
    question: "Il manque de l'argent dans ce que la caisse a remis",
    answer: "Dans « Argent remis », touchez « Il manque de l'argent » et écrivez ce qui manque. La caisse devra l'expliquer. Rien n'est effacé.",
    path: "/paiements/validation", button: "Voir l'argent remis", when: sees("payment-validation"),
  },
  {
    question: "Ma demande de dépense n'avance pas",
    answer: "Ouvrez-la : il est écrit qui doit donner son accord, ou qui doit payer.",
    path: "/etats-de-besoin", button: "Voir mes demandes", when: (user) => hasAccess(user, "expenses") && !keepsFinances(user),
  },
  {
    question: "J'ai validé ou ajouté une dépense par erreur",
    answer: "Dans la liste des dépenses, touchez « Payées », ouvrez-la, puis « Annuler la dépense ». Elle quitte aussitôt le livre des comptes ; elle reste dans la liste, marquée « Annulée », avec votre raison.",
    words: "annuler supprimer effacer corriger dépense payée validée trompé mauvais montant double livre des comptes sortie",
    path: "/etats-de-besoin", button: "Voir les dépenses", when: keepsFinances,
  },
  {
    question: "Il n'y a plus assez de budget pour une dépense",
    words: "changer augmenter montant prévu catégorie dépassé",
    answer: "Dans « Budget », touchez la catégorie et augmentez le montant prévu. La demande peut ensuite être acceptée.",
    path: "/budget", button: "Ouvrir le budget", when: (user) => hasAccess(user, "finance-settings", "edit"),
  },
  {
    question: "Un employé manque dans la paie",
    answer: "Son contrat est fini, ou n'a pas été fait. Ouvrez sa fiche et touchez « Faire son contrat » : la paie en préparation se met à jour toute seule.",
    path: "/personnel?vue=dossiers", button: "Voir les employés", when: sees("hr", "payroll"),
  },
  {
    question: "J'ai supprimé quelque chose par erreur",
    answer: "Rien n'est perdu. Dans la corbeille, touchez la ligne, puis « Remettre à sa place ».",
    words: "récupérer restaurer retrouver remettre effacé corbeille étudiant paiement compte annonce",
    path: "/corbeille", button: "Ouvrir la corbeille", when: admin,
  },
  {
    question: "J'ai supprimé quelque chose par erreur",
    answer: "Rien n'est perdu : tout reste dans la corbeille. Demandez à un administrateur de le remettre à sa place.",
    words: "récupérer restaurer retrouver remettre effacé corbeille étudiant paiement compte annonce",
    when: (user) => !admin(user),
  },
  {
    question: "Un professeur veut faire l'appel avec son téléphone",
    answer: "Il lui faut un compte à son nom. L'adresse à ouvrir est écrite avec son mot de passe, quand vous créez le compte ou lui donnez un nouveau mot de passe.",
    words: "espace professeur enseignant adresse connexion absent",
    path: "/parametres/utilisateurs", button: "Voir les comptes", when: admin,
  },
  {
    question: "Je veux faire l'appel avec mon téléphone",
    answer: "Ouvrez votre espace professeur, avec le même email et le même mot de passe : vos cours du jour y sont. Touchez les absents, ou scannez les cartes.",
    words: "espace professeur enseignant absent présence scanner carte",
    path: TEACHER_SPACE, button: "Ouvrir mon espace", when: teacherOnly,
  },
  {
    question: "Un collègue a oublié son mot de passe",
    words: "nouveau changer compte connexion perdu",
    answer: "Dans « Réglages », « Comptes des collègues », touchez son nom, puis « Autres actions » et « Donner un nouveau mot de passe ». Il n'est montré qu'une fois : notez-le.",
    path: "/parametres/utilisateurs", button: "Voir les comptes", when: admin,
  },
  {
    question: "Rien ne s'imprime",
    words: "imprimer imprimante impression papier document marche fonctionne pas bloqué",
    answer: "Vérifiez que l'imprimante est allumée et qu'elle a du papier. Quand la fenêtre dit « Le document est prêt », touchez « Imprimer ». Toujours rien ? Touchez « Voir » : le document s'ouvre, et vous pouvez l'imprimer de là ou en garder une copie.",
  },
  {
    question: "Je ne sais pas comment un nom s'écrit",
    answer: "Écrivez-le comme vous l'entendez. Les recherches acceptent les fautes et montrent d'abord ce qui ressemble le plus.",
    words: "recherche chercher trouver faute orthographe",
  },
  {
    question: "Je veux revenir à l'écran d'avant",
    answer: "Touchez la flèche en haut à gauche : le nom à côté dit où elle ramène. La liste revient là où vous l'aviez laissée.",
    words: "retour arrière flèche précédent quitter",
  },
  {
    question: "Il est écrit « Sans internet »",
    answer: "Vous pouvez continuer : ce que vous enregistrez reste sur cet appareil et part tout seul au retour d'internet. Gardez seulement la page ouverte jusqu'à ce que le message disparaisse.",
  },
  {
    question: "Je ne vois pas un écran dont on me parle",
    words: "menu manque droit accès autorisation bouton",
    answer: "Le menu ne montre que ce que votre poste permet. Demandez à l'administrateur : il peut vous donner ce droit dans « Réglages », « Postes et droits ».",
  },
  {
    question: "On me demande de me reconnecter",
    words: "connexion session déconnecté expiré",
    answer: "Une fois connecté, vous le restez 12 heures, même si vous fermez l'application. Ensuite, entrez de nouveau votre mot de passe : vous revenez sur le même écran. Si d'autres personnes utilisent cet appareil, touchez « Se déconnecter » dans « Mon compte » avant de partir.",
  },
];
