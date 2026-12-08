"use client";

import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { User } from "@/lib/types";

// Écran d'entrée après la connexion : un grand anneau qui tourne, sobre, et une
// seule ligne qui dit ce qui se prépare pendant que l'espace se charge.
const MESSAGES = ["Ouverture de votre session", "Chargement de vos données", "Préparation de vos rubriques", "Mise à jour des données hors ligne", "Presque prêt"];

export function EntryScreen({ user, duration }: { user: User | null; duration: number }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setStep((current) => Math.min(current + 1, MESSAGES.length - 1)), duration / MESSAGES.length);
    return () => window.clearInterval(id);
  }, [duration]);
  const firstName = user?.prenom || user?.nom || "";
  return (
    <main className="entry-screen" role="status" aria-live="polite">
      <div className="entry-loader" aria-hidden="true">
        <svg viewBox="0 0 200 200">
          <circle className="entry-track" cx="100" cy="100" r="78" />
          <circle className="entry-arc" cx="100" cy="100" r="78" />
        </svg>
        <span className="entry-center"><BrandLogo compact /></span>
      </div>
      <div className="entry-text">
        <h1>{firstName ? `Bienvenue, ${firstName}` : "Bienvenue"}</h1>
        <p key={step}>{MESSAGES[step]}…</p>
      </div>
    </main>
  );
}
