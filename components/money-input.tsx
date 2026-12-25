"use client";

import { InputHTMLAttributes, useEffect, useLayoutEffect, useRef } from "react";
import { formatMoney } from "@/lib/types";

// Une somme d'argent : les milliers s'espacent pendant qu'on tape, pour ne pas
// se tromper d'un zéro. L'écran reçoit un nombre simple, « 480000 ».

const plain = (text: string) => {
  const [whole, ...decimals] = text.replace(/[^\d.,]/g, "").replace(/,/g, ".").split(".");
  const start = whole.replace(/^0+(?=\d)/, "");
  return decimals.length ? `${start || "0"}.${decimals.join("").slice(0, 2)}` : start;
};
const spaced = (value: string) => {
  const [whole, decimals] = value.split(".");
  return whole.replace(/\B(?=(\d{3})+$)/g, " ") + (decimals === undefined ? "" : `,${decimals}`);
};
const signs = (text: string) => text.replace(/[^\d.,]/g, "").length;

type Native = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max">;

export function MoneyInput({ value, onChange, min, max, tooMuch, ...props }: Native & {
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  /** Ce qu'on dit quand la somme dépasse le maximum. */
  tooMuch?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const shown = spaced(value);
  // Le curseur reste derrière le même chiffre quand un espace apparaît.
  useLayoutEffect(() => {
    const field = input.current;
    if (!field || caret.current === null) return;
    let position = 0;
    for (let seen = 0; position < shown.length && seen < caret.current; position += 1) if (shown[position] !== " ") seen += 1;
    caret.current = null;
    field.setSelectionRange(position, position);
  });
  useEffect(() => {
    const amount = Number(value);
    input.current?.setCustomValidity(
      !value ? "" : max !== undefined && amount > max ? tooMuch ?? `Pas plus de ${formatMoney(max)}.` : min !== undefined && amount < min ? `Au moins ${formatMoney(min)}.` : "",
    );
  }, [value, min, max, tooMuch]);
  return (
    <input {...props} ref={input} type="text" inputMode="decimal" autoComplete="off" value={shown}
      onChange={(event) => {
        const field = event.target;
        if (document.activeElement === field) caret.current = signs(field.value.slice(0, field.selectionStart ?? field.value.length));
        onChange(plain(field.value));
      }} />
  );
}
