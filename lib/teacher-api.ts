"use client";

import { useSyncExternalStore } from "react";
import { API_URL } from "@/lib/connectivity";

// Application des enseignants : session propre à l'appareil, distincte de
// l'espace de gestion. Le compte est celui de l'enseignant dans le SGI.

const TOKEN_KEY = "ipaim-enseignant-token";
const SESSION_EVENT = "ipaim-enseignant-session";
const TIMEOUT_MS = 15000;

export type TeacherCourse = { creneauId: string; heureDebut: string; heureFin: string; matiere: string; classe: string; salle: string | null; appelFait: boolean };
export type TeacherDay = { enseignant: { id: string; nom: string; prenom: string; matricule: string }; date: string; heure: string; toleranceRetard: number; cours: TeacherCourse[] };
export type RollStudent = { inscriptionId: string; personneId: string; nom: string; prenom: string; matricule: string | null; photo: boolean; classe: string; cartes: string[] };
export type RollCall = {
  creneauId: string;
  heureDebut: string;
  heureFin: string;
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

export function teacherToken() {
  return typeof window === "undefined" ? null : read(TOKEN_KEY);
}

export function setTeacherToken(token: string | null) {
  write(TOKEN_KEY, token);
  if (token === null)
    try {
      Object.keys(window.localStorage)
        .filter((key) => key.startsWith("ipaim-appel:"))
        .forEach((key) => window.localStorage.removeItem(key));
    } catch {
      /* rien à effacer */
    }
  window.dispatchEvent(new Event(SESSION_EVENT));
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
    const data = (await response.json().catch(() => null)) as { message?: string | string[] } | null;
    if (response.status === 401 && init.auth !== false) {
      setTeacherToken(null);
      throw new Error("Session expirée : reconnectez-vous.");
    }
    if (!response.ok) {
      const message = Array.isArray(data?.message) ? data.message.join(" ") : data?.message;
      throw new Error(message || "Le serveur n'a pas pu répondre.");
    }
    return data as T;
  } catch (failure) {
    if (failure instanceof DOMException && failure.name === "AbortError") throw new Error("Le serveur ne répond pas : vérifiez la connexion.");
    if (failure instanceof TypeError) throw new Error("Pas de connexion au serveur.");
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
