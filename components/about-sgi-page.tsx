import { BrandLogo } from "@/components/brand-logo";
import { Facts } from "@/components/ui-kit";

// Le logiciel en quelques lignes : à quoi il sert, et qui l'a fait.
const PARTS: Array<[part: string, use: string]> = [
  ["Étudiants et candidats", "De la première visite à l'inscription, avec les pièces, la carte et les certificats."],
  ["Paiements", "Les mois à payer, les reçus et l'argent remis."],
  ["Cours et notes", "Les classes, l'emploi du temps, l'appel, les notes et les bulletins."],
  ["Dépenses et budget", "De la demande au paiement, avec ce qui reste pour l'année."],
  ["Personnel et paie", "Les contrats, les présences, les congés et les fiches de paie."],
  ["Comptabilité", "Le livre des comptes : ce qui entre d'un côté, ce qui sort de l'autre. Il s'écrit presque tout seul."],
  ["Sans internet", "Le travail continue, et part tout seul au retour de la connexion."],
];

export function AboutSgiPage() {
  return (
    <div className="content-scroll">
      <section className="sheet narrow about">
        <header><BrandLogo compact /><div><h2>IPAIM University</h2><p>Innover · Former · Transformer</p></div></header>
        <p>Ce logiciel réunit tout le travail de l&apos;école au même endroit, pour que chacun avance dans le sien et retrouve ce qu&apos;il cherche.</p>
        <Facts items={PARTS} />
        <footer>Powered by PEJOSOFT CORPORATION</footer>
      </section>
    </div>
  );
}
