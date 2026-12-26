"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, BotMessageSquare, ChevronRight, MessageSquarePlus, Search, X } from "lucide-react";
import { HowEntry } from "@/components/how-to";
import { SuggestionModal } from "@/components/suggestion-box";
import { gesturesFor, searchHow } from "@/lib/how-to";
import { pageHelp } from "@/lib/page-help";
import { useBackCloses } from "@/lib/phone-back";
import { HelpedView, navigateTo, pathForView } from "@/lib/routes";
import { openTask } from "@/lib/tasks";
import { User, ViewName } from "@/lib/types";

const SHOWN = 6;

// L'aide, au même endroit partout : ce que l'on peut faire ici, puis « Je veux… »
// qui ouvre le bon endroit ou explique quoi toucher, et quelqu'un à qui demander.
export function HelpDrawer({ user, view, screen, onClose }: { user: User | null; view: ViewName; screen: string; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [idea, setIdea] = useState(false);
  const box = useRef<HTMLElement>(null);
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector(".modal-backdrop")) close();
    };
    window.addEventListener("keydown", onKey);
    box.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useBackCloses(onClose);
  const found = query.trim() ? searchHow(user, query, SHOWN) : gesturesFor(user).slice(0, SHOWN);
  const help = view === "Manuel d'utilisation" ? null : pageHelp(user, view as HelpedView);
  const go = (path: string) => { onClose(); navigateTo(path); };
  if (idea) return createPortal(<SuggestionModal screen={screen} onClose={onClose} onBack={() => setIdea(false)} />, document.body);
  return createPortal(
    <div className="help-layer">
      <button type="button" className="help-scrim" aria-label="Fermer l'aide" tabIndex={-1} onClick={onClose} />
      <aside className="help" role="dialog" aria-label="Aide" ref={box} tabIndex={-1}>
        <header className="help-head">
          <h2>Aide</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer"><X size={18} aria-hidden="true" /></button>
        </header>
        <div className="help-body">
          {help && (
            <section>
              <h3>{screen}</h3>
              <p>{help.summary}</p>
              <ol className="help-steps">{help.steps.map((step) => <li key={step}>{step}</li>)}</ol>
            </section>
          )}
          <section>
            <h3>Je veux…</h3>
            <label className="help-search">
              <Search size={17} aria-hidden="true" />
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ex. : imprimer une carte" aria-label="Que voulez-vous faire ?" />
            </label>
            <div className="help-tasks">
              {found.map(({ icon: Icon, ...item }) => (Icon
                ? <button key={item.key} type="button" onClick={() => { onClose(); openTask({ path: item.path! }); }}><Icon size={18} aria-hidden="true" /> <span>{item.title}</span> <ChevronRight size={16} aria-hidden="true" /></button>
                : <HowEntry key={item.key} item={item} onGo={onClose} />))}
              {!found.length && <p className="help-empty">Rien trouvé avec ces mots. Demandez à l&apos;assistant, juste en dessous.</p>}
            </div>
          </section>
          <section>
            <h3>Encore une question ?</h3>
            <div className="help-tasks">
              <button type="button" onClick={() => go(pathForView("Assistant"))}><BotMessageSquare size={18} aria-hidden="true" /> <span>Demander à l&apos;assistant</span> <ChevronRight size={16} aria-hidden="true" /></button>
              <button type="button" onClick={() => go(pathForView("Manuel d'utilisation"))}><BookOpen size={18} aria-hidden="true" /> <span>Lire le guide</span> <ChevronRight size={16} aria-hidden="true" /></button>
              <button type="button" onClick={() => setIdea(true)}><MessageSquarePlus size={18} aria-hidden="true" /> <span>Signaler un problème ou une idée</span> <ChevronRight size={16} aria-hidden="true" /></button>
            </div>
          </section>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
