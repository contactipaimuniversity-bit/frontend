"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { API_URL } from "@/lib/connectivity";
import { CONTACT } from "@/lib/site-content";

type Question = { id: string; question: string; reponse: string };

// Les questions écrites par l'école dans « Site internet ».
export function SiteFaq() {
  const [items, setItems] = useState<Question[] | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`${API_URL}/vitrine/questions`)
      .then((response) => (response.ok ? response.json() : []))
      .then((list: Question[]) => active && setItems(Array.isArray(list) ? list : []))
      .catch(() => active && setItems([]));
    return () => {
      active = false;
    };
  }, []);

  if (items === null) return <div className="news-loading" aria-hidden="true" />;
  if (!items.length) return <p>Une question ? Appelez l&apos;université au <a href={CONTACT.phoneHref}>{CONTACT.phone}</a>.</p>;
  return (
    <div className="faq">
      {items.map((item) => (
        <details key={item.id} name="question">
          <summary>{item.question}<ChevronDown size={20} aria-hidden="true" /></summary>
          {item.reponse.split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        </details>
      ))}
    </div>
  );
}
