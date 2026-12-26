"use client";

import { FormEvent, ReactNode, useState } from "react";
import { ChevronRight, FileSpreadsheet, Plus, Printer, Wallet } from "lucide-react";
import { ADD_EXPENSE, ExpenseHost } from "@/components/expense-window";
import { askReason, toast } from "@/components/feedback";
import { MoneyEntry } from "@/components/money-entry";
import { MoneyInput } from "@/components/money-input";
import { PeriodPicker } from "@/components/period-picker";
import { ListItem, ListRows } from "@/components/student-rows";
import { ActionMenu, Facts, FormActions, LoadingBlock, Modal, PageActions, messageOf, send, useAction, useAutoOpen, useKept, useLoad } from "@/components/ui-kit";
import { canAccessView, hasAccess } from "@/lib/access";
import { expenseMark, keepsFinances } from "@/lib/expenses";
import { type Cell, type SheetColumn, officeLogo, saveOffice, xlsxFile } from "@/lib/office-docs";
import { tablePdf } from "@/lib/pdf-docs";
import { Scale, dayText, localDay, periodOf } from "@/lib/periods";
import { RecordLink, recordPlace } from "@/lib/records";
import { navigateTo } from "@/lib/routes";
import { User, formatDate, formatMoney, paymentModeLabel } from "@/lib/types";

// Le livre des comptes : un seul grand tableau, les entrées à gauche, les
// sorties à droite et le total de chaque côté. Il s'écrit seul avec les
// paiements, les dépenses validées et les salaires ; on y ajoute le reste.

type Side = "ENTREE" | "SORTIE";
type Operation = { id: string; date: string; sens: Side; nature: string; libelle: string; detail: string | null; /** Où étudie la personne qui a payé. */ classe?: string; mode: string | null; reference: string | null; parNom: string | null; montant: number; aConfirmer: boolean; nonRecu: boolean; /** Écrite à la main dans la comptabilité. */ aLaMain?: boolean; fiche?: RecordLink | null };
type Unpaid = { id: string; numero: string; objet: string; statut: string; categorie: string; demandeParNom: string; date: string; reste: number };
type Journal = {
  operations: Operation[];
  totalEntrees: number;
  totalSorties: number;
  solde: number;
  report: number | null;
  soldeFin: number | null;
  depart: { date: string; caisse: number; autres: number; saisiParNom: string } | null;
  aConfirmer: number;
  depensesNonPayees: { nombre: number; montant: number; liste: Unpaid[] };
};
type Open = { kind: "operation"; item: Operation } | { kind: "nature"; side: Side; nature: string } | { kind: "depense"; id: string } | { kind: "entree" } | { kind: "attente" } | { kind: "depart" };
type Line = { key: string; day?: string; name: string; detail: string; mark?: string; amount: number; onOpen: () => void };

const SIDES: Record<Side, { title: string; total: string; nothing: string }> = {
  ENTREE: { title: "Entrées", total: "Total des entrées", nothing: "Rien n'est entré sur cette période." },
  SORTIE: { title: "Sorties", total: "Total des sorties", nothing: "Rien n'est sorti sur cette période." },
};
/** Pour quoi : « Scolarité · Novembre ». La classe attend dans la fenêtre : une ligne courte se lit mieux. */
const purpose = (item: Operation) => [item.nature, item.detail].filter(Boolean).join(" · ");
const details = (item: Operation) => [item.detail, item.classe].filter(Boolean).join(" · ");
const modeName = (mode: string) => (mode === "BANQUE" ? "Banque" : paymentModeLabel(mode));

/** Les totaux par catégorie, du plus gros au plus petit : ce qui coûte le plus se voit en premier. */
function byNature(items: Operation[]) {
  const groups = new Map<string, { nature: string; count: number; total: number }>();
  for (const item of items) {
    const group = groups.get(item.nature) ?? { nature: item.nature, count: 0, total: 0 };
    groups.set(item.nature, { ...group, count: group.count + 1, total: group.total + item.montant });
  }
  return [...groups.values()].sort((a, b) => b.total - a.total);
}

export function MoneyJournalPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const [choice, setChoice] = useKept<{ scale: Scale; day: string }>("argent:periode", { scale: "mois", day: localDay() });
  const [cash, setCash] = useKept("argent:especes", false);
  const [grouped, setGrouped] = useKept("argent:categories", false);
  const [open, setOpen] = useState<Open | null>(null);
  const { debut, fin, label } = periodOf(choice.scale, choice.day);
  const journal = useLoad<Journal>(`/rapports/journal-operations?debut=${debut}&fin=${fin}${cash ? "&especes=1" : ""}`, refreshSignal);
  const data = journal.data;
  const canEdit = hasAccess(user, "accounting", "edit");
  useAutoOpen("nouveau", () => canEdit && setOpen({ kind: "entree" }));
  const operations = data?.operations ?? [];
  const items: Record<Side, Operation[]> = { ENTREE: operations.filter((item) => item.sens === "ENTREE"), SORTIE: operations.filter((item) => item.sens === "SORTIE") };
  const totals: Record<Side, number> = { ENTREE: data?.totalEntrees ?? 0, SORTIE: data?.totalSorties ?? 0 };
  const known = Boolean(data && data.report !== null);
  const now = debut <= localDay() && fin >= localDay();
  const scope = cash ? "Espèces seulement" : "Caisse, banque et mobile money";
  const amount = (value: number | null) => (value === null ? "pas connu" : formatMoney(value));
  const fileName = `livre-des-comptes-${choice.scale}-${debut}${cash ? "-especes" : ""}`;
  const document = (task: () => Promise<unknown>) => void task().catch((failure) => toast(messageOf(failure, "Le document n'a pas pu être préparé."), "error"));

  const share = (side: Side, total: number) => (totals[side] > 0 && total > 0 ? ` · ${Math.max(1, Math.round((total / totals[side]) * 100))} %` : "");
  const linesOf = (side: Side): Line[] => grouped
    ? byNature(items[side]).map((group) => ({ key: group.nature, name: group.nature, detail: `${group.count} ${group.count > 1 ? "lignes" : "ligne"}${share(side, group.total)}`, amount: group.total, onOpen: () => setOpen({ kind: "nature", side, nature: group.nature }) }))
    : items[side].map((item) => ({ key: `${item.nature}-${item.id}`, day: choice.scale === "jour" ? undefined : item.date, name: item.libelle, detail: purpose(item), mark: item.nonRecu ? "Pas reçu" : undefined, amount: item.montant, onOpen: () => setOpen({ kind: "operation", item }) }));
  const lines: Record<Side, Line[]> = { ENTREE: linesOf("ENTREE"), SORTIE: linesOf("SORTIE") };

  // Les deux côtés ligne contre ligne, comme à l'écran et comme dans le livre papier, puis les totaux.
  const dated = !grouped && choice.scale !== "jour";
  const half = (name = "", sum: number | null = null, day = ""): Cell[] => [...(dated ? [day] : []), name, sum];
  const written = (line?: Line) => (line ? half(`${line.name}\n${line.detail}`, line.amount, line.day && formatDate(line.day)) : half());
  const pages = (): Array<[Cell[], Cell[]]> => [
    ...Array.from({ length: Math.max(lines.ENTREE.length, lines.SORTIE.length) }, (_, index): [Cell[], Cell[]] => [written(lines.ENTREE[index]), written(lines.SORTIE[index])]),
    [half("TOTAL DES ENTRÉES", totals.ENTREE), half("TOTAL DES SORTIES", totals.SORTIE)],
    ...(data && known ? [[half("SOLDE AU DÉBUT", data.report), half("SOLDE À LA FIN", data.soldeFin)] as [Cell[], Cell[]]] : []),
  ];
  const print = () => document(() => {
    const columns = (title: string) => [...(dated ? [{ label: "Date", width: 23 }] : []), { label: title, width: 82 }, { label: "Montant", width: 28, align: "right" as const }];
    return tablePdf({
      title: "LIVRE DES COMPTES",
      subtitle: `${label} · ${scope}`,
      fileName: `${fileName}.pdf`,
      // Un blanc au milieu sépare les deux côtés.
      columns: [...columns("Entrées"), { label: "", width: 5 }, ...columns("Sorties")],
      rows: pages().map(([left, right]) => [...left, "", ...right].map((cell) => (typeof cell === "number" ? formatMoney(cell) : cell))),
    });
  });
  const excel = () => data && document(async () => {
    const both = (title: string): SheetColumn[] => [...(dated ? [{ label: "Date", center: true, width: 13 }] : []), { label: title, width: 46 }, { label: "Montant", amount: true, width: 15 }];
    const columns: SheetColumn[] = [{ label: "N°", center: true }, { label: "Date", center: true }, { label: "Nom ou objet", bold: true }, { label: "Pour" }, { label: "Détail" }, { label: "Payé en", center: true }, { label: "Montant", amount: true, width: 15 }];
    const rows = (side: Side): Cell[][] => items[side].map((item, index) => [index + 1, formatDate(item.date), item.libelle, item.nature, details(item), item.mode ? modeName(item.mode) : "", item.montant]);
    saveOffice(xlsxFile({
      title: "Livre des comptes",
      subtitle: `${label} · ${scope}`,
      total: `${known ? `Au début ${amount(data.report)} · ` : ""}entrées ${formatMoney(totals.ENTREE)} · sorties ${formatMoney(totals.SORTIE)}${known ? ` · à la fin ${amount(data.soldeFin)}` : ""}`,
      sheets: [{ name: "Livre des comptes", columns: [...both("Entrées"), ...both("Sorties")], rows: pages().map((sides) => sides.flat()) }, { name: "Entrées", columns, rows: rows("ENTREE") }, { name: "Sorties", columns, rows: rows("SORTIE") }],
      logo: await officeLogo(),
    }), fileName, "xlsx");
    toast("Le fichier Excel est dans vos « Téléchargements ».");
  });
  // Le livre se relit, et les pastilles du menu suivent.
  const changed = () => { journal.reload(); onChanged(); };
  // Ce qu'on vient d'ajouter doit se voir : le livre s'ouvre à sa date.
  const showDay = (date?: string) => {
    const day = date && localDay(date);
    if (day && (day < debut || day > fin)) setChoice({ scale: choice.scale, day });
    changed();
  };
  const waiting = data?.depensesNonPayees;
  return (
    <div className="content-scroll">
      <PageActions>
        <button type="button" className="secondary-button" disabled={!operations.length} onClick={print}><Printer size={18} aria-hidden="true" /> Imprimer</button>
        <ActionMenu label="Autres actions" actions={[
          { label: "Fichier Excel", hint: "Les entrées et les sorties, à ouvrir dans un tableur", icon: FileSpreadsheet, onClick: excel },
          ...(canEdit ? [{ label: "Argent de départ", hint: data?.depart ? `Compté le ${dayText(localDay(data.depart.date))}` : "Ce que l'école avait un jour donné", icon: Wallet, onClick: () => setOpen({ kind: "depart" }) }] : []),
        ]} />
      </PageActions>
      <div className="list-tools">
        <PeriodPicker scale={choice.scale} day={choice.day} onChange={(scale, day) => setChoice({ scale, day })} />
        <label className="check-line inline"><input type="checkbox" checked={grouped} onChange={(event) => setGrouped(event.target.checked)} /> Par catégorie</label>
        <label className="check-line inline"><input type="checkbox" checked={cash} onChange={(event) => setCash(event.target.checked)} /> Espèces seulement</label>
      </div>
      {journal.error && !data && <p className="notice warn">{journal.error}</p>}
      {!data ? !journal.error && <LoadingBlock lines={8} /> : (
        <>
          <dl className="money-line">
            {known && <div><dt>Il y avait</dt><dd>{amount(data.report)}</dd></div>}
            <div className="in"><dt>Entré</dt><dd>+ {formatMoney(data.totalEntrees)}</dd>{data.aConfirmer > 0 && <dd className="note">dont {formatMoney(data.aConfirmer)} encore à la caisse</dd>}</div>
            <div className="out"><dt>Sorti</dt><dd>− {formatMoney(data.totalSorties)}</dd>{waiting && waiting.nombre > 0 && <dd className="note"><button type="button" className="link-button" onClick={() => setOpen({ kind: "attente" })}>{formatMoney(waiting.montant)} à valider</button></dd>}</div>
            <div className="end"><dt>{known ? (now ? "Il reste" : "Il restait") : "Différence"}</dt><dd>{amount(known ? data.soldeFin : data.solde)}</dd>{!data.depart && canEdit && <dd className="note"><button type="button" className="link-button" onClick={() => setOpen({ kind: "depart" })}>Ajouter l&apos;argent de départ</button> pour voir ce qu&apos;il reste</dd>}</div>
          </dl>
          {!known && data.depart && <p className="quiet-note">L&apos;argent a été compté le {dayText(localDay(data.depart.date))} : avant ce jour, on ne sait pas ce qu&apos;il y avait.</p>}
          <Book key={`${debut}${choice.scale}${cash}${grouped}`} lines={lines} totals={totals} adding={{
            ENTREE: canEdit ? { label: "Ajouter une entrée", onClick: () => setOpen({ kind: "entree" }) } : undefined,
            SORTIE: keepsFinances(user) ? { label: "Ajouter une dépense", onClick: () => setOpen({ kind: "depense", id: ADD_EXPENSE }) } : undefined,
          }} />
        </>
      )}
      {open?.kind === "operation" && <OperationOpener user={user} item={open.item} onClose={() => setOpen(null)} onChanged={changed} />}
      {open?.kind === "nature" && <NatureWindow user={user} title={open.nature} items={items[open.side].filter((item) => item.nature === open.nature)} onClose={() => setOpen(null)} onChanged={changed} />}
      {open?.kind === "attente" && waiting && <WaitingWindow user={user} items={waiting.liste} total={waiting.montant} onClose={() => setOpen(null)} onChanged={changed} />}
      {open?.kind === "depart" && <OpeningWindow current={data?.depart ?? null} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); journal.reload(); }} />}
      {open?.kind === "entree" && <MoneyEntry onClose={() => setOpen(null)} onSaved={showDay} />}
      <ExpenseHost user={user} openId={open?.kind === "depense" ? open.id : null} onOpen={(id) => setOpen(id ? { kind: "depense", id } : null)} onChanged={(expense, added) => showDay(added ? expense?.decaissements.at(-1)?.datePaiement : undefined)} />
    </div>
  );
}

const STEP = 60;

/** Le grand tableau. Sur un écran étroit, on choisit le côté à lire. */
function Book({ lines, totals, adding }: { lines: Record<Side, Line[]>; totals: Record<Side, number>; adding: Record<Side, { label: string; onClick: () => void } | undefined> }) {
  const [shown, setShown] = useState(STEP);
  const [narrow, setNarrow] = useState<Side>("ENTREE");
  const sides = Object.keys(SIDES) as Side[];
  // Une seule ligne de plus se montre aussitôt : le bouton prendrait la même place.
  const visible = (side: Side) => (lines[side].length - shown > 1 ? lines[side].slice(0, shown) : lines[side]);
  // Les deux totaux se trouvent à la même hauteur, sous le côté le plus long.
  const end = Math.max(1, ...sides.map((side) => visible(side).length)) + 2;
  return (
    <div className="book-frame">
      <div className="pill-choices small" role="radiogroup" aria-label="Côté à lire">
        {sides.map((side) => <button key={side} type="button" role="radio" aria-checked={narrow === side} onClick={() => setNarrow(side)}>{SIDES[side].title}</button>)}
      </div>
      <div className="book" data-narrow={narrow}>
        {sides.map((side) => {
          const { title, total, nothing } = SIDES[side];
          const rows = visible(side);
          const add = adding[side];
          return (
            <section key={side} className="book-side" data-side={side} aria-label={title}>
              {/* Il occupe toute la hauteur du tableau : son titre reste ainsi visible quand on descend. */}
              <header style={{ gridRow: `1 / ${end + 1}` }}><h2>{title}</h2>{add && <button type="button" className="link-button" onClick={add.onClick}><Plus size={17} aria-hidden="true" /> {add.label}</button>}</header>
              {rows.length > 0 ? (
                <ol>
                  {rows.map((line, index) => (
                    <li key={line.key} style={{ gridRow: index + 2 }}>
                      <button type="button" onClick={line.onOpen}>
                        {line.day && <span className="book-day">{dayText(localDay(line.day), { day: "numeric", month: "short" })}</span>}
                        <span className="book-name"><strong>{line.name}</strong><small>{line.mark && <em className="tone-bad">{line.mark} · </em>}{line.detail}</small></span>
                        <b className={line.amount < 0 ? "less" : undefined}>{formatMoney(line.amount)}</b>
                        <ChevronRight size={17} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ol>
              ) : <p style={{ gridRow: 2 }}>{nothing}</p>}
              {lines[side].length > rows.length && <button type="button" className="list-more" style={{ gridRow: end }} onClick={() => setShown(shown + STEP * 3)}>Voir les {lines[side].length - rows.length} autres</button>}
              <footer style={{ gridRow: end + 1 }}><span>{total}</span><b>{formatMoney(totals[side])}</b></footer>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Une ligne du livre : la dépense s'ouvre pour elle-même, le reste dans une petite fenêtre. */
function OperationOpener({ user, item, onClose, onChanged }: { user: User | null; item: Operation; onClose: () => void; onChanged: () => void }) {
  if (item.fiche?.genre === "depense" && canAccessView(user, "États de besoin"))
    return <ExpenseHost user={user} openId={item.fiche.id} onOpen={(id) => { if (!id) onClose(); }} onChanged={onChanged} />;
  return <OperationWindow user={user} item={item} onClose={onClose} onChanged={onChanged} />;
}

function OperationWindow({ user, item, onClose, onChanged }: { user: User | null; item: Operation; onClose: () => void; onChanged: () => void }) {
  const place = recordPlace(user, item.fiche);
  const entry = item.sens === "ENTREE";
  const action = useAction();
  const facts: Array<[string, ReactNode]> = [
    ["Montant", formatMoney(item.montant)],
    ["Date", dayText(localDay(item.date))],
    ["Pour", purpose(item)],
    ["Classe", item.classe],
  ];
  if (item.mode) facts.push([entry ? "Reçu en" : "Payé en", modeName(item.mode)]);
  if (item.reference) facts.push(["Numéro", item.reference]);
  if (item.parNom) facts.push([entry && !item.aLaMain ? "Reçu par" : "Écrit par", item.parNom]);
  // Ce qu'on a écrit à la main s'annule ici ; le reste, là où il a été fait.
  const cancel = async () => {
    const noun = entry ? "entrée" : "sortie";
    const motif = await askReason({ title: `Annuler cette ${noun} ?`, message: "Elle disparaîtra du livre des comptes.", confirmLabel: entry ? "Annuler l'entrée" : "Annuler la sortie", danger: true, reason: { label: "Pourquoi ?", minLength: 5, placeholder: "Ex. Elle a été notée deux fois." } });
    if (!motif) return;
    void action.run(async () => {
      await send(`/comptabilite/ecritures/${item.id}/extourner`, "POST", { motif }, true);
      toast(`${entry ? "Entrée" : "Sortie"} annulée : elle n'est plus dans le livre des comptes.`);
      onChanged();
      onClose();
    });
  };
  return (
    <Modal title={item.libelle} onClose={onClose}>
      {item.nonRecu && <p className="notice warn"><span>Les finances disent ne pas avoir reçu cet argent de la caisse.</span></p>}
      {item.aConfirmer && <p className="notice"><span>Cet argent est encore à la caisse : les finances ne l&apos;ont pas confirmé.</span></p>}
      <Facts items={facts} />
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {item.aLaMain && hasAccess(user, "accounting", "edit") && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void cancel()}>Annuler cette {entry ? "entrée" : "sortie"}</button>}
        <button type="button" className={place ? "secondary-button" : "primary-button compact"} onClick={onClose}>Fermer</button>
        {place && <button type="button" className="primary-button compact" onClick={() => navigateTo(place.path)}>{place.label}</button>}
      </div>
    </Modal>
  );
}

/** Tout ce qui compose le total d'une catégorie ; la liste reste ouverte sous la ligne qu'on regarde. */
function NatureWindow({ user, title, items, onClose, onChanged }: { user: User | null; title: string; items: Operation[]; onClose: () => void; onChanged: () => void }) {
  const [open, setOpen] = useState<Operation | null>(null);
  return (
    <>
      <Modal wide title={title} onClose={onClose}>
        <p className="big-money"><strong>{formatMoney(items.reduce((total, item) => total + item.montant, 0))}</strong> en {items.length} {items.length > 1 ? "lignes" : "ligne"}</p>
        <ListRows faces={false} onOpen={setOpen} empty={<p>Il n&apos;y a plus rien ici.</p>} items={items.map((item): ListItem<Operation> => ({
          key: item.id, lead: dayText(localDay(item.date), { day: "numeric", month: "short" }), name: item.libelle, detail: details(item), amount: formatMoney(item.montant), row: item,
        }))} />
      </Modal>
      {open && <OperationOpener user={user} item={open} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </>
  );
}

/** Les dépenses demandées, à valider ; la liste reste ouverte sous celle qu'on regarde. */
function WaitingWindow({ user, items, total, onClose, onChanged }: { user: User | null; items: Unpaid[]; total: number; onClose: () => void; onChanged: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <>
      <Modal wide title="Dépenses à valider" onClose={onClose}>
        <p className="quiet-note">{formatMoney(total)} en tout. Chacune s&apos;écrira dans le livre quand elle sera validée.</p>
        <ListRows faces={false} onOpen={canAccessView(user, "États de besoin") ? (item) => setOpenId(item.id) : undefined} empty={<p>Il n&apos;y a plus rien à valider.</p>} items={items.map((item) => ({
          key: item.id, name: item.objet, detail: `${item.categorie} · demandée par ${item.demandeParNom}`, marks: item.statut === "VALIDATION_FINALE" ? [expenseMark(item)] : [], amount: formatMoney(item.reste), row: item,
        }))} />
      </Modal>
      <ExpenseHost user={user} openId={openId} onOpen={setOpenId} onChanged={() => onChanged()} />
    </>
  );
}

/** L'argent compté un jour donné : à partir de là, le système sait ce qu'il reste. */
function OpeningWindow({ current, onClose, onSaved }: { current: Journal["depart"]; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(current?.date.slice(0, 10) ?? `${localDay().slice(0, 7)}-01`);
  const [caisse, setCaisse] = useState(String(current?.caisse ?? ""));
  const [autres, setAutres] = useState(String(current?.autres ?? ""));
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/rapports/journal-operations/solde-depart", "PUT", { date, caisse, autres }, true);
      toast("C'est noté : l'écran dit maintenant ce qu'il reste.");
      onSaved();
    });
  };
  return (
    <Modal title="L'argent de départ" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="quiet-note">Combien l&apos;école avait-elle le matin de ce jour ? Comptez la caisse et regardez le solde de la banque et du téléphone. Le livre dira ensuite ce qu&apos;il reste.</p>
        <label>Quel jour ?<input required type="date" max={localDay()} value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <div className="form-grid">
          <label>Dans la caisse<MoneyInput required value={caisse} onChange={setCaisse} /></label>
          <label>À la banque et sur le mobile money<MoneyInput value={autres} onChange={setAutres} /></label>
        </div>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}
