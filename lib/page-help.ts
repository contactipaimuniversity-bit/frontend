import { decidesExpenses, keepsFinances } from "@/lib/expenses";
import { HelpedView } from "@/lib/routes";
import { User } from "@/lib/types";

/** L'aide d'un écran : une phrase, puis les gestes dans l'ordre. Rien d'autre. */
export type PageHelp = { summary: string; steps: string[] };

export const PAGE_HELP: Record<HelpedView, PageHelp> = {
  "Vue d'ensemble": {
    summary: "Votre point de départ : choisissez ce que vous venez faire.",
    steps: ["Touchez ce que vous voulez faire : le bon écran s'ouvre.", "« À faire » montre ce qui vous attend, le plus urgent en premier.", "Vous cherchez quelqu'un ? Tapez son nom en haut, même avec des fautes.", "Partout, la flèche en haut à gauche ramène à l'écran d'avant."],
  },
  Étudiants: {
    summary: "Tous les étudiants de l'année, avec leur classe et ce qu'ils doivent.",
    steps: ["Tapez un nom, un matricule ou un téléphone, ou choisissez une classe.", "Touchez l'étudiant pour ouvrir sa fiche : on y fait tout pour lui (encaisser, pièces, classe, carte, code).", "Pour plusieurs étudiants à la fois, cochez-les : les boutons apparaissent en bas.", "« Inscrire un étudiant » vous guide étape par étape."],
  },
  Inscriptions: {
    summary: "Tous les étudiants de l'année, avec leur classe et ce qu'ils doivent.",
    steps: ["Touchez l'étudiant pour ouvrir sa fiche."],
  },
  "Fiche dossier": {
    summary: "Tout ce qui concerne cette personne, au même endroit.",
    steps: ["En haut, ce qui manque, avec le bouton pour le régler.", "Les onglets montrent le reste : paiements, pièces, classe et notes."],
  },
  "Classes et étudiants": {
    summary: "Les classes de l'année et les étudiants de chacune.",
    steps: ["Touchez une classe pour voir ses étudiants, ses matières et ses absences.", "« Ajouter des étudiants » propose ceux qui n'ont pas encore de classe.", "« Créer une classe » demande seulement le niveau et la filière : le nom est proposé."],
  },
  "Fiches d'accès": {
    summary: "Les cartes à imprimer, et les codes qui ouvrent l'application étudiant.",
    steps: ["Choisissez une classe, ou cochez les étudiants.", "« Imprimer les cartes » : le recto puis le verso, sur la même feuille.", "« Donner les codes » imprime une petite fiche par étudiant : il scanne le carré avec son téléphone, puis choisit son mot de passe."],
  },
  Certificats: {
    summary: "Les certificats d'inscription et de scolarité, prêts à imprimer.",
    steps: ["Cherchez l'étudiant.", "Touchez « Imprimer » : le certificat se prépare, puis part à l'imprimante."],
  },
  "Contrôle des cartes": {
    summary: "Vérifier la carte d'un étudiant à l'entrée.",
    steps: ["Montrez le code de la carte à la caméra.", "Vert : la carte est bonne. Rouge : la raison est écrite."],
  },
  Annonces: {
    summary: "Les messages que les étudiants lisent dans leur application.",
    steps: ["« Écrire une annonce » : dites pour qui, puis écrivez le message.", "Dès que vous touchez « Publier », les étudiants la voient.", "Touchez une annonce pour la corriger ou la supprimer."],
  },
  "Demandes de bourse": {
    summary: "Les candidats à une bourse, du dépôt à la décision.",
    steps: ["« Enregistrer une demande » ajoute un candidat.", "Touchez un candidat : la prochaine chose à faire est écrite en haut de son dossier.", "Une demande acceptée s'inscrit d'un geste, sans rien retaper."],
  },
  Prospects: {
    summary: "Les personnes qui se sont renseignées et qu'il faut rappeler.",
    steps: ["Celles à rappeler sont en premier.", "Après l'appel, touchez « Noter l'appel ».", "Quand la personne se décide, « Inscrire » reprend ses informations."],
  },
  "Futurs étudiants": {
    summary: "Les lycéens qui ont laissé leurs coordonnées sur le site internet.",
    steps: ["Appelez le parent, puis touchez « J'ai appelé ».", "Ceux qui restent à appeler sont en premier."],
  },
  Personnes: {
    summary: "Tout le monde, inscrit ou non.",
    steps: ["Cherchez par nom ou téléphone.", "Touchez la personne pour ouvrir sa fiche."],
  },
  Paiements: {
    summary: "L'argent des étudiants : ce qui est payé, ce qui reste à payer.",
    steps: ["« Encaisser un paiement » : choisissez l'étudiant, le montant est déjà calculé, le reçu sort tout de suite.", "« Qui doit payer » montre les étudiants en retard, avec leur téléphone.", "Une erreur ? Dans « Paiements reçus », touchez « Actions » sur la ligne, puis « Annuler ce paiement »."],
  },
  "Validation des encaissements": {
    summary: "Confirmer que la caisse a bien remis l'argent encaissé.",
    steps: ["Comptez l'argent remis par la personne.", "Le compte est bon : « J'ai reçu cet argent ».", "Il en manque : « Il manque de l'argent », puis écrivez ce qui manque."],
  },
  "Frais de scolarité": {
    summary: "Ce que coûte la scolarité : les mois à payer, le prix, les bourses et les autres frais.",
    steps: ["Touchez une ligne pour changer un prix ou une bourse.", "Le changement vaut pour les mois pas encore payés. Ce qui est payé ne bouge pas."],
  },
  "Évaluations et notes": {
    summary: "Les devoirs, les examens et leurs notes.",
    steps: ["Ouvrez la matière, puis le devoir. S'il n'existe pas, « Nouveau devoir ou examen ».", "Tapez une note, puis la touche Entrée : on passe à l'étudiant suivant.", "Touchez « Absent » pour quelqu'un qui n'est pas venu, puis « Enregistrer les notes ».", "« Dates des examens » : quand et où ils se passent. « Ajouter un examen » en met un de plus."],
  },
  Enseignement: {
    summary: "Les cours de la semaine, et ceux qui ont eu lieu.",
    steps: ["« Emploi du temps » : « Ajouter un cours » le place dans la semaine. Touchez un cours pour le déplacer.", "« Cours et appel » : touchez un cours du jour, puis les étudiants absents. Un professeur peut aussi le faire avec son téléphone.", "« Heures de cours » : les cours donnés dans le mois, professeur par professeur."],
  },
  Délibérations: {
    summary: "Les moyennes, les bulletins et le passage en année supérieure.",
    steps: ["Choisissez le semestre, puis touchez la classe : l'écran dit ce qui manque encore, avec un bouton pour le faire.", "Quand toutes les notes sont là, « Valider les résultats », puis « Imprimer les bulletins ».", "En fin d'année, « Année entière », puis « Inscrire pour l'année suivante »."],
  },
  "Tableau de bord académique": {
    summary: "Ce qui reste à terminer pour les notes et les cours.",
    steps: ["Chaque ligne dit ce qui manque.", "Touchez-la, ou le bouton au bout de la ligne, pour le faire."],
  },
  "Statistiques académiques": {
    summary: "La réussite par classe, le nombre d'étudiants et les cours donnés.",
    steps: ["Choisissez « Réussite », « Étudiants » ou « Cours ».", "Les classes en difficulté sont en premier : touchez-en une pour voir ses résultats."],
  },
  "Structure académique": {
    summary: "L'organisation des études : années, filières, niveaux, matières et salles.",
    steps: ["Ces réglages se font une fois par an.", "Rien n'est effacé : ce qui ne sert plus se désactive."],
  },
  "États de besoin": {
    summary: "Les dépenses demandées, et où elles en sont.",
    steps: ["« Demander une dépense » : dites quoi, combien et pourquoi, puis joignez une photo du devis.", "Le système écrit la lettre de demande et l'envoie avec.", "L'étiquette dit où elle en est : verte, elle est validée ; rouge, elle est refusée.", "Touchez une demande pour voir qui doit répondre, et la réponse."],
  },
  Budget: {
    summary: "Ce qu'il reste pour chaque catégorie de dépense.",
    steps: ["Touchez une catégorie pour voir où est passé l'argent et changer le montant prévu.", "En rouge : la catégorie a dépassé ce qui était prévu."],
  },
  "Paramètres finances": {
    summary: "Les réglages des dépenses : catégories, fournisseurs, années et accords.",
    steps: ["Touchez une ligne pour la corriger.", "Le bouton du haut ajoute."],
  },
  Personnel: {
    summary: "Les employés de l'école, leur contrat, leurs congés et leurs présences.",
    steps: ["Touchez un nom pour ouvrir sa fiche : contrat, paye, congés et papiers y sont.", "« Ajouter un employé » : la personne, puis son contrat, dans la même fenêtre.", "« Présences » : l'arrivée, le départ ou l'absence se notent sur la ligne de chacun."],
  },
  Paie: {
    summary: "Les salaires du mois.",
    steps: ["« Préparer la paie » calcule tous les salaires. Elle se met ensuite à jour toute seule.", "Touchez un nom pour ajouter une prime ou une avance.", "Une autre personne la valide, puis « Noter le versement »."],
  },
  Recrutement: {
    summary: "Les personnes qui veulent travailler à l'école.",
    steps: ["« Enregistrer une candidature ».", "Quand la personne est retenue, « Embaucher » crée sa fiche d'employé."],
  },
  "Évaluation du personnel": {
    summary: "Noter le travail des employés.",
    steps: ["« Commencer une évaluation » : le système prépare les questions de chacun selon son travail.", "Chaque employé se donne ses notes, puis son nom passe dans « À noter ».", "Touchez son nom, donnez vos notes, puis « Terminer son évaluation »."],
  },
  "Mon évaluation": {
    summary: "Les notes que vous vous donnez, puis celles de votre responsable.",
    steps: ["Touchez une note de 1 à 10 à chaque question : tout s'enregistre tout seul.", "« Envoyer mes notes » quand vous avez fini. Votre responsable vous note ensuite."],
  },
  "Journal des entrées et dépenses": {
    summary: "Un grand tableau : les entrées d'un côté, les sorties de l'autre, avec le total de chaque côté.",
    steps: ["Choisissez le mois. Les paiements des étudiants, les dépenses validées et les salaires s'y écrivent tout seuls.", "« Par catégorie » montre ce qui coûte le plus. Touchez une ligne pour savoir d'où elle vient.", "« Ajouter une entrée », pour qui tient la comptabilité : un don, un prêt, une location…", "« Ajouter l'argent de départ », une seule fois : le système calcule ensuite ce qu'il reste."],
  },
  Comptabilité: {
    summary: "Les écritures de l'école. Elles se créent seules à partir des paiements et des dépenses.",
    steps: ["« Écritures » : touchez une ligne pour la lire, la valider ou l'annuler.", "« Comptes » : ce qu'il y a dans chaque compte ; touchez-en un pour voir ses mouvements.", "« Résultat et bilan » : ce que l'école a gagné et ce qu'elle possède."],
  },
  "Résumé de la journée": {
    summary: "Tout ce qui a été fait dans la journée, et par qui.",
    steps: ["Les flèches changent de jour.", "Choisissez un sujet, ou écrivez un nom.", "Touchez une ligne pour voir le détail."],
  },
  Rapports: {
    summary: "Combien l'école a encaissé, combien de personnes se sont inscrites.",
    steps: ["Choisissez le mois ou l'année, ou deux dates.", "Touchez un nombre pour voir les noms.", "« Imprimer le rapport » prépare la feuille à remettre à la direction."],
  },
  Référentiels: {
    summary: "Les pièces à apporter, et ce que coûte le dossier ou l'inscription.",
    steps: ["Touchez une ligne pour la corriger.", "« Ajouter » pour une nouvelle pièce ou un nouveau frais."],
  },
  "Site vitrine": {
    summary: "Ce que les visiteurs voient sur le site internet de l'école.",
    steps: ["Choisissez les images du haut, les actualités ou les questions.", "Touchez une ligne pour la corriger. Le bouton du haut ajoute.", "Le changement se voit tout de suite sur le site."],
  },
  "Formations des étudiants": {
    summary: "Les cours en ligne que l'étudiant trouve dans son application.",
    steps: ["« Ajouter une formation » : collez l'adresse du cours, puis écrivez son titre.", "Touchez une ligne pour la corriger, la changer de place ou la supprimer.", "L'étudiant voit le changement la prochaine fois qu'il ouvre son application."],
  },
  Synchronisation: {
    summary: "Ce que vous avez enregistré sans internet, et qui attend de partir.",
    steps: ["Tout part tout seul au retour d'internet.", "Une ligne en rouge n'a pas pu partir : touchez-la pour voir pourquoi."],
  },
  Corbeille: {
    summary: "Ce qui a été supprimé. Rien n'est perdu.",
    steps: ["Touchez une ligne pour voir ce qu'elle contient.", "« Remettre à sa place » la rend comme avant, avec ses paiements et sa carte."],
  },
  Suggestions: {
    summary: "Les idées et les problèmes envoyés par vos collègues.",
    steps: ["Touchez un message pour le lire.", "Un bouton ouvre l'écran dont il parle."],
  },
  Impressions: {
    summary: "Les documents imprimés, par qui et quand.",
    steps: ["Choisissez le jour ou le mois, ou cherchez un nom ou un numéro.", "Touchez une ligne pour voir le détail."],
  },
  Sauvegardes: {
    summary: "Les copies de sécurité de toutes les données.",
    steps: ["« Faire une copie maintenant » avant un gros changement.", "Touchez une copie pour la télécharger, ou pour vérifier qu'elle est bonne."],
  },
  Audit: {
    summary: "Qui a fait quoi, et quand.",
    steps: ["Choisissez le jour ou le mois, puis la personne si besoin.", "Touchez une ligne pour voir ce qui a changé."],
  },
  Profil: {
    summary: "Votre compte : votre nom, votre photo, votre mot de passe et l'affichage.",
    steps: ["Touchez ce que vous voulez changer : cela ne change que chez vous."],
  },
  Paramètres: {
    summary: "Tous les réglages, au même endroit.",
    steps: ["Ce qui manque est en haut, avec le bouton pour le faire.", "Cherchez un mot (« prix », « matière », « bourse »…), puis touchez le réglage."],
  },
  "À propos du SGI": {
    summary: "À quoi sert ce logiciel.",
    steps: ["Rien à faire ici."],
  },
  Assistant: {
    summary: "Posez votre question avec vos mots, même mal écrits.",
    steps: ["« Comment imprimer les cartes ? » : il explique quoi toucher, avec le bouton pour y aller.", "« Qui n'a pas payé novembre en L1 ? » : il cherche la réponse dans vos données.", "Il ne montre que ce que vous avez le droit de voir."],
  },
};

type OwnHelp = PageHelp & { who: (user: User | null) => boolean };
/** Le même écran ne sert pas à la même chose pour tous : ceux qui demandent, ceux qui donnent leur accord, qui tient les finances. */
const OWN_HELP: Partial<Record<HelpedView, OwnHelp[]>> = {
  "États de besoin": [
    {
      who: keepsFinances,
      summary: "Toutes les dépenses, validées ou pas. L'étiquette dit où en est chacune.",
      steps: ["« Ajouter une dépense » : dites pour quoi, combien et quand elle a été payée. Elle s'écrit aussitôt dans le livre des comptes.", "« À valider » ne garde que celles qui attendent votre décision.", "Touchez une dépense pour la lire, la valider, la refuser ou l'annuler.", "Une dépense annulée quitte le livre des comptes, mais reste dans la liste."],
    },
    {
      who: decidesExpenses,
      summary: "Toutes les dépenses, validées ou pas. L'étiquette dit où en est chacune.",
      steps: ["« À valider » ne garde que celles qui attendent votre décision.", "Touchez une dépense pour la lire, avec son devis et ce qui restera dans le budget.", "« Valider » : dites quel jour et comment elle est payée. Elle s'écrit aussitôt dans le livre des comptes.", "« Refuser » demande une raison : la personne la verra."],
    },
  ],
};
/** Les textes d'un écran, du plus précis au plus général : chacun lit le premier qui le concerne. */
export const helpsOf = (view: HelpedView): OwnHelp[] => [...(OWN_HELP[view] ?? []), { ...PAGE_HELP[view], who: () => true }];
export const pageHelp = (user: User | null, view: HelpedView): PageHelp => helpsOf(view).find(({ who }) => who(user))!;
