"use client";

import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { closeSheet, useLayer } from "@/components/etudiant/student-ui";

// La caméra lit les cartes à la chaîne : une carte, une vibration, un nom.

export type Flash = { tone: "ok" | "warn" | "bad"; text: string; at: number };

// Seul le code d'une carte d'étudiant de l'école est retenu.
const studentCode = (raw: string) => raw.trim().toUpperCase().match(/IPAIM:C1:[A-Z2-7]{24}/)?.[0] ?? null;

const REFUSED = "Le téléphone ne laisse pas l'application ouvrir la caméra. Autorisez-la dans les réglages du navigateur, ou dites les noms.";
const NONE = "Cet appareil n'a pas de caméra. Dites les noms à la place.";
const BROKEN = "La caméra ne s'ouvre pas. Dites les noms à la place.";

export function CardScanner({ onCode, onByName, onClose, flash, onFlashEnd, count, total }: { onCode: (code: string) => void; onByName: () => void; onClose: () => void; flash: Flash | null; onFlashEnd: () => void; count: number; total: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const found = useRef(onCode);
  useLayer(onClose);
  useEffect(() => { found.current = onCode; });
  // Le nom lu s'efface après quelques secondes.
  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(onFlashEnd, 2500);
    return () => window.clearTimeout(timer);
  }, [flash, onFlashEnd]);
  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let frame = 0;
    // Une même carte présentée plusieurs secondes n'est lue qu'une fois.
    const seen = new Map<string, number>();
    const canvas = document.createElement("canvas");
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("indisponible");
        const jsQR = (await import("jsqr")).default;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (!active || !video.current) { stream.getTracks().forEach((track) => track.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const read = () => {
          const source = video.current;
          if (!active || !source || !context) return;
          if (source.videoWidth) {
            // Image réduite : la lecture reste fluide sur un téléphone modeste.
            const scale = Math.min(1, 640 / source.videoWidth);
            canvas.width = Math.round(source.videoWidth * scale);
            canvas.height = Math.round(source.videoHeight * scale);
            context.drawImage(source, 0, 0, canvas.width, canvas.height);
            const result = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
            const code = result ? studentCode(result.data) : null;
            const now = Date.now();
            if (code && now - (seen.get(code) ?? 0) > 4000) {
              seen.set(code, now);
              found.current(code);
            }
          }
          frame = requestAnimationFrame(read);
        };
        read();
      } catch (failure) {
        if (!active) return;
        const name = failure instanceof DOMException ? failure.name : "";
        setError(name === "NotAllowedError" ? REFUSED : name === "NotFoundError" ? NONE : BROKEN);
      }
    })();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  return (
    <div className="tch-camera" role="dialog" aria-modal="true" aria-label="Scanner les cartes">
      <video ref={video} muted playsInline aria-hidden="true" />
      {!error && <div className="tch-camera-frame" aria-hidden="true" />}
      <header>
        <span>{count} sur {total}</span>
        <button type="button" onClick={closeSheet} aria-label="Fermer la caméra"><X aria-hidden="true" /></button>
      </header>
      <footer>
        {error ? <p className="tch-flash">{error}</p> : flash ? <p key={flash.at} className={`tch-flash ${flash.tone}`} role="status">{flash.tone === "bad" ? <X aria-hidden="true" /> : <Check aria-hidden="true" />} {flash.text}</p> : <p className="tch-flash">Montrez les cartes une à une.</p>}
        <button type="button" className="stu-button stu-button-primary" onClick={error ? onByName : closeSheet}>{error ? "Dire les noms" : "C'est fini"}</button>
      </footer>
    </div>
  );
}
