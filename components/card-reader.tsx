"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { Camera, CircleAlert, CircleCheck } from "lucide-react";
import { CameraScanner } from "@/components/camera-scanner";

// Lire une carte, d'étudiant ou d'employé, de la même façon : le lecteur
// « tape » le code tout seul, ou la caméra de l'appareil le voit.

export function CardReader({ label, extract, busy, last, onCode }: {
  /** Ce qu'on demande : « Scannez la carte de l'étudiant ». */
  label: string;
  /** Ne garde que les codes des cartes attendues ; les autres sont ignorés par la caméra. */
  extract: (raw: string) => string | null;
  busy: boolean;
  /** Change à chaque carte lue : le champ reprend alors le curseur pour la suivante. */
  last: string | undefined;
  onCode: (raw: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [camera, setCamera] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, [last]);
  const read = (raw: string) => { setDraft(""); if (raw.trim()) onCode(raw); };
  return (
    <>
      <form className="card-reader" onSubmit={(event) => { event.preventDefault(); read(draft); }}>
        <input ref={input} aria-label={label} placeholder={label} value={draft} onChange={(event) => setDraft(event.target.value)} autoComplete="off" spellCheck={false} />
        {draft.trim() ? <button className="primary-button compact" disabled={busy}>Lire ce code</button> : <button type="button" className="secondary-button" onClick={() => setCamera(true)}><Camera size={18} aria-hidden="true" /> Utiliser la caméra</button>}
      </form>
      {camera && <CameraScanner title={label} hint="Placez le carré noir et blanc de la carte devant la caméra. Elle est lue toute seule." extract={extract} onClose={() => setCamera(false)} onCode={(code) => { setCamera(false); read(code); }} />}
    </>
  );
}

/** La réponse, en grand : vert, tout va bien ; rouge, il y a quelque chose à voir. */
export function CardAnswer({ good, title, text, face, children }: { good: boolean; title: string; text?: string; face?: ReactNode; children?: ReactNode }) {
  return (
    <section className={`card-answer ${good ? "ok" : "bad"}`} aria-live="assertive">
      <header>{good ? <CircleCheck size={40} aria-hidden="true" /> : <CircleAlert size={40} aria-hidden="true" />}<div><h2>{title}</h2>{text && <p>{text}</p>}</div></header>
      {(face || children) && <div className="card-answer-body">{face}<div>{children}</div></div>}
    </section>
  );
}

export type Passage = { at: string; good: boolean; text: string };
/** Les cartes lues juste avant, au cas où l'une serait passée trop vite. */
export function LastCards({ passages }: { passages: Passage[] }) {
  if (!passages.length) return null;
  return (
    <details className="sheet-more">
      <summary>Voir les cartes d&apos;avant</summary>
      <ul className="unit-lines money">
        {passages.map((passage) => <li key={passage.at}><span><strong className={passage.good ? undefined : "tone-bad"}>{passage.text}</strong></span><small>{new Date(passage.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</small></li>)}
      </ul>
    </details>
  );
}
