"use client";

import { useState } from "react";
import { Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { Filters, LoadingBlock, SearchBox, personName, send, useAction, useKept, useLoad, useTyped } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { dayText, localDay } from "@/lib/periods";
import { searchIn } from "@/lib/search-match";
import { User, formatMoney, paymentModeLabel, statusLabels } from "@/lib/types";

// La caisse remet l'argent encaissé à la personne chargée des finances, qui
// compte et confirme ici. Une carte par caissier, par jour et par façon de payer.

type State = "EN_ATTENTE" | "VALIDE" | "NON_RECU";
type Line = {
  id: string;
  numeroRecu: string | null;
  datePaiement: string;
  montant: number;
  typePaiement: string;
  modePaiement: string;
  caissier: string | null;
  aMoi: boolean;
  personne: { nom: string; prenom: string; matricule?: string | null } | null;
  objet: string | null;
  annule: boolean;
  statutRemise: State;
  remiseTraiteeLe: string | null;
  remiseTraiteeParNom: string | null;
  remiseMotif: string | null;
};
type Handover = { lignes: Line[]; tronque: boolean };
type Pack = { key: string; cashier: string; mine: boolean; day: string; mode: string; lines: Line[]; total: number };

const totalOf = (lines: Line[]) => lines.reduce((sum, line) => sum + line.montant, 0);
const payments = (count: number) => (count > 1 ? `${count} paiements` : "1 paiement");

function packsOf(lines: Line[]): Pack[] {
  const packs = new Map<string, Pack>();
  for (const line of lines) {
    if (line.annule) continue;
    const day = localDay(line.datePaiement);
    const cashier = line.caissier ?? "Caissier inconnu";
    const key = `${day}|${cashier}|${line.modePaiement}`;
    const pack = packs.get(key) ?? { key, cashier, mine: line.aMoi, day, mode: line.modePaiement, lines: [], total: 0 };
    pack.lines.push(line);
    pack.total += line.montant;
    packs.set(key, pack);
  }
  // Ce qu'on peut confirmer d'abord ; sa propre caisse attend quelqu'un d'autre.
  return [...packs.values()].sort((a, b) => Number(a.mine) - Number(b.mine) || b.day.localeCompare(a.day) || a.cashier.localeCompare(b.cashier, "fr"));
}

export function PaymentHandoverPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const canConfirm = hasAccess(user, "payment-validation", "edit");
  const [state, setState] = useKept<State>("remises:etat", "EN_ATTENTE");
  const [query, setQuery] = useKept("remises:recherche", "");
  const [filters, setFilters] = useState(Boolean(query));
  const [range, setRange] = useState<[string, string]>(["", ""]);
  const [open, setOpen] = useState<string | null>(null);
  const typed = useTyped(query);
  const search = new URLSearchParams({ statut: state, ...(range[0] ? { du: range[0] } : {}), ...(range[1] ? { au: range[1] } : {}), ...(typed ? { q: typed } : {}) }).toString();
  const data = useLoad<Handover>(`/paiements/remises?${search}`, refreshSignal);
  const action = useAction();
  const busy = data.pending || query.trim() !== typed;
  const { near } = searchIn(busy ? null : data.data?.lignes, typed, (line) => [line.personne && `${line.personne.prenom} ${line.personne.nom}`, line.numeroRecu, line.personne?.matricule]);
  const packs = packsOf(data.data?.lignes ?? []);
  // Sa propre caisse attend quelqu'un d'autre : elle ne compte pas dans ce qu'il reste à confirmer.
  const own = canConfirm && state === "EN_ATTENTE" ? packs.filter((pack) => pack.mine) : [];
  const shown = own.length ? packs.filter((pack) => !pack.mine) : packs;
  const total = shown.reduce((sum, pack) => sum + pack.total, 0);
  const treat = (lines: Line[], target: State, motif: string | null, done: string) => void action.run(async () => {
    await send("/paiements/remises", "POST", { ids: lines.map((line) => line.id), statut: target, motif }, true);
    toast(done);
    data.reload();
  });
  const receive = async (pack: Pack, lines: Line[]) => {
    const amount = formatMoney(totalOf(lines));
    if (await askConfirm({ title: `Avez-vous reçu ${amount} ?`, message: `${pack.cashier}, ${dayText(pack.day)}, ${paymentModeLabel(pack.mode).toLowerCase()} (${payments(lines.length)}). Comptez d'abord : votre nom restera écrit à côté.`, confirmLabel: "Oui, j'ai tout reçu" })) treat(lines, "VALIDE", null, `${amount} confirmés.`);
  };
  const missing = async (pack: Pack, lines: Line[]) => {
    const amount = formatMoney(totalOf(lines));
    const motif = await askReason({ title: `Il manque de l'argent sur ${amount} ?`, message: `${pack.cashier} devra expliquer ce qui manque. Rien n'est effacé.`, confirmLabel: "Signaler", danger: true, reason: { label: "Que manque-t-il ?", minLength: 3, placeholder: "Par exemple : 20 000 F non remis" } });
    if (motif) treat(lines, "NON_RECU", motif, "Signalé.");
  };
  const undo = async (lines: Line[]) => {
    const motif = await askReason({ title: "Revenir en arrière ?", message: "Cet argent repasse dans « À confirmer ».", confirmLabel: "Revenir en arrière", reason: { label: "Pourquoi ?", minLength: 3, placeholder: "Par exemple : confirmé par erreur" } });
    if (motif) treat(lines, "EN_ATTENTE", motif, "Remis dans « À confirmer ».");
  };
  const buttons = (pack: Pack, lines: Line[], small = false) => {
    if (!canConfirm || pack.mine) return null;
    return (
      <span className="pack-actions">
        {state !== "VALIDE" && <button type="button" className={small ? "secondary-button" : "primary-button compact"} disabled={action.busy} onClick={() => void receive(pack, lines)}>{small ? "Reçu" : "J'ai reçu cet argent"}</button>}
        {state === "EN_ATTENTE" && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void missing(pack, lines)}>{small ? "Il manque" : "Il manque de l'argent"}</button>}
        {state !== "EN_ATTENTE" && <button type="button" className="link-button" disabled={action.busy} onClick={() => void undo(lines)}>Revenir en arrière</button>}
      </span>
    );
  };
  const list = (items: Pack[]) => (
    <ul className={`packs${busy ? " list-waiting" : ""}`} aria-busy={busy}>
      {items.map((pack) => (
        <li key={pack.key} className="pack">
          <div className="pack-head">
            <span><strong>{pack.cashier}</strong><small>{dayText(pack.day, { weekday: "long", day: "numeric", month: "long" })} · {paymentModeLabel(pack.mode)}</small></span>
            <b>{formatMoney(pack.total)}</b>
          </div>
          {state === "NON_RECU" && [...new Set(pack.lines.flatMap((line) => (line.remiseMotif ? [line.remiseMotif] : [])))].map((reason) => <p key={reason} className="notice warn">{reason}</p>)}
          {state === "VALIDE" && pack.lines[0].remiseTraiteeParNom && <p className="quiet-note"><Check size={16} aria-hidden="true" /> Reçu par {pack.lines[0].remiseTraiteeParNom}{pack.lines[0].remiseTraiteeLe ? ` le ${dayText(localDay(pack.lines[0].remiseTraiteeLe))}` : ""}</p>}
          <div className="pack-foot">
            {buttons(pack, pack.lines)}
            <button type="button" className="link-button" aria-expanded={open === pack.key} onClick={() => setOpen(open === pack.key ? null : pack.key)}>{open === pack.key ? "Cacher le détail" : `Voir ${payments(pack.lines.length)}`} <ChevronDown size={16} aria-hidden="true" /></button>
          </div>
          {open === pack.key && (
            <ul className="pay-lines">
              {pack.lines.map((line) => (
                <li key={line.id} className="pay-line">
                  <span className="pay-who"><strong>{personName(line.personne)}</strong><small>{[line.objet ?? statusLabels[line.typePaiement] ?? "", line.numeroRecu].filter(Boolean).join(" · ")}</small></span>
                  <b>{formatMoney(line.montant)}</b>
                  {pack.lines.length > 1 && buttons(pack, [line], true)}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="content-scroll">
      <div className="list-tools">
        <Filters label="Quel argent ?" value={state} onChange={(value) => { setState(value); setOpen(null); }} choices={[{ value: "EN_ATTENTE", label: "À confirmer" }, { value: "VALIDE", label: "Déjà reçu" }, { value: "NON_RECU", label: "Il manque de l'argent" }]} />
        <button type="button" className="secondary-button" aria-expanded={filters} onClick={() => { setFilters(!filters); if (filters) { setRange(["", ""]); setQuery(""); } }}><SlidersHorizontal size={17} aria-hidden="true" /> {filters ? "Moins de choix" : "Plus de choix"}</button>
      </div>
      {filters && (
        <div className="list-filters">
          <SearchBox value={query} onChange={setQuery} placeholder="Nom de l'étudiant ou numéro de reçu" near={near} busy={busy} />
          <div className="form-grid">
            <label>Du<input type="date" max={range[1] || localDay()} value={range[0]} onChange={(event) => setRange([event.target.value, range[1]])} /></label>
            <label>Au<input type="date" min={range[0]} max={localDay()} value={range[1]} onChange={(event) => setRange([range[0], event.target.value])} /></label>
          </div>
        </div>
      )}
      {(action.error || (data.error && !data.data)) && <p className="notice warn" role="alert">{action.error || data.error}</p>}
      {!data.data ? !data.error && <LoadingBlock lines={6} /> : packs.length ? (
        <>
          {shown.length ? <p className="big-money"><strong>{formatMoney(total)}</strong> {state === "VALIDE" ? "confirmés" : state === "NON_RECU" ? "à éclaircir" : canConfirm ? "à compter et à confirmer" : "pas encore confirmés"}</p> : <p className="quiet-note">Tout l&apos;argent remis par les autres est confirmé.</p>}
          {data.data.tronque && <p className="quiet-note">Seuls les 1 000 derniers paiements sont montrés : choisissez des dates pour voir les autres.</p>}
          {list(shown)}
          {own.length > 0 && (
            <section className="list-group">
              <h2>Votre propre caisse</h2>
              <p className="quiet-note">Une autre personne doit la confirmer.</p>
              {list(own)}
            </section>
          )}
        </>
      ) : <div className="list-empty"><p>{query || range[0] || range[1] ? "Rien ne correspond." : state === "EN_ATTENTE" ? "Tout l'argent encaissé a été confirmé." : state === "VALIDE" ? "Aucun argent confirmé pour l'instant." : "Aucun problème signalé."}</p></div>}
    </div>
  );
}
