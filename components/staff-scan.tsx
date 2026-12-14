"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Ban, Camera, CheckCircle2, CircleAlert, LogIn, LogOut, ScanLine, ShieldX } from "lucide-react";
import { CameraScanner } from "@/components/camera-scanner";
import { Panel, messageOf, send } from "@/components/ui-kit";

type Verdict = "ARRIVEE" | "DEPART" | "DEJA" | "AUCUN_COURS" | "DESACTIVEE" | "EXPIREE" | "INACTIF";
type ScanResult = {
  verdict: Verdict;
  message: string;
  employe: { id: string; matricule: string; nom: string; prenom: string; fonction: string; categorie: string };
  cours?: { matiere: string; classe: string; heureDebut: string; heureFin: string };
  heureArrivee?: string | null;
  heureDepart?: string | null;
  retardMinutes?: number;
};
type Entry = { at: string; result?: ScanResult; error?: string };

const TITLES: Record<Verdict, string> = {
  ARRIVEE: "Arrivée enregistrée",
  DEPART: "Départ enregistré",
  DEJA: "Déjà pointé",
  AUCUN_COURS: "Aucun cours à émarger",
  DESACTIVEE: "Carte désactivée",
  EXPIREE: "Carte expirée",
  INACTIF: "Pointage refusé",
};
const GOOD: Verdict[] = ["ARRIVEE", "DEPART", "DEJA"];

// Seules les cartes professionnelles IPAIM sont retenues par la caméra.
const staffCode = (raw: string) => raw.trim().toUpperCase().match(/IPAIM:P1:[A-Z2-7]{24}/)?.[0] ?? null;

// Pointage à l'accueil : on scanne la carte professionnelle (douchette ou
// caméra). Premier passage du jour : l'arrivée ; passage suivant : le départ.
// Un enseignant émarge le cours qu'il donne à ce moment-là.
export function StaffScan() {
  const [draft, setDraft] = useState("");
  const [current, setCurrent] = useState<Entry | null>(null);
  const [history, setHistory] = useState<Entry[]>([]);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // La douchette « tape » le code puis Entrée : le champ garde le curseur.
  useEffect(() => { input.current?.focus(); }, [current]);

  const scan = async (raw: string) => {
    if (!raw.trim()) return;
    setBusy(true);
    const entry: Entry = { at: new Date().toISOString() };
    try {
      const code = staffCode(raw);
      if (!code) throw new Error("Ce code n'est pas une carte professionnelle IPAIM.");
      entry.result = await send<ScanResult>("/rh/pointage/scan", "POST", { code }, true);
    } catch (failure) {
      entry.error = messageOf(failure, "Pointage impossible.");
    }
    setCurrent(entry);
    setHistory((list) => [entry, ...list].slice(0, 20));
    setDraft("");
    setBusy(false);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void scan(draft);
  };

  const result = current?.result;
  const good = result ? GOOD.includes(result.verdict) : false;
  return (
    <div className="card-check">
      <form className="card-check-input" onSubmit={submit}>
        <ScanLine size={20} aria-hidden="true" />
        <input ref={input} aria-label="Code de la carte professionnelle" placeholder="Scannez la carte avec la douchette, ou collez son code ici" value={draft} onChange={(event) => setDraft(event.target.value)} autoComplete="off" spellCheck={false} />
        <button className="primary-button compact" disabled={busy || !draft.trim()}>Pointer</button>
        <button type="button" className="outline-button small" onClick={() => setCamera(true)}><Camera size={15} aria-hidden="true" /> Caméra</button>
      </form>

      {current && (
        <section className={`card-check-result ${good ? "ok" : "bad"}`} aria-live="assertive">
          <div className="card-check-verdict">
            {current.error ? <ShieldX size={34} aria-hidden="true" /> : result?.verdict === "ARRIVEE" ? <LogIn size={34} aria-hidden="true" /> : result?.verdict === "DEPART" ? <LogOut size={34} aria-hidden="true" /> : good ? <CheckCircle2 size={34} aria-hidden="true" /> : <Ban size={34} aria-hidden="true" />}
            <div>
              <strong>{current.error ? "Carte refusée" : result ? TITLES[result.verdict] : ""}</strong>
              <p>{current.error ?? result?.message}</p>
            </div>
          </div>
          {result && (
            <div className="card-check-student">
              <dl>
                <div className="card-check-name"><dt>Employé</dt><dd>{result.employe.nom.toUpperCase()} {result.employe.prenom}</dd></div>
                <div><dt>Matricule</dt><dd>{result.employe.matricule}</dd></div>
                <div><dt>Fonction</dt><dd>{result.employe.fonction} · {result.employe.categorie}</dd></div>
                {result.cours && <div><dt>Cours</dt><dd>{result.cours.matiere} · {result.cours.classe} · {result.cours.heureDebut}–{result.cours.heureFin}</dd></div>}
                {result.heureArrivee && <div><dt>Arrivée</dt><dd className={result.retardMinutes ? "bad" : undefined}>{result.heureArrivee}{result.retardMinutes ? ` · ${result.retardMinutes} min de retard` : ""}</dd></div>}
                {result.heureDepart && <div><dt>Départ</dt><dd>{result.heureDepart}</dd></div>}
              </dl>
            </div>
          )}
        </section>
      )}

      {history.length > 1 && (
        <Panel eyebrow="Cette session" title="Derniers passages" subtitle="Gardés sur cet écran seulement ; le pointage lui-même est enregistré.">
          <ul className="card-check-history">
            {history.slice(1).map((entry) => {
              const ok = entry.result && GOOD.includes(entry.result.verdict);
              return (
                <li key={entry.at} className={ok ? "ok" : "bad"}>
                  {ok ? <CheckCircle2 size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}
                  <span>{entry.result ? `${entry.result.employe.nom.toUpperCase()} ${entry.result.employe.prenom} · ${TITLES[entry.result.verdict]}` : entry.error}</span>
                  <small>{new Date(entry.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</small>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {camera && <CameraScanner title="Scanner une carte professionnelle" hint="Présentez le QR code de la carte devant la caméra : le pointage est enregistré aussitôt." extract={staffCode} onClose={() => setCamera(false)} onCode={(code) => { setCamera(false); void scan(code); }} />}
    </div>
  );
}
