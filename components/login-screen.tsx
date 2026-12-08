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
      <div className="lg-frame">
        <section className="lg-form-side">
          <header className="lg-brand">
            <span className="lg-brand-logo"><BrandLogo compact /></span>
            <span><strong>IPAIM</strong><small>Gestion scolaire</small></span>
          </header>
          <div className="lg-form-wrap">
            <div className="lg-heading">
              <span className="lg-chip"><ShieldCheck size={14} aria-hidden="true" /> Espace équipe</span>
              <h1>Bon retour parmi nous</h1>
              <p>Connectez-vous pour retrouver votre activité et ce qui vous attend aujourd&apos;hui.</p>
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
                {busy ? <><span className="lg-spinner" aria-hidden="true" /> Connexion…</> : <>Ouvrir mon espace <ArrowRight size={17} aria-hidden="true" /></>}
              </button>
            </form>
            <p className="lg-note"><WifiOff size={15} aria-hidden="true" /> Après une première connexion en ligne, une empreinte salée de votre mot de passe permet le déverrouillage hors ligne. Le mot de passe lui-même n’est pas conservé.</p>
          </div>
          <footer className="lg-foot">Powered by PEJOSOFT CORPORATION</footer>
        </section>
        <section className="lg-art" aria-label="Présentation">
          <div className="lg-art-top">
            <span className="lg-art-logo"><BrandLogo compact /></span>
            <p>Institut Polytechnique Africain d&apos;Innovation et de Management</p>
          </div>
          <div className="lg-art-copy">
            <h2>Chaque dossier mérite un suivi attentif.</h2>
            <p>Admissions, scolarité, finances et personnel : un seul espace, clair et partagé par toute l&apos;équipe.</p>
          </div>
          <ul className="lg-art-spaces">
            <li><UserPlus size={18} aria-hidden="true" /><span><strong>Admissions</strong><small>Prospects, bourses, inscriptions</small></span></li>
            <li><School size={18} aria-hidden="true" /><span><strong>Académique</strong><small>Classes, notes, délibérations</small></span></li>
            <li><Landmark size={18} aria-hidden="true" /><span><strong>Finances</strong><small>Paiements, dépenses, budget</small></span></li>
            <li><IdCard size={18} aria-hidden="true" /><span><strong>Ressources humaines</strong><small>Personnel, paie, évaluation</small></span></li>
          </ul>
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
