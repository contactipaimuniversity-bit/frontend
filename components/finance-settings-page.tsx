"use client";

import { FormEvent, useState } from "react";
import { Plus } from "lucide-react";
import { BudgetYearModal, CategoryModal } from "@/components/budget-windows";
import { SupplierModal } from "@/components/expense-request";
import { toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { ListItem, ListRows } from "@/components/student-rows";
import { LoadingBlock, PageActions, SearchBox, send, useAction, useAutoOpen, useLoad, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { navigateTo } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { ExpenseCategory, FinanceRules, FiscalYear, Supplier, User, formatDate } from "@/lib/types";
import { phoneText } from "@/lib/words";

// Les réglages des dépenses. Un sujet par page : on touche une ligne pour la
// corriger, un bouton en haut pour ajouter.

type Section = "categories" | "fournisseurs" | "exercices" | "regles";
type SectionProps = { canEdit: boolean; signal: number };

export function FinanceSettingsPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const canEdit = hasAccess(user, "finance-settings", "edit");
  const [section] = useSection<Section>(["categories", "fournisseurs", "exercices", "regles"]);
  const props = { canEdit, signal: refreshSignal };
  return (
    <div className="content-scroll">
      {section === "categories" && <Categories {...props} />}
      {section === "fournisseurs" && <Suppliers {...props} />}
      {section === "exercices" && <Years {...props} />}
      {section === "regles" && <Rules user={user} {...props} />}
    </div>
  );
}

const AddButton = ({ onClick, children }: { onClick: () => void; children: string }) => <button type="button" className="primary-button compact" onClick={onClick}><Plus size={18} aria-hidden="true" /> {children}</button>;
const off = (active: boolean) => (active ? [] : [{ text: "Plus proposé", tone: "off" as const }]);

function Categories({ canEdit, signal }: SectionProps) {
  const list = useLoad<ExpenseCategory[]>("/finances/categories", signal);
  const [open, setOpen] = useState<ExpenseCategory | "nouvelle" | null>(null);
  useAutoOpen("nouveau", () => setOpen("nouvelle"));
  return (
    <>
      <PageActions>{canEdit && <AddButton onClick={() => setOpen("nouvelle")}>Ajouter une catégorie</AddButton>}</PageActions>
      {list.error && <p className="notice warn">{list.error}</p>}
      <ListRows faces={false} onOpen={canEdit ? setOpen : undefined} empty={<p>Aucune catégorie pour l&apos;instant.</p>}
        items={list.data?.map((item): ListItem<ExpenseCategory> => ({ key: item.id, name: item.nom, detail: item.livraisonRequise ? "Avec une livraison à recevoir" : "Sans livraison", marks: off(item.actif), row: item })) ?? (list.error ? [] : null)} />
      {open && <CategoryModal category={open === "nouvelle" ? undefined : open} onClose={() => setOpen(null)} onSaved={list.reload} />}
    </>
  );
}

function Suppliers({ canEdit, signal }: SectionProps) {
  const list = useLoad<Supplier[]>("/finances/fournisseurs", signal);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Supplier | "nouveau" | null>(null);
  useAutoOpen("nouveau", () => setOpen("nouveau"));
  const { rows: shown, near } = searchIn(list.data, query, (item) => [item.nom, item.telephone]);
  return (
    <>
      <PageActions>{canEdit && <AddButton onClick={() => setOpen("nouveau")}>Ajouter un fournisseur</AddButton>}</PageActions>
      {(list.data?.length ?? 0) > 8 && <div className="list-tools"><SearchBox value={query} onChange={setQuery} placeholder="Chercher un fournisseur" near={near} /></div>}
      {list.error && <p className="notice warn">{list.error}</p>}
      <ListRows faces={false} onOpen={canEdit ? setOpen : undefined} empty={<p>{query ? "Aucun fournisseur à ce nom." : "Aucun fournisseur pour l'instant. On peut aussi l'ajouter en demandant une dépense."}</p>}
        items={shown?.map((item): ListItem<Supplier> => ({ key: item.id, name: item.nom, detail: [phoneText(item.telephone), item.email].filter(Boolean).join(", ") || "Pas de téléphone", marks: off(item.actif), row: item })) ?? (list.error ? [] : null)} />
      {open && <SupplierModal supplier={open === "nouveau" ? undefined : open} onClose={() => setOpen(null)} onSaved={list.reload} />}
    </>
  );
}

function Years({ canEdit, signal }: SectionProps) {
  const list = useLoad<FiscalYear[]>("/finances/exercices", signal);
  const [open, setOpen] = useState<FiscalYear | "nouvelle" | null>(null);
  const [now] = useState(() => new Date().toISOString());
  useAutoOpen("nouveau", () => setOpen("nouvelle"));
  const state = (year: FiscalYear) => (year.cloture ? { text: "Terminée", tone: "off" as const } : year.dateDebut > now ? { text: "Pas commencée", tone: "wait" as const } : year.dateFin < now ? { text: "Finie, à terminer", tone: "wait" as const } : { text: "En cours", tone: "ok" as const });
  return (
    <>
      <PageActions>{canEdit && list.data && <AddButton onClick={() => setOpen("nouvelle")}>Ouvrir une année</AddButton>}</PageActions>
      {list.error && <p className="notice warn">{list.error}</p>}
      <ListRows faces={false} onOpen={canEdit ? setOpen : undefined} empty={<p>Aucune année de budget. Ouvrez-la pour que les demandes de dépense puissent partir.</p>}
        items={list.data?.map((item): ListItem<FiscalYear> => ({ key: item.id, name: `Budget ${item.libelle}`, detail: `Du ${formatDate(item.dateDebut)} au ${formatDate(item.dateFin)}`, marks: [state(item)], row: item })) ?? (list.error ? [] : null)} />
      {open && <BudgetYearModal year={open === "nouvelle" ? undefined : open} known={list.data ?? []} onClose={() => setOpen(null)} onSaved={list.reload} />}
    </>
  );
}

// ---------- Qui donne son accord ----------

const ALWAYS = [
  "Valider une dépense veut dire que l'argent est sorti : elle s'écrit aussitôt dans le livre des comptes, au jour choisi.",
  "Ce que note la personne qui tient les finances est déjà payé et n'attend l'accord de personne.",
  "Les autres ne peuvent pas accepter ce qu'ils ont demandé eux-mêmes.",
  "Les deux accords viennent toujours de deux personnes différentes.",
  "Une demande part avec son devis, sa lettre et la raison de la dépense.",
  "On ne paie jamais plus que le montant accepté.",
  "Une dépense annulée quitte le livre des comptes, mais reste dans la liste avec la raison.",
];

function Rules({ user, canEdit, signal }: SectionProps & { user: User | null }) {
  const rules = useLoad<FinanceRules>("/finances/parametres", signal);
  const [draft, setDraft] = useState<Partial<FinanceRules> | null>(null);
  const action = useAction();
  if (!rules.data) return rules.error ? <p className="notice warn">{rules.error}</p> : <LoadingBlock lines={6} />;
  const current = { ...rules.data, ...draft };
  const set = (change: Partial<FinanceRules>) => setDraft({ ...draft, ...change });
  const save = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/finances/parametres", "PATCH", { seuilDoubleValidation: current.seuilDoubleValidation, budgetBloquant: current.budgetBloquant }, true);
      toast("Règles enregistrées. Elles valent pour les prochaines demandes.");
      setDraft(null);
      rules.reload();
    });
  };
  const people = (names: string[]) => (names.length ? names.join(", ") : <span className="tone-bad">Personne pour l&apos;instant</span>);
  const { finances, accord, deuxiemeAccord, paiement } = current.qui;
  // Ceux qui n'ont que la moitié du travail ; le plus souvent, il n'y en a pas.
  const [approveOnly, payOnly] = [accord, paiement].map((names) => names.filter((name) => !finances.includes(name)));
  return (
    <form className="entity-form rules-form" onSubmit={save}>
      <section className="sheet-part">
        <h2>Qui fait quoi</h2>
        <dl className="facts one">
          <div><dt>Tiennent les finances : ils valident et paient, pour eux et pour tout le monde</dt><dd>{people(finances)}</dd></div>
          {approveOnly.length > 0 && <div><dt>Donnent seulement leur accord</dt><dd>{people(approveOnly)}</dd></div>}
          {payOnly.length > 0 && <div><dt>Paient seulement</dt><dd>{people(payOnly)}</dd></div>}
          <div><dt>Donnent le deuxième accord</dt><dd>{people(deuxiemeAccord)}</dd></div>
        </dl>
        {user?.role === "admin" && <div><button type="button" className="link-button" onClick={() => navigateTo("/parametres/utilisateurs")}>Changer les droits d&apos;une personne</button></div>}
      </section>
      <fieldset disabled={!canEdit}>
        <section className="sheet-part">
          <h2>Règles</h2>
          <label>Deux accords à partir de (F)<MoneyInput required value={String(current.seuilDoubleValidation).replace(/\.00$/, "")} onChange={(seuilDoubleValidation) => set({ seuilDoubleValidation })} /><small>Pour ce que les autres demandent. En dessous, un seul accord suffit.</small></label>
          <label className="check-line"><input type="checkbox" checked={current.budgetBloquant} onChange={(event) => set({ budgetBloquant: event.target.checked })} /><span>Bloquer les demandes qui dépassent le budget<small>Sinon elles partent, marquées « Dépasse le budget », et il faut deux accords.</small></span></label>
        </section>
      </fieldset>
      <details className="sheet-more"><summary>Ce que le système fait toujours</summary><ul className="plain-list">{ALWAYS.map((line) => <li key={line}>{line}</li>)}</ul></details>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {canEdit && draft && <div className="form-actions"><button type="button" className="secondary-button" disabled={action.busy} onClick={() => setDraft(null)}>Annuler</button><button type="submit" className="primary-button compact" disabled={action.busy}>{action.busy ? "Enregistrement…" : "Enregistrer les règles"}</button></div>}
    </form>
  );
}
