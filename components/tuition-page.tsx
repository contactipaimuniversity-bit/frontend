"use client";

import { FormEvent, ReactNode, useState } from "react";
import { Plus, X } from "lucide-react";
import { NoYear } from "@/components/academic-structure-page";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, FormActions, LoadingBlock, Modal, PageActions, PillChoice, SearchBox, send, useAction, useAutoOpen, useLoad, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { searchIn } from "@/lib/search-match";
import { TuitionAnnex, TuitionScholarship, TuitionSettings, User, formatDate, formatMoney } from "@/lib/types";
import { de } from "@/lib/words";

// Ce que paient les étudiants : les mois et leur prix, les bourses, les autres
// frais. On touche une ligne pour la corriger ; le système refait lui-même les
// comptes de ceux qui n'ont pas encore payé.

type Section = "tarifs" | "bourses" | "annexes" | "confirmer";
type Program = TuitionSettings["filieres"][number];
type MonthRow = { libelle: string; dateLimite: string };
type SectionProps = { data: TuitionSettings; canEdit: boolean; onSaved: () => void };

const PARAMETERS = "/frais-scolarite/parametres";
const dayOf = (value?: string | null) => (value ? value.slice(0, 10) : "");
const amount = (value?: string | number | null) => (value === null || value === undefined ? "" : String(Number(value)));
const count = (value: number, one: string, many: string) => `${value} ${value > 1 ? many : one}`;
const AddButton = ({ onClick, children }: { onClick: () => void; children: string }) => <button type="button" className="primary-button compact" onClick={onClick}><Plus size={18} aria-hidden="true" /> {children}</button>;

export function TuitionPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const canEdit = hasAccess(user, "tuition-settings", "edit");
  const [section] = useSection<Section>(["tarifs", "bourses", "annexes", "confirmer"]);
  return (
    <div className="content-scroll">
      {section === "confirmer" ? <ToConfirm canEdit={canEdit} signal={refreshSignal} /> : <Settings user={user} section={section} canEdit={canEdit} signal={refreshSignal} />}
    </div>
  );
}

function Settings({ user, section, canEdit, signal }: { user: User | null; section: Exclude<Section, "confirmer">; canEdit: boolean; signal: number }) {
  const [year, setYear] = useState("");
  const settings = useLoad<TuitionSettings>(`${PARAMETERS}${year ? `?annee=${encodeURIComponent(year)}` : ""}`, signal);
  const data = settings.data;
  if (!data) return settings.error ? <p className="notice warn">{settings.error}</p> : <LoadingBlock lines={8} />;
  if (!data.annees.length && section !== "bourses") return <NoYear user={user} onOpened={settings.reload} />;
  const props = { data, canEdit, onSaved: settings.reload };
  // Les mois et les autres frais changent d'une année à l'autre ; les prix et les bourses, non.
  const choice = data.annees.length > 1 && <label className="year-choice">Année <select value={data.annee} onChange={(event) => setYear(event.target.value)}>{data.annees.map((item) => <option key={item.libelle} value={item.libelle}>{item.libelle}</option>)}</select></label>;
  if (section === "bourses") return <Scholarships {...props} />;
  if (section === "annexes") return <>{choice && <div className="list-tools">{choice}</div>}<OtherFees key={data.annee} {...props} /></>;
  return <><Months key={data.annee} {...props} choice={choice} /><Prices {...props} /></>;
}

// ---------- Les mois à payer ----------

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const isoDay = (year: number, month: number, day: number) => {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, last))).toISOString().slice(0, 10);
};

/** Un mois se paie le mois suivant : novembre avant le 5 décembre. */
function monthsFrom(start: string, total: number, day: number): MonthRow[] {
  const [year, month] = start.split("-").map(Number);
  return Array.from({ length: total }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 + index, 1));
    const name = MONTHS[date.getUTCMonth()];
    return { libelle: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${date.getUTCFullYear()}`, dateLimite: isoDay(date.getUTCFullYear(), date.getUTCMonth() + 1, day) };
  });
}

/** « Novembre 2026 » : 2026-11. */
const monthOf = (row: MonthRow) => {
  const position = MONTHS.findIndex((name) => row.libelle.toLowerCase().startsWith(name));
  const year = row.libelle.match(/\d{4}/)?.[0];
  return position < 0 || !year ? null : `${year}-${String(position + 1).padStart(2, "0")}`;
};
const tooEarly = (rows: MonthRow[]) => rows.some((row) => row.dateLimite && monthOf(row) === row.dateLimite.slice(0, 7));

function Months({ data, canEdit, onSaved, choice }: SectionProps & { choice: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rows = data.mois.map((item) => ({ libelle: item.libelle, dateLimite: dayOf(item.dateLimite) }));
  const days = new Set(rows.map((row) => Number(row.dateLimite.slice(8))));
  const next = rows.every((row) => monthOf(row) !== null && row.dateLimite.slice(0, 7) > (monthOf(row) as string));
  return (
    <section className="list-group">
      <h2>Mois à payer {choice}</h2>
      {rows.length ? (
        <div className="big-action">
          <div>
            <h2>{rows.length > 1 ? `${rows.length} mois, ${de(rows[0].libelle.toLowerCase())} à ${rows[rows.length - 1].libelle.toLowerCase()}` : rows[0].libelle}</h2>
            <p>{days.size === 1 && next ? `Chaque mois se paie avant le ${[...days][0]} du mois suivant.` : `Premier mois à payer avant le ${formatDate(rows[0].dateLimite)}, dernier avant le ${formatDate(rows[rows.length - 1].dateLimite)}.`}</p>
          </div>
          {canEdit && <button type="button" className="secondary-button" onClick={() => setOpen(true)}>Changer les mois</button>}
        </div>
      ) : (
        <div className="notice warn"><span>Les mois à payer de {data.annee} ne sont pas écrits : personne n&apos;apparaîtra en retard.</span>{canEdit && <button type="button" className="primary-button compact" onClick={() => setOpen(true)}>Écrire les mois</button>}</div>
      )}
      {open && <MonthsModal data={data} known={rows} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onSaved(); }} />}
    </section>
  );
}

function MonthsModal({ data, known, onClose, onSaved }: { data: TuitionSettings; known: MonthRow[]; onClose: () => void; onSaved: () => void }) {
  const opening = dayOf(data.annees.find((item) => item.libelle === data.annee)?.dateDebut).slice(0, 7);
  const [plan, setPlan] = useState(() => ({ start: (known[0] && monthOf(known[0])) || opening, total: String(known.length || 9), day: String(known[0] ? Number(known[0].dateLimite.slice(8)) : 5) }));
  const [rows, setRows] = useState<MonthRow[]>(() => (known.length ? known : monthsFrom(opening, 9, 5)));
  const [byHand, setByHand] = useState(false);
  const action = useAction();
  const change = (patch: Partial<typeof plan>) => {
    const next = { ...plan, ...patch };
    setPlan(next);
    if (next.start && Number(next.total) > 0 && Number(next.day) > 0) setRows(monthsFrom(next.start, Math.min(24, Number(next.total)), Math.min(31, Number(next.day))));
  };
  const update = (index: number, patch: Partial<MonthRow>) => setRows(rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  const postpone = () => setRows(rows.map((row) => {
    if (!row.dateLimite) return row;
    const [year, month, day] = row.dateLimite.split("-").map(Number);
    return { ...row, dateLimite: isoDay(year, month, day) };
  }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/frais-scolarite/calendrier", "PUT", { anneeScolaire: data.annee, mois: rows }, true);
      toast("Mois enregistrés. Les étudiants qui n'ont pas encore payé suivent ces dates.");
      onSaved();
    });
  };
  return (
    <Modal title={`Mois à payer de ${data.annee}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <div className="form-grid three">
          <label>Premier mois<input type="month" required value={plan.start} onChange={(event) => change({ start: event.target.value })} /></label>
          <label>Combien de mois ?<input type="number" required min="1" max="24" value={plan.total} onChange={(event) => change({ total: event.target.value })} /></label>
          <label>Avant le (jour)<input type="number" required min="1" max="31" value={plan.day} onChange={(event) => change({ day: event.target.value })} /></label>
        </div>
        {tooEarly(rows) && <p className="notice warn"><span>Des mois sont à payer avant même d&apos;être finis : les étudiants seront vite en retard.</span> <button type="button" className="link-button" onClick={postpone}>Laisser un mois de plus</button></p>}
        {byHand ? (
          <div className="month-rows">
            {rows.map((row, index) => (
              <div key={index}>
                <input required aria-label="Nom du mois" value={row.libelle} onChange={(event) => update(index, { libelle: event.target.value })} />
                <input required type="date" aria-label={`À payer avant le, ${row.libelle}`} value={row.dateLimite} onChange={(event) => update(index, { dateLimite: event.target.value })} />
                <button type="button" className="icon-button" aria-label={`Enlever ${row.libelle}`} onClick={() => setRows(rows.filter((_, position) => position !== index))}><X size={18} aria-hidden="true" /></button>
              </div>
            ))}
            <div><button type="button" className="link-button" onClick={() => setRows([...rows, { libelle: "", dateLimite: "" }])}>Ajouter un mois</button></div>
          </div>
        ) : (
          <>
            <ul className="unit-lines money">{rows.map((row) => <li key={row.libelle}><span><strong>{row.libelle}</strong></span><b>avant le {formatDate(row.dateLimite)}</b></li>)}</ul>
            <div><button type="button" className="link-button" onClick={() => setByHand(true)}>Changer un seul mois</button></div>
          </>
        )}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!rows.length} label="Enregistrer les mois" onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Le prix d'un mois ----------

const priceOf = (data: TuitionSettings, level: string, program: string | null) => data.tarifs.find((item) => item.niveau === level && (item.filiereId ?? null) === program)?.montantMensuel ?? null;
const pricesOf = (data: TuitionSettings, program: string | null) => data.niveaux.flatMap((level) => {
  const price = priceOf(data, level.code, program);
  return price === null ? [] : [`${level.code} : ${formatMoney(price)}`];
});

function Prices({ data, canEdit, onSaved }: SectionProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Program | "ordinaire" | null>(null);
  const ordinary = pricesOf(data, null);
  const poles = [...new Map(data.filieres.map((item) => [item.pole?.nom ?? "", item.pole?.ordre ?? Infinity])).entries()].sort((first, second) => first[1] - second[1] || first[0].localeCompare(second[0], "fr"));
  const { rows: shown, near } = searchIn(data.filieres, query, (item) => [item.nom, item.code, item.pole?.nom], true);
  const row = (item: Program): ListItem<Program> => {
    const own = pricesOf(data, item.id);
    return { key: item.id, name: item.nom, detail: own.length ? `${own.join(", ")}${ordinary.length && own.length < data.niveaux.length ? ". Le reste au prix ordinaire" : ""}` : ordinary.length ? "Prix ordinaire" : null, marks: own.length || ordinary.length ? [] : [{ text: "Pas de prix", tone: "wait" }], row: item };
  };
  return (
    <>
      <section className="list-group">
        <h2>Prix d&apos;un mois</h2>
        <ListRows faces={false} onOpen={canEdit ? () => setOpen("ordinaire") : undefined} empty={null}
          items={[{ key: "ordinaire", name: "Prix ordinaire", detail: ordinary.length ? ordinary.join(", ") : "Le même pour toutes les filières qui n'ont pas leur propre prix", marks: ordinary.length || data.tarifs.length ? [] : [{ text: "À écrire", tone: "wait" }], row: "ordinaire" }]} />
      </section>
      {data.filieres.length > 8 && <div className="list-tools"><SearchBox value={query} onChange={setQuery} placeholder="Chercher une filière" near={near} /></div>}
      {!shown.length && <div className="list-empty"><p>{query ? "Aucune filière à ce nom." : "Aucune filière pour l'instant."}</p></div>}
      {poles.map(([pole]) => {
        const programs = shown.filter((item) => (item.pole?.nom ?? "") === pole);
        return programs.length > 0 && (
          <section className="list-group" key={pole}>
            <h2>{pole || (poles.length > 1 ? "Autres filières" : "Filières")} <b>{programs.length}</b></h2>
            <ListRows faces={false} onOpen={canEdit ? setOpen : undefined} empty={null} items={programs.map(row)} />
          </section>
        );
      })}
      {open && <PriceModal data={data} program={open === "ordinaire" ? null : open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); onSaved(); }} />}
    </>
  );
}

/** Écrire le prix qui manque sans quitter l'écran où l'on est ; les mois de l'année d'abord, s'il n'y en a pas. */
export function MissingPrice({ enrollment, onClose, onSaved }: { enrollment: { filiere: string; niveau: string; annee: string }; onClose: () => void; onSaved: () => void }) {
  const settings = useLoad<TuitionSettings>(`${PARAMETERS}?annee=${encodeURIComponent(enrollment.annee)}`);
  const data = settings.data;
  if (!data) return <Modal title="Prix de la scolarité" onClose={onClose}>{settings.error ? <p className="notice warn">{settings.error}</p> : <LoadingBlock lines={5} compact />}</Modal>;
  const program = data.filieres.find((item) => item.nom === enrollment.filiere) ?? null;
  const priced = [program?.id ?? null, null].some((id) => priceOf(data, enrollment.niveau, id) !== null);
  const done = () => { onClose(); onSaved(); };
  if (!data.mois.length) return <MonthsModal data={data} known={[]} onClose={onClose} onSaved={priced ? done : settings.reload} />;
  return <OnePrice data={data} program={program} level={enrollment.niveau} onClose={onClose} onSaved={done} />;
}

/** Tous les prix partent ensemble : on repart des derniers, au cas où un collègue vient d'en changer un. */
async function savePrices(program: string | null, values: Record<string, string>) {
  const latest = await apiFetch<TuitionSettings>(PARAMETERS, { skipCache: true });
  const mine = (item: TuitionSettings["tarifs"][number]) => (item.filiereId ?? null) === program && item.niveau in values;
  await send("/frais-scolarite/tarifs", "PUT", {
    tarifs: [
      ...latest.tarifs.filter((item) => !mine(item)).map(({ niveau, filiereId, montantMensuel }) => ({ niveau, filiereId, montantMensuel })),
      ...Object.entries(values).filter(([, value]) => value !== "").map(([niveau, montantMensuel]) => ({ niveau, filiereId: program, montantMensuel })),
    ],
  }, true);
  toast("Prix enregistré. Les mois pas encore payés suivent ce prix.");
}

/** Le seul prix qui manque, celui du niveau de l'étudiant. */
function OnePrice({ data, program, level, onClose, onSaved }: { data: TuitionSettings; program: Program | null; level: string; onClose: () => void; onSaved: () => void }) {
  // L'école a déjà un prix ordinaire : celui qui manque en est sans doute un aussi.
  const [all, setAll] = useState(!program || pricesOf(data, null).length > 0);
  const [price, setPrice] = useState("");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => { await savePrices(all ? null : program!.id, { [level]: price }); onSaved(); });
  };
  return (
    <Modal title={`Prix d'un mois en ${level}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Prix d&apos;un mois (F)<MoneyInput required autoFocus value={price} onChange={setPrice} /></label>
        {program && <PillChoice label="Ce prix est" value={all ? "toutes" : "une"} onChange={(value) => setAll(value === "toutes")} choices={[{ value: "toutes", label: "Pour toutes les filières" }, { value: "une", label: `Pour ${program.nom} seulement` }]} />}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label="Enregistrer le prix" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function PriceModal({ data, program, onClose, onSaved }: { data: TuitionSettings; program: Program | null; onClose: () => void; onSaved: () => void }) {
  const id = program?.id ?? null;
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(data.niveaux.map((level) => [level.code, amount(priceOf(data, level.code, id))])));
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => { await savePrices(id, values); onSaved(); });
  };
  return (
    <Modal title={program ? `Prix d'un mois, ${program.nom}` : "Prix ordinaire d'un mois"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {data.niveaux.map((level, index) => {
          const ordinary = program ? priceOf(data, level.code, null) : null;
          return (
            <label key={level.code}>{level.libelle && level.libelle !== level.code ? `${level.code}, ${level.libelle}` : level.code} (F)
              <MoneyInput autoFocus={index === 0} value={values[level.code]} placeholder={ordinary === null ? "" : `Prix ordinaire : ${formatMoney(ordinary)}`} onChange={(value) => setValues({ ...values, [level.code]: value })} />
            </label>
          );
        })}
        <p className="quiet-note">{!program ? "Il vaut pour les filières qui n'ont pas leur propre prix. " : pricesOf(data, null).length ? "Laissez vide pour garder le prix ordinaire. " : ""}Les mois déjà payés ne changent pas.</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label="Enregistrer le prix" onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Les bourses ----------

const FIXED = "MOIS_FIXES";
const whatIsPaid = (bourse: TuitionScholarship) => {
  if (bourse.modeScolarite === FIXED) return `Ne paie que ${count(bourse.echeances.length, "mois", "mois")}`;
  const rate = Number(bourse.tauxReduction ?? 0);
  return `${rate >= 100 ? "Ne paie rien" : rate ? `${rate} % de moins chaque mois` : "Paie le prix ordinaire"}${rate && bourse.reductionSurInscription ? ", inscription comprise" : ""}`;
};
const whatIsKept = (bourse: TuitionScholarship) => (bourse.moyenneMinimale === null ? "Pas de moyenne demandée" : `${amount(bourse.moyenneMinimale).replace(".", ",")} de moyenne à garder ${bourse.verificationMoyenne === "ANNEE" ? "sur l'année" : "à chaque semestre"}`);

function Scholarships({ data, canEdit, onSaved }: SectionProps) {
  const [open, setOpen] = useState<TuitionScholarship | "nouvelle" | null>(null);
  useAutoOpen("nouveau", () => canEdit && setOpen("nouvelle"));
  return (
    <>
      <PageActions>{canEdit && <AddButton onClick={() => setOpen("nouvelle")}>Ajouter une bourse</AddButton>}</PageActions>
      <ListRows faces={false} onOpen={canEdit ? setOpen : undefined} empty={<p>Aucune bourse pour l&apos;instant.</p>}
        items={data.bourses.map((item): ListItem<TuitionScholarship> => ({ key: item.id, name: item.nom, detail: `${whatIsPaid(item)}. ${whatIsKept(item)}.`, side: item._count?.demandesBourse ? count(item._count.demandesBourse, "demande", "demandes") : null, row: item }))} />
      {open && <ScholarshipModal data={data} bourse={open === "nouvelle" ? null : open} onClose={() => setOpen(null)} onSaved={onSaved} />}
    </>
  );
}

/** Ajouter une bourse depuis un autre écran, sans le quitter. */
export function NewScholarship({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const settings = useLoad<TuitionSettings>(PARAMETERS);
  if (settings.data) return <ScholarshipModal data={settings.data} bourse={null} onClose={onClose} onSaved={onSaved} />;
  return <Modal title="Ajouter une bourse" onClose={onClose}>{settings.error ? <p className="notice warn">{settings.error}</p> : <LoadingBlock lines={6} compact />}</Modal>;
}

type Part = { libelle: string; dateEcheance: string; montantAttendu: string };

function ScholarshipModal({ data, bourse, onClose, onSaved }: { data: TuitionSettings; bourse: TuitionScholarship | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    nom: bourse?.nom ?? "",
    modeScolarite: bourse?.modeScolarite ?? "REDUCTION",
    tauxReduction: amount(bourse?.tauxReduction),
    reductionSurInscription: bourse?.reductionSurInscription ?? false,
    moyenneMinimale: bourse ? amount(bourse.moyenneMinimale) : "12",
    verificationMoyenne: bourse?.verificationMoyenne ?? "SEMESTRE",
  });
  const firstMonths = (total: number): Part[] => Array.from({ length: total }, (_, index) => ({ libelle: data.mois[index]?.libelle ?? `Mois ${index + 1}`, dateEcheance: dayOf(data.mois[index]?.dateLimite), montantAttendu: "" }));
  const [parts, setParts] = useState<Part[]>(() => (bourse?.echeances.length ? bourse.echeances.map((item) => ({ libelle: item.libelle, dateEcheance: dayOf(item.dateEcheance), montantAttendu: amount(item.montantAttendu) })) : firstMonths(4)));
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const update = (index: number, patch: Partial<Part>) => setParts(parts.map((part, position) => (position === index ? { ...part, ...patch } : part)));
  const fixed = form.modeScolarite === FIXED;
  const reference = data.tarifs.find((item) => !item.filiereId) ?? data.tarifs[0];
  const price = reference ? Number(reference.montantMensuel) : null;
  const example = () => {
    if (price === null) return null;
    const student = `Exemple pour un mois à ${formatMoney(price)}`;
    if (fixed) return `${student} : l'étudiant paie ${formatMoney(parts.reduce((sum, part) => sum + (part.montantAttendu === "" ? price : Number(part.montantAttendu)), 0))} dans l'année.`;
    const monthly = price * (1 - Number(form.tauxReduction || 0) / 100);
    return `${student} : l'étudiant paie ${formatMoney(monthly)}${data.mois.length ? `, soit ${formatMoney(monthly * data.mois.length)} pour les ${data.mois.length} mois` : ""}.`;
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send(bourse ? `/frais-scolarite/bourses/${bourse.id}` : "/frais-scolarite/bourses", bourse ? "PUT" : "POST", { ...form, tauxReduction: fixed ? "" : form.tauxReduction, echeances: fixed ? parts : [] }, true);
      toast(bourse ? "Bourse enregistrée. Les mois pas encore payés suivent la nouvelle règle." : `La bourse « ${form.nom.trim()} » est ajoutée.`);
      onSaved();
      onClose();
    });
  };
  const remove = async () => {
    if (!bourse) return;
    const motif = await askReason({ title: `Supprimer « ${bourse.nom} » ?`, message: "Aucune demande ne l'utilise. On peut la reprendre dans la corbeille.", confirmLabel: "Supprimer", danger: true, reason: { label: "Pourquoi ?", minLength: 5, placeholder: "Exemple : bourse arrêtée" } });
    if (!motif) return;
    void action.run(async () => {
      await send(`/types-bourse/${bourse.id}`, "DELETE", { motif }, true);
      toast(`« ${bourse.nom} » est supprimée.`);
      onSaved();
      onClose();
    });
  };
  const sample = example();
  return (
    <Modal title={bourse ? bourse.nom : "Ajouter une bourse"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Nom de la bourse<input required autoFocus={!bourse} value={form.nom} onChange={(event) => set({ nom: event.target.value })} placeholder="Exemple : Bourse d'excellence" /></label>
        <PillChoice label="Que paie l'étudiant ?" value={form.modeScolarite} onChange={(modeScolarite) => set({ modeScolarite })} choices={[{ value: "REDUCTION", label: "Tous les mois, moins cher" }, { value: FIXED, label: "Quelques mois seulement" }]} />
        {fixed ? (
          <div className="month-rows money">
            {parts.map((part, index) => (
              <div key={index}>
                <input required aria-label="Nom du mois" value={part.libelle} onChange={(event) => update(index, { libelle: event.target.value })} />
                <input required type="date" aria-label={`À payer avant le, ${part.libelle}`} value={part.dateEcheance} onChange={(event) => update(index, { dateEcheance: event.target.value })} />
                <MoneyInput aria-label={`Montant, ${part.libelle}`} placeholder="Prix d'un mois" value={part.montantAttendu} onChange={(montantAttendu) => update(index, { montantAttendu })} />
                <button type="button" className="icon-button" disabled={parts.length === 1} aria-label={`Enlever ${part.libelle}`} onClick={() => setParts(parts.filter((_, position) => position !== index))}><X size={18} aria-hidden="true" /></button>
              </div>
            ))}
            <div><button type="button" className="link-button" onClick={() => setParts([...parts, firstMonths(parts.length + 1)[parts.length]])}>Ajouter un mois</button></div>
          </div>
        ) : (
          <>
            <label>Réduction (en %)<input required type="number" min="0" max="100" step="0.01" value={form.tauxReduction} onChange={(event) => set({ tauxReduction: event.target.value })} placeholder="Exemple : 50" /></label>
            <label className="check-line"><input type="checkbox" checked={form.reductionSurInscription} onChange={(event) => set({ reductionSurInscription: event.target.checked })} /><span>Les frais d&apos;inscription baissent aussi</span></label>
          </>
        )}
        {sample && <p className="quiet-note">{sample}</p>}
        <label>Moyenne à garder, sur 20<input type="number" min="0" max="20" step="0.01" value={form.moyenneMinimale} onChange={(event) => set({ moyenneMinimale: event.target.value })} placeholder="Aucune" /><small>En dessous, le système vous demandera si la bourse continue.</small></label>
        {form.moyenneMinimale !== "" && <PillChoice label="Vérifiée" value={form.verificationMoyenne} onChange={(verificationMoyenne) => set({ verificationMoyenne })} choices={[{ value: "SEMESTRE", label: "À chaque semestre" }, { value: "ANNEE", label: "En fin d'année" }]} />}
        {bourse && !bourse._count?.demandesBourse && <div><button type="button" className="link-button danger" onClick={() => void remove()}>Supprimer cette bourse</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={bourse ? "Enregistrer" : "Ajouter la bourse"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Les autres frais ----------

const whoPays = (item: TuitionAnnex) => {
  if (item.cible === "A_LA_DEMANDE") return "Seulement ceux qui en prennent";
  if (!item.niveau && !item.filiere) return "Tous les étudiants";
  return [item.filiere?.nom ?? "Toutes les filières", item.niveau].filter(Boolean).join(", ");
};

function OtherFees({ data, canEdit, onSaved }: SectionProps) {
  const [open, setOpen] = useState<TuitionAnnex | "nouveau" | null>(null);
  useAutoOpen("nouveau", () => canEdit && setOpen("nouveau"));
  return (
    <>
      <PageActions>{canEdit && <AddButton onClick={() => setOpen("nouveau")}>Ajouter un frais</AddButton>}</PageActions>
      <ListRows faces={false} onOpen={canEdit ? setOpen : undefined} empty={<p>Rien pour {data.annee}. Ajoutez ici ce qui se paie en plus de la scolarité : polo, badge, sortie…</p>}
        items={data.annexes.map((item): ListItem<TuitionAnnex> => ({ key: item.id, name: item.nom, detail: [whoPays(item), item.dateLimite && `avant le ${formatDate(item.dateLimite)}`].filter(Boolean).join(", "), amount: formatMoney(item.montant), marks: item.actif ? [] : [{ text: "Plus demandé", tone: "off" }], row: item }))} />
      {open && <FeeModal data={data} fee={open === "nouveau" ? null : open} onClose={() => setOpen(null)} onSaved={onSaved} />}
    </>
  );
}

function FeeModal({ data, fee, onClose, onSaved }: { data: TuitionSettings; fee: TuitionAnnex | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ nom: fee?.nom ?? "", montant: amount(fee?.montant), cible: fee?.cible ?? "GROUPE", niveau: fee?.niveau ?? "", filiereId: fee?.filiereId ?? "", dateLimite: dayOf(fee?.dateLimite) });
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const group = form.cible === "GROUPE";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const saved = await send<{ etudiants?: number }>(fee ? `/frais-scolarite/annexes/${fee.id}` : "/frais-scolarite/annexes", fee ? "PUT" : "POST", { ...form, anneeScolaire: data.annee }, true);
      toast(fee ? "Frais enregistré." : group ? `${form.nom.trim()} : ajouté à ${count(saved.etudiants ?? 0, "étudiant", "étudiants")}.` : `${form.nom.trim()} est prêt. Il s'ajoute à un étudiant depuis sa fiche.`);
      onSaved();
      onClose();
    });
  };
  const toggle = async () => {
    if (!fee) return;
    if (fee.actif && !(await askConfirm({ title: `Ne plus demander « ${fee.nom} » ?`, message: "Plus personne ne le devra, sauf ceux qui ont commencé à le payer.", confirmLabel: "Ne plus demander", danger: true }))) return;
    void action.run(async () => {
      await send(`/frais-scolarite/annexes/${fee.id}/actif`, "PATCH", { actif: !fee.actif }, true);
      toast(fee.actif ? `« ${fee.nom} » n'est plus demandé.` : `« ${fee.nom} » est de nouveau demandé.`);
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={fee ? fee.nom : "Ajouter un frais"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Quoi ?<input required autoFocus={!fee} value={form.nom} onChange={(event) => set({ nom: event.target.value })} placeholder="Exemple : Polo" /></label>
        <label>Combien ? (F)<MoneyInput required min={1} value={form.montant} onChange={(montant) => set({ montant })} />{fee && <small>Ceux qui ont déjà commencé à payer gardent l&apos;ancien prix.</small>}</label>
        <PillChoice label="Qui le paie ?" value={form.cible} onChange={(cible) => set({ cible })} choices={[{ value: "GROUPE", label: "Tout le monde, ou une filière" }, { value: "A_LA_DEMANDE", label: "Ceux qui en prennent" }]} />
        {group && (
          <div className="form-grid">
            <label>Filière<select value={form.filiereId} onChange={(event) => set({ filiereId: event.target.value })}><option value="">Toutes</option>{data.filieres.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></label>
            <label>Niveau<select value={form.niveau} onChange={(event) => set({ niveau: event.target.value })}><option value="">Tous</option>{data.niveaux.map((item) => <option key={item.code} value={item.code}>{item.code}</option>)}</select></label>
          </div>
        )}
        <label>À payer avant le<input type="date" value={form.dateLimite} onChange={(event) => set({ dateLimite: event.target.value })} /><small>Vide : pas de date limite.</small></label>
        {fee && <div><button type="button" className={`link-button ${fee.actif ? "danger" : ""}`} onClick={() => void toggle()}>{fee.actif ? "Ne plus demander ce frais" : "Demander ce frais de nouveau"}</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={fee ? "Enregistrer" : "Ajouter le frais"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Une bourse continue-t-elle ? ----------

type Pending = { inscriptionId: string; deliberationId: string; personne: { nom: string; prenom: string; matricule?: string | null }; bourse: string; moyenne: number; moyenneMinimale: number; periode: string; classe: string };
const grade = (value: number) => value.toFixed(2).replace(/\.?0+$/, "").replace(".", ",");

function ToConfirm({ canEdit, signal }: { canEdit: boolean; signal: number }) {
  const pending = useLoad<Pending[]>("/frais-scolarite/bourses/a-confirmer", signal);
  const [open, setOpen] = useState<Pending | null>(null);
  const action = useAction();
  const decide = (item: Pending, decision: "RETIREE" | "MAINTENUE") => void action.run(async () => {
    await send("/frais-scolarite/bourses/decision", "POST", { inscriptionId: item.inscriptionId, deliberationId: item.deliberationId, decision }, true);
    toast(decision === "RETIREE" ? `${item.personne.prenom} ${item.personne.nom} n'a plus la bourse.` : `${item.personne.prenom} ${item.personne.nom} garde la bourse.`);
    setOpen(null);
    pending.reload();
  });
  return (
    <>
      {pending.error && <p className="notice warn">{pending.error}</p>}
      <ListRows onOpen={canEdit ? (item) => { action.setError(""); setOpen(item); } : undefined} empty={<p>Aucune bourse à confirmer. Un boursier arrive ici quand sa moyenne est trop basse.</p>}
        items={pending.data?.map((item): ListItem<Pending> => ({ key: `${item.inscriptionId}-${item.deliberationId}`, name: `${item.personne.nom} ${item.personne.prenom}`, detail: `${item.bourse}, ${item.classe}`, marks: [{ text: `Moyenne ${grade(item.moyenne)}, il faut ${grade(item.moyenneMinimale)}`, tone: "bad" }], row: item })) ?? (pending.error ? [] : null)} />
      {open && (
        <Modal title={`${open.personne.prenom} ${open.personne.nom} garde sa bourse ?`} onClose={() => setOpen(null)}>
          <div className="entity-form">
            <Facts items={[["Bourse", open.bourse], ["Classe", open.classe], [open.periode, <strong className="tone-bad" key="moyenne">{grade(open.moyenne)} de moyenne</strong>], ["Moyenne à garder", grade(open.moyenneMinimale)]]} />
            <p className="quiet-note">Sans la bourse, les mois à venir passent au prix ordinaire. Ce qui est déjà payé ne change pas.</p>
            {action.error && <p className="form-error" role="alert">{action.error}</p>}
            <div className="form-actions">
              <button type="button" className="danger-button" disabled={action.busy} onClick={() => decide(open, "RETIREE")}>Perd sa bourse</button>
              <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => decide(open, "MAINTENUE")}>Garde sa bourse</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
