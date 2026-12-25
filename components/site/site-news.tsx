"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Newspaper } from "lucide-react";
import { API_URL } from "@/lib/connectivity";
import { closeLayer, useLayer } from "@/lib/layer";

type News = { id: string; categorie: string; titre: string; resume: string; contenu: string | null; datePublication: string; lienLibelle: string | null; lien: string | null; aLaUne: boolean; image: string | null };

const day = (value: string) => new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const FIRST = 4;

function NewsLink({ href, children }: { href: string; children: React.ReactNode }) {
  return href.startsWith("/") ? <Link className="site-btn site-btn-primary" href={href}>{children}</Link> : <a className="site-btn site-btn-primary" href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer">{children}</a>;
}

function Picture({ item }: { item: News }) {
  return item.image ? <span className="news-picture" style={{ backgroundImage: `url("${item.image}")` }} /> : <span className="news-picture empty"><Newspaper size={26} strokeWidth={1.5} aria-hidden="true" /></span>;
}

/** Une actualité ouverte : la flèche, ou le bouton « retour » du téléphone, ramène à la liste. */
function Article({ item, onClose }: { item: News; onClose: () => void }) {
  useLayer(onClose);
  return (
    <div className="article-back" onClick={closeLayer}>
      <article className="article" role="dialog" aria-modal="true" aria-labelledby="article-title" onClick={(event) => event.stopPropagation()}>
        <div className="site-sheet-bar"><button type="button" className="site-round" onClick={closeLayer} aria-label="Retour aux actualités"><ArrowLeft size={22} aria-hidden="true" /></button><strong>Actualités</strong></div>
        {item.image && <Picture item={item} />}
        <div className="article-body">
          <p className="news-date">{day(item.datePublication)}</p>
          <h3 id="article-title">{item.titre}</h3>
          <p><b>{item.resume}</b></p>
          {item.contenu && item.contenu.split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          {item.lien && item.lienLibelle && <NewsLink href={item.lien}>{item.lienLibelle}</NewsLink>}
        </div>
      </article>
    </div>
  );
}

// Les actualités écrites par l'école : les plus récentes, les autres sur demande.
export function SiteNews() {
  const [items, setItems] = useState<News[] | null>(null);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<News | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`${API_URL}/vitrine/actualites`)
      .then((response) => (response.ok ? response.json() : []))
      .then((list: News[]) => active && setItems(Array.isArray(list) ? list.map((item) => ({ ...item, image: item.image ? `${API_URL}${item.image}` : null })) : []))
      .catch(() => active && setItems([]));
    return () => {
      active = false;
    };
  }, []);

  if (items === null) return <div className="site-loading" aria-hidden="true" />;
  if (!items.length) return <p>Les prochaines actualités de l&apos;université seront publiées ici.</p>;
  return (
    <>
      <div className="news">
        {(all ? items : items.slice(0, FIRST)).map((item) => (
          <button key={item.id} type="button" onClick={() => setOpen(item)}>
            <Picture item={item} />
            <span className="news-text"><small className="news-date">{day(item.datePublication)}</small><strong>{item.titre}</strong></span>
          </button>
        ))}
      </div>
      {!all && items.length > FIRST && <button type="button" className="site-btn site-btn-outline" onClick={() => setAll(true)}>Voir les {items.length - FIRST} autres</button>}
      {open && <Article item={open} onClose={() => setOpen(null)} />}
    </>
  );
}
