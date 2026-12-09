"use client";

import { clearAppCacheAndReload } from "@/lib/app-cache";

// Une page servie par le cache de l'appareil peut être d'une ancienne version
// (service worker, téléphone resté ouvert, retour du réseau...). Dès qu'il y a du
// réseau, on demande au serveur la version déployée : si elle diffère, on vide les
// fichiers gardés (pas les données ni les saisies en attente) et on recharge.
const CURRENT = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
const TRIED_KEY = "ipaim-version-rechargee";

async function checkVersion() {
  if (!CURRENT || !navigator.onLine) return;
  let deployed = "";
  try {
    const response = await fetch("/version", { cache: "no-store" });
    if (!response.ok) return;
    deployed = String(((await response.json()) as { version?: string }).version ?? "");
  } catch {
    return;
  }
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
