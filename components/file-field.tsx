"use client";

import { useRef, useState } from "react";
import { FileText, Paperclip } from "lucide-react";

// Joindre un papier, le même geste partout : un seul bouton, puis le nom du
// fichier choisi reste affiché. Sur un téléphone, on peut prendre la photo.

export const PAPER_TYPES = "application/pdf,image/jpeg,image/png,image/webp";
const LARGEST = 10 * 1024 * 1024;

export function FileField({ label, hint, file, current, required, accept = PAPER_TYPES, onChange }: {
  label: string;
  hint?: string;
  file: File | null;
  /** Le papier déjà joint, qu'on peut revoir ou remplacer. */
  current?: { nom: string; url: string } | null;
  required?: boolean;
  accept?: string;
  onChange: (file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [tooBig, setTooBig] = useState(false);
  const pick = (picked: File | null) => {
    if (!picked) return;
    const big = picked.size > LARGEST;
    setTooBig(big);
    if (!big) return onChange(picked);
    if (input.current) input.current.value = "";
  };
  const shown = file ?? current;
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="file-field" data-filled={shown ? true : undefined}>
        <input ref={input} type="file" accept={accept} aria-label={label} required={required && !shown} onChange={(event) => pick(event.target.files?.[0] ?? null)} />
        {shown ? <FileText size={20} aria-hidden="true" /> : <Paperclip size={19} aria-hidden="true" />}
        {!shown && <span>Choisir un fichier ou une photo</span>}
        {file && <strong>{file.name}</strong>}
        {!file && current && <a href={current.url} target="_blank" rel="noreferrer">{current.nom}</a>}
        {shown && <span>Changer</span>}
      </div>
      {tooBig ? <p className="form-error" role="alert">Ce fichier est trop lourd : 10 Mo au plus.{accept === PAPER_TYPES && " Prenez plutôt une photo du papier."}</p> : hint && <p className="quiet-note">{hint}</p>}
    </div>
  );
}
