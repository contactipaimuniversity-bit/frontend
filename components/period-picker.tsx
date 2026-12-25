"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Period, SCALE_LABELS, Scale, currentName, localDay, periodOf, stepPeriod } from "@/lib/periods";

/** Le choix des dates, le même sur tous les écrans : une durée, puis avant ou après. */
export function PeriodPicker({ scale, day, scales = ["jour", "semaine", "mois", "annee"], future = false, years, onChange }: {
  scale: Scale;
  day: string;
  scales?: Scale[];
  /** Permet d'aller après aujourd'hui (emploi du temps, calendrier). */
  future?: boolean;
  /** Les années de budget, quand elles ne suivent pas le calendrier. */
  years?: Period[];
  onChange: (scale: Scale, day: string) => void;
}) {
  const today = localDay();
  const period = periodOf(scale, day, years);
  const now = periodOf(scale, today, years).debut === period.debut;
  return (
    <div className="period-picker">
      {scales.length > 1 && (
        <div className="pill-choices small" role="radiogroup" aria-label="Durée">
          {scales.map((item) => <button key={item} type="button" role="radio" aria-checked={scale === item} onClick={() => onChange(item, day > today && !future ? today : day)}>{SCALE_LABELS[item]}</button>)}
        </div>
      )}
      <div className="period-steps">
        <button type="button" aria-label="Avant" onClick={() => onChange(scale, stepPeriod(scale, day, -1, years))}><ChevronLeft size={20} aria-hidden="true" /></button>
        <strong aria-live="polite">{period.label}</strong>
        <button type="button" aria-label="Après" disabled={now && !future} onClick={() => onChange(scale, stepPeriod(scale, day, 1, years))}><ChevronRight size={20} aria-hidden="true" /></button>
      </div>
      {!now && <button type="button" className="link-button" onClick={() => onChange(scale, today)}>{currentName(scale)}</button>}
    </div>
  );
}
