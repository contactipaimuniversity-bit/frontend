"use client";

import { CITIES, cityOf } from "@/lib/cities";

export function CityInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <>
      <input list="villes-connues" maxLength={80} placeholder="Choisir ou saisir" value={value} onChange={(event) => onChange(event.target.value)} onBlur={() => { if (value.trim() && cityOf(value) !== value) onChange(cityOf(value)); }} />
      <datalist id="villes-connues">{CITIES.map((city) => <option key={city} value={city} />)}</datalist>
    </>
  );
}
