"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { HowEntry } from "@/components/how-to";
import { chaptersFor, problemsFor, searchHow } from "@/lib/how-to";
import { navigateTo } from "@/lib/routes";
import { User } from "@/lib/types";

// Le guide : ce que chacun peut faire, rangé comme le menu, et quoi faire quand ça bloque.
export function UserManualPage({ user }: { user: User | null }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const searching = query.trim().length > 1;
  const problems = problemsFor(user);
  const found = searching ? searchHow(user, query, 12) : [];
  return (
    <div className="content-scroll guide">
      <label className="help-search">
        <Search size={18} aria-hidden="true" />
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Que voulez-vous savoir ?" aria-label="Chercher dans le guide" />
      </label>
      {searching ? (
        <section>
          {/* La réponse la plus proche est déjà ouverte : on n'a plus qu'à la lire. */}
          {found.length > 0 && <div key={found[0].key}>{found.map((item, index) => <HowEntry key={item.key} item={item} open={index === 0} />)}</div>}
          {!found.length && <p className="quiet-note">Rien trouvé avec ces mots. <button type="button" className="link-button" onClick={() => navigateTo("/assistant")}>Demander à l&apos;assistant</button></p>}
        </section>
      ) : (
        <>
          <section>
            <h2>Un problème ?</h2>
            <div>{(all ? problems : problems.slice(0, 6)).map((item) => <HowEntry key={item.key} item={item} />)}</div>
            {!all && problems.length > 6 && <button type="button" className="link-button" onClick={() => setAll(true)}>Voir les autres problèmes</button>}
          </section>
          <section>
            <h2>Comment faire ?</h2>
            <div>
              {chaptersFor(user).map((chapter) => (
                <details key={chapter.key} className="guide-entry guide-chapter">
                  <summary><strong>{chapter.label}</strong><small>{chapter.about}</small></summary>
                  <div>{chapter.items.map((item) => <HowEntry key={item.key} item={item} />)}</div>
                </details>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
