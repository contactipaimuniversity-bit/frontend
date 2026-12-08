"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { User } from "@/lib/types";

// Écran d'entrée après la connexion : le temps que l'espace se prépare, on dit
// ce qui se passe, étape par étape, avec une barre qui avance.
const STEPS = ["Identifiants vérifiés", "Ouverture de votre session", "Chargement de vos rubriques", "Préparation des données hors ligne", "Ouverture du tableau de bord"];

export function EntryScreen({ user, duration }: { user: User | null; duration: number }) {
  const [step, setStep] = useState(1);
  useEffect(() => {
    const every = duration / STEPS.length;
    const id = window.setInterval(() => setStep((current) => Math.min(current + 1, STEPS.length - 1)), every);
    return () => window.clearInterval(id);
  }, [duration]);
  const firstName = user?.prenom || user?.nom || "";
  return (
    <main className="entry-screen" role="status" aria-live="polite" style={{ "--entry-duration": `${duration}ms` } as React.CSSProperties}>
      <div className="entry-card">
        <div className="entry-logo" aria-hidden="true">
          <span className="entry-orbit" />
          <span className="entry-orbit two" />
          <span className="entry-logo-tile"><BrandLogo compact /></span>
        </div>
        <p className="entry-hello">{firstName ? `Bienvenue, ${firstName}` : "Bienvenue"}</p>
        <h1>Préparation de votre espace</h1>
        <div className="entry-progress" aria-hidden="true"><span /></div>
        <ol className="entry-steps">
          {STEPS.map((label, index) => (
            <li key={label} className={index < step ? "done" : index === step ? "active" : ""}>
              <span className="entry-step-mark">{index < step ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}</span>
              {label}
            </li>
          ))}
        </ol>
        <span className="sr-only">{STEPS[step]}…</span>
      </div>
      <p className="entry-foot">IPAIM · Gestion scolaire</p>
    </main>
  );
}
