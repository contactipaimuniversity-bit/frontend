"use client";

import { useState } from "react";
import { CardAnswer, CardReader, LastCards, Passage } from "@/components/card-reader";
import { messageOf, send } from "@/components/ui-kit";
import { fullName } from "@/lib/types";
import { de } from "@/lib/words";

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

const TITLES: Record<Verdict, (who: string) => string> = {
  ARRIVEE: (who) => `Arrivée ${de(who)}`,
  DEPART: (who) => `Départ ${de(who)}`,
  DEJA: (who) => `${who} : c'est déjà noté`,
  AUCUN_COURS: (who) => `${who} n'a pas de cours maintenant`,
  DESACTIVEE: (who) => `La carte ${de(who)} ne marche plus`,
  EXPIREE: (who) => `La carte ${de(who)} est trop ancienne`,
  INACTIF: (who) => `${who} ne travaille plus ici`,
};
const GOOD: Verdict[] = ["ARRIVEE", "DEPART", "DEJA"];

// Seules les cartes du personnel de l'école sont retenues par la caméra.
const staffCode = (raw: string) => raw.trim().toUpperCase().match(/IPAIM:P1:[A-Z2-7]{24}/)?.[0] ?? null;
const isGood = (entry: Entry) => Boolean(entry.result && GOOD.includes(entry.result.verdict));
const titleOf = (entry: Entry) => (entry.result ? TITLES[entry.result.verdict](fullName(entry.result.employe)) : entry.error ?? "");

// On passe la carte d'un employé : la première fois du jour note l'arrivée, la
// suivante le départ. Pour un professeur, c'est le cours de cette heure-là.
export function StaffScan({ onRead }: { onRead?: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const scan = async (raw: string) => {
    setBusy(true);
    const entry: Entry = { at: new Date().toISOString() };
    try {
      const code = staffCode(raw);
      if (!code) throw new Error("Ce n'est pas la carte d'un employé de l'école.");
      entry.result = await send<ScanResult>("/rh/pointage/scan", "POST", { code }, true);
      onRead?.();
    } catch (failure) {
      entry.error = messageOf(failure, "La carte n'a pas pu être lue.");
    }
    setEntries((list) => [entry, ...list].slice(0, 20));
    setBusy(false);
  };
  const [current, ...before] = entries;
  return (
    <>
      <CardReader label="Passez la carte de l'employé" extract={staffCode} busy={busy} last={current?.at} onCode={(raw) => void scan(raw)} />
      {current && (
        <CardAnswer good={isGood(current)} title={current.result ? titleOf(current) : "Carte non reconnue"} text={current.error ?? current.result?.message}>
          {current.result?.cours && <p><strong>{current.result.cours.matiere}</strong><small>{current.result.cours.classe}, de {current.result.cours.heureDebut} à {current.result.cours.heureFin}</small></p>}
          {Boolean(current.result?.retardMinutes) && <p className="tone-bad">{current.result?.retardMinutes} minutes de retard</p>}
        </CardAnswer>
      )}
      <LastCards passages={before.map((entry): Passage => ({ at: entry.at, good: isGood(entry), text: titleOf(entry) }))} />
    </>
  );
}
