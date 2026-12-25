"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { matchLevel, softFilter } from "@/lib/search-match";
import { canAccessView, canOpenPersonFile, hasAccess } from "@/lib/access";
import { expenseMark } from "@/lib/expenses";
import { closedHow, searchHow } from "@/lib/how-to";
import { useBackCloses } from "@/lib/phone-back";
import { LOCATION_EVENT, navigateTo, pathForEmployee, pathForPerson, pathForStudent, pathForView } from "@/lib/routes";
import { openTask } from "@/lib/tasks";
import { personName } from "@/components/ui-kit";
import { ExpenseSummary, Person, ProspectPage, Supplier, User, formatDate, formatMoney, fullName, statusLabels } from "@/lib/types";
import { phoneText } from "@/lib/words";

type Result = { key: string; group: string; title: string; detail: string; badge: string; path: string; words?: string };
type StudentHit = { id: string; nom: string; prenom: string; matricule: string | null; classe: { nom: string; annee: string } | null };
type ReceiptHit = { id: string; numeroRecu: string | null; montant: string | number; datePaiement: string; typePaiement: string; personne?: Person };
type EmployeeHit = { id: string; matricule: string; nom: string; prenom: string; fonction: string; statut: string };
type FutureStudentHit = { id: string; nom: string; prenom: string; ecole: string; classe: string; serie: string; tuteurTelephone: string; contacte: boolean };

const PER_GROUP = 4;
const WAY_COUNT = 5;

// Ce que l'on peut faire et où : trouvé sur place, sans attendre le serveur,
// avec un mot, un mot mal écrit ou une phrase entière. Ce qui se fait dans une
// fiche s'ouvre dans l'assistant, qui explique quoi toucher.
const WAYS = ["Ce que vous pouvez faire", "Comment faire ?", "Écrans et réglages"];
const findWays = (query: string, user: User | null): Result[] => searchHow(user, query, WAY_COUNT).map((item) => {
  const read = !item.icon && item.kind !== "ecran";
  return {
    key: `${item.icon ? "tache" : item.kind}:${item.key}`, group: WAYS[item.icon ? 0 : read ? 1 : 2], title: item.title, words: item.words,
    detail: item.hint ?? "", badge: read ? "Lire" : "Ouvrir", path: read ? `${pathForView("Assistant")}?faire=${item.key}` : item.path!,
  };
}).sort((one, other) => WAYS.indexOf(one.group) - WAYS.indexOf(other.group));

/** À quel point une réponse ressemble à ce qui est tapé : 3 c'est son nom, 2 il en est question, 1 presque, 0 de loin. */
const closeness = (query: string, result: Result) => {
  if (matchLevel(query, result.title) > 2) return 3;
  const level = matchLevel(query, result.title, result.words, result.detail);
  return level > 2 ? 2 : level === 2 ? 1 : 0;
};

/** Ce qui ressemble le plus vient en premier ; ce qui n'y ressemble que de loin disparaît dès qu'il y a mieux. */
function arrange(query: string, results: Result[], ways: Result[]) {
  const groups = new Map<string, { results: Result[]; close: number }>();
  for (const result of [...results, ...ways]) {
    const group = groups.get(result.group) ?? { results: [], close: 0 };
    group.results.push(result);
    group.close = Math.max(group.close, closeness(query, result));
    groups.set(result.group, group);
  }
  const top = Math.max(0, ...[...groups.values()].map((group) => group.close));
  const kept = [...groups.values()].filter((group) => group.close > 0 || top === 0).sort((a, b) => b.close - a.close);
  const rows = kept.flatMap((group) => group.results);
  // Une phrase qui mène à un écran n'a pas à être écrite « exactement » : la remarque ne vaut que pour les noms.
  return { rows, near: top < 2 && rows.some((result) => !ways.includes(result)) };
}

const take = <T,>(items: T[] | null | undefined) => (items ?? []).slice(0, PER_GROUP);
const EXPENSE_AREAS = ["expenses", "expense-approval", "expense-final-approval", "expense-payment"] as const;

// Une seule case pour tout retrouver : personnes, reçus, états de besoin, employés...
// Chaque rubrique n'est interrogée que si l'utilisateur y a accès.
async function search(query: string, user: User | null): Promise<{ results: Result[]; failed: boolean }> {
  const q = encodeURIComponent(query);
  // Une rubrique qui ne répond pas est signalée : son silence ne veut pas dire « rien trouvé ».
  let failed = false;
  const echec = () => { failed = true; return null; };
  const options = { skipCache: true } as const;
  const can = (area: Parameters<typeof hasAccess>[1]) => hasAccess(user, area);
  const seesPeople = canOpenPersonFile(user);
  const seesExpenses = EXPENSE_AREAS.some(can);
  const expenseView = (["États de besoin", "Validation des dépenses", "Exécution des dépenses"] as const).find((view) => canAccessView(user, view));
  const [people, students, prospects, future, receipts, expenses, employees, suppliers] = await Promise.all([
    seesPeople ? apiFetch<{ data: Person[] }>(`/personnes?page=1&limit=${PER_GROUP}&q=${q}`, options).catch(echec) : null,
    !seesPeople && (can("academics") || can("deliberations")) ? apiFetch<StudentHit[]>(`/deliberations/etudiants?q=${q}`, options).catch(echec) : null,
    can("prospects") ? apiFetch<ProspectPage>(`/prospects?page=1&limit=${PER_GROUP}&q=${q}`, options).catch(echec) : null,
    can("prospects") ? apiFetch<{ data: FutureStudentHit[] }>(`/futurs-etudiants?page=1&limit=${PER_GROUP}&q=${q}`, options).catch(echec) : null,
    can("payments") ? apiFetch<ReceiptHit[]>(`/paiements?q=${q}&limit=${PER_GROUP}`, options).catch(echec) : null,
    seesExpenses ? apiFetch<{ data: ExpenseSummary[] }>(`/depenses?page=1&limit=${PER_GROUP}&q=${q}`, options).catch(echec) : null,
    can("hr") || can("payroll") ? apiFetch<{ data: EmployeeHit[] }>(`/rh/employes?limit=${PER_GROUP}&q=${q}`, options).catch(echec) : null,
    can("finance-settings") ? apiFetch<Supplier[]>("/finances/fournisseurs", options).catch(echec) : null,
  ]);
  const results: Result[] = [
    // Une personne mène à sa fiche unique : dossiers, paiements, scolarité.
    ...take(people?.data).map((item) => ({
      key: `personne:${item.id}`,
      group: "Personnes",
      title: personName(item),
      detail: [item.matricule, phoneText(item.telephone), item.quartier].filter(Boolean).join(" · "),
      badge: "Ouvrir",
      path: pathForPerson(item.id),
    })),
    ...take(students).map((item) => ({
      key: `etudiant:${item.id}`,
      group: "Étudiants",
      title: `${item.nom} ${item.prenom}`,
      detail: [item.matricule, item.classe && `${item.classe.nom} · ${item.classe.annee}`].filter(Boolean).join(" · "),
      badge: "Ouvrir",
      path: pathForStudent(item.id),
    })),
    // Le serveur a déjà trié les reçus ; l'argent passé d'un frais à l'autre n'en a pas.
    ...take(receipts?.filter((item) => item.numeroRecu)).map((item) => ({
      key: `recu:${item.id}`,
      group: "Reçus et paiements",
      title: item.numeroRecu!,
      detail: [fullName(item.personne), formatMoney(item.montant), formatDate(item.datePaiement)].join(" · "),
      badge: statusLabels[item.typePaiement] ?? item.typePaiement,
      path: `${pathForView("Paiements")}?vue=journal&q=${encodeURIComponent(item.numeroRecu!)}`,
    })),
    ...take(expenses?.data).map((item) => ({
      key: `depense:${item.id}`,
      group: "Dépenses",
      title: `${item.numero} · ${item.objet}`,
      detail: [item.fournisseur?.nom, formatMoney(item.montant), item.initiateurNom].filter(Boolean).join(" · "),
      badge: expenseMark(item).text,
      path: `${pathForView(expenseView ?? "États de besoin")}?depense=${encodeURIComponent(item.id)}`,
    })),
    ...take(softFilter(suppliers ?? [], query, (item) => [item.nom, item.telephone], true)).map((item) => ({
      key: `fournisseur:${item.id}`,
      group: "Fournisseurs",
      title: item.nom,
      detail: [phoneText(item.telephone), item.email].filter(Boolean).join(" · "),
      badge: item.actif ? "Actif" : "Inactif",
      path: `${pathForView("Paramètres finances")}?vue=fournisseurs`,
    })),
    ...take(employees?.data).map((item) => ({
      key: `employe:${item.id}`,
      group: "Personnel",
      title: `${item.nom} ${item.prenom}`,
      detail: [item.matricule, item.fonction].filter(Boolean).join(" · "),
      badge: item.statut === "SORTI" ? "A quitté l'école" : "",
      path: pathForEmployee(item.id),
    })),
    ...take(prospects?.data).map((item) => ({
      key: `prospect:${item.id}`,
      group: "Personnes intéressées",
      title: personName(item.personne),
      detail: [item.filiereSouhaitee, phoneText(item.personne?.telephone)].filter(Boolean).join(" · "),
      badge: statusLabels[item.statutRelance] ?? item.statutRelance,
      path: seesPeople && item.personne?.id ? pathForPerson(item.personne.id) : pathForView("Prospects"),
    })),
    ...take(future?.data).map((item) => ({
      key: `futur:${item.id}`,
      group: "Lycéens du site",
      title: `${item.nom} ${item.prenom}`,
      detail: [item.ecole, `${item.classe} · série ${item.serie}`, phoneText(item.tuteurTelephone)].filter(Boolean).join(" · "),
      badge: item.contacte ? "Contacté" : "À contacter",
      path: `${pathForView("Futurs étudiants")}?q=${encodeURIComponent(item.nom)}`,
    })),
  ];
  return { results, failed };
}

export function GlobalSearch({ user }: { user: User | null }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadedQuery, setLoadedQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const term = query.trim();
  const loading = term.length >= 2 && loadedQuery !== term;

  useEffect(() => {
    if (term.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void search(term, user).then((found) => {
        if (!active) return;
        setResults(found.results);
        setFailed(found.failed);
        setLoadedQuery(term);
        setActiveIndex(0);
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [term, user]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
      }
    };
    const onPointer = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    // Un changement d'écran (lien, retour arrière) referme la liste.
    const onLocation = () => setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("popstate", onLocation);
    window.addEventListener(LOCATION_EVENT, onLocation);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("popstate", onLocation);
      window.removeEventListener(LOCATION_EVENT, onLocation);
    };
  }, []);

  // À ressemblance égale, les personnes d'abord : c'est ce que l'on cherche le plus.
  const { rows: visible, near } = term.length >= 2 ? arrange(term, loading ? [] : results ?? [], findWays(term, user)) : { rows: [], near: false };
  const closed = term.length >= 2 && !loading && !visible.length ? closedHow(user, term) : null;
  useBackCloses(() => { setOpen(false); input.current?.blur(); }, open && term.length > 0);
  const choose = (result: Result) => {
    setOpen(false);
    setQuery("");
    input.current?.blur();
    if (result.key.startsWith("tache:")) openTask(result);
    else navigateTo(result.path);
  };

  return (
    <div className="global-search" ref={container}>
      <div className="global-search-field">
        <Search aria-hidden="true" focusable="false" />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded={open && term.length >= 2}
          aria-controls="global-search-results"
          aria-label="Chercher une personne, un reçu ou une action"
          placeholder="Chercher un nom, un reçu, ou ce que vous voulez faire"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") { setOpen(false); event.currentTarget.blur(); }
            if (event.key === "ArrowDown") { event.preventDefault(); setActiveIndex((index) => Math.min(index + 1, visible.length - 1)); }
            if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex((index) => Math.max(index - 1, 0)); }
            if (event.key === "Enter" && visible[activeIndex]) { event.preventDefault(); choose(visible[activeIndex]); }
          }}
        />
        {query && <button type="button" className="global-search-clear" aria-label="Effacer" onClick={() => { setQuery(""); input.current?.focus(); }}><X size={17} aria-hidden="true" /></button>}
      </div>
      {open && term.length >= 2 && (
        <div className="global-search-panel" id="global-search-results" role="listbox">
          {loading && !visible.length && <p className="global-search-empty">Recherche…</p>}
          {!loading && !visible.length && !failed && <p className="global-search-empty">{closed ? <>« {closed.title} » n&apos;est pas ouvert à votre poste. Demandez à un administrateur.</> : <>Rien ne ressemble à « {term} ». Essayez seulement le début du nom, ou un autre mot.</>}</p>}
          {!loading && near && visible.length > 0 && <p className="global-search-empty">Rien ne s&apos;écrit exactement comme ça. Voici ce qui y ressemble.</p>}
          {!loading && failed && <p className="global-search-empty">La recherche n&apos;est pas complète : la connexion a été coupée. Réessayez dans un instant.</p>}
          {visible.map((result, index) => (
            <div key={result.key}>
              {(index === 0 || visible[index - 1].group !== result.group) && <p className="global-search-group">{result.group}</p>}
              <button type="button" role="option" aria-selected={index === activeIndex} className={`global-search-result ${index === activeIndex ? "active" : ""}`} onMouseEnter={() => setActiveIndex(index)} onClick={() => choose(result)}>
                <span><strong>{result.title}</strong>{result.detail && <small>{result.detail}</small>}</span>
                <span>{result.badge}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
