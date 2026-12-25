"use client";

import { FormEvent, useState } from "react";
import { ApiError, login, notifySessionChanged } from "@/lib/api";
import { enrollOfflineAccount, forgetOfflineAccount, unlockOfflineAccount } from "@/lib/offline";
import { User } from "@/lib/types";
import { BrandLogo } from "@/components/brand-logo";

export function LoginScreen({
  onLoggedIn,
}: {
  onLoggedIn: (token: string, user: User, offlineReady?: boolean) => void;
}) {
  const [form, setForm] = useState({ email: "", motDePasse: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
      const userId = result.utilisateur.id ?? userIdFromToken(result.access_token);
      let offlineReady = false;
      if (userId) {
        try {
          await enrollOfflineAccount(form.email, form.motDePasse, userId, result.utilisateur);
          offlineReady = true;
        } catch {
          offlineReady = false;
        }
      }
      window.sessionStorage.removeItem("ipaim-offline-session");
      window.sessionStorage.setItem("ipaim-token", result.access_token);
      window.sessionStorage.setItem(
        "ipaim-user",
        JSON.stringify(result.utilisateur),
      );
      notifySessionChanged();
      onLoggedIn(result.access_token, result.utilisateur, offlineReady);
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
  return (
    <main className="login">
      <section className="login-card">
        <header>
          <span className="login-logo"><BrandLogo compact /></span>
          <h1>IPAIM</h1>
          <p>Gestion de l&apos;école</p>
        </header>
        <form onSubmit={submit}>
          <label>Adresse email
            <input type="email" required autoComplete="username" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </label>
          <label>Mot de passe
            <span className="login-password">
              <input type={showPassword ? "text" : "password"} required autoComplete="current-password" value={form.motDePasse} onChange={(event) => setForm({ ...form, motDePasse: event.target.value })} />
              <button type="button" onClick={() => setShowPassword((shown) => !shown)}>{showPassword ? "Cacher" : "Voir"}</button>
            </span>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
        </form>
        <p className="login-help"><strong>Mot de passe oublié ?</strong> Demandez-en un nouveau à un administrateur de l&apos;école.</p>
      </section>
      <footer>PEJOSOFT CORPORATION</footer>
    </main>
  );
}

const offlineLoginExpired = "Cet appareil n’a pas eu internet depuis plus de 14 jours. Connectez-vous une fois avec internet pour continuer.";
const offlineLoginUnavailable = "Il n’y a pas internet. Pour entrer quand même, il faut s’être déjà connecté sur cet appareil, avec le même email et le même mot de passe.";

async function openLocalSession(email: string, password: string, onLoggedIn: (token: string, user: User, offlineReady?: boolean) => void) {
  const localAccount = await unlockOfflineAccount(email, password);
  if (!localAccount) return false;
  if (localAccount === "expired") return "expired" as const;
  window.sessionStorage.removeItem("ipaim-token");
  window.sessionStorage.setItem("ipaim-user", JSON.stringify(localAccount.user));
  window.sessionStorage.setItem("ipaim-offline-session", JSON.stringify(localAccount));
  notifySessionChanged();
  onLoggedIn("", localAccount.user, true);
  return true;
}

function userIdFromToken(token: string) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).sub as string | undefined;
  } catch {
    return undefined;
  }
}
