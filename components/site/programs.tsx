import Link from "next/link";
import { BriefcaseBusiness, ChevronDown, Cpu, Factory, Leaf } from "lucide-react";
import { CONTACT, PROGRAMS, type Pole } from "@/lib/site-content";

const POLE_ICONS: Record<Pole, typeof Cpu> = {
  Technologique: Cpu,
  Management: BriefcaseBusiness,
  Industriel: Factory,
  "Agricole & environnement": Leaf,
};

// Les formations : une ligne chacune, le détail s'ouvre sur place.
export function Programs() {
  return (
    <div className="programs">
      {PROGRAMS.map((item) => {
        const Glyph = POLE_ICONS[item.pole];
        return (
          <details key={item.name} name="formation">
            <summary>
              <span className="program-icon"><Glyph size={22} strokeWidth={1.8} aria-hidden="true" /></span>
              <span className="program-name"><strong>{item.name}</strong><small>{item.summary}</small></span>
              <ChevronDown size={20} aria-hidden="true" />
            </summary>
            <div className="program-body">
              {item.learn.length > 0 ? (
                <>
                  <div><h3>Ce que vous apprenez</h3><ul>{item.learn.map((line) => <li key={line}>{line}</li>)}</ul></div>
                  <div><h3>Les métiers ensuite</h3><ul>{item.careers.map((line) => <li key={line}>{line}</li>)}</ul></div>
                  <Link className="site-btn site-btn-primary" href={`/enregistrements?etudes=${encodeURIComponent(item.name)}`}>Choisir cette formation</Link>
                </>
              ) : (
                <>
                  <p>L&apos;université vous explique le programme par téléphone ou sur place.</p>
                  <a className="site-btn site-btn-primary" href={CONTACT.phoneHref}>Appeler le {CONTACT.phone}</a>
                </>
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}
