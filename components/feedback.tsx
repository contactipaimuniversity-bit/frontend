"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { MISSING_APP_FILE_MESSAGE, isMissingAppFile } from "@/lib/app-version";
import { useBackCloses } from "@/lib/phone-back";

type ToastTone = "success" | "error" | "info";
type Toast = { id: number; message: string; tone: ToastTone };
type DialogRequest = {
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
  /** Demande un texte libre (ex. motif de suppression) avec une longueur minimale. */
  reason?: { label: string; minLength: number; placeholder?: string };
};
type PendingDialog = DialogRequest & { resolve: (value: string | boolean | null) => void };

const TOAST_EVENT = "ipaim-toast";
const DIALOG_EVENT = "ipaim-dialog";

let keptAt = 0;

/** Sans internet, un enregistrement attend sur l'appareil : on le dit une fois, même s'il en part plusieurs d'un seul geste. */
export function toastKept(message: string) {
  const recent = Date.now() - keptAt < 3000;
  keptAt = Date.now();
  if (!recent) toast(message, "info");
}

export function toast(message: string, tone: ToastTone = "success") {
  if (typeof window === "undefined") return;
  // L'écran croit que c'est fini alors que ça attend encore : un seul message, le bon.
  if (tone === "success" && Date.now() - keptAt < 1500) return;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { message, tone } }));
}

function openDialog(request: DialogRequest) {
  return new Promise<string | boolean | null>((resolve) => {
    window.dispatchEvent(new CustomEvent(DIALOG_EVENT, { detail: { ...request, resolve } }));
  });
}

/** Remplace window.confirm : résout à true si l'utilisateur confirme. */
export async function askConfirm(request: Omit<DialogRequest, "reason">) {
  return (await openDialog(request)) === true;
}

/** Remplace window.prompt : résout au texte saisi, ou null si annulé. */
export async function askReason(request: DialogRequest & { reason: NonNullable<DialogRequest["reason"]> }) {
  const result = await openDialog(request);
  return typeof result === "string" ? result : null;
}

export function FeedbackHost() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<PendingDialog | null>(null);
  const [reason, setReason] = useState("");
  const nextId = useRef(1);
  const confirmButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<{ message: string; tone: ToastTone }>).detail;
      const id = nextId.current++;
      // Fichier de l'application introuvable (page d'une ancienne version) : un message clair plutôt que l'erreur du navigateur.
      const message = detail.tone === "error" && isMissingAppFile(detail.message) ? MISSING_APP_FILE_MESSAGE : detail.message;
      setToasts((current) => [...current.slice(-3), { id, ...detail, message }]);
      window.setTimeout(
        () => setToasts((current) => current.filter((item) => item.id !== id)),
        detail.tone === "error" ? 7000 : 4000,
      );
    };
    const onDialog = (event: Event) => {
      setReason("");
      setDialog((event as CustomEvent<PendingDialog>).detail);
    };
    window.addEventListener(TOAST_EVENT, onToast);
    window.addEventListener(DIALOG_EVENT, onDialog);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      window.removeEventListener(DIALOG_EVENT, onDialog);
    };
  }, []);

  // Une case à corriger cachée sous « Plus de choix » : on la montre, sinon le bouton ne ferait rien.
  useEffect(() => {
    const show = (event: Event) => {
      for (let node = (event.target as Element).closest("details"); node; node = node.parentElement?.closest("details") ?? null) node.open = true;
    };
    document.addEventListener("invalid", show, true);
    return () => document.removeEventListener("invalid", show, true);
  }, []);

  useEffect(() => {
    if (!dialog) return;
    if (!dialog.reason) confirmButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      dialog.resolve(null);
      setDialog(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog]);

  const close = (value: string | boolean | null) => {
    dialog?.resolve(value);
    setDialog(null);
  };
  useBackCloses(() => close(null), Boolean(dialog));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!dialog) return;
    close(dialog.reason ? reason.trim() : true);
  };
  const reasonTooShort = Boolean(dialog?.reason && reason.trim().length < dialog.reason.minLength);

  return (
    <>
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((item) => (
          <div key={item.id} className={`toast ${item.tone}`}>
            <p>{item.message}</p>
            <button type="button" aria-label="Fermer la notification" onClick={() => setToasts((current) => current.filter((entry) => entry.id !== item.id))}>×</button>
          </div>
        ))}
      </div>
      {dialog && (
        <div className="modal-backdrop app-dialog-backdrop" onMouseDown={() => close(null)}>
          <form className="modal app-dialog" role="alertdialog" aria-modal="true" aria-labelledby="app-dialog-title" onMouseDown={(event) => event.stopPropagation()} onSubmit={submit}>
            <h3 id="app-dialog-title">{dialog.title}</h3>
            {dialog.message && <p>{dialog.message}</p>}
            {dialog.reason && (
              <label>
                {dialog.reason.label}
                <textarea autoFocus required={dialog.reason.minLength > 0} minLength={dialog.reason.minLength} maxLength={500} value={reason} placeholder={dialog.reason.placeholder} onChange={(event) => setReason(event.target.value)} />
              </label>
            )}
            <div className="form-actions">
              {/* « Annuler » à côté de « Annuler ce paiement » ferait hésiter. */}
              <button type="button" className="secondary-button" onClick={() => close(null)}>{/annul/i.test(dialog.confirmLabel ?? "") ? "Retour" : "Annuler"}</button>
              <button ref={confirmButton} type="submit" disabled={reasonTooShort} className={dialog.danger ? "danger-solid-button" : "primary-button compact"}>
                {dialog.confirmLabel ?? "Confirmer"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
