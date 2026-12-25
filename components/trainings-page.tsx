"use client";

import { FormEvent, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { FormActions, Modal, PageActions, send, useAction, useLoad } from "@/components/ui-kit";
import { PlaceField, useRemoval } from "@/components/website-page";
import { hasAccess } from "@/lib/access";
import { type Training, pageAddress, trainingLook } from "@/lib/trainings";
import { User } from "@/lib/types";

// Les cours en ligne que l'étudiant trouve dans son application, sous « Formations ».
// On touche une ligne pour la corriger, un seul bouton en haut pour ajouter.

const TRAININGS = "/formations";

export function TrainingsPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const canEdit = hasAccess(user, "website", "edit");
  const list = useLoad<Training[]>(TRAININGS, refreshSignal);
  const [open, setOpen] = useState<Training | "new" | null>(null);
  const rows = list.data;
  return (
    <div className="content-scroll">
      <PageActions>
        {canEdit && <button type="button" className="primary-button" onClick={() => setOpen("new")}><Plus size={20} aria-hidden="true" /> Ajouter une formation</button>}
      </PageActions>
      {list.error ? <p className="notice warn">{list.error}</p> : (
        <ListRows faces={false} onOpen={canEdit ? setOpen : undefined} empty={<p>Aucune formation : la case « Formations » ne se montre pas aux étudiants.</p>}
          items={rows && rows.map((item): ListItem<Training> => ({ key: item.id, name: item.titre, detail: item.remarque ? `${item.organisme}. ${item.remarque}` : item.organisme, row: item }))} />
      )}
      {open && <TrainingWindow item={open === "new" ? null : open} all={rows ?? []} onClose={() => setOpen(null)} onSaved={(saved) => { list.setData(saved); setOpen(null); }} />}
    </div>
  );
}

function TrainingWindow({ item, all, onClose, onSaved }: { item: Training | null; all: Training[]; onClose: () => void; onSaved: (rows: Training[]) => void }) {
  const [form, setForm] = useState({ lien: item?.lien ?? "", titre: item?.titre ?? "", organisme: item?.organisme ?? "", remarque: item?.remarque ?? "" });
  const before = item ? all.findIndex((entry) => entry.id === item.id) : 0;
  const [place, setPlace] = useState(before);
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const remove = useRemoval(`${TRAININGS}/${item?.id}`, item?.titre ?? "", "Les étudiants ne verront plus cette formation.", onSaved, action);
  const page = pageAddress(form.lien);
  const look = trainingLook(form.titre);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const rows = await send<Training[]>(item ? `${TRAININGS}/${item.id}` : TRAININGS, item ? "PATCH" : "POST", { ...form, ...(place === before ? {} : { place: place + 1 }) }, true);
      toast(item ? "C'est enregistré." : "Les étudiants la voient maintenant.");
      onSaved(rows);
    });
  };
  return (
    <Modal title={item ? "Corriger une formation" : "Ajouter une formation"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Adresse du cours
          <input required inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={500} placeholder="Collez ici l'adresse de la page" value={form.lien} onChange={(event) => set({ lien: event.target.value })} />
          <small>{page ? <a className="link-button" href={page} target="_blank" rel="noreferrer">Ouvrir cette page pour vérifier</a> : "Ouvrez le cours sur internet, puis copiez l'adresse écrite tout en haut."}</small>
        </label>
        <label>Titre<input required maxLength={90} placeholder="Exemple : Programmer avec Python" value={form.titre} onChange={(event) => set({ titre: event.target.value })} /></label>
        <div className="form-grid">
          <label>Qui donne le cours<input required maxLength={40} placeholder="Exemple : Microsoft" value={form.organisme} onChange={(event) => set({ organisme: event.target.value })} /></label>
          <label>Prix et durée (facultatif)<input maxLength={40} placeholder="Exemple : Gratuit, 6 heures" value={form.remarque} onChange={(event) => set({ remarque: event.target.value })} /></label>
        </div>
        {item && <PlaceField count={all.length} value={place} onChange={setPlace} />}
        <figure className={`training-view t-${look.tone}`}>
          <figcaption>Ce que l&apos;étudiant verra</figcaption>
          <div>
            <look.icon aria-hidden="true" />
            <p><small>{form.organisme || "Qui donne le cours"}</small><strong>{form.titre || "Titre"}</strong>{form.remarque && <span>{form.remarque}</span>}</p>
          </div>
        </figure>
        {item && <p className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Supprimer cette formation</button></p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={item ? "Enregistrer" : "Montrer aux étudiants"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
