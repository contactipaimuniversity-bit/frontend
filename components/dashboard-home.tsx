"use client";

import { useState } from "react";
import { CheckCircle2, ChevronRight, CloudOff } from "lucide-react";
import { LoadingBlock } from "@/components/ui-kit";
import { navigateTo } from "@/lib/routes";
import { openTask, tasksFor } from "@/lib/tasks";
import { User } from "@/lib/types";
import { Work } from "@/lib/work";

const TILES = 8;
const LINES = 5;

// L'accueil ne pose qu'une question : que voulez-vous faire ? En dessous, ce qui
// attend la personne, le plus urgent d'abord. Les chiffres sont dans les rapports.
export function DashboardHome({ user, work }: { user: User | null; work: Work | null }) {
  const [everything, setEverything] = useState(false);
  const [allWork, setAllWork] = useState(false);
  const tasks = tasksFor(user);
  const shown = everything ? tasks : tasks.slice(0, TILES);
  const waiting = work?.items ?? [];
  const lines = allWork ? waiting : waiting.slice(0, LINES);
  const now = new Date();
  const firstName = user ? user.prenom || user.nom : "";
  return (
    <div className="content-scroll home">
      <header className="home-hello">
        <h1>{now.getHours() >= 18 ? "Bonsoir" : "Bonjour"}{firstName ? ` ${firstName}` : ""}</h1>
        <p>{new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(now)}</p>
      </header>

      {shown.length > 0 && (
        <section aria-labelledby="home-tasks">
          <h2 id="home-tasks">Que voulez-vous faire ?</h2>
          <div className="task-grid">
            {shown.map((task) => (
              <button key={task.key} type="button" className="task-tile" onClick={() => openTask(task)}>
                <span className="task-icon"><task.icon size={24} strokeWidth={1.8} aria-hidden="true" /></span>
                <span>{task.label}</span>
              </button>
            ))}
          </div>
          {shown.length < tasks.length && <button type="button" className="link-button" onClick={() => setEverything(true)}>Voir tout ce que je peux faire</button>}
          {everything && tasks.length > TILES && <button type="button" className="link-button" onClick={() => setEverything(false)}>Voir moins</button>}
        </section>
      )}

      <section aria-labelledby="home-todo" aria-busy={!work}>
        <h2 id="home-todo">À faire</h2>
        {!work && <LoadingBlock lines={3} />}
        {work && waiting.length > 0 && (
          <ul className="todo-list">
            {lines.map((entry) => (
              <li key={entry.key}>
                <button type="button" className={`todo-line ${entry.tone}`} onClick={() => navigateTo(entry.path)}>
                  <i aria-hidden="true" />
                  <span>{entry.label}</span>
                  <b>Voir <ChevronRight size={17} aria-hidden="true" /></b>
                </button>
              </li>
            ))}
          </ul>
        )}
        {work && !waiting.length && !work.unchecked && <p className="todo-done"><CheckCircle2 size={20} aria-hidden="true" /> Rien ne vous attend. Tout est à jour.</p>}
        {lines.length < waiting.length && <button type="button" className="link-button" onClick={() => setAllWork(true)}>Voir les {waiting.length - lines.length} autres</button>}
        {Boolean(work?.unchecked) && <p className="todo-unchecked"><CloudOff size={18} aria-hidden="true" /> Une partie n&apos;a pas pu être vérifiée. Réessayez quand internet sera revenu.</p>}
      </section>

      {!tasks.length && work && !waiting.length && <p className="empty-state">Votre compte n&apos;a pas encore de travail attribué. Demandez à l&apos;administrateur de vous donner vos droits.</p>}
    </div>
  );
}
