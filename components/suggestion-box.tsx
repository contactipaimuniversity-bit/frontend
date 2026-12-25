"use client";

import { FormEvent, useState } from "react";
import { toast } from "@/components/feedback";
import { FormActions, Modal, send, useAction } from "@/components/ui-kit";

// Ouverte depuis « Aide » : chacun peut dire ce qui le gêne sur l'écran où il se
// trouve. L'administrateur lit ces remarques dans Réglages, « Idées reçues ».
export function SuggestionModal({ screen, onClose, onBack }: { screen: string; onClose: () => void; onBack?: () => void }) {
  const [text, setText] = useState("");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/suggestions", "POST", { page: window.location.pathname, ecran: screen, contenu: text.trim() }, true);
      toast("Merci, votre message est envoyé à l'administrateur.");
      onClose();
    });
  };
  return (
    <Modal title="Signaler un problème ou une idée" onClose={onClose} onBack={onBack}>
      <form className="entity-form suggestion-form" onSubmit={submit}>
        <p className="suggestion-where">Écran : <strong>{screen}</strong></p>
        <label>
          Votre message
          <textarea required autoFocus rows={6} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} placeholder="Ce qui vous gêne, ce qui manque, ce qui pourrait être plus simple…" />
        </label>
        <small className="suggestion-hint">Votre nom est joint au message. Seul l&apos;administrateur le lit.</small>
        {action.error && <p className="form-error">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!text.trim()} label="Envoyer" onCancel={onClose} />
      </form>
    </Modal>
  );
}
