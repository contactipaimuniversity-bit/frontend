"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Download, EllipsisVertical, MonitorSmartphone, Share, SquarePlus, WifiOff, Zap } from "lucide-react";
import { useBackCloses } from "@/lib/phone-back";
import { installGuide, useInstall } from "@/lib/student-install";

// Installer l'espace de gestion comme une application (PWA). La fenêtre ne
// s'ouvre que si on la demande, depuis « Mon compte ». Chrome et Edge
// l'installent d'un clic ; sinon (iPhone, autre navigateur) on montre le geste.
const DISMISS_KEY = "ipaim-gestion-install-plus-tard";
const OPEN_EVENT = "ipaim-install-open";

export function InstallAppModal() {
  const install = useInstall(DISMISS_KEY, true);
  const [asked, setAsked] = useState(false);
  // Le navigateur n'a pas (encore) donné l'installation en un clic : « Installer »
  // montre alors le geste à faire dans son menu.
  const [showSteps, setShowSteps] = useState(false);
  useEffect(() => {
    const open = () => setAsked(true);
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);
  const close = () => {
    setAsked(false);
    setShowSteps(false);
  };
  useBackCloses(close, asked && !install.installed);
  if (install.installed || !asked) return null;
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

// Dans « Mon compte », tant que l'application n'est pas installée sur cet appareil.
export function InstallAppLine() {
  const install = useInstall(DISMISS_KEY, true);
  if (install.installed) return null;
  return <li><button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}><strong>Installer le logiciel sur cet appareil</strong><small>Une icône à toucher, sans passer par le navigateur</small></button></li>;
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
      <li>Dans la barre d&apos;adresse, touchez l&apos;icône <Download size={15} aria-hidden="true" /> <strong>Installer</strong>, à droite.</li>
      <li>Sinon, ouvrez le menu <EllipsisVertical size={15} aria-label="du navigateur" /> du navigateur puis <strong>Installer IPAIM</strong> (Edge : <strong>Applications › Installer ce site en tant qu&apos;application</strong>).</li>
    </ol>
  );
}
