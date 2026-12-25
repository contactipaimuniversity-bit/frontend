"use client";

import { ReactNode, useState } from "react";
import { CalendarDays, Printer } from "lucide-react";
import { Activity, ActivityList, timeOf } from "@/components/activity-list";
import { toast } from "@/components/feedback";
import { WhoOwesPanel } from "@/components/payments-page";
import { PeriodPicker } from "@/components/period-picker";
import { ListItem, ListRows } from "@/components/student-rows";
import { Filters, LoadingBlock, Modal, PageActions, PrintButton, SearchBox, messageOf, personName, useKept, useLoad, useSection } from "@/components/ui-kit";
import { DASHBOARD_FIGURE_AREAS, canAccessView, canOpenSheet, hasAccess } from "@/lib/access";
import { tablePdf } from "@/lib/pdf-docs";
import { Scale, currentName, dayText, localDay, periodOf, stepPeriod } from "@/lib/periods";
import { navigateTo, pathForPerson, pathForView } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { User, formatDate, formatMoney } from "@/lib/types";
import { de, phoneText } from "@/lib/words";

// Les rapports : ce qui s'est passé dans la journée, et les chiffres de l'école
// sur un mois ou une année.

type Who = { id: string; nom: string; prenom: string };
type Named = { id: string; date: string; personne: Who; filiere: string | null };
type Figures = { nombrePaiements: number; montantEncaisse: string; montantRendu: string; annulesDAvant?: number; montantAnnuleDAvant?: string; nouvellesDemandes: number; nouvellesInscriptions: number; nouveauxProspects: number };
type PeriodReport = {
  synthese: Figures;
  parSorte: Array<{ sorte: string; montant: number; nombre: number }>;
  parMois: Array<{ mois: string; montant: number }>;
  demandes: Named[];
  inscriptions: Named[];
  prospects: Named[];
};

const printing = (task: Promise<unknown>) => void task.catch((failure) => toast(messageOf(failure, "Le document n'a pas pu être préparé."), "error"));
const many = (count: number, one: string, several: string) => `${count} ${count > 1 ? several : one}`;

export function ReportsPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const [section] = useSection(["activite", "pieces", "recouvrement"] as const);
  return (
    <div className="content-scroll" key={section}>
      {section === "pieces" ? <MissingPieces user={user} signal={refreshSignal} />
        : section === "recouvrement" ? <WhoOwesPanel user={user} refreshSignal={refreshSignal} onChanged={onChanged} />
        : <FiguresPanel user={user} signal={refreshSignal} />}
    </div>
  );
}

// ---------- La journée ----------

type DayReport = { date: string; total: number; parCategorie: Record<string, number>; chiffres: Figures; activites: Activity[] };

export function DayPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const [day, setDay] = useKept("journee:jour", localDay());
  const [subject, setSubject] = useState("");
  const [query, setQuery] = useState("");
  const report = useLoad<DayReport>(`/rapports/activite-journee?date=${day}`, refreshSignal);
  const data = report.data;
  const label = dayText(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const subjects = Object.entries(data?.parCategorie ?? {});
  // Le sujet choisi la veille peut ne pas exister ce jour-là.
  const chosen = subjects.some(([name]) => name === subject) ? subject : "";
  const { rows, near } = searchIn(data?.activites.filter((item) => !chosen || item.categorie === chosen), query, (item) => [item.nom, item.action, item.detail, item.utilisateur], true);
  const figures = data?.chiffres;
  const facts = figures ? [
    Number(figures.montantEncaisse) ? <><strong>{formatMoney(figures.montantEncaisse)}</strong> encaissés</> : null,
    figures.nouvellesInscriptions ? many(figures.nouvellesInscriptions, "étudiant inscrit", "étudiants inscrits") : null,
    figures.nouvellesDemandes ? many(figures.nouvellesDemandes, "demande de bourse", "demandes de bourse") : null,
  ].filter(Boolean) : [];
  const print = () => rows && printing(tablePdf({
    title: "RÉSUMÉ DE LA JOURNÉE",
    subtitle: [label, chosen, many(rows.length, "action", "actions")].filter(Boolean).join(" · "),
    fileName: `journee-${day}.pdf`,
    columns: [{ label: "Heure", width: 18 }, { label: "Ce qui a été fait", width: 82 }, { label: "Pour", width: 87 }, { label: "Montant", width: 32, align: "right" }, { label: "Par", width: 48 }],
    rows: rows.map((item) => [timeOf(item.date), `${item.action}${item.fois > 1 ? ` (${item.fois} fois)` : ""}`, [item.nom, item.detail].filter(Boolean).join(" · "), item.montant ? formatMoney(item.montant) : "", item.utilisateur ?? "Le système"]),
  }));
  return (
    <div className="content-scroll">
      <PageActions><button type="button" className="secondary-button" disabled={!rows?.length} onClick={print}><Printer size={18} aria-hidden="true" /> Imprimer</button></PageActions>
      <div className="list-tools">
        <PeriodPicker scale="jour" day={day} scales={["jour"]} onChange={(_, value) => setDay(value)} />
        <SearchBox value={query} onChange={setQuery} placeholder="Un nom, une action ou un collègue" near={near} />
      </div>
      {report.error && !data && <p className="notice warn">{report.error}</p>}
      {facts.length > 0 && <p className="big-money">{facts.map((fact, index) => <span key={index}>{index > 0 && " · "}{fact}</span>)}</p>}
      {subjects.length > 1 && <div className="list-tools"><Filters label="Quoi ?" value={chosen} onChange={setSubject} choices={[{ value: "", label: "Tout", count: data?.total }, ...subjects.map(([name, count]) => ({ value: name, label: name, count }))]} /></div>}
      <ActivityList key={`${day}|${chosen}|${query}`} user={user} items={rows ?? (report.error ? [] : null)} empty={<p>{query ? `Rien ne correspond à « ${query} ».` : day === localDay() ? "Rien n'a encore été fait aujourd'hui." : "Rien n'a été fait ce jour-là."}</p>} />
    </div>
  );
}

// ---------- Les chiffres ----------

type Names = { title: string; people: Named[] };

function FiguresPanel({ user, signal }: { user: User | null; signal: number }) {
  const detailed = hasAccess(user, "reports");
  const [choice, setChoice] = useKept<{ scale: Scale; day: string }>("chiffres:periode", { scale: "mois", day: localDay() });
  const [range, setRange] = useKept<[string, string] | null>("chiffres:dates", null);
  const [names, setNames] = useState<Names | null>(null);
  const period = periodOf(choice.scale, choice.day);
  const [debut, fin] = range ?? [period.debut, period.fin];
  const valid = Boolean(debut && fin && debut <= fin);
  const report = useLoad<PeriodReport>(detailed && valid ? `/rapports/activite-periode?dateDebut=${debut}&dateFin=${fin}` : null, signal);
  const data = report.data;
  const label = range ? (valid ? `Du ${dayText(debut, { day: "numeric", month: "long" })} au ${dayText(fin)}` : "") : period.label;
  const sentence = range || choice.scale === "semaine" ? label : choice.scale === "jour" ? (choice.day === localDay() ? "Aujourd'hui" : `Le ${label}`) : `En ${choice.scale === "annee" ? choice.day.slice(0, 4) : label}`;
  const figures = data?.synthese;
  // Le mois d'avant se lit déjà dans les douze derniers mois.
  const before = !range && choice.scale === "mois" ? data?.parMois.find((item) => item.mois === stepPeriod("mois", choice.day, -1).slice(0, 7)) : undefined;
  const highest = Math.max(1, ...(data?.parMois ?? []).map((item) => item.montant));
  const lines: Names[] = data ? [
    { title: "Étudiants inscrits", people: data.inscriptions },
    { title: "Demandes de bourse", people: data.demandes },
    { title: "Personnes intéressées", people: data.prospects },
  ] : [];
  const print = () => {
    if (!data || !figures) return;
    const rows: string[][] = [];
    const groupRows: number[] = [];
    const part = (title: string, content: string[][]) => { groupRows.push(rows.length); rows.push([title], ...content); };
    part("ARGENT ENCAISSÉ", [
      ...data.parSorte.map((item) => ["", item.sorte, many(item.nombre, "paiement", "paiements"), formatMoney(item.montant)]),
      ["", "TOTAL ENCAISSÉ", many(figures.nombrePaiements, "paiement", "paiements"), formatMoney(figures.montantEncaisse)],
      ...(Number(figures.montantRendu) ? [["", "Argent rendu à des étudiants", "", formatMoney(figures.montantRendu)]] : []),
    ]);
    for (const { title, people } of lines) part(`${title.toUpperCase()} : ${people.length}`, people.map((item) => [formatDate(item.date), `${item.personne.nom} ${item.personne.prenom}`, item.filiere ?? "", ""]));
    printing(tablePdf({
      title: "RAPPORT D'ACTIVITÉ",
      subtitle: label,
      fileName: `rapport-${debut}-${fin}.pdf`,
      columns: [{ label: "Date", width: 24 }, { label: "Nom", width: 64 }, { label: "Détail", width: 62 }, { label: "Montant", width: 30, align: "right" }],
      rows,
      groupRows,
    }));
  };
  return (
    <>
      {detailed && (
        <>
          <PageActions><PrintButton what="le rapport" disabled={!data} onClick={print} /></PageActions>
          <div className="list-tools">
            {range ? (
              <>
                <label className="date-field">Du <input type="date" max={range[1] || localDay()} value={range[0]} onChange={(event) => setRange([event.target.value, range[1]])} /></label>
                <label className="date-field">au <input type="date" min={range[0]} max={localDay()} value={range[1]} onChange={(event) => setRange([range[0], event.target.value])} /></label>
                <button type="button" className="link-button" onClick={() => setRange(null)}>Revenir aux mois</button>
              </>
            ) : (
              <>
                <PeriodPicker scale={choice.scale} day={choice.day} onChange={(scale, day) => setChoice({ scale, day })} />
                <button type="button" className="link-button" onClick={() => setRange([period.debut, period.fin > localDay() ? localDay() : period.fin])}><CalendarDays size={17} aria-hidden="true" /> Choisir deux dates</button>
              </>
            )}
          </div>
          {report.error && !data && <p className="notice warn">{report.error}</p>}
          {!data && !report.error && valid && <LoadingBlock lines={6} />}
          {data && figures && (
            <>
              <p className="big-money">{sentence}, l&apos;école a encaissé <strong>{formatMoney(figures.montantEncaisse)}</strong></p>
              <p className="quiet-note">{figures.nombrePaiements ? many(figures.nombrePaiements, "paiement", "paiements") : "Aucun paiement"}{before ? ` · le mois d'avant : ${formatMoney(before.montant)}` : ""}</p>
              <ul className="figure-lines">
                {lines.map((line) => (
                  <li key={line.title}><button type="button" disabled={!line.people.length} onClick={() => setNames(line)}><strong>{line.title}</strong><b>{line.people.length}</b></button></li>
                ))}
              </ul>
              {data.parSorte.length > 0 && (
                <details className="sheet-more">
                  <summary>Ce que les étudiants ont payé</summary>
                  <ul className="unit-lines money">{data.parSorte.map((item) => <li key={item.sorte}><span><strong>{item.sorte}</strong><small>{many(item.nombre, "paiement", "paiements")}</small></span><b>{formatMoney(item.montant)}</b></li>)}</ul>
                  {Boolean(figures.annulesDAvant) && <p className="quiet-note">{figures.annulesDAvant! > 1 ? `${figures.annulesDAvant} paiements d'avant ont été annulés` : "Un paiement d'avant a été annulé"} : {formatMoney(figures.montantAnnuleDAvant ?? 0)} déjà retirés de ces montants.</p>}
                  {Number(figures.montantRendu) > 0 && <p className="quiet-note">En plus, {formatMoney(figures.montantRendu)} ont été rendus à des étudiants qui avaient payé en trop.</p>}
                </details>
              )}
              {data.parMois.length > 1 && (
                <section className="sheet-part">
                  <h2>Argent encaissé, mois par mois</h2>
                  <ul className="month-bars">
                    {[...data.parMois].reverse().map((item) => (
                      <li key={item.mois}>
                        <button type="button" onClick={() => { setRange(null); setChoice({ scale: "mois", day: `${item.mois}-01` }); }}>
                          <span>{dayText(`${item.mois}-01`, { month: "long", year: "numeric" })}</span>
                          <i aria-hidden="true"><i style={{ width: `${Math.max(1, (item.montant / highest) * 100)}%` }} /></i>
                          <b>{formatMoney(item.montant)}</b>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </>
      )}
      <RightNow user={user} signal={signal} alone={!detailed} />
      {names && <NamesWindow user={user} {...names} period={range ? label : currentWords(choice, label)} onClose={() => setNames(null)} />}
    </>
  );
}

const currentWords = ({ scale, day }: { scale: Scale; day: string }, label: string) => (periodOf(scale, localDay()).debut === periodOf(scale, day).debut ? currentName(scale).toLowerCase() : label);

function NamesWindow({ user, title, people, period, onClose }: { user: User | null; period: string; onClose: () => void } & Names) {
  // Le plus récent en premier ; le même jour, par ordre alphabétique.
  const sorted = [...people].sort((a, b) => localDay(b.date).localeCompare(localDay(a.date)) || personName(a.personne).localeCompare(personName(b.personne), "fr"));
  return (
    <Modal wide title={title} onClose={onClose}>
      <p className="quiet-note">{many(people.length, "nom", "noms")}, {period}.</p>
      <ListRows onOpen={canOpenSheet(user) ? (item) => navigateTo(pathForPerson(item.personne.id)) : undefined} empty={<p>Personne.</p>}
        items={sorted.map((item): ListItem<Named> => ({ key: item.id, name: personName(item.personne), detail: item.filiere, side: formatDate(item.date), row: item }))} />
      <div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>Fermer</button></div>
    </Modal>
  );
}

type Situation = { annee?: string | null; etudiants?: number; parBourse?: Array<{ nom: string; nombre: number }>; prospectsActifs?: number; demandesEnCours?: number; totalEncaisse?: string; totalResteARecouvrer?: string };

/** L'école aujourd'hui, quelle que soit la période regardée ; chaque ligne mène à sa liste. */
function RightNow({ user, signal, alone }: { user: User | null; signal: number; alone: boolean }) {
  const allowed = DASHBOARD_FIGURE_AREAS.some((area) => hasAccess(user, area));
  const situation = useLoad<Situation>(allowed ? "/rapports/synthese" : null, signal);
  const data = situation.data;
  if (!allowed) return null;
  if (!data) return alone ? situation.error ? <p className="notice warn">{situation.error}</p> : <LoadingBlock lines={4} /> : null;
  const line = (name: string, value: ReactNode, view: Parameters<typeof canAccessView>[1], search = "") => {
    const content = <><strong>{name}</strong><b>{value}</b></>;
    return <li key={name}>{canAccessView(user, view) ? <button type="button" onClick={() => navigateTo(`${pathForView(view)}${search}`)}>{content}</button> : <div>{content}</div>}</li>;
  };
  return (
    <section className="sheet-part">
      <h2>L&apos;école en ce moment</h2>
      <ul className="figure-lines">
        {data.etudiants !== undefined && line(data.annee ? `Étudiants ${de(data.annee)}` : "Étudiants", data.etudiants, "Étudiants")}
        {alone && data.totalEncaisse !== undefined && line("Argent encaissé depuis le début", formatMoney(data.totalEncaisse), "Paiements", "?vue=journal")}
        {data.totalResteARecouvrer !== undefined && line("Reste à payer par les étudiants", formatMoney(data.totalResteARecouvrer), "Paiements", "?vue=mensualites")}
        {data.demandesEnCours !== undefined && line("Demandes de bourse sans réponse", data.demandesEnCours, "Demandes de bourse")}
        {data.prospectsActifs !== undefined && line("Personnes intéressées à suivre", data.prospectsActifs, "Prospects")}
      </ul>
      {Boolean(data.parBourse?.length) && (
        <details className="sheet-more">
          <summary>Les étudiants par bourse</summary>
          <ul className="unit-lines money">{data.parBourse!.map((item) => <li key={item.nom}><span><strong>{item.nom}</strong></span><b>{item.nombre}</b></li>)}</ul>
        </details>
      )}
    </section>
  );
}

// ---------- Pièces manquantes ----------

type Incomplete = { dossierType: "demande-bourse" | "inscription"; dossierId: string; personne: (Who & { telephone?: string | null }) | null; elementsManquants: Array<{ id: string; elementRequis: { nom: string } }> };

/** Pour ceux qui lisent les rapports sans avoir la liste des étudiants, où les pièces se voient déjà. */
function MissingPieces({ user, signal }: { user: User | null; signal: number }) {
  const report = useLoad<{ total: number; dossiers: Incomplete[] }>("/rapports/dossiers-incomplets", signal);
  const [query, setQuery] = useState("");
  const pieces = (item: Incomplete) => item.elementsManquants.map((element) => element.elementRequis.nom).join(", ");
  const name = (item: Incomplete) => (item.personne ? `${item.personne.nom} ${item.personne.prenom}` : "Sans nom");
  const sorted = report.data && [...report.data.dossiers].sort((a, b) => name(a).localeCompare(name(b), "fr"));
  const { rows, near } = searchIn(sorted, query, (item) => [name(item), item.personne?.telephone, pieces(item)], true);
  const print = () => rows && printing(tablePdf({
    title: "PIÈCES À APPORTER",
    subtitle: many(rows.length, "personne", "personnes"),
    fileName: `pieces-a-apporter-${localDay()}.pdf`,
    columns: [{ label: "N°", width: 12 }, { label: "Nom et prénom", width: 75 }, { label: "Téléphone", width: 34 }, { label: "Pièces à apporter", width: 146 }],
    rows: rows.map((item, index) => [String(index + 1), name(item), phoneText(item.personne?.telephone), pieces(item)]),
  }));
  return (
    <>
      <PageActions><PrintButton what="cette liste" disabled={!rows?.length} onClick={print} /></PageActions>
      <div className="list-tools"><SearchBox value={query} onChange={setQuery} placeholder="Nom, téléphone ou pièce" near={near} /></div>
      {report.error && !report.data && <p className="notice warn">{report.error}</p>}
      <ListRows key={query} onOpen={canOpenSheet(user) ? (item) => item.personne && navigateTo(pathForPerson(item.personne.id)) : undefined}
        empty={<p>{query ? `Rien ne correspond à « ${query} ».` : "Il ne manque aucune pièce."}</p>}
        items={rows ? rows.map((item): ListItem<Incomplete> => ({ key: `${item.dossierType}${item.dossierId}`, name: name(item), detail: pieces(item), side: item.dossierType === "inscription" ? "Étudiant" : "Demande de bourse", row: item })) : report.error ? [] : null} />
    </>
  );
}
