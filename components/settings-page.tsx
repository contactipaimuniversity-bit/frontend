"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { AccountsPage, JobsPage } from "@/components/accounts-page";
import { ListItem, ListRows } from "@/components/student-rows";
import { SearchBox, useKept } from "@/components/ui-kit";
import { SettingsSection, navigateTo, pathForView, replaceAddress } from "@/lib/routes";
import { PERSONAL_SETTINGS, Setting, pathForSetting, visibleSettings } from "@/lib/settings";
import { Missing, missingSettings } from "@/lib/setup";
import { matchWords } from "@/lib/tasks";
import { User } from "@/lib/types";

// Tous les réglages sur une page, rangés par sujet. Ce qui manque vient en
// premier, avec le bouton pour le faire.

export function SettingsPage({ user, section, refreshSignal }: { user: User | null; section: SettingsSection | null; refreshSignal: number }) {
  const admin = user?.role === "admin";
  if (admin && section === "utilisateurs") return <AccountsPage user={user} refreshSignal={refreshSignal} />;
  if (admin && section === "postes") return <JobsPage refreshSignal={refreshSignal} />;
  return <SettingsHub user={user} signal={refreshSignal} />;
}

function SettingsHub({ user, signal }: { user: User | null; signal: number }) {
  const [query, setQuery] = useKept("reglages:q", "");
  const [missing, setMissing] = useState<Missing[]>([]);
  const groups = visibleSettings(user);
  const all = groups.flatMap((group) => group.items);
  // Sans réglage de l'école à sa portée, il reste ceux de la personne : ils sont dans « Mon compte ».
  const none = Boolean(user) && !all.length;
  useEffect(() => { if (none) replaceAddress(pathForView("Profil")); }, [none]);
  useEffect(() => {
    let active = true;
    void missingSettings(user).then((found) => { if (active) setMissing(found); });
    return () => { active = false; };
  }, [user, signal]);
  return (
    <div className="content-scroll">
      {all.length > 6 && <div className="list-tools"><SearchBox value={query} onChange={setQuery} placeholder="Chercher un réglage : prix, salle, droits…" /></div>}
      {query.trim() ? (
        <ListRows faces={false} onOpen={(item) => navigateTo(pathForSetting(item))} empty={<p>Aucun réglage ne correspond. Essayez un autre mot.</p>}
          items={matchWords([...all, ...PERSONAL_SETTINGS], query).map((item): ListItem<Setting> => ({ key: item.label, name: item.label, detail: groups.find((group) => group.items.includes(item))?.label ?? (item.view === "Profil" ? "Mon compte" : ""), row: item }))} />
      ) : (
        <>
          {missing.length > 0 && (
            <section className="list-group">
              <h2>Il reste à régler <b>{missing.length}</b></h2>
              <ul className="todo-cards">
                {missing.map((item) => (
                  <li key={item.key} className="warn"><i aria-hidden="true" /><span><strong>{item.label}</strong><small>{item.why}</small></span><button type="button" className="secondary-button" onClick={() => navigateTo(item.path)}>{item.action}</button></li>
                ))}
              </ul>
            </section>
          )}
          <div className="setting-groups">
            {groups.map((group) => (
              <section key={group.label}>
                <h2><group.icon size={19} aria-hidden="true" /> {group.label}</h2>
                <ul>{group.items.map((item) => <li key={item.label}><button type="button" onClick={() => navigateTo(pathForSetting(item))}>{item.label}<ChevronRight size={18} aria-hidden="true" /></button></li>)}</ul>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
