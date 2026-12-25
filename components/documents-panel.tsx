"use client";

import { FormEvent, useState } from "react";
import { FilePlus2 } from "lucide-react";
import { askReason, toast } from "@/components/feedback";
import { FileField } from "@/components/file-field";
import { ListItem, ListRows } from "@/components/student-rows";
import { FormActions, Modal, send, useAction, useLoad } from "@/components/ui-kit";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/types";

// Les papiers scannés d'un dossier, étudiant ou employé : on touche une ligne
// pour ouvrir le papier, un bouton pour en ajouter un.

type Target = "PERSONNE" | "DEMANDE_BOURSE" | "INSCRIPTION" | "EMPLOYE";
type Paper = { id: string; categorie: string; nom: string; url: string; ajouteParNom: string; date: string };

const OTHER = "autre";

export function DocumentsPanel({ target, id, canEdit, suggestions = [] }: { target: Target; id: string; canEdit: boolean; suggestions?: string[] }) {
  const path = `/documents/${target}/${id}`;
  const papers = useLoad<Paper[]>(path);
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const remove = async (paper: Paper) => {
    const motif = await askReason({ title: `Retirer « ${paper.categorie} » ?`, message: "Le papier ne sera plus dans le dossier.", confirmLabel: "Retirer", danger: true, reason: { label: "Pourquoi ?", minLength: 5, placeholder: "Mauvais papier, copie illisible…" } });
    if (motif) void action.run(async () => papers.setData(await send<Paper[]>(`/documents/${paper.id}`, "DELETE", { motif }, true)));
  };
  return (
    <>
      {(action.error || papers.error) && <p className="form-error" role="alert">{action.error || papers.error}</p>}
      <ListRows faces={false} onOpen={(paper) => window.open(paper.url, "_blank", "noopener")}
        items={papers.data?.map((paper): ListItem<Paper> => ({ key: paper.id, name: paper.categorie, detail: `${formatDate(paper.date)}, ajouté par ${paper.ajouteParNom}`, row: paper })) ?? (papers.error ? [] : null)}
        tail={(paper) => canEdit ? <button type="button" className="link-button danger row-link" disabled={action.busy} onClick={() => void remove(paper)}>Retirer</button> : null}
        empty={<p>Aucun papier scanné pour l&apos;instant.</p>} />
      {canEdit && <div className="sheet-links"><button type="button" className="secondary-button" onClick={() => setAdding(true)}><FilePlus2 size={18} aria-hidden="true" /> Ajouter un papier</button></div>}
      {adding && <PaperModal path={path} suggestions={suggestions} onClose={() => setAdding(false)} onSaved={papers.setData} />}
    </>
  );
}

function PaperModal({ path, suggestions, onClose, onSaved }: { path: string; suggestions: string[]; onClose: () => void; onSaved: (papers: Paper[]) => void }) {
  const [kind, setKind] = useState(suggestions.length ? "" : OTHER);
  const [other, setOther] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    void action.run(async () => {
      const form = new FormData();
      form.append("categorie", kind === OTHER ? other.trim() : kind);
      form.append("fichier", file);
      onSaved(await apiFetch<Paper[]>(path, { method: "POST", body: form, silent: true }));
      toast("Papier ajouté.");
      onClose();
    });
  };
  return (
    <Modal title="Ajouter un papier" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {suggestions.length > 0 && (
          <label>Quel papier ?
            <select required value={kind} onChange={(event) => setKind(event.target.value)}>
              <option value="">Choisir</option>
              {suggestions.map((name) => <option key={name} value={name}>{name}</option>)}
              <option value={OTHER}>Un autre papier</option>
            </select>
          </label>
        )}
        {kind === OTHER && <label>Nom du papier<input required minLength={2} autoComplete="off" value={other} onChange={(event) => setOther(event.target.value)} /></label>}
        <FileField label="Le papier" hint="Un PDF ou une photo bien lisible." required file={file} onChange={setFile} />
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label="Ajouter" onCancel={onClose} />
      </form>
    </Modal>
  );
}
