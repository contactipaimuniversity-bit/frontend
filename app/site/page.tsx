import Image from "next/image";
import Link from "next/link";
import { Check, ChevronRight, ClipboardList, GraduationCap, Mail, MapPin, Phone, Smartphone, Wallet } from "lucide-react";
import { FacebookIcon, InstagramIcon, WhatsAppIcon } from "@/components/site/brand-icons";
import { HeroCarousel } from "@/components/site/hero-carousel";
import { Programs } from "@/components/site/programs";
import { SiteFaq } from "@/components/site/site-faq";
import { SiteHeader } from "@/components/site/site-header";
import { SiteNews } from "@/components/site/site-news";
import { COMMUNITY, CONTACT, FILE_PIECES, FUNDING, PATHWAY, TEAM } from "@/lib/site-content";

function Section({ id, title, text, soft, children }: { id: string; title: string; text?: string; soft?: boolean; children: React.ReactNode }) {
  return (
    <section className={`sec ${soft ? "sec-soft" : ""}`} aria-labelledby={`titre-${id}`} id={id}>
      <div className="site-container">
        <h2 id={`titre-${id}`}>{title}</h2>
        {text && <p className="sec-lead">{text}</p>}
        {children}
      </div>
    </section>
  );
}

// La page dit chaque chose une seule fois, dans l'ordre où une famille se la
// demande : quelle formation, comment s'inscrire, combien, puis le reste.
export default function SitePage() {
  return (
    <div className="site" id="haut">
      <a className="site-skip" href="#contenu">Aller au contenu</a>
      <SiteHeader />
      <HeroCarousel />

      <main id="contenu">
        <nav className="site-container wants" aria-label="Que cherchez-vous ?">
          <h2>Que cherchez-vous ?</h2>
          <a href="#formations"><GraduationCap size={26} strokeWidth={1.7} aria-hidden="true" /><strong>Choisir une formation</strong><small>8 formations, en BTS ou en Licence</small></a>
          <a href="#admission"><ClipboardList size={26} strokeWidth={1.7} aria-hidden="true" /><strong>M&apos;inscrire</strong><small>4 étapes, et les papiers à apporter</small></a>
          <a href="#financement"><Wallet size={26} strokeWidth={1.7} aria-hidden="true" /><strong>Les prix et les bourses</strong><small>Une bourse, et 30 % de réduction</small></a>
          <Link href="/etudiant"><Smartphone size={26} strokeWidth={1.7} aria-hidden="true" /><strong>Mon espace étudiant</strong><small>Notes, cours et paiements</small></Link>
        </nav>

        <Section id="formations" title="Les formations" text="Touchez une formation pour voir ce qu'on y apprend et les métiers ensuite." soft>
          <Programs />
          <div className="pathway" id="parcours">
            <h3>Du bac au travail</h3>
            <ol>{PATHWAY.map((item) => <li key={item.step}><strong>{item.step}</strong><p>{item.detail}</p></li>)}</ol>
          </div>
        </Section>

        <Section id="admission" title="Comment s'inscrire">
          <ol className="site-steps">
            <li>
              <strong>Faites votre pré-inscription</strong>
              <p>Gratuite, en ligne, en quelques minutes. L&apos;université vous rappelle.</p>
              <Link className="site-btn site-btn-primary" href="/enregistrements">Faire ma pré-inscription</Link>
            </li>
            <li>
              <strong>Apportez votre dossier à l&apos;université</strong>
              <ul>{FILE_PIECES.map((piece) => <li key={piece}><Check size={18} aria-hidden="true" />{piece}</li>)}</ul>
            </li>
            <li>
              <strong>Passez l&apos;entretien</strong>
              <p>L&apos;université vous donne la date et vous reçoit sur place.</p>
            </li>
            <li>
              <strong>Payez les premiers frais</strong>
              <p>Votre place est confirmée. Vous recevez votre matricule, votre numéro d&apos;étudiant.</p>
            </li>
          </ol>
        </Section>

        <Section id="financement" title="Les prix et les bourses" soft>
          <div className="funding">
            {FUNDING.map((item) => <article key={item.title}><b>{item.value}</b><h3>{item.title}</h3><p>{item.text}</p></article>)}
          </div>
          <div className="site-ask">
            <p>Combien coûte votre formation ? Demandez, on vous répond.</p>
            <a className="site-btn site-btn-primary" href={CONTACT.whatsapp} target="_blank" rel="noreferrer"><WhatsAppIcon size={18} /> Demander sur WhatsApp</a>
            <a className="site-btn site-btn-outline" href={CONTACT.phoneHref}><Phone size={18} aria-hidden="true" /> Appeler</a>
          </div>
        </Section>

        <Section id="actualites" title="Les actualités"><SiteNews /></Section>

        <Section id="vivre" title="La vie à l'IPAIM" soft>
          <div className="life">
            <div>
              <h3>Vos études dans votre téléphone</h3>
              <p>Emploi du temps, notes, paiements, carte d&apos;étudiant et annonces : tout est dans l&apos;application. L&apos;administration vous donne votre code d&apos;accès.</p>
              <Link className="site-btn site-btn-primary" href="/etudiant">Ouvrir l&apos;espace étudiant</Link>
              <ul>{COMMUNITY.map((item) => <li key={item.title}><strong>{item.title}</strong><p>{item.text}</p></li>)}</ul>
            </div>
            <Image src="/site/etudiante-application.webp" alt="Une étudiante regarde l'application IPAIM sur son téléphone." width={1382} height={1447} sizes="(max-width: 900px) 86vw, 460px" />
          </div>
        </Section>

        <Section id="institution" title="L'université">
          <p className="sec-lead" id="atouts">L&apos;Institut Polytechnique Africain d&apos;Innovation et de Management forme à Brazzaville des techniciens et des cadres, prêts à travailler dans les entreprises du Congo : des projets, des travaux pratiques, et une équipe facile à joindre.</p>
          <div className="team" id="equipe">
            {TEAM.map((member) => (
              <article key={member.name}>
                {member.photo ? <Image src={member.photo} alt="" width={144} height={144} /> : <span aria-hidden="true">{member.initials}</span>}
                <div><strong>{member.name}</strong><small>{member.role}</small><p>{member.text}</p></div>
              </article>
            ))}
          </div>
          <div className="site-ask" id="rejoindre">
            <p>Vous voulez enseigner ou travailler à l&apos;IPAIM ? Écrivez-nous, toute l&apos;année.</p>
            <a className="site-btn site-btn-outline" href={`mailto:${CONTACT.email}?subject=Candidature`}><Mail size={18} aria-hidden="true" /> Envoyer ma candidature</a>
          </div>
        </Section>

        <Section id="questions" title="Vos questions" soft><SiteFaq /></Section>

        <Section id="contact" title="Nous joindre">
          <div className="contact">
            <a href={CONTACT.whatsapp} target="_blank" rel="noreferrer"><WhatsAppIcon size={22} /><span><strong>Écrire sur WhatsApp</strong><small>{CONTACT.phone}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
            <a href={CONTACT.phoneHref}><Phone size={22} aria-hidden="true" /><span><strong>Appeler</strong><small>{CONTACT.phone}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
            <a href={CONTACT.phone2Href}><Phone size={22} aria-hidden="true" /><span><strong>Appeler l&apos;autre numéro</strong><small>{CONTACT.phone2}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
            <a href={`mailto:${CONTACT.email}`}><Mail size={22} aria-hidden="true" /><span><strong>Envoyer un email</strong><small>{CONTACT.email}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
            <a href={CONTACT.maps} target="_blank" rel="noreferrer"><MapPin size={22} aria-hidden="true" /><span><strong>Venir à l&apos;université</strong><small>{CONTACT.address}</small></span><ChevronRight size={20} aria-hidden="true" /></a>
          </div>
        </Section>
      </main>

      <footer className="foot">
        <div className="site-container">
          <div className="foot-brand">
            <Image src="/etudiant/icon-192.png" alt="" width={48} height={48} />
            <p><strong>IPAIM University</strong><small>Innover, former, transformer</small></p>
          </div>
          <nav aria-label="Les espaces">
            <Link href="/etudiant">Espace étudiant</Link>
            <Link href="/enseignant">Espace professeur</Link>
            <Link href="/">Espace de l&apos;administration</Link>
          </nav>
          <nav aria-label="Réseaux sociaux">
            <a href={CONTACT.facebook} target="_blank" rel="noreferrer"><FacebookIcon size={18} /> Facebook</a>
            <a href={CONTACT.instagram} target="_blank" rel="noreferrer"><InstagramIcon size={18} /> Instagram</a>
          </nav>
          <p className="foot-legal">© {new Date().getFullYear()} IPAIM University, établissement privé d&apos;enseignement supérieur, Brazzaville, République du Congo</p>
        </div>
      </footer>

      <a className="site-whatsapp" href={CONTACT.whatsapp} target="_blank" rel="noreferrer" aria-label="Écrire à l'université sur WhatsApp"><WhatsAppIcon size={26} /></a>
    </div>
  );
}
