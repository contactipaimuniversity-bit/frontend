// La connexion de l'espace de gestion, gardée sur l'appareil : fermer l'application,
// l'onglet ou le navigateur ne déconnecte pas. Elle se ferme avec « Se déconnecter »,
// ou quand sa durée, fixée par le serveur, est passée.
// Toutes les fenêtres ouvertes du même navigateur partagent la même connexion.

const TOKEN = "ipaim-token";
const USER = "ipaim-user";
const OFFLINE = "ipaim-offline-session";
const DATA_KEY = "ipaim-cle-locale";
const END = "ipaim-session-fin";
/** Une connexion ouverte sans internet dure autant que celle donnée par le serveur (auth.module.ts). */
const LOCAL_SESSION_MS = 12 * 60 * 60 * 1000;

export const SESSION_KEYS = { token: TOKEN, user: USER, offline: OFFLINE } as const;

const read = (key: string) => (typeof window === "undefined" ? null : window.localStorage.getItem(key));

/** Le contenu d'un jeton (qui, et jusqu'à quand) ; null s'il est illisible. */
export function tokenContent(token: string | null) {
  try {
    const payload = token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)) as { sub?: string; iat?: number; exp?: number };
  } catch {
    return null;
  }
}

export const sessionToken = () => read(TOKEN);
export const sessionUser = () => read(USER);
export const sessionOffline = () => read(OFFLINE);
export const sessionDataKey = () => read(DATA_KEY);

export const keepSessionUser = (user: unknown) => window.localStorage.setItem(USER, JSON.stringify(user));
export const keepSessionDataKey = (rawKey: string) => window.localStorage.setItem(DATA_KEY, rawKey);

/** Ouvre la connexion : avec le jeton du serveur, ou avec le compte gardé sur l'appareil quand il n'y a pas internet. */
export function openSession(user: unknown, opened: { token: string } | { offline: unknown }) {
  let length = LOCAL_SESSION_MS;
  if ("token" in opened) {
    const { iat, exp } = tokenContent(opened.token) ?? {};
    if (iat && exp) length = (exp - iat) * 1000;
    window.localStorage.removeItem(OFFLINE);
    window.localStorage.setItem(TOKEN, opened.token);
  } else {
    window.localStorage.removeItem(TOKEN);
    window.localStorage.setItem(OFFLINE, JSON.stringify(opened.offline));
  }
  // Comptée à l'horloge de l'appareil, qui n'est pas toujours celle du serveur.
  window.localStorage.setItem(END, String(Date.now() + length));
  keepSessionUser(user);
}

/** Ferme la connexion et retire la clé des données gardées. Ce qui attend d'être envoyé reste sur l'appareil. */
export function closeSession() {
  [TOKEN, USER, OFFLINE, DATA_KEY, END].forEach((key) => window.localStorage.removeItem(key));
}

// À l'ouverture de l'application, une connexion trop vieille est retirée tout de suite :
// la page de connexion s'affiche, au lieu d'un écran qui se ferme juste après.
// En cours de travail, c'est la fenêtre « Entrez de nouveau votre mot de passe » qui l'explique.
if (typeof window !== "undefined") {
  try {
    if ((sessionToken() || sessionOffline()) && !(Number(read(END)) > Date.now())) closeSession();
  } catch {
    /* stockage interdit : rien n'est gardé */
  }
}
