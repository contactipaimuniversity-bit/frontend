// Entrer avec son empreinte ou son visage. L'appareil reconnaît la personne et répond
// à une question du serveur ; ni l'empreinte ni le visage ne quittent l'appareil.
// Ici, on retient seulement qui l'a activé sur cet appareil.

import { platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from "@simplewebauthn/browser";
import { ApiError, apiFetch, notifySessionChanged } from "./api";
import { adoptOfflineKey, enrollOfflineAccount } from "./offline";
import { openSession, sessionDataKey } from "./session-store";
import { User } from "./types";

const KEY = "ipaim-empreintes";
const CHANGED = "ipaim-empreintes-change";

type Entry = { id: string; userId: string };

/** Ce qui est retenu, tel quel : une chaîne, pour que l'écran sache quand cela change. */
export const readFingerprints = () => {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

function entries(raw = readFingerprints()): Entry[] {
  try {
    const list: unknown = JSON.parse(raw || "[]");
    return Array.isArray(list) ? (list as Entry[]) : [];
  } catch {
    return [];
  }
}

function keep(list: Entry[]) {
  if (list.length) window.localStorage.setItem(KEY, JSON.stringify(list));
  else window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(CHANGED));
}

export function watchFingerprints(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
}

export const fingerprintOf = (raw: string, userId: string | undefined) => entries(raw).find((entry) => entry.userId === userId);

/** Cet appareil sait-il reconnaître une empreinte ou un visage ? */
export const canUseFingerprint = () => platformAuthenticatorIsAvailable().catch(() => false);

/** Fenêtre de l'appareil fermée, doigt non reconnu, délai passé : une seule phrase simple. */
async function askDevice<T>(ask: () => Promise<T>, refusal: string) {
  try {
    return await ask();
  } catch {
    throw new Error(refusal);
  }
}

const post = <T,>(path: string, body: unknown, token?: null) =>
  apiFetch<T>(path, { method: "POST", body: JSON.stringify(body), bypassOffline: true, ...(token === null ? { token } : {}) });

export async function turnOnFingerprint(user: User, password: string) {
  const { options, jeton } = await post<{ options: PublicKeyCredentialCreationOptionsJSON; jeton: string }>("/auth/empreinte/preparer", { motDePasse: password });
  const reponse: RegistrationResponseJSON = await askDevice(() => startRegistration({ optionsJSON: options }), "L'appareil ne vous a pas reconnu. Réessayez.");
  // La clé des données gardées sur l'appareil vient du mot de passe : le serveur la rendra
  // après une entrée par empreinte, pour que le travail sans internet continue de marcher.
  await enrollOfflineAccount(user.email, password, user.id!, user).catch(() => undefined);
  const { id } = await post<{ id: string }>("/auth/empreinte", { jeton, reponse, cleDonnees: sessionDataKey() ?? undefined });
  keep([...entries().filter((entry) => entry.userId !== user.id), { id, userId: user.id! }]);
}

export async function turnOffFingerprint(user: User) {
  const entry = fingerprintOf(readFingerprints(), user.id);
  if (!entry) return;
  await apiFetch(`/auth/empreinte/${encodeURIComponent(entry.id)}`, { method: "DELETE", bypassOffline: true });
  keep(entries().filter((item) => item.id !== entry.id));
}

/** Après un changement de mot de passe, le serveur ne connaît plus l'appareil : l'icône s'en va aussi. */
export async function checkFingerprint(userId: string | undefined) {
  const entry = fingerprintOf(readFingerprints(), userId);
  if (!entry) return;
  const known = await apiFetch<Array<{ id: string }>>("/auth/empreinte", { skipCache: true });
  if (!known.some((item) => item.id === entry.id)) keep(entries().filter((item) => item.id !== entry.id));
}

/** Ouvre la connexion avec l'empreinte ou le visage. Renvoie si l'appareil pourra aussi s'ouvrir sans internet. */
export async function enterWithFingerprint() {
  const { options, jeton } = await post<{ options: PublicKeyCredentialRequestOptionsJSON; jeton: string }>("/auth/empreinte/question", {}, null);
  const allowed = entries().map((entry) => ({ id: entry.id, type: "public-key" as const, transports: ["internal" as const] }));
  const reponse: AuthenticationResponseJSON = await askDevice(() => startAuthentication({ optionsJSON: { ...options, allowCredentials: allowed } }), "L'appareil ne vous a pas reconnu. Réessayez, ou entrez votre mot de passe.");
  try {
    const result = await post<{ access_token: string; utilisateur: User; cleDonnees: string | null }>("/auth/empreinte/entrer", { jeton, reponse }, null);
    const offlineReady = await adoptOfflineKey(result.utilisateur, result.cleDonnees).catch(() => false);
    openSession(result.utilisateur, { token: result.access_token });
    notifySessionChanged();
    return offlineReady;
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 410) keep(entries().filter((entry) => entry.id !== reponse.id));
    throw failure;
  }
}
