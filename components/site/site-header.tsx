"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Menu, Phone, Smartphone } from "lucide-react";
import { closeLayer, useLayer } from "@/lib/layer";
import { CONTACT, MENU } from "@/lib/site-content";

/** Le menu du téléphone : un écran entier, de gros liens, la flèche pour revenir. */
function PhoneMenu({ onClose }: { onClose: () => void }) {
  useLayer(onClose);
  return (
    <div className="site-sheet" role="dialog" aria-modal="true" aria-label="Menu">
      <div className="site-sheet-bar"><button type="button" className="site-round" onClick={closeLayer} aria-label="Fermer le menu"><ArrowLeft size={22} aria-hidden="true" /></button><strong>Menu</strong></div>
      <nav>
        {MENU.map((item) => <a key={item.href} href={item.href} onClick={onClose}>{item.label}</a>)}
        <Link href="/etudiant"><Smartphone size={20} aria-hidden="true" /> Espace étudiant</Link>
        <a href={CONTACT.phoneHref}><Phone size={20} aria-hidden="true" /> Appeler l&apos;université</a>
      </nav>
      <Link className="site-btn site-btn-primary" href="/enregistrements">Faire ma pré-inscription</Link>
    </div>
  );
}

export function SiteHeader() {
  const [menu, setMenu] = useState(false);
  return (
    <header className="site-header">
      <div className="site-container site-bar">
        <a className="site-brand" href="#haut" aria-label="IPAIM University, haut de la page"><Image src="/etudiant/icon-192.png" alt="" width={46} height={46} priority /><strong>IPAIM University</strong></a>
        <nav className="site-links" aria-label="Le site">{MENU.map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}</nav>
        <Link className="site-btn site-btn-outline site-only-wide" href="/etudiant">Espace étudiant</Link>
        <Link className="site-btn site-btn-primary" href="/enregistrements">Pré-inscription</Link>
        <button type="button" className="site-menu-button" aria-haspopup="dialog" onClick={() => setMenu(true)}><Menu size={22} aria-hidden="true" /> Menu</button>
      </div>
      {menu && <PhoneMenu onClose={() => setMenu(false)} />}
    </header>
  );
}
