"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { API_URL } from "@/lib/connectivity";
import { serverSentence } from "@/lib/server-message";
import { LOGO_DATA_URL } from "@/lib/brand-logo-data";

type Fields = {
  prenom: string;
  nom: string;
  sexe: "" | "M" | "F";
  jour: string;
  mois: string;
  annee: string;
  ecole: string;
  classe: string;
  serie: string;
  serieAutre: string;
  tuteurNom: string;
  tuteurPrenom: string;
  tuteurTelephone: string;
  filiereSouhaitee: string;
  telephone: string;
  // Champ invisible : un humain ne le remplit jamais.
  site: string;
};
type Options = { classes: string[] };
type Errors = Partial<Record<keyof Fields | "naissance", string>>;

const EMPTY: Fields = { prenom: "", nom: "", sexe: "", jour: "", mois: "", annee: "", ecole: "", classe: "", serie: "", serieAutre: "", tuteurNom: "", tuteurPrenom: "", tuteurTelephone: "", filiereSouhaitee: "", telephone: "", site: "" };
const DEFAULT_OPTIONS: Options = { classes: ["Terminale", "Première", "Seconde", "Autre"] };
const classText = (value: string) => (value === "Bac obtenu" ? "J'ai déjà le bac" : value);
const SERIES = ["A", "C", "D", "E", "F1", "F2", "F3", "F4", "G", "H1", "H2", "H3", "H4", "H5", "R", "BG", "Autre"];
const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const DRAFT_KEY = "ipaim-enregistrement";
const NAME = /^[\p{L}][\p{L}\s'’.-]*$/u;
const LABEL = /^[\p{L}\p{N}][\p{L}\p{N}\s'’.,()/&°-]*$/u;
const PHONE = /^\+?\d{8,15}$/;
const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const digits = (value: string) => value.replace(/[\s().-]/g, "");
const seriesOf = (fields: Fields) => (fields.serie === "Autre" ? clean(fields.serieAutre) : fields.serie);
const birthDate = (fields: Fields) => (fields.jour && fields.mois && fields.annee ? `${fields.annee}-${fields.mois.padStart(2, "0")}-${fields.jour.padStart(2, "0")}` : "");

// Ce qui manque ou cloche à une étape ; un objet vide laisse passer à la suivante.
function check(step: number, fields: Fields): Errors {
  const errors: Errors = {};
  const name = (key: "prenom" | "nom" | "tuteurNom" | "tuteurPrenom", label: string) => {
    const value = clean(fields[key]);
    if (value.length < 2) errors[key] = `Écris ${label}.`;
    else if (value.length > 60 || !NAME.test(value)) errors[key] = "Des lettres seulement, sans chiffre.";
  };
  if (step === 1) {
    name("prenom", "ton prénom");
    name("nom", "ton nom");
    if (!fields.sexe) errors.sexe = "Touche une des deux réponses.";
    const date = birthDate(fields);
    const parsed = new Date(date);
    if (!date) errors.naissance = "Choisis le jour, le mois et l'année.";
    else if (Number.isNaN(parsed.getTime()) || parsed.getUTCDate() !== Number(fields.jour)) errors.naissance = "Cette date n'existe pas.";
  }
  if (step === 2) {
    const school = clean(fields.ecole);
    if (school.length < 2) errors.ecole = "Écris le nom de ton lycée.";
    else if (school.length > 120 || !LABEL.test(school)) errors.ecole = "Des lettres et des chiffres seulement.";
    if (!fields.classe) errors.classe = "Touche ta classe.";
    const series = seriesOf(fields);
    if (!series) errors.serie = fields.serie === "Autre" ? "Écris ta série." : "Choisis ta série.";
    else if (series.length > 30 || !LABEL.test(series)) errors.serie = "Des lettres et des chiffres seulement.";
  }
  if (step === 3) {
    name("tuteurPrenom", "son prénom");
    name("tuteurNom", "son nom");
    if (!PHONE.test(digits(fields.tuteurTelephone))) errors.tuteurTelephone = "Écris son numéro en entier, par exemple 06 600 11 22.";
  }
  if (step === 4) {
    const wish = clean(fields.filiereSouhaitee);
    if (wish.length < 2) errors.filiereSouhaitee = "Écris les études que tu aimerais faire.";
    else if (!LABEL.test(wish)) errors.filiereSouhaitee = "Des lettres et des chiffres seulement.";
    if (fields.telephone.trim() && !PHONE.test(digits(fields.telephone))) errors.telephone = "Écris ton numéro en entier, ou laisse vide.";
  }
  return errors;
}
/** La première étape encore incomplète avant `limit`, s'il y en a une. */
const firstWrong = (fields: Fields, limit = 5) => [1, 2, 3, 4].find((step) => step < limit && Object.keys(check(step, fields)).length > 0);

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className={`reg-field ${error ? "invalid" : ""}`}>
      <span>{label}</span>
      {children}
      {error ? <small className="reg-error" role="alert">{error}</small> : hint ? <small>{hint}</small> : null}
    </label>
  );
}

function Choices({ label, values, value, onChange, error }: { label: string; values: (readonly [value: string, text: string])[]; value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <fieldset className={`reg-field ${error ? "invalid" : ""}`}>
      <legend>{label}</legend>
      <div className="reg-choices">
        {values.map(([key, text]) => (
          <button type="button" key={key} className={value === key ? "selected" : ""} aria-pressed={value === key} onClick={() => onChange(key)}>
            {value === key && <Check size={18} aria-hidden="true" />}
            {text}
          </button>
        ))}
      </div>
      {error && <small className="reg-error" role="alert">{error}</small>}
    </fieldset>
  );
}

// L'étape affichée est rangée dans l'historique du navigateur : la flèche du haut,
// le bouton « retour » du téléphone et un rechargement ramènent au bon endroit.
// `corrige` : une étape rouverte depuis la relecture, où l'on revient ensuite.
type Place = { step: number; fixing: boolean };
const readPlace = (): Place => {
  const state = window.history.state as { etape?: number; corrige?: boolean } | null;
  return { step: state?.etape ?? 0, fixing: Boolean(state?.corrige) };
};
const back = () => window.history.back();

// Formulaire public des lycéens : quatre courtes étapes, une seule colonne,
// pensée d'abord pour le téléphone.
export function PublicRegistration() {
  const [fields, setFields] = useState<Fields>(EMPTY);
  // 0 accueil, 1 à 4 les questions, 5 la relecture, 6 merci
  const [{ step, fixing }, setPlace] = useState<Place>({ step: 0, fixing: false });
  const [errors, setErrors] = useState<Errors>({});
  const [options, setOptions] = useState<Options>(DEFAULT_OPTIONS);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState("");
  const [restored, setRestored] = useState(false);
  const [thanked, setThanked] = useState("");
  const sent = useRef(false);
  const card = useRef<HTMLElement>(null);
  // Téléphone qui affiche la page « comme un ordinateur » (mode « version pour
  // ordinateur » du navigateur) : la page est dessinée sur 980 px puis rétrécie,
  // tout paraît minuscule et le navigateur zoome au moindre champ touché. On
  // agrandit alors le formulaire pour qu'il occupe l'écran, comme en mode normal.
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => {
      const touch = window.matchMedia("(pointer: coarse)").matches;
      const phone = Math.min(window.screen.width, window.screen.height) < 700;
      setScale(touch && phone && window.innerWidth >= 720 ? window.innerWidth / 400 : 1);
    };
    const timer = window.setTimeout(fit, 0);
    window.addEventListener("resize", fit);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", fit);
    };
  }, []);

  // Une saisie interrompue (appel, changement d'application) se retrouve au retour.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      let saved = EMPTY;
      try {
        saved = { ...EMPTY, ...(JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "{}") as Partial<Fields>), site: "" };
      } catch {
        // Stockage indisponible : le formulaire fonctionne quand même.
      }
      // Une formation choisie sur le site est déjà écrite à la dernière étape.
      const chosen = new URLSearchParams(window.location.search).get("etudes");
      if (chosen && LABEL.test(chosen)) saved = { ...saved, filiereSouhaitee: chosen.slice(0, 120) };
      setFields(saved);
      setRestored(true);
      const place = readPlace();
      sent.current = place.step === 6;
      const wrong = place.step < 6 ? firstWrong(saved, place.step) : undefined;
      if (wrong) window.history.go(wrong - place.step);
      else setPlace(place);
    }, 0);
    void fetch(`${API_URL}/enregistrements/options`)
      .then((response) => (response.ok ? (response.json() as Promise<Options>) : null))
      .then((loaded) => { if (loaded?.classes?.length) setOptions(loaded); })
      .catch(() => undefined);
    const onPop = () => {
      const place = readPlace();
      // Des réponses déjà envoyées ne se rouvrent pas : retour au début.
      if (sent.current && place.step > 0) return window.history.go(-place.step);
      sent.current = false;
      setFailure("");
      setErrors({});
      setPlace(place);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", onPop);
    };
  }, []);
  useEffect(() => {
    if (!restored || step === 6) return;
    try { window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(fields)); } catch { /* Stockage indisponible. */ }
  }, [fields, restored, step]);
  // À chaque étape, la page revient en haut.
  useEffect(() => {
    window.scrollTo({ top: 0 });
    // Le premier champ n'est préparé qu'avec une souris. Sur un écran tactile,
    // y placer le curseur fait zoomer le téléphone sur le champ : la page
    // « grossit » d'un coup, surtout s'il affiche le site en mode ordinateur.
    if (step >= 1 && step <= 4 && window.matchMedia("(hover: hover) and (pointer: fine)").matches) card.current?.querySelector<HTMLElement>(".reg-field input, .reg-field select")?.focus();
  }, [step]);

  const set = (patch: Partial<Fields>) => {
    setFields((current) => ({ ...current, ...patch }));
    // L'erreur d'un champ disparaît dès qu'on le corrige.
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key as keyof Fields];
      if ("jour" in patch || "mois" in patch || "annee" in patch) delete next.naissance;
      if ("serieAutre" in patch) delete next.serie;
      return next;
    });
  };
  const open = (next: number, correcting = false) => {
    window.history.pushState({ etape: next, ...(correcting && { corrige: true }) }, "");
    setFailure("");
    setErrors({});
    setPlace({ step: next, fixing: correcting });
  };
  const forward = (event: FormEvent) => {
    event.preventDefault();
    const found = check(step, fields);
    setErrors(found);
    if (Object.keys(found).length) {
      // Le premier champ à corriger est amené à l'écran.
      window.requestAnimationFrame(() => card.current?.querySelector(".invalid")?.scrollIntoView({ block: "center", behavior: "smooth" }));
    } else if (fixing) back();
    else open(step + 1);
  };
  const submit = async () => {
    const wrong = firstWrong(fields);
    if (wrong) {
      open(wrong, true);
      setErrors(check(wrong, fields));
      return;
    }
    setSending(true);
    setFailure("");
    try {
      const response = await fetch(`${API_URL}/enregistrements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prenom: clean(fields.prenom),
          nom: clean(fields.nom),
          sexe: fields.sexe,
          dateNaissance: birthDate(fields),
          ecole: clean(fields.ecole),
          classe: fields.classe,
          serie: seriesOf(fields),
          tuteurNom: clean(fields.tuteurNom),
          tuteurPrenom: clean(fields.tuteurPrenom),
          tuteurTelephone: digits(fields.tuteurTelephone),
          filiereSouhaitee: clean(fields.filiereSouhaitee),
          telephone: digits(fields.telephone),
          site: fields.site,
        }),
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        throw new Error(serverSentence(body) ?? "L'envoi n'a pas marché. Réessaie dans un instant.");
      }
      try { window.sessionStorage.removeItem(DRAFT_KEY); } catch { /* Stockage indisponible. */ }
      window.history.replaceState({ etape: 6 }, "");
      sent.current = true;
      setThanked(firstName);
      setFields(EMPTY);
      setPlace({ step: 6, fixing: false });
    } catch (error) {
      setFailure(error instanceof TypeError ? "Pas d'internet. Vérifie ta connexion, puis touche encore « Envoyer ». Tes réponses sont gardées." : error instanceof Error ? error.message : "L'envoi n'a pas marché. Réessaie dans un instant.");
    } finally {
      setSending(false);
    }
  };
  // Les étapes 1 à 4 précèdent « Merci » dans l'historique : on revient à la première.
  const another = () => {
    sent.current = false;
    window.history.go(-4);
  };

  const firstName = clean(fields.prenom).split(" ")[0];
  const year = new Date().getFullYear();
  const years = Array.from({ length: 34 }, (_, index) => String(year - 12 - index));
  const recap: { step: number; label: string; value: string; detail?: string }[] = [
    { step: 1, label: "Toi", value: `${clean(fields.prenom)} ${clean(fields.nom).toUpperCase()}`, detail: `${fields.sexe === "F" ? "Fille" : "Garçon"}, ${fields.jour === "1" ? "1er" : fields.jour} ${MONTHS[Number(fields.mois) - 1]?.toLowerCase()} ${fields.annee}` },
    { step: 2, label: "Ton lycée", value: clean(fields.ecole), detail: `${fields.classe}, série ${seriesOf(fields)}` },
    { step: 3, label: "Ton parent ou tuteur", value: `${clean(fields.tuteurPrenom)} ${clean(fields.tuteurNom).toUpperCase()}`, detail: fields.tuteurTelephone },
    { step: 4, label: "Après le bac", value: clean(fields.filiereSouhaitee), detail: fields.telephone.trim() ? `Ton numéro : ${fields.telephone}` : undefined },
  ];

  return (
    <main className="reg" style={scale === 1 ? undefined : { zoom: scale, minHeight: `calc(100dvh / ${scale})` }}>
      <header className="reg-top">
        {step === 0 && <Link className="reg-back" href="/site"><ArrowLeft size={20} aria-hidden="true" /> Le site de l&apos;IPAIM</Link>}
        {step >= 1 && step <= 5 && <button type="button" className="reg-back" aria-label={fixing ? "Retour à tes réponses" : "Retour"} onClick={back}><ArrowLeft size={22} aria-hidden="true" /></button>}
        {step >= 1 && step <= 5 && <p>{step === 5 || fixing ? "Tes réponses" : `Étape ${step} sur 4`}</p>}
        <img src={LOGO_DATA_URL} alt="IPAIM University" width={44} height={44} />
      </header>
      {step >= 1 && step <= 5 && <div className="reg-progress" aria-hidden="true">{[1, 2, 3, 4].map((item) => <i key={item} className={fixing || step >= item ? "on" : ""} />)}</div>}

      <section className="reg-card" ref={card}>
        {step === 0 && (
          <div className="reg-hero">
            <h1>Ton avenir commence <em>ici</em>.</h1>
            <p>Tu es au lycée, ou tu as déjà le bac, et l&apos;université t&apos;intéresse ? Dis-nous qui tu es. Nous te préviendrons pour les inscriptions, les bourses et les journées portes ouvertes.</p>
            <ul className="reg-promises">
              <li><Check size={18} aria-hidden="true" /> 4 petites étapes, 2 minutes</li>
              <li><Check size={18} aria-hidden="true" /> Gratuit, et cela ne t&apos;engage à rien</li>
              <li><Check size={18} aria-hidden="true" /> Seule l&apos;université voit tes réponses</li>
            </ul>
            <button type="button" className="reg-primary" onClick={() => open(1)}>{firstName ? "Continuer" : "Commencer"}</button>
            {firstName && <button type="button" className="reg-ghost" onClick={() => setFields(EMPTY)}>Tu n&apos;es pas {firstName} ? Recommencer</button>}
          </div>
        )}

        {step >= 1 && step <= 4 && (
          <form onSubmit={forward} noValidate>
            {/* Piège à robots : hors écran et hors de la navigation au clavier. */}
            <div className="reg-trap" aria-hidden="true"><label>Site web<input tabIndex={-1} autoComplete="off" value={fields.site} onChange={(event) => set({ site: event.target.value })} /></label></div>

            {step === 1 && (
              <>
                <h2>Faisons connaissance</h2>
                <div className="reg-box">
                  <Field label="Ton prénom" error={errors.prenom}><input autoComplete="given-name" autoCapitalize="words" maxLength={60} value={fields.prenom} onChange={(event) => set({ prenom: event.target.value })} /></Field>
                  <Field label="Ton nom" error={errors.nom}><input autoComplete="family-name" autoCapitalize="characters" maxLength={60} value={fields.nom} onChange={(event) => set({ nom: event.target.value })} /></Field>
                  <Choices label="Tu es" values={[["F", "Une fille"], ["M", "Un garçon"]]} value={fields.sexe} onChange={(value) => set({ sexe: value as Fields["sexe"] })} error={errors.sexe} />
                  <fieldset className={`reg-field ${errors.naissance ? "invalid" : ""}`}>
                    <legend>Ta date de naissance</legend>
                    <div className="reg-date">
                      <select aria-label="Jour" autoComplete="bday-day" value={fields.jour} onChange={(event) => set({ jour: event.target.value })}><option value="">Jour</option>{Array.from({ length: 31 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}</select>
                      <select aria-label="Mois" autoComplete="bday-month" value={fields.mois} onChange={(event) => set({ mois: event.target.value })}><option value="">Mois</option>{MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select>
                      <select aria-label="Année" autoComplete="bday-year" value={fields.annee} onChange={(event) => set({ annee: event.target.value })}><option value="">Année</option>{years.map((item) => <option key={item} value={item}>{item}</option>)}</select>
                    </div>
                    {errors.naissance && <small className="reg-error" role="alert">{errors.naissance}</small>}
                  </fieldset>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <h2>{firstName && !fixing ? `Merci ${firstName} !` : "Ton lycée"}</h2>
                <p className="reg-lead">Tu as déjà le bac ? Donne ton dernier lycée.</p>
                <div className="reg-box">
                  <Field label="Le nom de ton lycée" error={errors.ecole}><input autoComplete="organization" maxLength={120} placeholder="Lycée Savorgnan de Brazza" value={fields.ecole} onChange={(event) => set({ ecole: event.target.value })} /></Field>
                  <Choices label="Ta classe" values={options.classes.map((item) => [item, classText(item)] as const)} value={fields.classe} onChange={(value) => set({ classe: value })} error={errors.classe} />
                  <Field label="Ta série" error={fields.serie === "Autre" ? undefined : errors.serie}><select value={fields.serie} onChange={(event) => set({ serie: event.target.value })}><option value="">Choisis ta série</option>{SERIES.map((item) => <option key={item} value={item}>{item === "Autre" ? "Une autre série" : item}</option>)}</select></Field>
                  {fields.serie === "Autre" && <Field label="Écris ta série" error={errors.serie}><input maxLength={30} placeholder="G2, R1, TI" value={fields.serieAutre} onChange={(event) => set({ serieAutre: event.target.value })} /></Field>}
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <h2>Ton parent ou tuteur</h2>
                <p className="reg-lead">La personne que l&apos;université peut appeler pour toi.</p>
                <div className="reg-box">
                  <Field label="Son prénom" error={errors.tuteurPrenom}><input autoComplete="off" autoCapitalize="words" maxLength={60} value={fields.tuteurPrenom} onChange={(event) => set({ tuteurPrenom: event.target.value })} /></Field>
                  <Field label="Son nom" error={errors.tuteurNom}><input autoComplete="off" autoCapitalize="characters" maxLength={60} value={fields.tuteurNom} onChange={(event) => set({ tuteurNom: event.target.value })} /></Field>
                  <Field label="Son numéro de téléphone" error={errors.tuteurTelephone}><input type="tel" inputMode="tel" autoComplete="off" maxLength={20} placeholder="06 600 11 22" value={fields.tuteurTelephone} onChange={(event) => set({ tuteurTelephone: event.target.value })} /></Field>
                </div>
              </>
            )}

            {step === 4 && (
              <>
                <h2>Et après le bac ?</h2>
                <div className="reg-box">
                  <Field label="Les études que tu aimerais faire" error={errors.filiereSouhaitee} hint="Écris-le avec tes mots. Tu hésites ? Écris « je ne sais pas encore »."><input autoCapitalize="sentences" maxLength={120} placeholder="Informatique, droit, génie civil" value={fields.filiereSouhaitee} onChange={(event) => set({ filiereSouhaitee: event.target.value })} /></Field>
                  <Field label="Ton numéro de téléphone, si tu en as un" error={errors.telephone}><input type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="05 500 33 44" value={fields.telephone} onChange={(event) => set({ telephone: event.target.value })} /></Field>
                </div>
              </>
            )}

            <button className="reg-primary">{fixing ? "C'est corrigé" : step === 4 ? "Relire mes réponses" : "Continuer"}</button>
          </form>
        )}

        {step === 5 && (
          <div>
            <h2>Tout est juste{firstName ? `, ${firstName}` : ""} ?</h2>
            <p className="reg-lead">Une erreur ? Touche la ligne pour la corriger.</p>
            <div className="reg-recap">
              {recap.map((item) => (
                <button type="button" key={item.step} disabled={sending} onClick={() => open(item.step, true)}>
                  <span><small>{item.label}</small><b>{item.value}</b>{item.detail && <small>{item.detail}</small>}</span>
                  <em>Corriger</em>
                </button>
              ))}
            </div>
            {failure && <p className="reg-failure" role="alert">{failure}</p>}
            <button type="button" className="reg-primary" disabled={sending} onClick={() => void submit()}>{sending ? "Envoi en cours…" : "Envoyer"}</button>
          </div>
        )}

        {step === 6 && (
          <div className="reg-done" role="status">
            <span className="reg-check"><Check size={36} aria-hidden="true" /></span>
            <h2>Merci{thanked ? ` ${thanked}` : ""} !</h2>
            <p>C&apos;est bien envoyé. L&apos;université t&apos;appellera, ou appellera ton parent ou tuteur, dès qu&apos;il y aura du nouveau pour toi.</p>
            <p>Bon courage pour ton année.</p>
            <Link className="reg-primary" href="/site#formations">Voir les études à l&apos;IPAIM</Link>
            <button type="button" className="reg-ghost" onClick={another}>Inscrire une autre personne</button>
          </div>
        )}
      </section>
      <footer className="reg-foot">IPAIM University, {year}</footer>
    </main>
  );
}
