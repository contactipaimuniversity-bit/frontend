"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { BellRing, Copy, Download, EllipsisVertical, ExternalLink, Share, SquarePlus } from "lucide-react";
import { Sheet } from "@/components/etudiant/student-ui";
import { InstallGuide, installGuide, openInBrowserLink, useInstall } from "@/lib/student-install";
import { enablePush, usePush } from "@/lib/student-push";

// Installer l'application, puis activer les notifications : une seule carte sur
// l'accueil, jamais de fenêtre par-dessus l'écran. « Plus tard » la range
// jusqu'au lendemain ; elle s'en va une fois la chose faite.

const LATER_KEY = "ipaim-etudiant-carte-plus-tard";

/** « Plus tard » : la carte revient le lendemain. */
function useLater() {
  const [hidden, setHidden] = useState(true);
  const today = new Date().toDateString();
  useEffect(() => {
    let kept: string | null = null;
    try {
      kept = window.localStorage.getItem(LATER_KEY);
    } catch {
      /* stockage indisponible : la carte s'affiche */
    }
    queueMicrotask(() => setHidden(kept === today));
  }, [today]);
  const later = () => {
    try {
      window.localStorage.setItem(LATER_KEY, today);
    } catch {
      /* rien à retenir */
    }
    setHidden(true);
  };
  return { hidden, later };
}

/** L'espace à installer : son adresse, son nom, et « tu » ou « vous ». */
type Space = { path: string; name: string; formal?: boolean };
const STUDENT: Space = { path: "/etudiant", name: "IPAIM Étudiant" };

function Steps({ guide, space }: { guide: InstallGuide; space: Space }) {
  const say = space.formal
    ? { touch: "Touchez", choose: "Choisissez", open: "ouvrez", unseen: "Vous ne le voyez pas ?", again: "recommencez", home: "votre écran d'accueil" }
    : { touch: "Touche", choose: "Choisis", open: "ouvre", unseen: "Tu ne le vois pas ?", again: "recommence", home: "ton écran d'accueil" };
  const Open = say.open.replace(/^o/, "O");
  if (guide === "ios-safari")
    return (
      <ol>
        <li>{say.touch} <Share size={16} aria-label="Partager" /> en bas de l&apos;écran.</li>
        <li>{say.choose} <strong>« Sur l&apos;écran d&apos;accueil »</strong> <SquarePlus size={16} aria-hidden="true" />.</li>
        <li>{say.touch} <strong>Ajouter</strong>. C&apos;est fait : {say.open} IPAIM depuis {say.home}.</li>
      </ol>
    );
  if (guide === "ios-other")
    return (
      <ol>
        <li>{say.touch} <Share size={16} aria-label="Partager" /> en haut de l&apos;écran.</li>
        <li>{say.choose} <strong>« Sur l&apos;écran d&apos;accueil »</strong>.</li>
        <li>{say.unseen} {Open} cette page dans <strong>Safari</strong> et {say.again}.</li>
      </ol>
    );
  if (guide === "in-app")
    return (
      <ol>
        <li>{say.touch} <EllipsisVertical size={16} aria-label="les trois points" /> en haut de l&apos;écran.</li>
        <li>{say.choose} <strong>« Ouvrir dans Chrome »</strong> ou « Ouvrir dans le navigateur ».</li>
        <li>Là, {say.touch.toLowerCase()} de nouveau « Installer ».</li>
      </ol>
    );
  if (guide === "android")
    return (
      <ol>
        <li>{say.touch} <EllipsisVertical size={16} aria-label="les trois points" /> en haut à droite de l&apos;écran.</li>
        <li>{say.choose} <strong>« Installer l&apos;application »</strong> ou <strong>« Ajouter à l&apos;écran d&apos;accueil »</strong>.</li>
        <li>{say.touch} <strong>Installer</strong>. C&apos;est fait : {say.open} IPAIM depuis {say.home}.</li>
      </ol>
    );
  return (
    <ol>
      <li>{say.touch} <Download size={16} aria-hidden="true" /> à droite de l&apos;adresse, en haut.</li>
      <li>{say.unseen} {Open} le menu du navigateur et {say.choose.toLowerCase()} <strong>« Installer {space.name} »</strong>.</li>
    </ol>
  );
}

/** Installer d'un toucher quand le navigateur le permet ; sinon, le geste à faire sur ce téléphone. */
export function useInstallHelp(space: Space = STUDENT) {
  const install = useInstall();
  const [open, setOpen] = useState(false);
  const [guide, setGuide] = useState<InstallGuide>("desktop");
  useEffect(() => {
    queueMicrotask(() => setGuide(installGuide()));
  }, []);
  return {
    /** Rien à proposer sur un ordinateur qui n'offre pas l'installation. */
    available: !install.installed && (install.canPrompt || guide !== "desktop"),
    start: () => (install.canPrompt ? void install.prompt() : setOpen(true)),
    sheet: open ? <InstallSheet guide={guide} space={space} onClose={() => setOpen(false)} /> : null,
  };
}

function InstallSheet({ guide, space, onClose }: { guide: InstallGuide; space: Space; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const browser = guide === "in-app" ? openInBrowserLink() : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${space.path}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Sheet title="Installer l'application" onClose={onClose}>
      <div className="stu-steps">
        {browser && (
          <a className="stu-button stu-button-primary stu-button-block" href={browser}>
            <ExternalLink aria-hidden="true" /> Ouvrir dans {/iphone|ipad|ipod/i.test(navigator.userAgent) ? "Safari" : "Chrome"}
          </a>
        )}
        <Steps guide={guide} space={space} />
        {guide === "in-app" && (
          <button type="button" className="stu-link" onClick={() => void copy()}>
            <Copy size={14} aria-hidden="true" /> {copied ? `Lien copié : ${space.formal ? "collez-le" : "colle-le"} dans Chrome` : "Copier le lien"}
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** Sur l'accueil : une seule chose à la fois, l'installation d'abord. */
export function SetupCard() {
  const install = useInstallHelp();
  const push = usePush();
  const { hidden, later } = useLater();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const canNotify = push.ready && push.support === "ok" && push.permission !== "denied" && !push.subscribed;
  if (hidden || (!install.available && !canNotify)) return null;

  const enable = async () => {
    setBusy(true);
    setError("");
    try {
      await enablePush();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Ça n'a pas marché. Réessaie dans un instant.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="stu-setup">
      {install.available ? <Image src="/etudiant/icon-192.png" alt="" width={44} height={44} unoptimized /> : <span className="stu-notify-icon"><BellRing size={20} aria-hidden="true" /></span>}
      <div>
        <strong>{install.available ? "Mets IPAIM sur ton téléphone" : "Active les notifications"}</strong>
        <p>{install.available ? "Il s'ouvre d'un toucher, même sans internet." : "L'école te prévient ici, et te rappelle tes cours."}</p>
        {error && <p className="stu-text-bad" role="alert">{error}</p>}
        <div className="stu-setup-actions">
          <button type="button" className="stu-button stu-button-primary stu-button-small" disabled={busy} onClick={() => (install.available ? install.start() : void enable())}>{busy ? "Un instant…" : install.available ? "Installer" : "Activer"}</button>
          <button type="button" className="stu-link" onClick={later}>Plus tard</button>
        </div>
      </div>
      {install.sheet}
    </aside>
  );
}
