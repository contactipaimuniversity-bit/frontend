"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/feedback";
import { isMissingAppFile, reloadIfNewVersion } from "@/lib/app-version";
import { useBackCloses } from "@/lib/phone-back";
import { PRINT_EVENT, PrintProgress, canSend, keepFile, printFile } from "@/lib/print-progress";

type State = { phase: "preparing"; label: string } | { phase: "ready"; url: string; file: File; note?: string; send: boolean } | { phase: "failed"; message: string } | { phase: "updating" } | null;

const DEFAULT_LABEL = "Préparation du document…";
const MISSING_FILE_MESSAGE = "Une partie de l'application nécessaire à ce document n'a pas pu être téléchargée. Vérifiez la connexion internet, puis réessayez.";

const keep = (url: string, file: File) => { keepFile(url, file.name); toast("La copie est dans vos « Téléchargements »."); };

// La fenêtre commune à toutes les impressions : préparation, document prêt, ou erreur.
export function PrintProgressHost() {
  const [state, setState] = useState<State>(null);
  const active = useRef(false);

  useEffect(() => {
    // Le moteur PDF se télécharge au premier clic. Une page ouverte avant une mise
    // en ligne le demande sous un nom qui n'existe plus : on passe à la nouvelle
    // version au lieu d'afficher l'erreur technique.
    const fail = (message: string) => {
      active.current = false;
      if (!isMissingAppFile(message)) {
        setState({ phase: "failed", message });
        return;
      }
      setState({ phase: "updating" });
      void reloadIfNewVersion().then(
        (reloading) => { if (!reloading) setState({ phase: "failed", message: MISSING_FILE_MESSAGE }); },
        () => setState({ phase: "failed", message: MISSING_FILE_MESSAGE }),
      );
    };
    const onPrint = (event: Event) => {
      const detail = (event as CustomEvent<PrintProgress>).detail;
      if (detail.phase === "start") {
        active.current = true;
        setState((current) => ({ phase: "preparing", label: detail.label ?? (current?.phase === "preparing" ? current.label : DEFAULT_LABEL) }));
      } else if (detail.phase === "end") {
        // Déjà prêt ou en erreur : on garde le message ; encore en préparation : rien n'a été produit.
        if (active.current) { active.current = false; setState(null); }
      } else if (detail.phase === "ready") {
        active.current = false;
        const send = canSend(detail.file);
        if (detail.keep && !send) { keep(detail.url, detail.file); setState(null); }
        else if (detail.now && !send) { printFile(detail.url); setState(null); }
        else setState({ phase: "ready", url: detail.url, file: detail.file, note: detail.note, send });
      } else if (detail.phase === "failed" || active.current) {
        fail(detail.message);
      }
    };
    // Une erreur annoncée pendant une préparation (par l'écran qui imprime) la termine.
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<{ message: string; tone: string }>).detail;
      if (!active.current || detail.tone !== "error") return;
      fail(detail.message);
    };
    window.addEventListener(PRINT_EVENT, onPrint);
    window.addEventListener("ipaim-toast", onToast);
    return () => {
      window.removeEventListener(PRINT_EVENT, onPrint);
      window.removeEventListener("ipaim-toast", onToast);
    };
  }, []);

  useEffect(() => {
    if (!state || state.phase === "preparing") return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setState(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state]);

  const close = () => setState(null);
  useBackCloses(close, state?.phase === "ready" || state?.phase === "failed");
  if (!state) return null;
  return (
    <div className="modal-backdrop app-dialog-backdrop print-progress-backdrop">
      <div className="modal app-dialog print-progress" role="alertdialog" aria-modal="true" aria-live="polite" aria-labelledby="print-progress-title">
        {state.phase === "preparing" && (
          <>
            <span className="print-progress-spinner" aria-hidden="true" />
            <h3 id="print-progress-title">{state.label}</h3>
            <p>Quelques secondes : gardez cette page ouverte.</p>
            <div className="form-actions"><button type="button" className="secondary-button" onClick={close}>Masquer</button></div>
          </>
        )}
        {state.phase === "ready" && (
          <>
            <span className="print-progress-done" aria-hidden="true">✓</span>
            <h3 id="print-progress-title">Le document est prêt</h3>
            {state.note && !state.send && <p>{state.note}</p>}
            <p>Vous pouvez aussi en <button type="button" className="link-button" onClick={() => keep(state.url, state.file)}>garder une copie</button>.</p>
            <div className="form-actions">
              <button type="button" className="secondary-button" onClick={close}>Fermer</button>
              <button type="button" className="secondary-button" onClick={() => window.open(state.url, "_blank", "noopener")}>Voir</button>
              {state.send
                // Refermer le choix de l'application ramène ici : rien à dire.
                ? <button type="button" className="primary-button compact" autoFocus onClick={() => void navigator.share({ files: [state.file] }).then(close, () => undefined)}>Envoyer</button>
                : <button type="button" className="primary-button compact" autoFocus onClick={() => { printFile(state.url); close(); }}>Imprimer</button>}
            </div>
          </>
        )}
        {state.phase === "updating" && (
          <>
            <span className="print-progress-spinner" aria-hidden="true" />
            <h3 id="print-progress-title">Mise à jour de l&apos;application…</h3>
            <p>Cette page date d&apos;une version précédente de l&apos;application. Elle se recharge pour passer à la nouvelle : relancez ensuite l&apos;impression.</p>
          </>
        )}
        {state.phase === "failed" && (
          <>
            <span className="print-progress-failed" aria-hidden="true">!</span>
            <h3 id="print-progress-title">Le document n&apos;a pas pu être préparé</h3>
            <p>{state.message}</p>
            <div className="form-actions"><button type="button" className="primary-button compact" autoFocus onClick={close}>Fermer</button></div>
          </>
        )}
      </div>
    </div>
  );
}
