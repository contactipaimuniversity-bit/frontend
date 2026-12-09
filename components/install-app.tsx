"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Download, EllipsisVertical, MonitorSmartphone, Share, SquarePlus, WifiOff, Zap } from "lucide-react";
import { installGuide, useInstall } from "@/lib/student-install";

// Installer l'espace de gestion comme une application (PWA).
// Proposé dès l'arrivée sur le tableau de bord, tant que l'application n'est pas
// installée sur l'appareil. Chrome et Edge l'installent d'un clic ; sinon (iPhone,
// proposition pas encore prête, autre navigateur) on explique le geste. « Plus tard »
// la met de côté 10 minutes seulement ; elle revient aussi à chaque rechargement.
// Le menu garde toujours le bouton « Installer ».
const DISMISS_KEY = "ipaim-gestion-install-plus-tard";
const OPEN_EVENT = "ipaim-install-open";
const DELAY_MS = 1200;
const CHECK_MS = 1500;
const SNOOZE_MS = 10 * 60_000;

export function InstallAppModal() {
  const install = useInstall(DISMISS_KEY, true);
  const [forced, setForced] = useState(false);
  const [due, setDue] = useState(false);
  // « Plus tard » ne vaut que quelques minutes : tant que l'application n'est pas
  // installée, la proposition revient (et à chaque arrivée sur le tableau de bord).
  const [snoozedUntil, setSnoozedUntil] = useState(0);
  // Le navigateur n'a pas (encore) donné l'installation en un clic : « Installer »
  // montre alors le geste à faire dans son menu.
  const [showSteps, setShowSteps] = useState(false);

  // Vérifié régulièrement, et seulement quand aucune autre fenêtre n'est ouverte
  // (bienvenue, confirmation, saisie en cours...).
  useEffect(() => {
    const check = () => {
      if (Date.now() < snoozedUntil || document.querySelector(".modal-backdrop")) return;
      setDue(true);
    };
    const first = window.setTimeout(check, DELAY_MS);
    const timer = window.setInterval(check, CHECK_MS);
    const open = () => setForced(true);
    window.addEventListener(OPEN_EVENT, open);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener(OPEN_EVENT, open);
    };
  }, [snoozedUntil]);

  const open = !install.installed && (forced || due);
  if (!open) return null;
  const close = () => {
    setForced(false);
    setDue(false);
    setShowSteps(false);
    setSnoozedUntil(Date.now() + SNOOZE_MS);
  };
  const installNow = async () => {
    if (!install.canPrompt) {
      setShowSteps(true);
      return;
    }
    await install.prompt();
    close();
  };

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <section className="modal install-app-modal" role="dialog" aria-modal="true" aria-labelledby="install-app-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="install-app-head">
          <Image src="/etudiant/icon-192.png" alt="" width={64} height={64} unoptimized />
          <div>
            <p className="eyebrow">Application IPAIM</p>
            <h3 id="install-app-title">Installer IPAIM sur cet appareil</h3>
          </div>
        </div>
        <ul className="install-app-points">
          <li><MonitorSmartphone size={18} aria-hidden="true" /> <span>Une icône sur le bureau ou l&apos;écran d&apos;accueil, et une fenêtre à part, sans barre d&apos;adresse.</span></li>
          <li><Zap size={18} aria-hidden="true" /> <span>Ouverture immédiate, comme un logiciel.</span></li>
          <li><WifiOff size={18} aria-hidden="true" /> <span>Vos dossiers restent consultables sans connexion, et vos saisies partent au retour du réseau.</span></li>
        </ul>
        {showSteps && !install.canPrompt ? (
          <InstallSteps />
        ) : (
          <p className="install-app-note">Rien à télécharger depuis un site : votre navigateur installe l&apos;application lui-même, et vous pourrez la désinstaller à tout moment.</p>
        )}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={close}>Plus tard</button>
          {!(showSteps && !install.canPrompt) && <button type="button" className="primary-button" onClick={() => void installNow()}><Download size={16} aria-hidden="true" /> Installer l&apos;application</button>}
        </div>
      </section>
    </div>
  );
}

// Entrée du menu, tant que l'application n'est pas installée sur cet appareil.
export function InstallAppButton({ onDone }: { onDone?: () => void }) {
  const install = useInstall(DISMISS_KEY, true);
  if (install.installed) return null;
  return (
    <button
      type="button"
      title="Installer l'application sur cet appareil"
      className="nav-item"
      onClick={() => {
        onDone?.();
        window.dispatchEvent(new Event(OPEN_EVENT));
      }}
    >
      <span className="nav-icon"><Download size={19} strokeWidth={1.7} aria-hidden="true" focusable="false" /></span>
      <span className="nav-text">Installer l&apos;application</span>
    </button>
  );
}

// Le geste à faire quand le navigateur n'installe pas d'un clic.
function InstallSteps() {
  const guide = installGuide();
  const firefox = typeof navigator !== "undefined" && /firefox/i.test(navigator.userAgent) && guide === "desktop";
  if (guide === "ios-safari" || guide === "ios-other")
    return (
      <ol className="install-app-steps">
        <li>Touchez <Share size={15} aria-label="Partager" /> <strong>Partager</strong>{guide === "ios-safari" ? ", en bas de l'écran" : ""}.</li>
        <li>Choisissez <SquarePlus size={15} aria-hidden="true" /> <strong>Sur l&apos;écran d&apos;accueil</strong>.</li>
        <li>Touchez <strong>Ajouter</strong> : l&apos;icône IPAIM apparaît sur votre écran d&apos;accueil.</li>
      </ol>
    );
  if (guide === "in-app")
    return <p className="install-app-note">Ce lien s&apos;est ouvert dans une autre application. Ouvrez-le dans Chrome pour pouvoir installer IPAIM.</p>;
  if (guide === "android")
    return (
      <ol className="install-app-steps">
        <li>Dans Chrome, touchez le menu <EllipsisVertical size={15} aria-label="menu" /> en haut à droite.</li>
        <li>Choisissez <strong>Installer l&apos;application</strong> ou <strong>Ajouter à l&apos;écran d&apos;accueil</strong>.</li>
      </ol>
    );
  if (firefox) return <p className="install-app-note">Firefox ne sait pas installer d&apos;application sur ordinateur. Ouvrez IPAIM dans Chrome ou Edge pour l&apos;installer.</p>;
  return (
    <ol className="install-app-steps">
      <li>Dans la barre d&apos;adresse, cliquez l&apos;icône <Download size={15} aria-hidden="true" /> <strong>Installer</strong>, à droite.</li>
      <li>Sinon, ouvrez le menu <EllipsisVertical size={15} aria-label="du navigateur" /> du navigateur puis <strong>Installer IPAIM</strong> (Edge : <strong>Applications › Installer ce site en tant qu&apos;application</strong>).</li>
    </ol>
  );
}
