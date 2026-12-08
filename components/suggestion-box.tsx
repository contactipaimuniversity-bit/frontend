"use client";

import { FormEvent, useState } from "react";
import { createPortal } from "react-dom";
import { MessageSquarePlus } from "lucide-react";
import { toast } from "@/components/feedback";
import { FormActions, Modal, send, useAction } from "@/components/ui-kit";

// Bouton flottant, à côté de l'Assistant : chacun peut laisser une remarque sur
// l'écran où il se trouve. L'administrateur les lit dans Administration > Suggestions.
export function SuggestionButton({ screen }: { screen: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="suggestion-fab" onClick={() => setOpen(true)} aria-label="Faire une suggestion sur cette page" title="Faire une suggestion sur cette page">
        <MessageSquarePlus size={22} aria-hidden="true" focusable="false" />
      </button>
      {/* Hors du conteneur flottant : sinon la fenêtre resterait sous la barre du haut. */}
      {open && createPortal(<SuggestionModal screen={screen} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function SuggestionModal({ screen, onClose }: { screen: string; onClose: () => void }) {
  const [text, setText] = useState("");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/suggestions", "POST", { page: window.location.pathname, ecran: screen, contenu: text.trim() }, true);
      toast("Merci, votre suggestion a été transmise à l'administration.");
      onClose();
    });
  };
  return (
    <Modal title="Une suggestion sur cette page" onClose={onClose}>
      <form className="entity-form suggestion-form" onSubmit={submit}>
        <p className="suggestion-where">Page : <strong>{screen}</strong></p>
        <label>
          Votre remarque
          <textarea required autoFocus rows={6} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} placeholder="Ce qui vous gêne, ce qui manque, ce qui pourrait être plus simple…" />
        </label>
        <small className="suggestion-hint">Votre nom est joint à la suggestion. Seul l&apos;administrateur la lit.</small>
        {action.error && <p className="form-error">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!text.trim()} label="Envoyer" onCancel={onClose} />
      </form>
    </Modal>
  );
}
