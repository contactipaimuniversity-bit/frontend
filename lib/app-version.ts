"use client";

import { clearAppCacheAndReload } from "@/lib/app-cache";

// Une page servie par le cache de l'appareil peut être d'une ancienne version
// (service worker, téléphone resté ouvert, retour du réseau...). Dès qu'il y a du
// réseau, on demande au serveur la version déployée : si elle diffère, on vide les
// fichiers gardés (pas les données ni les saisies en attente) et on recharge.
const CURRENT = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
const TRIED_KEY = "ipaim-version-rechargee";

/** Version en ligne, ou "" si le serveur ne répond pas. */
async function deployedVersion() {
  try {
    const response = await fetch("/version", { cache: "no-store" });
    if (!response.ok) return "";
    return String(((await response.json()) as { version?: string }).version ?? "");
  } catch {
    return "";
  }
}

async function checkVersion() {
  if (!CURRENT || !navigator.onLine) return;
  const deployed = await deployedVersion();
  if (!deployed || deployed === CURRENT) return;
  // Une seule tentative par nouvelle version : pas de boucle si le réseau sert encore l'ancienne.
  try {
    if (window.sessionStorage.getItem(TRIED_KEY) === deployed) return;
    window.sessionStorage.setItem(TRIED_KEY, deployed);
  } catch {
    /* sans stockage, on tente quand même une fois */
  }
  await clearAppCacheAndReload().catch(() => undefined);
}

// Certains fichiers de l'application ne se téléchargent qu'au moment d'en avoir
// besoin (le moteur PDF au clic sur « Imprimer », par exemple), sous le nom qu'ils
// avaient dans la version de la page. Après une mise en ligne, ce nom n'existe
// plus : le navigateur échoue avec l'un de ces messages (Next, Chrome, Firefox, Safari).
const MISSING_APP_FILE =
  /failed to load chunk|loading (?:css )?chunk .* failed|chunkloaderror|failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed/i;

/** L'erreur vient-elle d'un fichier de l'application introuvable (page d'une ancienne version) ? */
export function isMissingAppFile(message: string) {
  return MISSING_APP_FILE.test(message);
}

export const MISSING_APP_FILE_MESSAGE = "Un fichier de l'application n'a pas pu être chargé : la page date sans doute d'une version précédente, ou la connexion a coupé. Rechargez la page (F5), puis recommencez.";

/**
 * Après un fichier introuvable : si une autre version est en ligne, vide les
 * fichiers gardés et recharge la page (renvoie true, la page se recharge).
 * Même version ou pas de réseau : rien n'est fait (false), le fichier manque pour
 * une autre raison. Pas de garde contre les boucles : c'est l'utilisateur qui relance.
 */
export async function reloadIfNewVersion() {
  if (!CURRENT || !navigator.onLine) return false;
  const deployed = await deployedVersion();
  if (!deployed || deployed === CURRENT) return false;
  await clearAppCacheAndReload();
  return true;
}

export function watchAppVersion() {
  if (process.env.NODE_ENV !== "production") return () => undefined;
  const run = () => void checkVersion();
  run();
  const onVisible = () => {
    if (document.visibilityState === "visible") run();
  };
  window.addEventListener("online", run);
  document.addEventListener("visibilitychange", onVisible);
  const timer = window.setInterval(run, 15 * 60_000);
  return () => {
    window.removeEventListener("online", run);
    document.removeEventListener("visibilitychange", onVisible);
    window.clearInterval(timer);
  };
}
