"use client";

import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { Fingerprint, LockKeyhole, ScanFace, UserRound } from "lucide-react";
import { ApiError, login, notifySessionChanged } from "@/lib/api";
import { canUseFingerprint, checkFingerprint, enterWithFingerprint, readFingerprints, watchFingerprints } from "@/lib/fingerprint";
import { enrollOfflineAccount, forgetOfflineAccount, unlockOfflineAccount } from "@/lib/offline";
import { openSession, tokenContent } from "@/lib/session-store";

export function LoginScreen({
  onLoggedIn,
}: {
  onLoggedIn: (offlineReady: boolean) => void;
}) {
  const [form, setForm] = useState({ email: "", motDePasse: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const fingerprint = useFingerprintReady();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    if (!navigator.onLine) {
      try {
        const opened = await openLocalSession(form.email, form.motDePasse, onLoggedIn);
        if (opened !== true) setError(opened === "expired" ? offlineLoginExpired : offlineLoginUnavailable);
      } catch {
        setError("Il n’y a pas internet, et cet appareil ne permet pas d’entrer sans.");
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const result = await login(form.email, form.motDePasse);
      const userId = result.utilisateur.id ?? tokenContent(result.access_token)?.sub;
      let offlineReady = false;
      if (userId) {
        try {
          await enrollOfflineAccount(form.email, form.motDePasse, userId, result.utilisateur);
          offlineReady = true;
        } catch {
          offlineReady = false;
        }
      }
      openSession(result.utilisateur, { token: result.access_token });
      notifySessionChanged();
      void checkFingerprint(userId).catch(() => undefined);
      onLoggedIn(offlineReady);
    } catch (failure) {
      if (failure instanceof TypeError) {
        try {
          const opened = await openLocalSession(form.email, form.motDePasse, onLoggedIn);
          if (opened === true) return;
          setError(opened === "expired" ? offlineLoginExpired : offlineLoginUnavailable);
        } catch {
          setError("Il n’y a pas internet, et cet appareil ne permet pas d’entrer sans.");
        }
      } else {
        // Identifiants refusés par le serveur (mot de passe changé, compte retiré) :
        // l'ancien accès local à ce compte ne doit plus ouvrir l'appareil.
        if (failure instanceof ApiError && failure.status === 401)
          await forgetOfflineAccount(form.email).catch(() => undefined);
        setError(failure instanceof Error ? failure.message : "Connexion impossible.");
      }
    } finally {
      setBusy(false);
    }
  };
  const enter = async () => {
    setBusy(true);
    setError("");
    try {
      onLoggedIn(await enterWithFingerprint());
    } catch (failure) {
      setError(failure instanceof TypeError ? "Le serveur ne répond pas. Réessayez, ou entrez votre mot de passe." : failure instanceof Error ? failure.message : "Connexion impossible.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="login">
      <svg className="login-shapes" viewBox="0 0 1100 610" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d="M358 0C420 78 470 118 565 118C680 118 850 78 918 158C966 222 912 318 872 380C832 428 806 486 846 540C880 584 930 606 985 610H1100V0Z" />
        <circle cx="0" cy="620" r="311" />
        <circle className="gap" cx="0" cy="620" r="243" />
        <circle cx="0" cy="620" r="184" />
      </svg>
      <section className="login-box">
        <h1>Connexion</h1>
        <form onSubmit={submit}>
          <label className="login-field">
            <UserRound size={18} aria-hidden="true" />
            <input type="email" required aria-label="Adresse email" placeholder="Adresse email" autoComplete="username" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </label>
          <div className="login-field">
            <LockKeyhole size={18} aria-hidden="true" />
            <input type={showPassword ? "text" : "password"} required aria-label="Mot de passe" placeholder="Mot de passe" autoComplete="current-password" value={form.motDePasse} onChange={(event) => setForm({ ...form, motDePasse: event.target.value })} />
            <button type="button" onClick={() => setShowPassword((shown) => !shown)}>{showPassword ? "Cacher" : "Voir"}</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
        </form>
        {fingerprint && (
          <button type="button" className="login-fingerprint" disabled={busy} onClick={() => void enter()}>
            <span aria-hidden="true"><Fingerprint size={18} /><ScanFace size={18} /></span>
            Empreinte ou visage
          </button>
        )}
        <p className="login-help"><strong>Mot de passe oublié ?</strong> Demandez-en un nouveau à un administrateur.</p>
      </section>
      <footer>Powered by PEJOSOFT CORPORATION</footer>
    </main>
  );
}

function watchNetwork(changed: () => void) {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
}

/** Le bouton n'apparaît que s'il va marcher : activé ici, appareil capable, et internet présent. */
function useFingerprintReady() {
  const turnedOn = useSyncExternalStore(watchFingerprints, readFingerprints, () => "") !== "";
  const online = useSyncExternalStore(watchNetwork, () => navigator.onLine, () => true);
  const [able, setAble] = useState(false);
  useEffect(() => {
    void canUseFingerprint().then(setAble);
  }, []);
  return turnedOn && online && able;
}

const offlineLoginExpired = "Cet appareil n’a pas eu internet depuis plus de 14 jours. Connectez-vous une fois avec internet pour continuer.";
const offlineLoginUnavailable = "Il n’y a pas internet. Pour entrer quand même, il faut s’être déjà connecté sur cet appareil, avec le même email et le même mot de passe.";

async function openLocalSession(email: string, password: string, onLoggedIn: (offlineReady: boolean) => void) {
  const localAccount = await unlockOfflineAccount(email, password);
  if (!localAccount) return false;
  if (localAccount === "expired") return "expired" as const;
  openSession(localAccount.user, { offline: localAccount });
  notifySessionChanged();
  onLoggedIn(true);
  return true;
}
