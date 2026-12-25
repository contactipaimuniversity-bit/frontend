import { BrainCircuit, BriefcaseBusiness, ChartColumn, CodeXml, GraduationCap, HardHat, HeartPulse, Languages, type LucideIcon, Megaphone, Network, Scale, ShieldCheck, Sprout, Store, Truck } from "lucide-react";
import { normalizeSearch } from "@/lib/search-match";
import { installGuide, isStandalone } from "@/lib/student-install";

// Les formations : des cours en ligne faits par d'autres que l'école. Elle les choisit dans
// Réglages, « Formations des étudiants » ; l'étudiant les trouve dans son application.

export type Training = {
  id: string;
  titre: string;
  /** Qui donne le cours. */
  organisme: string;
  /** « Gratuit, 6 heures ». */
  remarque: string | null;
  /** L'adresse du cours lui-même, pas celle de l'accueil du site. */
  lien: string;
};

type Look = { icon: LucideIcon; tone: "blue" | "violet" | "gold" | "pink" | "orange" | "green" };

// Le premier sujet reconnu dans le titre choisit le dessin et sa couleur : personne n'a à le faire.
const LOOKS: Array<[words: RegExp, look: Look]> = [
  [/\b(agri|agro|aliment|elevage|environnement|climat(?!is)|foret|peche|ecolog)/, { icon: Sprout, tone: "green" }],
  [/cyber|\bsecurit|\bpirat/, { icon: ShieldCheck, tone: "blue" }],
  [/\bintelligence artificielle|\bia\b/, { icon: BrainCircuit, tone: "violet" }],
  [/\b(python|programm(er|ation|eur|ing)|cod(er|age)|developp(eur|ement (web|mobile|informatique))|application mobile|logiciel|algorithm|java|html|web)/, { icon: CodeXml, tone: "gold" }],
  [/\b(marketing|communiqu|communication|publicit|reseaux sociaux)/, { icon: Megaphone, tone: "pink" }],
  [/\b(reseau|informatique|ordinateur|cloud|linux|windows)/, { icon: Network, tone: "blue" }],
  [/\b(donnees|data|excel|tableur|statisti|comptab|financ|budget)/, { icon: ChartColumn, tone: "violet" }],
  [/\b(droits?\b|juridi|lois?\b)/, { icon: Scale, tone: "gold" }],
  [/\b(logisti|transport|transit|douane)/, { icon: Truck, tone: "orange" }],
  [/\b(entrepr|commerc|vendre|vente|boutique|magasin)/, { icon: Store, tone: "orange" }],
  [/\b(gestion|gerer|management|projet|emploi|travail|cv|carriere|metier)/, { icon: BriefcaseBusiness, tone: "green" }],
  [/\b(anglais|francais|langue|espagnol|chinois|portugais)/, { icon: Languages, tone: "pink" }],
  [/\b(sante|secour|medic|hygiene)/, { icon: HeartPulse, tone: "pink" }],
  [/\b(electri|mecani|industri|batiment|chantier|maintenance|energie)/, { icon: HardHat, tone: "orange" }],
];

export function trainingLook(title: string): Look {
  const text = normalizeSearch(title);
  return LOOKS.find(([words]) => words.test(text))?.[1] ?? { icon: GraduationCap, tone: "blue" };
}

/** L'adresse complète d'une page internet ; vide tant que ce qui est écrit n'en est pas une. */
export function pageAddress(typed: string): string | null {
  const text = typed.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Où s'ouvre un site qui n'est pas le nôtre, pour que l'application reste derrière.
 * Installée sur un téléphone, elle l'ouvre par-dessus elle, dans son propre navigateur : on le ferme
 * et on se retrouve où l'on était. Installée sur un ordinateur, « _blank » partirait dans le navigateur ;
 * sans lui, le site s'ouvre dans la fenêtre de l'application, avec une flèche pour revenir.
 */
export const outsideTarget = () => (isStandalone() && installGuide() === "desktop" ? undefined : "_blank");
