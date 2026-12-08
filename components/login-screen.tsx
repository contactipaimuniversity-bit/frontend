"use client";

import { FormEvent, useState } from "react";
import { ApiError, login, notifySessionChanged } from "@/lib/api";
import { enrollOfflineAccount, forgetOfflineAccount, unlockOfflineAccount } from "@/lib/offline";
import { User } from "@/lib/types";
import { BrandLogo } from "@/components/brand-logo";
import { ArrowRight, Eye, EyeOff, IdCard, Landmark, LockKeyhole, Mail, School, ShieldCheck, UserPlus, WifiOff } from "lucide-react";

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
        setError("Le déverrouillage local est indisponible sur cet appareil.");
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
          setError("Le déverrouillage local est indisponible sur cet appareil.");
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
    <main className="lg-shell">
      {/* Décor : formes floues en arrière-plan et au premier plan, comme une profondeur de champ. */}
      <div className="lg-scene" aria-hidden="true">
        <span className="lg-blob b1" />
        <span className="lg-blob b2" />
        <span className="lg-blob b3" />
        <span className="lg-ring r1" />
        <span className="lg-ring r2 blur" />
        <svg className="lg-ribbon v1" viewBox="0 0 200 120"><defs><linearGradient id="lgRibbon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#bcd4ff" /><stop offset="1" stopColor="#3f7cf0" /></linearGradient></defs><path d="M10 90 C 40 10, 70 10, 80 60 S 130 110, 150 40 S 190 20, 190 60" /></svg>
        <svg className="lg-ribbon v2 blur" viewBox="0 0 200 120"><path d="M10 60 C 50 10, 80 110, 120 60 S 170 10, 190 70" /></svg>
        <svg className="lg-ribbon v3" viewBox="0 0 120 60"><path d="M8 40 C 24 14, 40 14, 52 34 S 84 52, 112 22" /></svg>
        <span className="lg-window" />
      </div>

      <div className="lg-card">
        <section className="lg-form-side">
          <header className="lg-brand">
            <span className="lg-brand-logo"><BrandLogo compact /></span>
            <span><strong>IPAIM</strong><small>Gestion scolaire</small></span>
          </header>
          <div className="lg-form-wrap">
            <div className="lg-heading">
              <h1>Connexion</h1>
              <p>Espace réservé à l&apos;équipe de l&apos;institut.</p>
            </div>
            <form onSubmit={submit} className="lg-form">
              <label className="lg-field">
                <span>Adresse email</span>
                <span className="lg-input">
                  <Mail size={17} aria-hidden="true" />
                  <input type="email" required autoComplete="username" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="vous@ipaim.edu" />
                </span>
              </label>
              <label className="lg-field">
                <span>Mot de passe</span>
                <span className="lg-input">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input type={showPassword ? "text" : "password"} required autoComplete="current-password" value={form.motDePasse} onChange={(event) => setForm({ ...form, motDePasse: event.target.value })} placeholder="Votre mot de passe" />
                  <button type="button" className="lg-eye" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"} title={showPassword ? "Masquer" : "Afficher"}>
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </span>
              </label>
              {error && <p className="lg-error" role="alert">{error}</p>}
              <button className="lg-submit" disabled={busy}>
                {busy ? <><span className="lg-spinner" aria-hidden="true" /> Connexion…</> : <>Se connecter <ArrowRight size={17} aria-hidden="true" /></>}
              </button>
            </form>
            <p className="lg-note"><WifiOff size={15} aria-hidden="true" /> Après une première connexion en ligne, cet appareil pourra s&apos;ouvrir hors ligne. Votre mot de passe n’y est pas conservé.</p>
          </div>
          <footer className="lg-foot">Powered by PEJOSOFT CORPORATION</footer>
        </section>

        <section className="lg-art" aria-label="Présentation">
          <span className="lg-art-glow" aria-hidden="true" />
          <div className="lg-art-top">
            <ShieldCheck size={16} aria-hidden="true" /> Espace équipe
          </div>
          <div className="lg-showcase" aria-hidden="true">
            <article className="lg-float main">
              <strong>Un seul espace pour toute l&apos;équipe</strong>
              <ul>
                <li><UserPlus size={15} /> Admissions</li>
                <li><School size={15} /> Académique</li>
                <li><Landmark size={15} /> Finances</li>
                <li><IdCard size={15} /> Ressources humaines</li>
              </ul>
            </article>
            <article className="lg-float badge">
              <span className="lg-float-logo"><BrandLogo compact /></span>
              <span><strong>IPAIM University</strong><small>Gestion scolaire</small></span>
            </article>
          </div>
          <div className="lg-art-copy">
            <h2>Chaque dossier mérite un suivi attentif.</h2>
            <p>Admissions, scolarité, finances et personnel : pilotez l&apos;institut depuis un espace clair et partagé.</p>
          </div>
        </section>
      </div>
    </main>
  );
}

const offlineLoginExpired = "Cet appareil ne s’est pas connecté au serveur depuis plus de 14 jours. Reconnectez-vous en ligne pour rouvrir l’accès local.";
const offlineLoginUnavailable = "Impossible de vérifier vos identifiants en ligne. Pour ouvrir l’espace hors ligne, connectez-vous d’abord en ligne sur cet appareil et utilisez le même courriel et mot de passe.";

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
