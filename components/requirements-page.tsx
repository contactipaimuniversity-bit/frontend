"use client";

import { FormEvent, useState } from "react";
import { Plus } from "lucide-react";
import { askReason, toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { ListItem, ListRows } from "@/components/student-rows";
import { FormActions, LoadingBlock, Modal, PageActions, PillChoice, send, useAction, useAutoOpen, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { CatalogElement, User, formatMoney } from "@/lib/types";

// Ce qu'on demande à un nouvel étudiant : des pièces, des fournitures, des frais.
// Chaque dossier ouvert reprend cette liste tout seul.

const GROUPS = [
  { key: "DOCUMENT", title: "Pièces à apporter", choice: "Une pièce à apporter" },
  { key: "FOURNITURE", title: "Fournitures", choice: "Une fourniture" },
  { key: "FRAIS", title: "Frais à payer", choice: "Un frais à payer" },
] as const;
const WHO = [{ value: "TOUS", label: "Tout le monde" }, { value: "BOURSE", label: "Boursiers" }, { value: "INSCRIPTION_DIRECTE", label: "Sans bourse" }];
const WHEN = [{ value: "TOUS", label: "Toutes" }, { value: "PREMIERE_ANNEE", label: "La première" }, { value: "DEUXIEME_ANNEE", label: "La deuxième" }, { value: "DEUXIEME_ANNEE_PLUS", label: "À partir de la deuxième" }];
const YEAR_WORDS: Record<string, string> = { PREMIERE_ANNEE: "en première année", DEUXIEME_ANNEE: "en deuxième année", DEUXIEME_ANNEE_PLUS: "à partir de la deuxième année" };

const audience = (item: CatalogElement) => [WHO.find((choice) => choice.value === item.contexte)?.label ?? "Tout le monde", YEAR_WORDS[item.niveauApplicable]].filter(Boolean).join(", ");
const folders = (total: number) => (total > 1 ? `${total} dossiers l'ont déjà` : "1 dossier l'a déjà");

export function RequirementsPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const canEdit = hasAccess(user, "references", "edit");
  const list = useLoad<CatalogElement[]>("/elements-requis", refreshSignal);
  const [open, setOpen] = useState<CatalogElement | "nouvelle" | null>(null);
  useAutoOpen("nouveau", () => canEdit && setOpen("nouvelle"));
  const rows = list.data ?? [];
  return (
    <div className="content-scroll">
      <PageActions>{canEdit && <button type="button" className="primary-button compact" onClick={() => setOpen("nouvelle")}><Plus size={18} aria-hidden="true" /> Ajouter</button>}</PageActions>
      {list.error && <p className="notice warn">{list.error}</p>}
      {!list.data && !list.error && <LoadingBlock lines={8} />}
      {list.data && !rows.length && <div className="list-empty"><p>Rien n&apos;est demandé pour l&apos;instant. Ajoutez une première pièce, par exemple « Copie du bac ».</p></div>}
      {GROUPS.map((group) => {
        const items = rows.filter((item) => item.categorie === group.key);
        return items.length > 0 && (
          <section className="list-group" key={group.key}>
            <h2>{group.title} <b>{items.length}</b></h2>
            <ListRows faces={false} onOpen={canEdit ? setOpen : undefined} empty={null}
              items={items.map((item): ListItem<CatalogElement> => ({ key: item.id, name: item.nom, detail: audience(item), amount: Number(item.montantAttendu) > 0 ? formatMoney(item.montantAttendu ?? 0) : undefined, marks: item.obligatoire ? [] : [{ text: "Facultatif", tone: "off" }], row: item }))} />
          </section>
        );
      })}
      {open && <RequirementModal item={open === "nouvelle" ? null : open} onClose={() => setOpen(null)} onSaved={list.reload} />}
    </div>
  );
}

function RequirementModal({ item, onClose, onSaved }: { item: CatalogElement | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    categorie: item?.categorie ?? "DOCUMENT",
    nom: item?.nom ?? "",
    contexte: item?.contexte ?? "TOUS",
    niveauApplicable: item?.niveauApplicable ?? "TOUS",
    obligatoire: item?.obligatoire ?? true,
    montantAttendu: item?.montantAttendu ? String(Number(item.montantAttendu)) : "",
  });
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const fee = form.categorie === "FRAIS";
  const used = item?._count?.elementsDossier ?? 0;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send(item ? `/elements-requis/${item.id}` : "/elements-requis", item ? "PATCH" : "POST", { ...form, montantAttendu: fee ? form.montantAttendu || null : null }, true);
      toast(item ? "Enregistré." : `« ${form.nom.trim()} » sera demandé aux prochaines inscriptions.`);
      onSaved();
      onClose();
    });
  };
  const remove = async () => {
    if (!item) return;
    const motif = await askReason({ title: `Ne plus demander « ${item.nom} » ?`, message: `${used ? `${folders(used)} : « ${item.nom} » en disparaît. L'argent déjà payé reste noté.` : "Aucun dossier ne l'utilise."} On peut revenir en arrière depuis la corbeille.`, confirmLabel: "Ne plus demander", danger: true, reason: { label: "Pourquoi ?", minLength: 5, placeholder: "Exemple : cette pièce n'est plus utile" } });
    if (!motif) return;
    void action.run(async () => {
      await send(`/elements-requis/${item.id}`, "DELETE", { motif }, true);
      toast(`« ${item.nom} » n'est plus demandé.`);
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={item ? item.nom : "Que faut-il demander ?"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <PillChoice label="C'est" value={form.categorie} onChange={(categorie) => set({ categorie })} choices={GROUPS.map((group) => ({ value: group.key, label: group.choice }))} />
        <label>Nom<input required autoFocus={!item} value={form.nom} onChange={(event) => set({ nom: event.target.value })} placeholder={fee ? "Exemple : Frais d'inscription" : form.categorie === "FOURNITURE" ? "Exemple : 2 rames de papier" : "Exemple : Copie du bac"} /></label>
        {fee && <label>Combien ? (F)<MoneyInput required value={form.montantAttendu} onChange={(montantAttendu) => set({ montantAttendu })} />{used > 0 && <small>{folders(used)} : ils gardent l&apos;ancien prix. Le nouveau vaut pour les suivants.</small>}</label>}
        <PillChoice label="Pour qui ?" value={form.contexte} onChange={(contexte) => set({ contexte })} choices={WHO} />
        <PillChoice label="En quelle année ?" value={form.niveauApplicable} onChange={(niveauApplicable) => set({ niveauApplicable })} choices={WHEN} />
        {!fee && <label className="check-line"><input type="checkbox" checked={!form.obligatoire} onChange={(event) => set({ obligatoire: !event.target.checked })} /><span>Facultatif<small>C&apos;est écrit à côté sur le reçu.</small></span></label>}
        {item && <div><button type="button" className="link-button danger" onClick={() => void remove()}>Ne plus demander</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={item ? "Enregistrer" : "Ajouter"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
