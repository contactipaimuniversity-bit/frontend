"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, CloudOff, Eye, EyeOff, X } from "lucide-react";
import { closeLayer as closeSheet, useLayer } from "@/lib/layer";
import type { StudentResource } from "@/lib/student-api";
import { momentText } from "@/lib/words";

// Combien d'écrans ont été ouverts avant celui-ci, sans quitter l'application. Gardé hors des
// composants : Next recrée la page à chaque écran.
let opened = 0;
let last = "";
let returning = false;
let replacing = false;

/** Suit les écrans ouverts, pour que la flèche ramène à celui d'avant. */
export function useTrail(pathname: string) {
  useEffect(() => {
    // Fermer une fenêtre passe aussi par l'historique : là, l'écran ne change pas.
    const onPop = () => { returning = window.location.pathname !== last; };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (last && last !== pathname) {
      if (returning) opened = Math.max(0, opened - 1);
      else if (!replacing) opened += 1;
    }
    last = pathname;
    returning = false;
    replacing = false;
  }, [pathname]);
}

/** Le haut d'un écran. La flèche ramène à l'écran d'avant ; ouvert directement, à « back ». */
export function ScreenHeader({ title, subtitle, back = "/etudiant", action }: { title: string; subtitle?: string; back?: string; action?: ReactNode }) {
  const router = useRouter();
  return (
    <header className="stu-screen-head">
      <Link href={back} replace className="stu-icon-button" aria-label="Retour" onNavigate={(event) => {
        if (opened) {
          event.preventDefault();
          router.back();
        } else replacing = true;
      }}>
        <ArrowLeft size={20} aria-hidden="true" />
      </Link>
      <div className="stu-screen-title">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="stu-section">
      <div className="stu-section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export { closeSheet, useLayer };

/** Une fenêtre qui monte du bas de l'écran. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useLayer(onClose);
  return createPortal(
    <div className="stu-root stu-sheet-backdrop" onClick={closeSheet}>
      <section className="stu-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <div className="stu-sheet-bar">
          <h2>{title}</h2>
          <button type="button" className="stu-icon-button" onClick={closeSheet} aria-label="Fermer"><X size={20} aria-hidden="true" /></button>
        </div>
        {children}
      </section>
    </div>,
    document.body,
  );
}

/** Un mot de passe. « clear » : on choisit le sien, il s'écrit donc en clair. */
export function PasswordField({ label, value, onChange, clear = false, hint, autoComplete }: { label: string; value: string; onChange: (value: string) => void; clear?: boolean; hint?: string; autoComplete: string }) {
  const [shown, setShown] = useState(clear);
  return (
    <label className="stu-field">
      <span>{label}</span>
      <div className="stu-input-with-button">
        <input type={shown ? "text" : "password"} value={value} onChange={(event) => onChange(event.target.value)} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} required />
        <button type="button" className="stu-icon-button" onClick={() => setShown((before) => !before)} aria-label={shown ? "Cacher le mot de passe" : "Voir le mot de passe"}>
          {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </div>
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function EmptyState({ title, text }: { title: string; text?: string }) {
  return (
    <div className="stu-empty">
      <strong>{title}</strong>
      {text && <p>{text}</p>}
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="stu-skeleton" aria-busy="true" aria-label="Chargement">
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} />
      ))}
    </div>
  );
}

/** Affiche une donnée chargée : squelette, erreur avec « Réessayer », ou le contenu. */
export function Loaded<T>({ resource, lines, children }: { resource: StudentResource<T>; lines?: number; children: (data: T) => ReactNode }) {
  if (resource.data) {
    return (
      <>
        {resource.staleSince && <StaleNote since={resource.staleSince} onRetry={resource.reload} />}
        {children(resource.data)}
      </>
    );
  }
  if (resource.loading) return <Skeleton lines={lines} />;
  return (
    <div className="stu-error">
      <p>{resource.error || "Ça n'a pas marché. Réessaie dans un instant."}</p>
      <button type="button" className="stu-button stu-button-ghost" onClick={resource.reload}>
        Réessayer
      </button>
    </div>
  );
}

export function StaleNote({ since, onRetry }: { since: number; onRetry: () => void }) {
  const when = momentText(since, { day: "numeric", month: "long" });
  return (
    <button type="button" className="stu-stale" onClick={onRetry}>
      <CloudOff size={15} aria-hidden="true" />
      <span>Pas d&apos;internet : infos du {when}. Touche ici pour réessayer.</span>
    </button>
  );
}

export function Pill({ tone, children }: { tone: "ok" | "warn" | "bad" | "info" | "muted"; children: ReactNode }) {
  return <span className={`stu-pill stu-pill-${tone}`}>{children}</span>;
}

export function Avatar({ photo, name, size = 44 }: { photo: string | null; name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return (
    <span className="stu-avatar" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- photo en data URL, gardée hors ligne */}
      {photo ? <img src={photo} alt="" /> : initials || "?"}
    </span>
  );
}
