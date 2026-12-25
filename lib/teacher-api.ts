"use client";

import { useSyncExternalStore } from "react";
import { API_URL } from "@/lib/connectivity";
import { refusalText } from "@/lib/server-message";
import type { User } from "@/lib/types";

// L'espace du professeur. Son compte est le même que dans l'espace de gestion :
// déjà connecté d'un côté, il ne redonne pas son mot de passe de l'autre.

const TOKEN_KEY = "ipaim-enseignant-token";
const ACCOUNT_KEY = "ipaim-enseignant-compte";
const SESSION_EVENT = "ipaim-enseignant-session";
const TIMEOUT_MS = 15000;
// La session de l'espace de gestion, ouverte dans ce même onglet.
const OFFICE_TOKEN = "ipaim-token";
const OFFICE_USER = "ipaim-user";

export type TeacherCourse = {
  creneauId: string;
  /** Un cours commun a un créneau par classe : tous mènent au même appel. */
  creneaux: string[];
  heureDebut: string;
  heureFin: string;
  matiere: string;
  classe: string;
  salle: string | null;
  appelFait: boolean;
  absents: number;
  retards: number;
  /** La paie de ce mois est faite : l'administration note d'abord sa présence. */
  presenceAttendue?: boolean;
};
/** « shift » : minutes à ajouter à l'heure du téléphone pour avoir celle de l'école. */
export type TeacherDay = { enseignant: { id: string; nom: string; prenom: string; matricule: string }; date: string; heure: string; toleranceRetard: number; cours: TeacherCourse[]; shift: number };
export type RollStudent = { inscriptionId: string; personneId: string; nom: string; prenom: string; matricule: string | null; photo: boolean; classe: string; cartes: string[] };
export type RollCall = {
  creneauId: string;
  heureDebut: string;
  heureFin: string;
  /** Le cours d'avant : où le professeur s'était arrêté. */
  precedent: { date: string; contenu: string } | null;
  envoye: { contenu: string; absents: string[]; retards: Array<{ inscriptionId: string; minutes: number }> } | null;
  etudiants: RollStudent[];
};

function read(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* stockage plein ou interdit */
  }
}

function officeToken() {
  try {
    return window.sessionStorage.getItem(OFFICE_TOKEN);
  } catch {
    return null;
  }
}

export function teacherToken() {
  return typeof window === "undefined" ? null : officeToken() || read(TOKEN_KEY);
}

/** Le compte ouvert, ou le dernier entré sur ce téléphone. */
export function teacherAccount(): User | null {
  try {
    return JSON.parse(window.sessionStorage.getItem(OFFICE_USER) ?? read(ACCOUNT_KEY) ?? "null") as User | null;
  } catch {
    return null;
  }
}

export function openTeacherSession(token: string, account: User) {
  write(TOKEN_KEY, token);
  write(ACCOUNT_KEY, JSON.stringify(account));
  window.dispatchEvent(new Event(SESSION_EVENT));
}

function closeSession() {
  write(TOKEN_KEY, null);
  try {
    [OFFICE_TOKEN, OFFICE_USER, "ipaim-offline-session"].forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    /* rien à fermer */
  }
  window.dispatchEvent(new Event(SESSION_EVENT));
}

/** Se déconnecter : les appels commencés et pas envoyés sont effacés de ce téléphone. */
export function leaveTeacherSpace() {
  write(ACCOUNT_KEY, null);
  draftKeys().forEach((key) => write(key, null));
  closeSession();
}

/** L'espace de gestion s'ouvrira sans redemander le mot de passe. */
export function shareSession() {
  const token = read(TOKEN_KEY);
  const account = read(ACCOUNT_KEY);
  try {
    if (!officeToken() && token && account) {
      window.sessionStorage.setItem(OFFICE_TOKEN, token);
      window.sessionStorage.setItem(OFFICE_USER, account);
    }
  } catch {
    /* il redonnera son mot de passe */
  }
}

// ---------- L'appel en cours, gardé sur le téléphone jusqu'à l'envoi ----------

export type Mark = { etat: "P" | "R" | "A"; minutes?: number };
/** « cartes » : on scanne, les autres ne sont pas encore là. « noms » : tous présents, on touche les absents. */
export type Draft = { mode: "cartes" | "noms" | null; marks: Record<string, Mark>; contenu: string; cours?: TeacherCourse };
export type WaitingRoll = { date: string; course: TeacherCourse };

const DRAFT = "ipaim-appel:";
const DAYS_KEPT = 14;
const EMPTY_DRAFT: Draft = { mode: null, marks: {}, contenu: "" };
const draftKey = (date: string, creneauId: string) => `${DRAFT}${date}:${creneauId}`;

function draftKeys() {
  try {
    return Object.keys(window.localStorage).filter((key) => key.startsWith(DRAFT));
  } catch {
    return [];
  }
}

export function readDraft(date: string, creneauId: string): Draft {
  try {
    const kept = JSON.parse(read(draftKey(date, creneauId)) ?? "null") as Partial<Draft> | null;
    if (!kept) return EMPTY_DRAFT;
    const marks = kept.marks ?? {};
    return { ...EMPTY_DRAFT, ...kept, marks, mode: kept.mode ?? (Object.keys(marks).length ? "cartes" : null) };
  } catch {
    return EMPTY_DRAFT;
  }
}

/** Garde l'appel en cours ; null l'efface. */
export function keepDraft(date: string, creneauId: string, draft: Draft | null) {
  write(draftKey(date, creneauId), draft && JSON.stringify(draft));
}

/** Les appels des jours d'avant, commencés et jamais envoyés. Trop vieux, ils sont effacés. */
export function waitingRolls(today: string): WaitingRoll[] {
  const oldest = new Date(Date.parse(today) - DAYS_KEPT * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return draftKeys().flatMap((key) => {
    const [date, creneauId] = key.slice(DRAFT.length).split(":");
    if (date >= today) return [];
    const draft = readDraft(date, creneauId);
    if (date < oldest || !draft.mode || !draft.cours) {
      write(key, null);
      return [];
    }
    return [{ date, course: draft.cours }];
  });
}

/** Le jeton de session ; undefined tant que la page n'est pas montée. */
export function useTeacherToken() {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener(SESSION_EVENT, notify);
      window.addEventListener("storage", notify);
      return () => {
        window.removeEventListener(SESSION_EVENT, notify);
        window.removeEventListener("storage", notify);
      };
    },
    () => teacherToken(),
    () => undefined,
  );
}

export class NoInternet extends Error {
  constructor() {
    super("Il n'y a pas internet. Réessayez dans un instant.");
  }
}

/** Ce compte n'est pas celui d'un professeur. */
export class NotATeacher extends Error {}

export async function teacherFetch<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  const token = teacherToken();
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: init.method ?? "GET",
      headers: { ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), ...(init.auth !== false && token ? { Authorization: `Bearer ${token}` } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
    const data: unknown = await response.json().catch(() => null);
    // Session finie : l'appel en cours reste sur le téléphone, il attend la reconnexion.
    if (response.status === 401 && init.auth !== false) {
      closeSession();
      throw new Error("Entrez de nouveau votre mot de passe pour continuer.");
    }
    if (!response.ok) throw new (response.status === 403 ? NotATeacher : Error)(refusalText(data, response.status));
    return data as T;
  } catch (failure) {
    if (failure instanceof TypeError || (failure instanceof DOMException && failure.name === "AbortError")) throw new NoInternet();
    throw failure;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Photo d'un étudiant (avec la session), en adresse locale ; null sans photo. */
export async function teacherPhoto(personneId: string): Promise<string | null> {
  const token = teacherToken();
  try {
    const response = await fetch(`${API_URL}/enseignant/photos/${personneId}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return response.ok ? URL.createObjectURL(await response.blob()) : null;
  } catch {
    return null;
  }
}

/** Empreinte SHA-256 du code d'une carte : comparée à celles de la liste d'appel. */
export async function cardFingerprint(code: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
