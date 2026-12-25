"use client";

import { useState } from "react";
import { BellOff, BellRing } from "lucide-react";
import { Sheet } from "@/components/etudiant/student-ui";
import { studentPost, useStudentResource } from "@/lib/student-api";
import { disablePush, enablePush, testPush, usePush } from "@/lib/student-push";

const failed = (failure: unknown) => (failure instanceof Error ? failure.message : "Ça n'a pas marché. Réessaie dans un instant.");

/** Profil : les notifications de ce téléphone, un interrupteur par sorte de message. */
export function NotificationsSetting() {
  const push = usePush();
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage(success ? { tone: "ok", text: success } : null);
    } catch (failure) {
      setMessage({ tone: "bad", text: failed(failure) });
    } finally {
      setBusy(false);
    }
  };

  const blocked = push.support === "ok" && push.permission === "denied";
  const detail = !push.ready ? "…"
    : push.support === "ios-install" ? "Installe d'abord l'application."
    : push.support === "unsupported" ? "Ce navigateur ne les accepte pas."
    : blocked ? "Ton téléphone les bloque."
    : push.subscribed ? "Ce téléphone te prévient."
    : "Ce téléphone ne te prévient pas.";

  return (
    <section className="stu-notify-setting">
      <div className="stu-notify-row">
        <span className="stu-notify-icon">{push.subscribed ? <BellRing size={20} aria-hidden="true" /> : <BellOff size={20} aria-hidden="true" />}</span>
        <div>
          <strong>Notifications</strong>
          <p>{detail}</p>
        </div>
        {push.ready && push.support === "ok" && !blocked && <Switch label="Notifications" on={push.subscribed} disabled={busy} onToggle={() => void run(push.subscribed ? disablePush : enablePush, "")} />}
        {blocked && <button type="button" className="stu-link" onClick={() => setHelp(true)}>Que faire ?</button>}
      </div>
      {push.subscribed && <ReminderToggles />}
      {push.subscribed && <button type="button" className="stu-link" disabled={busy} onClick={() => void run(testPush, "Un essai vient de partir : regarde tes notifications.")}>Faire un essai</button>}
      {message && <p className={message.tone === "ok" ? "stu-form-ok" : "stu-form-error"} role="status">{message.text}</p>}
      {help && (
        <Sheet title="Débloquer les notifications" onClose={() => setHelp(false)}>
          <div className="stu-steps">
            <ol>
              <li>Ouvre les réglages de ton téléphone, puis « Applications ».</li>
              <li>Choisis IPAIM (ou Chrome), puis « Notifications ».</li>
              <li>Autorise-les, puis reviens ici.</li>
            </ol>
          </div>
        </Sheet>
      )}
    </section>
  );
}

function Switch({ label, on, disabled = false, onToggle }: { label: string; on: boolean; disabled?: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`stu-switch${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onToggle}>
      <span />
    </button>
  );
}

type ReminderPrefs = { rappelsCours: boolean; rappelsPaiement: boolean };

/** Rappels automatiques : chacun se coupe sans toucher aux messages de l'école. */
function ReminderToggles() {
  const prefs = useStudentResource<ReminderPrefs>("/etudiant/moi/notifications/preferences");
  const [local, setLocal] = useState<ReminderPrefs | null>(null);
  const [error, setError] = useState("");
  const value = local ?? prefs.data;
  if (!value) return null;

  const toggle = async (key: keyof ReminderPrefs) => {
    const next = { ...value, [key]: !value[key] };
    setLocal(next);
    setError("");
    try {
      setLocal(await studentPost<ReminderPrefs>("/etudiant/moi/notifications/preferences", { [key]: next[key] }));
    } catch (failure) {
      setLocal(value);
      setError(failed(failure));
    }
  };

  const rows: Array<[keyof ReminderPrefs, string, string]> = [
    ["rappelsCours", "Avant un cours", "15 minutes avant."],
    ["rappelsPaiement", "Avant un paiement", "Une semaine avant la date, puis la veille."],
  ];
  return (
    <div className="stu-reminders">
      {rows.map(([key, title, detail]) => (
        <div key={key} className="stu-notify-row">
          <div>
            <strong>{title}</strong>
            <p>{detail}</p>
          </div>
          <Switch label={title} on={value[key]} onToggle={() => void toggle(key)} />
        </div>
      ))}
      {error && <p className="stu-form-error" role="alert">{error}</p>}
    </div>
  );
}
