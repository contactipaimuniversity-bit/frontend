import { BadgeCheck, Banknote, BookOpen, CalendarDays, ChartColumn, ClipboardCheck, ClipboardList, Clock3, Coins, FileBadge, HandCoins, IdCard, KeyRound, type LucideIcon, Megaphone, NotebookPen, Palmtree, PiggyBank, ReceiptText, ScanLine, Search, UserPlus, UserRoundPlus, UserRoundX, Wallet } from "lucide-react";
import { hasAccess, opens } from "@/lib/access";
import { keepsFinances } from "@/lib/expenses";
import { canOpenView, pathForTab } from "@/lib/navigation";
import { navigateTo } from "@/lib/routes";
import { bestAnswers } from "@/lib/search-match";
import { User } from "@/lib/types";

// Ce qu'on vient faire, dit avec les mots de l'école. L'accueil, l'aide et la
// recherche partent de cette liste : on choisit la tâche, le système ouvre le bon endroit.

export type Task = {
  key: string;
  label: string;
  /** Autres mots que l'on taperait pour la trouver. */
  words: string;
  /** Comment elle se fait, dans l'ordre, avec les mots écrits sur les boutons. */
  how: string[];
  icon: LucideIcon;
  path: string;
  when: (user: User | null) => boolean;
};

const admin = (user: User | null) => user?.role === "admin";

/** Ouvre la fenêtre « Encaisser » par-dessus l'écran affiché, pour une personne choisie ou non. */
export const COLLECT_EVENT = "ipaim-encaisser";
export const openCollect = (personId?: string) => window.dispatchEvent(new CustomEvent(COLLECT_EVENT, { detail: { personId } }));
const COLLECT_PATH = "#encaisser";

// Les plus courantes d'abord : l'accueil montre les premières de chacun.
export const TASKS: Task[] = [
  { key: "inscrire", label: "Ajouter un étudiant", words: "inscrire inscription nouveau nouvelle élève", how: ["Quatre petites étapes : l'étudiant, sa famille, ses études, puis ses pièces et son paiement. Sa classe est choisie toute seule."], icon: UserPlus, path: "/academique/etudiants/nouveau", when: opens("edit", "enrollments") },
  { key: "encaisser", label: "Encaisser un paiement", words: "payer paiement argent versement verser reçu scolarité mensualité caisse frais étudiant élève parent inscription", how: ["Écrivez le nom de l'étudiant, puis touchez ce qu'on vient payer : le montant est déjà calculé.", "« Encaisser » : le reçu s'ouvre aussitôt, prêt à imprimer."], icon: Wallet, path: COLLECT_PATH, when: (user) => hasAccess(user, "payments", "edit") && canOpenView(user, "Étudiants") },
  { key: "chercher", label: "Chercher un étudiant", words: "voir liste étudiants élèves fiche dossier inscriptions", how: ["Écrivez son nom, même avec des fautes, ou choisissez sa classe.", "Touchez son nom : tout ce qui le concerne est dans sa fiche."], icon: Search, path: "/academique/etudiants", when: (user) => canOpenView(user, "Étudiants") },
  { key: "notes", label: "Mettre les notes d'un devoir", words: "devoir devoirs examen contrôle composition évaluation note saisir interrogation rattrapage étudiant élève", how: ["Touchez la matière, puis le devoir. S'il n'existe pas encore : « Nouveau devoir ou examen ».", "Tapez les notes : la touche Entrée passe à l'étudiant suivant.", "Finissez par « Enregistrer les notes »."], icon: NotebookPen, path: "/academique/notes", when: opens("edit", "grades", "deliberations") },
  { key: "appel", label: "Faire l'appel", words: "absent absents absence absences présence présences retard cours séance cahier de textes professeur enseignant venu étudiant classe", how: ["Touchez le cours du jour, puis seulement les étudiants absents.", "Finissez par « Enregistrer le cours »."], icon: ClipboardCheck, path: "/academique/enseignement?vue=cahier", when: opens("edit", "teaching") },
  { key: "cartes", label: "Imprimer les cartes des étudiants", words: "carte badge accès générer étudiant photo élève", how: ["Un seul bouton imprime toutes les cartes qui manquent. Pour une seule classe, choisissez-la d'abord.", "Imprimez recto verso, sur du papier épais."], icon: IdCard, path: "/acces-etudiants", when: opens("edit", "enrollments", "academics") },
  { key: "demande", label: "Enregistrer une demande de bourse", words: "bourse candidat dossier nouvelle demande", how: ["Quatre petites étapes : le candidat, sa famille, sa demande, puis ses pièces et son paiement."], icon: BadgeCheck, path: "/demandes/nouvelle", when: opens("edit", "scholarships") },
  { key: "impayes", label: "Voir qui n'a pas payé", words: "retard retards impayé impayés dette paiement payer argent relance mensualité scolarité recouvrement étudiant", how: ["La liste montre qui est en retard, de combien, et le téléphone à appeler."], icon: UserRoundX, path: "/paiements?vue=mensualites", when: opens("view", "payments") },
  { key: "codes", label: "Donner les codes d'accès", words: "code application étudiant mot de passe fiche accès connexion", how: ["Un seul bouton donne un code à tous ceux qui n'en ont pas, avec une petite fiche à découper pour chacun.", "Avec son téléphone, l'étudiant scanne sa fiche, puis choisit son mot de passe."], icon: KeyRound, path: "/acces-etudiants?vue=codes", when: opens("edit", "people", "enrollments") },
  { key: "certificat", label: "Imprimer un certificat", words: "attestation scolarité inscription certificat", how: ["Cherchez l'étudiant, puis touchez « Imprimer »."], icon: FileBadge, path: "/certificats", when: opens("view", "certificates") },
  { key: "remise", label: "Confirmer l'argent remis par la caisse", words: "valider encaissement remise caisse", how: ["Comptez l'argent remis. Le compte est bon : « J'ai reçu cet argent ».", "Il en manque : « Il manque de l'argent », et écrivez ce qui manque."], icon: Banknote, path: "/paiements/validation", when: opens("edit", "payment-validation") },
  // Qui tient les finances valide et paie d'un seul geste ; les autres n'ont qu'une moitié du travail.
  { key: "valider-depense", label: "Valider ou refuser une dépense", words: "accepter accord réponse état de besoin approbation achat demande payer fournisseur facture sortie", how: ["Touchez la dépense, dites quel jour et comment elle a été payée, puis « Valider » : elle s'écrit aussitôt dans le livre des comptes.", "« Refuser » demande une raison : la personne la verra."], icon: BadgeCheck, path: "/depenses/validation", when: keepsFinances },
  { key: "accepter-depense", label: "Accepter ou refuser une dépense", words: "valider accord réponse état de besoin approbation achat demande", how: ["Touchez la demande pour la lire, avec son devis et ce qui restera dans le budget.", "Puis « Accepter » ou « Refuser »."], icon: BadgeCheck, path: "/depenses/validation", when: (user) => opens("edit", "expense-approval", "expense-final-approval")(user) && !keepsFinances(user) },
  { key: "payer-depense", label: "Payer un fournisseur", words: "facture dépense décaissement livraison", how: ["Touchez la dépense : la livraison, la facture et le paiement se suivent dans la même fenêtre."], icon: HandCoins, path: "/depenses/execution", when: (user) => hasAccess(user, "expense-payment", "edit") && !canOpenView(user, "Validation des dépenses") },
  { key: "ajouter-depense", label: "Ajouter une dépense", words: "noter écrire loyer professeurs eau électricité achat acheter payé payée payer sortie argent fournisseur facture", how: ["Dites pour quoi, combien, quel jour et comment elle a été payée. Elle s'écrit aussitôt dans le livre des comptes."], icon: ReceiptText, path: "/etats-de-besoin?nouveau=1", when: keepsFinances },
  { key: "argent", label: "Ouvrir le livre des comptes", words: "voir journal argent entré sorti entrée sortie recette dépense tableau comparer total mois solde caisse banque reste comptabilité", how: ["Choisissez le mois : les entrées sont d'un côté, les sorties de l'autre, avec le total de chaque côté.", "Cochez « Par catégorie » pour voir ce qui coûte le plus."], icon: BookOpen, path: "/journal", when: (user) => canOpenView(user, "Journal des entrées et dépenses") },
  { key: "ajouter-entree", label: "Ajouter une entrée d'argent", words: "noter écrire don prêt emprunt location apport recette reçu argent autre livre des comptes", how: ["Dites d'où vient l'argent, combien et quel jour il est arrivé. Les paiements des étudiants s'écrivent déjà tout seuls.", "Une erreur ? Touchez-la dans le livre des comptes, puis « Annuler cette entrée »."], icon: PiggyBank, path: "/journal?nouveau=1", when: opens("edit", "accounting") },
  { key: "rapport", label: "Voir les chiffres du mois", words: "combien encaissé argent paiement total mois année statistique rapport activité direction période bilan inscrits", how: ["Choisissez le mois ou l'année : l'argent encaissé, les inscriptions et le reste sont écrits.", "« Imprimer le rapport » prépare la feuille à remettre à la direction."], icon: ChartColumn, path: pathForTab({ view: "Rapports", vue: "activite" }), when: opens("view", "reports") },
  { key: "depense", label: "Demander une dépense", words: "achat état de besoin acheter commander dépense matériel papier fourniture argent", how: ["Dites quoi, combien et pourquoi, et joignez une photo du devis. Le système écrit la lettre."], icon: ReceiptText, path: "/etats-de-besoin?nouveau=1", when: (user) => hasAccess(user, "expenses", "edit") && !keepsFinances(user) },
  { key: "interesse", label: "Ajouter une personne intéressée", words: "prospect contact relance renseignement appel", how: ["Écrivez son nom, son téléphone et ce qui l'intéresse. Son nom reste dans la liste des personnes à rappeler."], icon: UserRoundPlus, path: "/prospects?nouveau=1", when: opens("edit", "prospects") },
  { key: "bulletins", label: "Imprimer les bulletins", words: "moyenne résultat délibération relevé notes semestre étudiant classe", how: ["Choisissez le semestre, puis touchez la classe : l'écran dit ce qui manque encore.", "Quand toutes les notes sont là : « Valider les résultats », puis « Imprimer les bulletins »."], icon: ChartColumn, path: "/academique/deliberations", when: opens("view", "deliberations") },
  { key: "emploi", label: "Voir l'emploi du temps", words: "horaire cours semaine salle planning", how: ["Choisissez la classe, le professeur ou la salle : la semaine s'affiche, prête à imprimer."], icon: CalendarDays, path: "/academique/enseignement?vue=emploi", when: opens("view", "teaching", "academics") },
  { key: "paie", label: "Préparer la paie", words: "salaire salaires payer bulletin de paie employé professeur enseignant personnel", how: ["Touchez « Préparer la paie » : les salaires, les heures de cours et les absences sont calculés tout seuls.", "Touchez un nom pour ajouter une prime ou une avance.", "Une autre personne la valide, puis « Noter le versement »."], icon: Coins, path: "/paie?vue=periodes", when: opens("edit", "payroll") },
  { key: "employe", label: "Ajouter un employé", words: "personnel professeur prof enseignant contrat recruter embaucher travailleur", how: ["D'abord la personne, puis son contrat, dans la même fenêtre. C'est pareil pour un professeur."], icon: UserRoundPlus, path: "/personnel?vue=dossiers&nouveau=1", when: opens("edit", "hr") },
  { key: "conge", label: "Noter un congé", words: "vacances permission maladie repos employé personnel", how: ["Choisissez la personne, les dates et la raison. La paie en tient compte toute seule."], icon: Palmtree, path: "/personnel?vue=dossiers&conge=1", when: opens("edit", "hr") },
  { key: "presence", label: "Noter les arrivées du personnel", words: "présence absence retard pointage employé départ carte", how: ["Sur la ligne de chacun : « Arrivée », « Départ » ou « Absence ».", "Ils ont leur carte ? « Scanner les cartes » le fait tout seul."], icon: Clock3, path: "/personnel?vue=pointage", when: opens("edit", "hr") },
  { key: "heures", label: "Voir les heures de cours du mois", words: "heure heures professeur enseignant vacation vacataire payer émargement cours donnés présence", how: ["Choisissez le mois : les cours donnés et les heures à payer, professeur par professeur."], icon: Clock3, path: "/academique/enseignement?vue=emargement", when: (user) => canOpenView(user, "Enseignement") },
  { key: "heures-personnel", label: "Voir les heures de cours du mois", words: "heure heures professeur enseignant vacation vacataire payer émargement cours donnés présence", how: ["Choisissez le mois : les cours donnés et les heures à payer, professeur par professeur."], icon: Clock3, path: "/personnel?vue=emargement", when: (user) => !canOpenView(user, "Enseignement") && hasAccess(user, "hr") },
  { key: "evaluer", label: "Évaluer le personnel", words: "évaluation noter employé fiche de poste objectifs compétences", how: ["Touchez « Commencer une évaluation » : les questions de chacun sont déjà prêtes.", "Chacun se donne ses notes, puis vous touchez son nom pour donner les vôtres."], icon: ClipboardList, path: "/evaluation-personnel", when: opens("edit", "evaluations") },
  { key: "annonce", label: "Écrire aux étudiants", words: "annonce message information application", how: ["Dites pour qui, écrivez le message, puis « Publier » : les étudiants le voient aussitôt."], icon: Megaphone, path: "/annonces?nouveau=1", when: opens("edit", "announcements") },
  { key: "verifier", label: "Vérifier une carte d'étudiant", words: "scan scanner contrôle entrée carte", how: ["Montrez le code de la carte à la caméra. Vert : elle est bonne. Rouge : la raison est écrite."], icon: ScanLine, path: "/cartes/controle", when: (user) => canOpenView(user, "Contrôle des cartes") },
  { key: "journee", label: "Voir ce qui a été fait aujourd'hui", words: "résumé journée qui a fait quoi activité contrôle", how: ["Tout est écrit dans l'ordre, avec le nom de la personne. Les flèches changent de jour."], icon: ClipboardList, path: "/journee", when: (user) => canOpenView(user, "Résumé de la journée") },
  { key: "compte", label: "Créer un compte pour un collègue", words: "utilisateur accès mot de passe poste droit personne employé professeur nouveau", how: ["Choisissez la personne et son poste, puis « Créer le compte ».", "Son mot de passe s'affiche une seule fois : donnez-le-lui tout de suite."], icon: UserRoundPlus, path: "/parametres/utilisateurs?nouveau=1", when: admin },
];

export const tasksFor = (user: User | null) => TASKS.filter((task) => task.when(user));

export function openTask(task: { path: string }) {
  if (task.path === COLLECT_PATH) openCollect();
  else navigateTo(task.path);
}

/** Ce qu'on peut faire ou régler, retrouvé par son nom ou par d'autres mots, même mal écrits ou dans une phrase entière. */
export const matchWords = <T extends { label: string; words?: string; hint?: string }>(items: T[], query: string) => bestAnswers(items, query, (item) => [item.label, item.words, item.hint]);
