"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { ExternalLink, ImagePlus, Plus } from "lucide-react";
import { askConfirm, toast } from "@/components/feedback";
import { FileField } from "@/components/file-field";
import { ListItem, ListRows } from "@/components/student-rows";
import { FormActions, Modal, PageActions, send, useAction, useLoad, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { API_URL } from "@/lib/connectivity";
import { dayText, localDay } from "@/lib/periods";
import { Remark } from "@/lib/students";
import { User } from "@/lib/types";

// Ce que les visiteurs voient sur le site de l'école : les grandes images du
// haut, les actualités et les réponses aux questions. On touche une ligne pour
// la corriger, un seul bouton en haut pour ajouter.

type Slide = {
  id: string;
  surtitre: string | null;
  titre: string;
  texte: string | null;
  boutonLibelle: string | null;
  boutonLien: string | null;
  image: string | null;
  actif: boolean;
};
type News = {
  id: string;
  categorie: string;
  titre: string;
  resume: string;
  contenu: string | null;
  datePublication: string;
  lienLibelle: string | null;
  lien: string | null;
  aLaUne: boolean;
  actif: boolean;
  image: string | null;
};
type Question = { id: string; question: string; reponse: string; actif: boolean };
type Section = "images" | "actualites" | "questions";

const SLIDES = "/vitrine/gestion/diapositives";
const NEWS = "/vitrine/gestion/actualites";
const QUESTIONS = "/vitrine/gestion/questions";
const PICTURES = "image/jpeg,image/png,image/webp";
const TOPICS = ["Vie académique", "Scolarité", "Financement", "Formations", "Vie de l'université", "Services numériques", "Partenariats", "Institution", "Recrutement", "Événement"];
/** Les pages du site qu'un bouton peut ouvrir. */
const PAGES: Array<[path: string, label: string]> = [
  ["/enregistrements", "La pré-inscription"],
  ["/site#formations", "Les formations"],
  ["/site#admission", "Comment s'inscrire"],
  ["/site#financement", "Les prix et les bourses"],
  ["/site#actualites", "Les actualités"],
  ["/site#vivre", "La vie à l'IPAIM"],
  ["/site#atouts", "L'université"],
  ["/site#questions", "Vos questions"],
  ["/site#contact", "Nous joindre"],
  ["/etudiant", "L'espace étudiant"],
];

const pictureOf = (path: string | null) => (path ? `${API_URL}${path}` : null);
const hidden = (item: { actif: boolean }): Remark[] => (item.actif ? [] : [{ text: "Pas montrée", tone: "off" }]);
const rank = (index: number) => (index === 0 ? "En premier" : `${index + 1}e`);

/** Le même ordre, avec un élément déplacé. */
function moved<T extends { id: string }>(list: T[], id: string, place: number) {
  const ids = list.map((item) => item.id).filter((item) => item !== id);
  ids.splice(place, 0, id);
  return ids;
}

export function WebsitePage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const [section, setSection] = useSection<Section>(["images", "actualites", "questions"], true);
  const canEdit = hasAccess(user, "website", "edit");
  const [adding, setAdding] = useState(false);
  const label = { images: "Ajouter une image", actualites: "Écrire une actualité", questions: "Ajouter une question" }[section];
  const panel = { canEdit, refreshSignal, adding, onAdded: () => setAdding(false) };
  return (
    <div className="content-scroll">
      <PageActions>
        <a className="secondary-button" href="/site" target="_blank" rel="noreferrer"><ExternalLink size={18} aria-hidden="true" /> Voir le site</a>
        {canEdit && <button type="button" className="primary-button" onClick={() => setAdding(true)}><Plus size={20} aria-hidden="true" /> {label}</button>}
      </PageActions>
      <nav className="page-tabs" aria-label="Parties du site">
        <div className="page-tabs-list">
          {([["images", "Images du haut"], ["actualites", "Actualités"], ["questions", "Questions"]] as Array<[Section, string]>).map(([key, name]) => (
            <button key={key} type="button" className={`page-tab${section === key ? " current" : ""}`} aria-current={section === key ? "page" : undefined} onClick={() => setSection(key)}>{name}</button>
          ))}
        </div>
      </nav>
      {section === "images" && <Slides {...panel} />}
      {section === "actualites" && <NewsList {...panel} />}
      {section === "questions" && <Questions {...panel} />}
    </div>
  );
}

type PanelProps = { canEdit: boolean; refreshSignal: number; adding: boolean; onAdded: () => void };

/** La liste d'une partie du site, et la fenêtre de l'élément touché. */
function useSitePart<T extends { id: string }>(path: string, { refreshSignal, adding, onAdded }: PanelProps) {
  const list = useLoad<T[]>(path, refreshSignal);
  const [open, setOpen] = useState<T | null>(null);
  const close = () => { setOpen(null); onAdded(); };
  return { list, open: adding ? ("new" as const) : open, setOpen, close, saved: (rows: T[]) => { list.setData(rows); close(); } };
}

function Slides(props: PanelProps) {
  const part = useSitePart<Slide>(SLIDES, props);
  const rows = part.list.data;
  return (
    <>
      {part.list.error && <p className="notice warn">{part.list.error}</p>}
      {!part.list.error && (
        <ListRows onOpen={props.canEdit ? part.setOpen : undefined} empty={<p>Aucune image choisie. Le haut du site garde ses images d&apos;origine.</p>}
          items={rows && rows.map((item, index): ListItem<Slide> => ({
            key: item.id, picture: pictureOf(item.image), name: item.titre, detail: item.texte ?? undefined, side: rows.length > 1 ? rank(index) : undefined,
            marks: [...(item.image ? [] : [{ text: "Sans photo", tone: "wait" } as Remark]), ...hidden(item)], row: item,
          }))} />
      )}
      {part.open && <SlideWindow slide={part.open === "new" ? null : part.open} all={rows ?? []} onClose={part.close} onSaved={part.saved} />}
    </>
  );
}

function NewsList(props: PanelProps) {
  const part = useSitePart<News>(NEWS, props);
  const rows = part.list.data;
  return (
    <>
      {part.list.error && <p className="notice warn">{part.list.error}</p>}
      {!part.list.error && (
        <ListRows onOpen={props.canEdit ? part.setOpen : undefined} empty={<p>Aucune actualité. Écrivez la première : une rentrée, un événement, un résultat.</p>}
          items={rows && rows.map((item): ListItem<News> => ({
            key: item.id, picture: pictureOf(item.image), name: item.titre, detail: `${item.categorie}, ${dayText(item.datePublication.slice(0, 10), { day: "numeric", month: "long", year: "numeric" })}`,
            marks: [...(item.aLaUne ? [{ text: "En premier", tone: "ok" } as Remark] : []), ...hidden(item)], row: item,
          }))} />
      )}
      {part.open && <NewsWindow item={part.open === "new" ? null : part.open} all={rows ?? []} onClose={part.close} onSaved={part.saved} />}
    </>
  );
}

function Questions(props: PanelProps) {
  const part = useSitePart<Question>(QUESTIONS, props);
  const rows = part.list.data;
  return (
    <>
      {part.list.error && <p className="notice warn">{part.list.error}</p>}
      {!part.list.error && (
        <ListRows faces={false} onOpen={props.canEdit ? part.setOpen : undefined} empty={<p>Aucune question. Ajoutez celles que les parents posent le plus souvent.</p>}
          items={rows && rows.map((item): ListItem<Question> => ({ key: item.id, name: item.question, detail: item.reponse, marks: hidden(item), row: item }))} />
      )}
      {part.open && <QuestionWindow item={part.open === "new" ? null : part.open} all={rows ?? []} onClose={part.close} onSaved={part.saved} />}
    </>
  );
}

/** Le lien d'aperçu d'une photo qu'on vient de choisir, ou celle déjà en place. */
function usePreview(file: File | null, current: string | null) {
  const picked = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked); }, [picked]);
  return picked ?? current;
}

/** Un bouton facultatif : ce qui est écrit dessus, et la page qu'il ouvre. */
function ButtonFields({ text, link, placeholder, onChange }: { text: string; link: string; placeholder: string; onChange: (patch: { text?: string; link?: string }) => void }) {
  const [free, setFree] = useState(Boolean(link) && !PAGES.some(([path]) => path === link));
  return (
    <>
      <div className="form-grid">
        <label>Ajouter un bouton<input maxLength={40} placeholder={placeholder} value={text} onChange={(event) => onChange({ text: event.target.value, ...(event.target.value ? {} : { link: "" }) })} /></label>
        {text && (
          <label>Il ouvre
            <select required value={free ? "autre" : link} onChange={(event) => { const other = event.target.value === "autre"; setFree(other); onChange({ link: other ? "" : event.target.value }); }}>
              <option value="">Choisir</option>
              {PAGES.map(([path, name]) => <option key={path} value={path}>{name}</option>)}
              <option value="autre">Une autre adresse</option>
            </select>
          </label>
        )}
      </div>
      {text && free && <label>Quelle adresse ?<input required type="url" placeholder="https://" value={link} onChange={(event) => onChange({ link: event.target.value })} /></label>}
    </>
  );
}

export function PlaceField({ count, value, onChange }: { count: number; value: number; onChange: (place: number) => void }) {
  if (count < 2) return null;
  return (
    <label>Sa place
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {Array.from({ length: count }, (_, index) => <option key={index} value={index}>{rank(index)}</option>)}
      </select>
    </label>
  );
}

function ShownField({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="check-line"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span>Montrer sur le site</span></label>;
}

export function useRemoval(path: string, title: string, question: string, onSaved: (rows: never[]) => void, action: ReturnType<typeof useAction>) {
  return async () => {
    if (!(await askConfirm({ title: `Supprimer « ${title} » ?`, message: question, confirmLabel: "Supprimer", danger: true }))) return;
    void action.run(async () => {
      const rows = await send<never[]>(path, "DELETE", undefined, true);
      toast("C'est supprimé.");
      onSaved(rows);
    });
  };
}

function SlideWindow({ slide, all, onClose, onSaved }: { slide: Slide | null; all: Slide[]; onClose: () => void; onSaved: (rows: Slide[]) => void }) {
  const before = slide ? all.findIndex((item) => item.id === slide.id) : all.length;
  const [form, setForm] = useState({ titre: slide?.titre ?? "", texte: slide?.texte ?? "", surtitre: slide?.surtitre ?? "", boutonLibelle: slide?.boutonLibelle ?? "", boutonLien: slide?.boutonLien ?? "", actif: slide?.actif ?? true });
  const [place, setPlace] = useState(before);
  const [file, setFile] = useState<File | null>(null);
  const image = usePreview(file, pictureOf(slide?.image ?? null));
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const remove = useRemoval(`${SLIDES}/${slide?.id}`, slide?.titre ?? "", "L'image et son texte disparaîtront du site.", onSaved, action);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const body = new FormData();
      for (const [key, value] of Object.entries(form)) body.append(key, String(value));
      if (file) body.append("image", file);
      let rows = await apiFetch<Slide[]>(slide ? `${SLIDES}/${slide.id}` : SLIDES, { method: slide ? "PATCH" : "POST", body, silent: true });
      const saved = slide ?? rows.find((item) => !all.some((known) => known.id === item.id));
      if (saved && place !== before) rows = await send<Slide[]>("/vitrine/gestion/ordre", "POST", { ids: moved(rows, saved.id, place) }, true);
      toast(form.actif ? "C'est sur le site." : "C'est enregistré, sans être montré.");
      onSaved(rows);
    });
  };
  return (
    <Modal title={slide ? "Corriger une image du haut" : "Ajouter une image en haut du site"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <figure className="site-view" style={image ? { backgroundImage: `url("${image}")` } : undefined}>
          {!image && <ImagePlus size={30} aria-hidden="true" />}
          <figcaption>
            {form.surtitre && <small>{form.surtitre}</small>}
            <strong>{form.titre || "Votre titre"}</strong>
            {form.texte && <span>{form.texte}</span>}
            {form.boutonLibelle && <em>{form.boutonLibelle}</em>}
          </figcaption>
        </figure>
        <FileField label={slide?.image ? "Changer la photo" : "Photo"} accept={PICTURES} file={file} required={!slide} hint="Une photo prise en largeur rend mieux." onChange={setFile} />
        <label>Titre<input required maxLength={120} placeholder="Exemple : Rentrée le 5 octobre" value={form.titre} onChange={(event) => set({ titre: event.target.value })} /></label>
        <label>Phrase sous le titre (facultatif)<textarea rows={2} maxLength={400} value={form.texte} onChange={(event) => set({ texte: event.target.value })} /></label>
        <details className="sheet-more">
          <summary>Bouton, place et petit texte</summary>
          <ButtonFields text={form.boutonLibelle} link={form.boutonLien} placeholder="Exemple : Je m'inscris" onChange={({ text, link }) => set({ ...(text === undefined ? {} : { boutonLibelle: text }), ...(link === undefined ? {} : { boutonLien: link }) })} />
          <div className="form-grid">
            <PlaceField count={slide ? all.length : all.length + 1} value={place} onChange={setPlace} />
            <label>Petit texte au-dessus du titre<input maxLength={80} placeholder="Exemple : Rentrée 2026-2027" value={form.surtitre} onChange={(event) => set({ surtitre: event.target.value })} /></label>
          </div>
        </details>
        <ShownField checked={form.actif} onChange={(actif) => set({ actif })} />
        {slide && <p className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Supprimer cette image</button></p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={slide ? "Enregistrer" : "Mettre sur le site"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

function NewsWindow({ item, all, onClose, onSaved }: { item: News | null; all: News[]; onClose: () => void; onSaved: (rows: News[]) => void }) {
  const [form, setForm] = useState({
    titre: item?.titre ?? "",
    resume: item?.resume ?? "",
    contenu: item?.contenu ?? "",
    categorie: item?.categorie ?? "Vie de l'université",
    datePublication: item?.datePublication.slice(0, 10) ?? localDay(),
    lienLibelle: item?.lienLibelle ?? "",
    lien: item?.lien ?? "",
    aLaUne: item?.aLaUne ?? false,
    actif: item?.actif ?? true,
  });
  const [file, setFile] = useState<File | null>(null);
  const [without, setWithout] = useState(false);
  const image = usePreview(file, without ? null : pictureOf(item?.image ?? null));
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const remove = useRemoval(`${NEWS}/${item?.id}`, item?.titre ?? "", "L'actualité disparaîtra du site.", onSaved, action);
  const topics = [...new Set([...TOPICS, ...all.map((news) => news.categorie)])];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const body = new FormData();
      for (const [key, value] of Object.entries(form)) body.append(key, String(value));
      if (file) body.append("image", file);
      else if (without) body.append("retirerImage", "true");
      const rows = await apiFetch<News[]>(item ? `${NEWS}/${item.id}` : NEWS, { method: item ? "PATCH" : "POST", body, silent: true });
      toast(form.actif ? "C'est sur le site." : "C'est enregistré, sans être montré.");
      onSaved(rows);
    });
  };
  return (
    <Modal title={item ? "Corriger une actualité" : "Écrire une actualité"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Titre<input required maxLength={140} placeholder="Exemple : Portes ouvertes samedi" value={form.titre} onChange={(event) => set({ titre: event.target.value })} /></label>
        <label>En une ou deux phrases<textarea required rows={2} maxLength={320} value={form.resume} onChange={(event) => set({ resume: event.target.value })} /></label>
        <label>Tout le texte (facultatif)<textarea rows={5} maxLength={6000} value={form.contenu} onChange={(event) => set({ contenu: event.target.value })} /><small>Il s&apos;ouvre quand on touche l&apos;actualité.</small></label>
        {image && <span className="site-picture" style={{ backgroundImage: `url("${image}")` }} />}
        <FileField label={image ? "Changer la photo" : "Photo (facultatif)"} accept={PICTURES} file={file} onChange={(picked) => { setFile(picked); setWithout(false); }} />
        {item?.image && !file && !without && <p className="sheet-links"><button type="button" className="link-button" onClick={() => setWithout(true)}>Enlever la photo</button></p>}
        <div className="form-grid">
          <label>Date<input required type="date" value={form.datePublication} onChange={(event) => set({ datePublication: event.target.value })} /></label>
          <label>Sujet<select value={form.categorie} onChange={(event) => set({ categorie: event.target.value })}>{topics.map((topic) => <option key={topic}>{topic}</option>)}</select></label>
        </div>
        <label className="check-line"><input type="checkbox" checked={form.aLaUne} onChange={(event) => set({ aLaUne: event.target.checked })} /><span>La montrer en premier<small>Elle prend la place de celle qui est en premier aujourd&apos;hui.</small></span></label>
        <ShownField checked={form.actif} onChange={(actif) => set({ actif })} />
        <details className="sheet-more" open={Boolean(item?.lienLibelle)}>
          <summary>Mettre un bouton sous le texte</summary>
          <ButtonFields text={form.lienLibelle} link={form.lien} placeholder="Exemple : Je m'inscris" onChange={({ text, link }) => set({ ...(text === undefined ? {} : { lienLibelle: text }), ...(link === undefined ? {} : { lien: link }) })} />
        </details>
        {item && <p className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Supprimer cette actualité</button></p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={item ? "Enregistrer" : "Publier"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

function QuestionWindow({ item, all, onClose, onSaved }: { item: Question | null; all: Question[]; onClose: () => void; onSaved: (rows: Question[]) => void }) {
  const before = item ? all.findIndex((entry) => entry.id === item.id) : all.length;
  const [form, setForm] = useState({ question: item?.question ?? "", reponse: item?.reponse ?? "", actif: item?.actif ?? true });
  const [place, setPlace] = useState(before);
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const remove = useRemoval(`${QUESTIONS}/${item?.id}`, item?.question ?? "", "La question et sa réponse disparaîtront du site.", onSaved, action);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      let rows = await send<Question[]>(item ? `${QUESTIONS}/${item.id}` : QUESTIONS, item ? "PATCH" : "POST", form, true);
      const saved = item ?? rows.find((entry) => !all.some((known) => known.id === entry.id));
      if (saved && place !== before) rows = await send<Question[]>(`${QUESTIONS}/ordre`, "POST", { ids: moved(rows, saved.id, place) }, true);
      toast(form.actif ? "C'est sur le site." : "C'est enregistré, sans être montré.");
      onSaved(rows);
    });
  };
  return (
    <Modal title={item ? "Corriger une question" : "Ajouter une question"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Question<input required maxLength={200} placeholder="Exemple : Combien coûte l'inscription ?" value={form.question} onChange={(event) => set({ question: event.target.value })} /></label>
        <label>Réponse<textarea required rows={5} maxLength={1500} value={form.reponse} onChange={(event) => set({ reponse: event.target.value })} /></label>
        <PlaceField count={item ? all.length : all.length + 1} value={place} onChange={setPlace} />
        <ShownField checked={form.actif} onChange={(actif) => set({ actif })} />
        {item && <p className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Supprimer cette question</button></p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={item ? "Enregistrer" : "Mettre sur le site"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
