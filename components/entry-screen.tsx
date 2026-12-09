"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { User } from "@/lib/types";

// Écran d'entrée après la connexion, en deux temps :
// 1. une nuit bleue, une barre de lumière et son faisceau, l'étincelle de l'IA ;
// 2. la scène s'ouvre sur le bleu IPAIM et annonce l'assistant IA en grand,
//    pendant qu'une ligne discrète dit ce qui se prépare.
const STATUS = ["Ouverture de votre session", "Chargement de vos données", "Préparation de vos rubriques", "Presque prêt"];

function Star({ className }: { className: string }) {
  return (
    <svg className={`entry-star ${className}`} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M50 4 C 54 34, 66 46, 96 50 C 66 54, 54 66, 50 96 C 46 66, 34 54, 4 50 C 34 46, 46 34, 50 4 Z" />
    </svg>
  );
}

// Version courte, au rechargement d'une page : seulement la lumière (premier temps),
// le temps que la session et l'espace se chargent.
export function BootScreen() {
  return (
    <main className="entry-screen short" role="status" aria-live="polite" aria-label="Chargement de votre espace">
      <section className="entry-act1">
        <div className="entry-mark" aria-hidden="true"><Sparkles strokeWidth={1.3} /></div>
        <div className="entry-beam" aria-hidden="true"><span className="entry-bar" /><span className="entry-cone" /></div>
        <p className="entry-short-status">Chargement de votre espace…</p>
      </section>
    </main>
  );
}

export function EntryScreen({ user, duration }: { user: User | null; duration: number }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setStep((current) => Math.min(current + 1, STATUS.length - 1)), duration / STATUS.length);
    return () => window.clearInterval(id);
  }, [duration]);
  const firstName = user?.prenom || user?.nom || "";
  return (
    <main className="entry-screen" role="status" aria-live="polite" style={{ "--entry-duration": `${duration}ms` } as React.CSSProperties}>
      {/* Deuxième temps : l'annonce. */}
      <section className="entry-act2">
        <div className="entry-art" aria-hidden="true">
          <span className="entry-shape s1" />
          <span className="entry-shape s2" />
          <span className="entry-warm w1" />
          <span className="entry-warm w2" />
          <Star className="k1" />
          <Star className="k2" />
          <Star className="k3" />
        </div>
        <div className="entry-content">
          <p className="entry-brand">
            <span className="entry-brand-logo"><BrandLogo compact /></span>
            IPAIM <i aria-hidden="true">·</i> <span>Assistant IA</span>
          </p>
          <h1>L&apos;intelligence artificielle entre dans IPAIM.</h1>
          <p className="entry-sub">Posez vos questions avec vos mots&nbsp;: l&apos;Assistant vous répond à partir de vos données, selon vos droits.</p>
          <div className="entry-status">
            <span className="entry-progress" aria-hidden="true"><span /></span>
            <small key={step}>{firstName ? `${firstName}, ` : ""}{firstName ? STATUS[step].charAt(0).toLowerCase() + STATUS[step].slice(1) : STATUS[step]}…</small>
          </div>
        </div>
      </section>

      {/* Premier temps : la lumière. */}
      <section className="entry-act1" aria-hidden="true">
        <div className="entry-mark"><Sparkles strokeWidth={1.3} /></div>
        <div className="entry-beam"><span className="entry-bar" /><span className="entry-cone" /></div>
      </section>
    </main>
  );
}
