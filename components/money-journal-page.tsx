"use client";

import { FormEvent, ReactNode, useState } from "react";
import { FileSpreadsheet, Printer, Wallet } from "lucide-react";
import { ExpenseHost } from "@/components/expense-window";
import { toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { PeriodPicker } from "@/components/period-picker";
import { ListItem, ListRows } from "@/components/student-rows";
import { ActionMenu, Facts, FormActions, LoadingBlock, Modal, PageActions, messageOf, send, useAction, useKept, useLoad } from "@/components/ui-kit";
import { canAccessView, hasAccess } from "@/lib/access";
import { type Cell, type SheetColumn, officeLogo, saveOffice, xlsxFile } from "@/lib/office-docs";
import { tablePdf } from "@/lib/pdf-docs";
import { Scale, dayText, localDay, periodOf } from "@/lib/periods";
import { RecordLink, recordPlace } from "@/lib/records";
import { navigateTo } from "@/lib/routes";
import { User, formatDate, formatMoney, paymentModeLabel } from "@/lib/types";

// L'argent de l'école : ce qu'il y avait, ce qui est entré, ce qui est sorti et
// ce qu'il reste. Tout s'écrit seul : paiements, dépenses payées, salaires.

type Operation = { id: string; date: string; sens: "ENTREE" | "SORTIE"; nature: string; libelle: string; detail: string | null; mode: string | null; reference: string | null; parNom: string | null; montant: number; aConfirmer: boolean; nonRecu: boolean; fiche?: RecordLink | null };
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
type Open = { kind: "operation"; item: Operation } | { kind: "depense"; id: string } | { kind: "attente" } | { kind: "depart" };


export function MoneyJournalPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const [choice, setChoice] = useKept<{ scale: Scale; day: string }>("argent:periode", { scale: "mois", day: localDay() });
  const [cash, setCash] = useKept("argent:especes", false);
  const [open, setOpen] = useState<Open | null>(null);
  const { debut, fin, label } = periodOf(choice.scale, choice.day);
  const journal = useLoad<Journal>(`/rapports/journal-operations?debut=${debut}&fin=${fin}${cash ? "&especes=1" : ""}`, refreshSignal);
  const data = journal.data;
  const canEdit = hasAccess(user, "accounting", "edit");
  const readsExpenses = (["États de besoin", "Validation des dépenses", "Exécution des dépenses"] as const).some((view) => canAccessView(user, view));
  const entries = (data?.operations ?? []).filter((item) => item.sens === "ENTREE");
  const expenses = (data?.operations ?? []).filter((item) => item.sens === "SORTIE");
  const known = Boolean(data && data.report !== null);
  const now = debut <= localDay() && fin >= localDay();
  const scope = cash ? "Espèces seulement" : "Caisse, banque et mobile money";
  const amount = (value: number | null) => (value === null ? "pas connu" : formatMoney(value));
  const fileName = `argent-${choice.scale}-${debut}${cash ? "-especes" : ""}`;
  const document = (task: () => Promise<unknown>) => void task().catch((failure) => toast(messageOf(failure, "Le document n'a pas pu être préparé."), "error"));
  // Les deux colonnes côte à côte, ligne par ligne, comme sur le registre papier.
  const print = () => data && document(() => {
    const cells = (item?: Operation) => (item ? [formatDate(item.date), item.libelle, formatMoney(item.montant)] : ["", "", ""]);
    return tablePdf({
      title: "ARGENT ENTRÉ ET SORTI",
      subtitle: `${label} · ${scope}`,
      fileName: `${fileName}.pdf`,
      columns: [{ label: "Date", width: 22 }, { label: "Entré", width: 81 }, { label: "Montant", width: 30, align: "right" }, { label: "Date", width: 22 }, { label: "Sorti", width: 82 }, { label: "Montant", width: 30, align: "right" }],
      rows: [
        ...Array.from({ length: Math.max(entries.length, expenses.length) }, (_, index) => [...cells(entries[index]), ...cells(expenses[index])]),
        ["", "TOTAL ENTRÉ", formatMoney(data.totalEntrees), "", "TOTAL SORTI", formatMoney(data.totalSorties)],
        ...(known ? [["", "SOLDE AU DÉBUT", amount(data.report), "", "SOLDE À LA FIN", amount(data.soldeFin)]] : []),
      ],
    });
  });
  const excel = () => data && document(async () => {
    const columns: SheetColumn[] = [{ label: "N°", center: true }, { label: "Date", center: true }, { label: "Nom ou objet", bold: true }, { label: "Pour" }, { label: "Détail" }, { label: "Payé en", center: true }, { label: "Montant", center: true }];
    const rows = (items: Operation[]): Cell[][] => items.map((item, index) => [index + 1, formatDate(item.date), item.libelle, item.nature, item.detail, item.mode ? paymentModeLabel(item.mode) : "", item.montant]);
    saveOffice(xlsxFile({
      title: "Argent entré et sorti",
      subtitle: `${label} · ${scope}`,
      total: `${known ? `Au début ${amount(data.report)} · ` : ""}entré ${formatMoney(data.totalEntrees)} · sorti ${formatMoney(data.totalSorties)}${known ? ` · à la fin ${amount(data.soldeFin)}` : ""}`,
      sheets: [{ name: "Entré", columns, rows: rows(entries) }, { name: "Sorti", columns, rows: rows(expenses) }],
      logo: await officeLogo(),
    }), fileName, "xlsx");
    toast("Le fichier Excel est dans vos « Téléchargements ».");
  });
  const itemOf = (item: Operation): ListItem<Operation> => ({
    key: `${item.nature}-${item.id}`,
    lead: choice.scale === "jour" ? undefined : dayText(localDay(item.date), { day: "numeric", month: "short" }),
    name: item.libelle,
    detail: [item.nature, item.mode && item.mode !== "ESPECES" ? paymentModeLabel(item.mode) : ""].filter(Boolean).join(" · "),
    marks: item.nonRecu ? [{ text: "Pas reçu", tone: "bad" }] : undefined,
    amount: formatMoney(item.montant),
    row: item,
  });
  const show = (item: Operation) => setOpen(item.fiche?.genre === "depense" && readsExpenses ? { kind: "depense", id: item.fiche.id } : { kind: "operation", item });
  const side = (title: string, items: Operation[], nothing: string) => (
    <section className="list-group">
      <h2>{title} <b>{items.length}</b></h2>
      <ListRows key={`${debut}${choice.scale}${cash}`} items={items.map(itemOf).reverse()} onOpen={show} faces={false} step={25} empty={<p>{nothing}</p>} />
    </section>
  );
  const waiting = data?.depensesNonPayees;
  return (
    <div className="content-scroll">
      <PageActions>
        <button type="button" className="secondary-button" disabled={!data?.operations.length} onClick={print}><Printer size={18} aria-hidden="true" /> Imprimer</button>
        <ActionMenu label="Autres actions" actions={[
          { label: "Fichier Excel", hint: "Les deux listes, à ouvrir dans un tableur", icon: FileSpreadsheet, onClick: excel },
          ...(canEdit ? [{ label: "Argent de départ", hint: data?.depart ? `Compté le ${dayText(localDay(data.depart.date))}` : "Ce que l'école avait un jour donné", icon: Wallet, onClick: () => setOpen({ kind: "depart" }) }] : []),
        ]} />
      </PageActions>
      <div className="list-tools">
        <PeriodPicker scale={choice.scale} day={choice.day} onChange={(scale, day) => setChoice({ scale, day })} />
        <label className="check-line inline"><input type="checkbox" checked={cash} onChange={(event) => setCash(event.target.checked)} /> Espèces seulement</label>
      </div>
      {journal.error && !data && <p className="notice warn">{journal.error}</p>}
      {!data ? !journal.error && <LoadingBlock lines={8} /> : (
        <>
          <dl className="money-line">
            {known && <div><dt>Il y avait</dt><dd>{amount(data.report)}</dd></div>}
            <div className="in"><dt>Entré</dt><dd>+ {formatMoney(data.totalEntrees)}</dd>{data.aConfirmer > 0 && <dd className="note">dont {formatMoney(data.aConfirmer)} encore à la caisse</dd>}</div>
            <div className="out"><dt>Sorti</dt><dd>− {formatMoney(data.totalSorties)}</dd>{waiting && waiting.nombre > 0 && <dd className="note"><button type="button" className="link-button" onClick={() => setOpen({ kind: "attente" })}>{formatMoney(waiting.montant)} encore à payer</button></dd>}</div>
            <div className="end"><dt>{known ? (now ? "Il reste" : "Il restait") : "Différence"}</dt><dd>{amount(known ? data.soldeFin : data.solde)}</dd></div>
          </dl>
          {!known && !data.depart && canEdit && <p className="notice"><span>Dites une seule fois combien l&apos;école avait un jour donné : vous verrez ici ce qu&apos;il reste.</span> <button type="button" className="link-button" onClick={() => setOpen({ kind: "depart" })}>Dire combien il y avait</button></p>}
          {!known && data.depart && <p className="quiet-note">L&apos;argent a été compté le {dayText(localDay(data.depart.date))} : avant ce jour, on ne sait pas ce qu&apos;il y avait.</p>}
          <div className="two-lists">
            {side("Entré", entries, "Rien n'est entré sur cette période.")}
            {side("Sorti", expenses, "Rien n'est sorti sur cette période.")}
          </div>
        </>
      )}
      {open?.kind === "operation" && <OperationWindow user={user} item={open.item} onClose={() => setOpen(null)} />}
      {open?.kind === "attente" && waiting && <WaitingWindow user={user} items={waiting.liste} total={waiting.montant} readable={readsExpenses} onClose={() => setOpen(null)} onChanged={journal.reload} />}
      {open?.kind === "depart" && <OpeningWindow current={data?.depart ?? null} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); journal.reload(); }} />}
      <ExpenseHost user={user} openId={open?.kind === "depense" ? open.id : null} onOpen={(id) => setOpen(id ? { kind: "depense", id } : null)} onChanged={journal.reload} />
    </div>
  );
}

function OperationWindow({ user, item, onClose }: { user: User | null; item: Operation; onClose: () => void }) {
  const place = recordPlace(user, item.fiche);
  const facts: Array<[string, ReactNode]> = [
    ["Montant", formatMoney(item.montant)],
    ["Date", dayText(localDay(item.date))],
    ["Pour", [item.nature, item.detail].filter(Boolean).join(" · ")],
  ];
  if (item.mode) facts.push(["Payé en", paymentModeLabel(item.mode)]);
  if (item.reference) facts.push(["Numéro", item.reference]);
  if (item.parNom) facts.push([item.sens === "ENTREE" ? "Reçu par" : "Écrit par", item.parNom]);
  return (
    <Modal title={item.libelle} onClose={onClose}>
      {item.nonRecu && <p className="notice warn"><span>Les finances disent ne pas avoir reçu cet argent de la caisse.</span></p>}
      {item.aConfirmer && <p className="notice"><span>Cet argent est encore à la caisse : les finances ne l&apos;ont pas confirmé.</span></p>}
      <Facts items={facts} />
      <div className="form-actions">
        <button type="button" className={place ? "secondary-button" : "primary-button compact"} onClick={onClose}>Fermer</button>
        {place && <button type="button" className="primary-button compact" onClick={() => navigateTo(place.path)}>{place.label}</button>}
      </div>
    </Modal>
  );
}

const STEPS: Record<string, string> = { SOUMISE: "Attend un accord", VALIDATION_FINALE: "Attend le deuxième accord", VALIDEE: "Acceptée", RECEPTIONNEE: "Livrée", FACTUREE: "Facture reçue", PAYEE_PARTIELLEMENT: "Payée en partie" };

/** Les dépenses demandées mais pas encore payées ; la liste reste ouverte sous celle qu'on regarde. */
function WaitingWindow({ user, items, total, readable, onClose, onChanged }: { user: User | null; items: Unpaid[]; total: number; readable: boolean; onClose: () => void; onChanged: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <>
      <Modal wide title="Dépenses pas encore payées" onClose={onClose}>
        <p className="quiet-note">Il faudra encore {formatMoney(total)} pour tout payer.</p>
        <ListRows faces={false} onOpen={readable ? (item) => setOpenId(item.id) : undefined} empty={<p>Tout est payé.</p>} items={items.map((item) => ({
          key: item.id, name: item.objet, detail: `${item.categorie} · demandée par ${item.demandeParNom}`, marks: [{ text: STEPS[item.statut] ?? item.statut, tone: item.statut === "SOUMISE" || item.statut === "VALIDATION_FINALE" ? "wait" : "off" }], amount: formatMoney(item.reste), row: item,
        }))} />
      </Modal>
      <ExpenseHost user={user} openId={openId} onOpen={setOpenId} onChanged={onChanged} />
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
        <p className="quiet-note">Combien l&apos;école avait-elle le matin de ce jour ? Comptez la caisse et regardez le solde de la banque et du téléphone.</p>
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
