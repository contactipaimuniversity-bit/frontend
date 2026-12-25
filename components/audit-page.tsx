"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Activity, ActivityList } from "@/components/activity-list";
import { AuditChange, auditDateTime } from "@/components/audit-values";
import { toast } from "@/components/feedback";
import { PeriodPicker } from "@/components/period-picker";
import { ListItem, ListRows } from "@/components/student-rows";
import { BackButton, Facts, LoadingBlock, PageActions, SearchBox, messageOf, useKept, useLoad, useSection, useTyped } from "@/components/ui-kit";
import { apiFetch } from "@/lib/api";
import { screenLabel } from "@/lib/navigation";
import { tablePdf } from "@/lib/pdf-docs";
import { Scale, dayText, localDay, periodOf } from "@/lib/periods";
import { printTask } from "@/lib/print-progress";
import { RecordLink } from "@/lib/records";
import { navigateTo, pathForAuditUser } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { User, ViewName, formatMoney } from "@/lib/types";
import { hourText } from "@/lib/words";

// Qui a fait quoi : une ligne par chose faite, jour après jour. Puis qui se
// sert du logiciel, et combien de temps. Rien d'autre à comprendre.

type Row = {
  genre: "action" | "echec";
  id: string;
  date: string;
  utilisateurNom: string | null;
  action?: string;
  rubrique?: string;
  cible?: string | null;
  montant?: number | null;
  fiche?: RecordLink | null;
  erreur?: string | null;
  donnees?: { envoye?: unknown; supprime?: unknown } | null;
  modifications?: AuditChange[] | null;
};
type Feed = { data: Row[]; suivant: string | null };
type Account = User & { id: string };
type Usage = { utilisateurId: string; nom: string; poste: string | null; role: string | null; actions: number; echecs: number; tempsMs: number; enLigne: boolean; derniereActivite: string | null };
type Summary = { parUtilisateur: Usage[] };
type Profile = {
  utilisateur: { id: string; nom: string; email: string; role: string; poste: string | null } | null;
  totaux: { tempsMs: number; actions: number; echecs: number };
  tempsParPage: Array<{ titre: string; tempsMs: number }>;
  appareils: Array<{ ip: string | null; navigateur: string | null; actions: number; derniereUtilisation: string | null }>;
};

const PAGE = 200;
/** Les sujets du menu, puis ce que le système a refusé et les simples connexions. */
const SUBJECTS = ["Étudiants", "Candidats", "Paiements", "Cours et notes", "Dépenses", "Personnel", "Comptabilité", "Réglages"];
const REFUSED = "refus";
const LOGINS = "Connexions";
const nameOf = (person: { nom: string; prenom?: string | null }) => [person.prenom, person.nom].filter(Boolean).join(" ");
const things = (count: number) => `${count} chose${count > 1 ? "s" : ""} faite${count > 1 ? "s" : ""}`;

const toActivity = (row: Row): Activity => ({
  id: row.id,
  date: row.date,
  action: row.action ?? "Action",
  nom: row.cible ?? null,
  detail: null,
  utilisateur: row.utilisateurNom,
  categorie: row.rubrique ?? "",
  montant: row.montant ?? null,
  fiche: row.fiche ?? null,
  fois: 1,
  modifications: row.modifications ?? [],
  valeurs: row.donnees?.envoye,
  supprime: row.donnees?.supprime,
  refus: row.genre === "echec" ? row.erreur || "Le système a refusé." : null,
});

function duration(ms: number) {
  const minutes = ms > 0 ? Math.max(1, Math.round(ms / 60_000)) : 0;
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""}` : `${minutes} min`;
}

/** « Hier à 14 h 05 », « 3 décembre à 9 h 12 ». */
function lastSeen(value: string) {
  const date = new Date(value);
  const day = localDay(date);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const name = day === localDay() ? "Aujourd'hui" : day === localDay(yesterday) ? "Hier" : dayText(day, { day: "numeric", month: "long" });
  return `${name} à ${hourText(date)}`;
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function deviceName(agent?: string | null) {
  if (!agent) return "Appareil inconnu";
  const system = /Android/.test(agent) ? "Téléphone Android" : /iPhone|iPad/.test(agent) ? "iPhone ou iPad" : /Windows/.test(agent) ? "Ordinateur Windows" : /Mac OS/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Ordinateur Linux" : "Appareil";
  const browser = /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "";
  return browser ? `${system}, ${browser}` : system;
}

const dayTitle = (day: string) => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === localDay()) return "Aujourd'hui";
  if (day === localDay(yesterday)) return "Hier";
  const text = dayText(day, { weekday: "long", day: "numeric", month: "long" });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function AuditPage({ user, refreshSignal, personId }: { user: User | null; refreshSignal: number; personId?: string | null }) {
  const [section, setSection] = useSection(["actions", "personnes"] as const, true);
  if (personId) return <PersonPage key={personId} id={personId} user={user} signal={refreshSignal} />;
  return (
    <div className="content-scroll">
      <nav className="page-tabs" aria-label="Qui a fait quoi">
        <div className="page-tabs-list">
          {([["actions", "Ce qui a été fait"], ["personnes", "Qui se sert du logiciel"]] as const).map(([key, label]) => (
            <button key={key} type="button" className={`page-tab${section === key ? " current" : ""}`} aria-current={section === key ? "page" : undefined} onClick={() => setSection(key)}>{label}</button>
          ))}
        </div>
      </nav>
      {section === "actions" ? <Log user={user} signal={refreshSignal} /> : <People signal={refreshSignal} />}
    </div>
  );
}

// ---------- Ce qui a été fait ----------

/** Les choses faites sur une période, les plus récentes d'abord ; la suite se charge à la demande. */
function useFeed(query: string, signal: number) {
  const first = useLoad<Feed>(`/audit/flux?${query}&limit=${PAGE}`, signal);
  const [older, setOlder] = useState<{ query: string; from: Feed; rows: Row[]; next: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  // La suite n'est valable que pour le début qui est à l'écran.
  const follow = older && older.query === query && older.from === first.data ? older : null;
  const rows = first.data ? [...first.data.data, ...(follow?.rows ?? [])] : null;
  const next = follow ? follow.next : first.data?.suivant ?? null;
  const more = async () => {
    if (!first.data || !next) return;
    setBusy(true);
    try {
      const page = await apiFetch<Feed>(`/audit/flux?${query}&limit=${PAGE}&avant=${encodeURIComponent(next)}`, { skipCache: true });
      setOlder({ query, from: first.data, rows: [...(follow?.rows ?? []), ...page.data], next: page.suivant });
    } catch (failure) {
      toast(messageOf(failure, "La suite n'a pas pu s'afficher."), "error");
    } finally {
      setBusy(false);
    }
  };
  return { rows, next, busy, more, error: first.error, pending: first.pending };
}

function DayByDay({ user, feed, empty, alone }: { user: User | null; feed: ReturnType<typeof useFeed>; empty: string; alone?: boolean }) {
  if (!feed.rows) return feed.error ? <p className="notice warn">{feed.error}</p> : <LoadingBlock lines={8} />;
  if (!feed.rows.length) return <div className="list-empty"><p>{empty}</p></div>;
  const days = new Map<string, Activity[]>();
  for (const row of feed.rows) {
    const day = localDay(row.date);
    days.set(day, [...(days.get(day) ?? []), toActivity(row)]);
  }
  return (
    <div className={feed.pending ? "list-waiting" : undefined} aria-busy={feed.pending}>
      {[...days].map(([day, items], index) => (
        <section className="list-group" key={day}>
          {/* Le dernier jour n'est pas toujours chargé en entier : son compte serait faux. */}
          <h2>{dayTitle(day)} {(!feed.next || index < days.size - 1) && <b>{items.length}</b>}</h2>
          <ActivityList user={user} items={items} empty={null} alone={alone} step={PAGE} />
        </section>
      ))}
      {feed.next && <div className="list-more"><button type="button" className="secondary-button" disabled={feed.busy} onClick={() => void feed.more()}>{feed.busy ? "Un instant…" : "Voir ce qui s'est passé avant"}</button></div>}
    </div>
  );
}

function Log({ user, signal }: { user: User | null; signal: number }) {
  const [scale, setScale] = useKept<Scale>("audit:duree", "semaine");
  const [day, setDay] = useKept("audit:jour", localDay());
  const [who, setWho] = useKept("audit:qui", "");
  const [what, setWhat] = useKept("audit:quoi", "");
  const [query, setQuery] = useState("");
  const search = useTyped(query);
  const accounts = useLoad<Account[]>("/utilisateurs", signal);
  const period = periodOf(scale, day);
  const params = new URLSearchParams({ dateDebut: period.debut, dateFin: period.fin, types: what === REFUSED ? "echec" : "action,echec" });
  if (what && what !== REFUSED) params.set("rubrique", what);
  else params.set("sansConnexions", "1");
  if (who) params.set("utilisateurId", who);
  if (search) params.set("q", search);
  const feed = useFeed(params.toString(), signal);
  const busy = feed.pending || query.trim() !== search;
  const { near } = searchIn(busy ? null : feed.rows, search, (row) => [row.cible, row.utilisateurNom, row.action, row.erreur]);
  const person = accounts.data?.find((item) => item.id === who);
  const print = () => void printTask("La liste", async () => {
    const rows: Row[] = [];
    let before: string | null = null;
    do {
      const page: Feed = await apiFetch(`/audit/flux?${params}&limit=${PAGE}${before ? `&avant=${encodeURIComponent(before)}` : ""}`, { skipCache: true });
      rows.push(...page.data);
      before = page.suivant;
    } while (before && rows.length < 5000);
    if (before) throw new Error("La liste est trop longue pour être imprimée. Choisissez une période plus courte, ou une seule personne.");
    await tablePdf({
      title: "QUI A FAIT QUOI",
      subtitle: [period.label, person && nameOf(person), what === REFUSED ? "seulement ce qui a été refusé" : what, search && `« ${search} »`].filter(Boolean).join(" · "),
      fileName: `qui-a-fait-quoi-${period.debut}.pdf`,
      columns: [{ label: "Quand", width: 42 }, { label: "Qui", width: 46 }, { label: "Quoi", width: 62 }, { label: "Pour", width: 70 }, { label: "Montant ou refus", width: 47 }],
      rows: rows.map((row) => [auditDateTime(row.date), row.utilisateurNom ?? "Le système", row.action ?? "", row.cible ?? "", row.genre === "echec" ? `Refusé : ${row.erreur ?? ""}` : row.montant ? formatMoney(row.montant) : ""]),
    });
  });
  return (
    <>
      <PageActions><button type="button" className="secondary-button" disabled={!feed.rows?.length} onClick={print}><Printer size={18} aria-hidden="true" /> Imprimer</button></PageActions>
      <PeriodPicker scale={scale} day={day} scales={["jour", "semaine", "mois"]} onChange={(nextScale, nextDay) => { setScale(nextScale); setDay(nextDay); }} />
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Chercher un nom, un paiement…" near={near} busy={busy} />
        <label className="year-choice">Quoi ?
          <select value={what} onChange={(event) => setWhat(event.target.value)}>
            <option value="">Tout</option>
            {SUBJECTS.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
            <option value={REFUSED}>Ce qui a été refusé</option>
            <option value={LOGINS}>Les connexions</option>
          </select>
        </label>
        <label className="year-choice">Qui ?
          <select value={who} onChange={(event) => setWho(event.target.value)}>
            <option value="">Tout le monde</option>
            {accounts.data?.map((item) => <option key={item.id} value={item.id}>{nameOf(item)}</option>)}
          </select>
        </label>
      </div>
      <DayByDay user={user} feed={feed} empty={search ? `Rien ne correspond à « ${search} » sur cette période.` : what === REFUSED ? "Rien n'a été refusé sur cette période." : "Rien n'a été fait sur cette période."} />
    </>
  );
}

// ---------- Qui se sert du logiciel ----------

function People({ signal }: { signal: number }) {
  const [scale, setScale] = useKept<Scale>("audit:usage-duree", "mois");
  const [day, setDay] = useKept("audit:usage-jour", localDay());
  const [query, setQuery] = useState("");
  const period = periodOf(scale, day);
  const summary = useLoad<Summary>(`/audit/synthese?dateDebut=${period.debut}&dateFin=${period.fin}`, signal);
  const accounts = useLoad<Account[]>("/utilisateurs", signal);
  const used = summary.data?.parUtilisateur.filter((item) => item.utilisateurId !== "anonyme") ?? [];
  const absent = (accounts.data ?? []).filter((account) => !used.some((item) => item.utilisateurId === account.id))
    .map((account): Usage => ({ utilisateurId: account.id, nom: nameOf(account), poste: account.poste?.nom ?? null, role: account.role, actions: 0, echecs: 0, tempsMs: 0, enLigne: false, derniereActivite: null }));
  const { rows, near } = searchIn(summary.data && accounts.data ? [...used, ...absent] : null, query, (item) => [item.nom, item.poste]);
  return (
    <>
      <PeriodPicker scale={scale} day={day} scales={["jour", "semaine", "mois"]} onChange={(nextScale, nextDay) => { setScale(nextScale); setDay(nextDay); }} />
      {used.length + absent.length > 8 && <div className="list-tools"><SearchBox value={query} onChange={setQuery} placeholder="Chercher un collègue" near={near} /></div>}
      {(summary.error || accounts.error) && <p className="notice warn">{summary.error || accounts.error}</p>}
      <ListRows onOpen={(item) => navigateTo(pathForAuditUser(item.utilisateurId))} empty={<p>{query ? "Aucun collègue à ce nom." : "Personne."}</p>}
        items={rows?.map((item): ListItem<Usage> => ({
          key: item.utilisateurId,
          name: item.nom,
          detail: item.derniereActivite ? `${item.enLigne ? "Travaille en ce moment" : `Dernière fois ${lower(lastSeen(item.derniereActivite))}`}` : "Ne s'en est pas servi",
          side: item.derniereActivite ? things(item.actions) : null,
          marks: item.enLigne ? [{ text: "En ligne", tone: "ok" }] : [],
          amount: item.tempsMs ? duration(item.tempsMs) : "",
          row: item,
        })) ?? (summary.error ? [] : null)} />
    </>
  );
}

function PersonPage({ id, user, signal }: { id: string; user: User | null; signal: number }) {
  const [scale, setScale] = useKept<Scale>("audit:usage-duree", "mois");
  const [day, setDay] = useKept("audit:usage-jour", localDay());
  const period = periodOf(scale, day);
  const range = `dateDebut=${period.debut}&dateFin=${period.fin}`;
  const profile = useLoad<Profile>(`/audit/utilisateurs/${encodeURIComponent(id)}?${range}`, signal);
  const feed = useFeed(`${range}&types=action,echec&sansConnexions=1&utilisateurId=${encodeURIComponent(id)}`, signal);
  const data = profile.data;
  const screens = (data?.tempsParPage ?? []).filter((item) => item.tempsMs >= 60_000).slice(0, 10);
  const longest = Math.max(1, ...screens.map((item) => item.tempsMs));
  // Un même appareil change souvent d'adresse : on garde son dernier passage.
  const devices = new Map<string, { last: string | null; address: string | null }>();
  for (const item of data?.appareils ?? []) {
    const name = deviceName(item.navigateur);
    const known = devices.get(name);
    if (!known || (item.derniereUtilisation ?? "") > (known.last ?? "")) devices.set(name, { last: item.derniereUtilisation, address: item.ip ?? known?.address ?? null });
  }
  return (
    <div className="content-scroll sheet">
      <BackButton to="/audit?vue=personnes" label="Qui se sert du logiciel" />
      <header className="sheet-head">
        <div className="sheet-who">
          <h1>{data?.utilisateur?.nom ?? (profile.error ? "Ce compte n'existe plus" : "…")}</h1>
          <p>{data?.utilisateur?.poste ?? (data?.utilisateur?.role === "admin" ? "Administrateur" : "")}</p>
        </div>
      </header>
      <PeriodPicker scale={scale} day={day} scales={["jour", "semaine", "mois"]} onChange={(nextScale, nextDay) => { setScale(nextScale); setDay(nextDay); }} />
      {profile.error && <p className="notice warn">{profile.error}</p>}
      {!data && !profile.error && <LoadingBlock lines={6} />}
      {data && (
        <section className="sheet-part">
          <Facts items={[["Temps passé", duration(data.totaux.tempsMs)], ["Choses faites", String(data.totaux.actions)], ["Refusées par le système", String(data.totaux.echecs)]]} />
          <details className="sheet-more">
            <summary>Où passe son temps, et sur quel appareil</summary>
            {screens.length > 0 && <ul className="bar-lines">{screens.map((item) => <li key={item.titre}><span>{screenLabel(item.titre as ViewName)}</span><i aria-hidden="true"><i style={{ width: `${(item.tempsMs / longest) * 100}%` }} /></i><b>{duration(item.tempsMs)}</b></li>)}</ul>}
            <ul className="unit-lines money">{[...devices].map(([name, { last, address }]) => <li key={name}><span><strong>{name}</strong>{address && <small>Adresse internet {address}</small>}</span><b>{last ? lastSeen(last) : ""}</b></li>)}</ul>
          </details>
        </section>
      )}
      <section className="sheet-part">
        <h2>Ce qui a été fait</h2>
        <DayByDay user={user} feed={feed} empty="Rien n'a été fait sur cette période." alone />
      </section>
    </div>
  );
}
