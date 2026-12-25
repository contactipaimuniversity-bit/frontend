import { BrainCircuit, CodeXml, Megaphone, ShieldCheck, Sprout, Store, type LucideIcon } from "lucide-react";
import { installGuide, isStandalone } from "@/lib/student-install";

// Les formations montrées aux étudiants : des cours en ligne gratuits et en français, faits par
// d'autres que l'école. Pour en ajouter, en retirer ou en changer une, il suffit de toucher à cette liste.
// L'adresse mène droit au cours, jamais à l'accueil du site. Avant d'en écrire une, l'ouvrir sur un téléphone.

export type Training = {
  title: string;
  /** Qui donne le cours. */
  by: string;
  /** Sa durée, ou ce qu'il faut savoir avant de commencer. */
  note: string;
  url: string;
  icon: LucideIcon;
  tone: "blue" | "violet" | "gold" | "pink" | "orange" | "green";
};

export const TRAININGS: Training[] = [
  {
    title: "Les bases de l'intelligence artificielle",
    by: "Microsoft",
    note: "Cours gratuit, examen payant",
    url: "https://learn.microsoft.com/fr-fr/credentials/certifications/azure-ai-fundamentals/",
    icon: BrainCircuit,
    tone: "violet",
  },
  {
    title: "Introduction à la cybersécurité",
    by: "Cisco",
    note: "6 heures",
    url: "https://www.netacad.com/fr/courses/introduction-to-cybersecurity?courseLang=fr-FR",
    icon: ShieldCheck,
    tone: "blue",
  },
  {
    title: "Programmer avec Python",
    by: "Cisco",
    note: "30 heures",
    url: "https://www.netacad.com/fr/courses/python-essentials-1?courseLang=fr-FR",
    icon: CodeXml,
    tone: "gold",
  },
  {
    title: "Les bases du marketing digital",
    by: "Google",
    note: "40 heures",
    url: "https://skillshop.exceedlms.com/student/collection/1830723?locale=fr",
    icon: Megaphone,
    tone: "pink",
  },
  {
    title: "Démarrer une petite entreprise",
    by: "HP",
    note: "1 heure",
    url: "https://www.life-global.org/fr/course/114",
    icon: Store,
    tone: "orange",
  },
  {
    title: "L'agroécologie pour l'Afrique",
    by: "Nations unies (FAO)",
    note: "3 h 45",
    url: "https://elearning.fao.org/course/view.php?id=1285",
    icon: Sprout,
    tone: "green",
  },
];

/**
 * Où s'ouvre un site qui n'est pas le nôtre, pour que l'application reste derrière.
 * Installée sur un téléphone, elle l'ouvre par-dessus elle, dans son propre navigateur : on le ferme
 * et on se retrouve où l'on était. Installée sur un ordinateur, « _blank » partirait dans le navigateur ;
 * sans lui, le site s'ouvre dans la fenêtre de l'application, avec une flèche pour revenir.
 */
export const outsideTarget = () => (isStandalone() && installGuide() === "desktop" ? undefined : "_blank");
