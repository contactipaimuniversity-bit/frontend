// Recherche tolérante, la même que côté serveur (sgi/src/common/recherche.ts).
// On retrouve ce qu'on cherche sans l'écrire exactement : accents et majuscules
// ignorés, mots dans n'importe quel ordre, collés ou coupés, début de mot
// suffisant, écriture « comme ça se prononce », lettres oubliées, en trop,
// changées ou inversées, mot de trop. Le plus ressemblant vient en premier.

/** « firm » : ce que la liste ne montre pas (le quartier, l'école d'avant) ne pardonne que l'écriture à l'oreille. */
type Texts = Array<string | { firm: string | null | undefined } | null | undefined>;
type Word = { text: string; sound: string; letters: number; heard: number; asker: number; mark: number };
type Text = { plain: string; compact: string; firm: boolean; words: Word[] | null; pairs: Word[] | null };
type Term = Word & { id: number; digits: boolean; bare: Word | null };
type Asked = { needed: Term[]; extra: Term[]; whole: Term | null };

export const normalizeSearch = (value: string) =>
  value.toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Le mot tel qu'on l'entend : Philippe et Filipe, Moukoko et Mukoko, Batsimba et Batsinba, Ngoma et Goma, inscription et inscripsion. */
function soundOf(word: string) {
  const heard = word
    .replace(/^[mn](?=[bcdfgjkpstvz])/, "").replace(/(^|[^s])tion/g, "$1sion")
    .replace(/ch(?=[rl])/g, "k").replace(/t?s?ch|sh/g, "C").replace(/ph/g, "f").replace(/gn/g, "n").replace(/dj/g, "j")
    .replace(/gu(?=[eiy])/g, "G").replace(/g(?=[eiy])/g, "j").replace(/G/g, "g")
    .replace(/qu?|ck/g, "k").replace(/c(?=[eiy])/g, "s").replace(/c/g, "k")
    .replace(/(?:er|ez|et)$/, "e").replace(/[sx]$/, "").replace(/x/g, "ks").replace(/z/g, "s")
    .replace(/w|ou|oo/g, "u").replace(/y/g, "i").replace(/eau|au/g, "o").replace(/ai|ei/g, "e")
    .replace(/h/g, "").replace(/m(?=[bp])/g, "n").replace(/en(?=[bcdfgjklpqrstv])/g, "an")
    .replace(/(.)\1+/g, "$1");
  // Les lettres muettes de la fin : Arnaud et Arnaut, Bernadette et Bernadet.
  const cut = heard.length > 3 && heard.endsWith("e") ? heard.slice(0, -1) : heard;
  return cut.length > 3 && /[tdp]$/.test(cut) ? cut.slice(0, -1) : cut;
}

// Une case par lettre présente : on écarte d'un coup d'œil les mots qui n'ont rien à voir.
function lettersOf(text: string) {
  let mask = 0;
  for (let i = 0; i < text.length; i += 1) mask |= 1 << (text.charCodeAt(i) & 31);
  return mask;
}
function missing(typed: number, word: number) {
  let rest = typed & ~word;
  let count = 0;
  for (; rest; rest &= rest - 1) count += 1;
  return count;
}

// Les mêmes mots et les mêmes textes reviennent à chaque lettre tapée : on ne
// les prépare qu'une fois, et seulement quand il le faut.
const knownWords = new Map<string, Word>();
const knownTexts = new Map<string, Text>();
function wordOf(text: string): Word {
  let word = knownWords.get(text);
  if (!word) {
    const sound = soundOf(text);
    word = { text, sound, letters: lettersOf(text), heard: lettersOf(sound), asker: 0, mark: 0 };
    if (knownWords.size > 30000) knownWords.clear();
    knownWords.set(text, word);
  }
  return word;
}
function textOf(value: string, firm = false): Text {
  const key = firm ? `=${value}` : value;
  let text = knownTexts.get(key);
  if (!text) {
    const plain = normalizeSearch(value);
    text = { plain: ` ${plain} `, compact: /\d/.test(plain) ? plain.replace(/ /g, "") : "", firm, words: null, pairs: null };
    if (knownTexts.size > 20000) knownTexts.clear();
    knownTexts.set(key, text);
  }
  return text;
}
const textsOf = (values: Texts) => values.flatMap((value) => {
  const firm = typeof value === "object" && value !== null;
  const plain = firm ? value.firm : value;
  return plain ? [textOf(plain, firm)] : [];
});
const partsOf = (text: Text) => text.plain.split(" ").filter(Boolean);
const wordsOf = (text: Text) => (text.words ??= partsOf(text).filter((part) => !/\d/.test(part)).map(wordOf));
/** Deux mots collés : « jeanpierre » pour Jean Pierre, dans un sens ou dans l'autre pour un nom. */
function pairsOf(text: Text) {
  if (!text.pairs) {
    const parts = partsOf(text);
    text.pairs = parts.flatMap((first, i) => parts.flatMap((second, j) => (i !== j && (j === i + 1 || parts.length < 5) && !/\d/.test(first + second) ? [wordOf(first + second)] : [])));
  }
  return text.pairs;
}

/** Lettres à ajouter, enlever, changer ou inverser pour passer d'un mot à l'autre (au plus « max » + 1). */
function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      least = Math.min(least, row[j]);
    }
    if (least > max) return max + 1;
    before = last;
    last = row;
  }
  return last[b.length];
}

/** Ressemblance malgré les fautes, avec le mot entier ou avec son début (on est peut-être en train de l'écrire). */
function typo(typed: string, word: string, typedLetters: number, wordLetters: number) {
  const size = typed.length;
  const max = Math.min(4, Math.floor(size * 0.4));
  if (size < 3 || word.length < size - max || missing(typedLetters, wordLetters) > max) return 0;
  const entire = distance(typed, word, max);
  let missed = entire;
  if (size > 3 && word.length > size)
    for (const length of [size - 1, size, size + 1]) missed = Math.min(missed, distance(typed, word.slice(0, length), max));
  if (missed > max) return 0;
  const sameStart = typed[0] === word[0];
  // Un mot court ne ressemble vraiment qu'à un mot entier.
  if (size > 3 && (size > 4 ? missed : entire) <= (size > 7 ? 2 : 1) && (sameStart || size > 5)) return 0.7 - missed * 0.04;
  return sameStart || missed <= Math.floor(size * 0.3) ? 0.5 - missed * 0.05 : 0;
}

/** Écrit ainsi : le mot entier, son début ou un bout ; un numéro, avec ou sans espaces et indicatif. */
function written(term: Term, text: Text) {
  if (text.plain.includes(` ${term.text}`)) return text.plain.includes(` ${term.text} `) ? 1 : 0.96;
  // Un bout de mot très court se retrouve partout : il passe après les débuts de mots.
  if (term.text.length > 1 && text.plain.includes(term.text)) return term.digits || term.text.length > 3 ? 0.9 : 0.79;
  if (!term.digits || !text.compact) return 0;
  if (text.compact.startsWith(term.text)) return text.compact.length === term.text.length ? 1 : 0.96;
  return text.compact.includes(term.text) || (text.compact.length > 7 && term.text.endsWith(text.compact)) ? 0.9 : 0;
}

const withoutZeros = (text: string) => text.replace(/(^|\D)0+(?=\d)/g, "$1");

/** Écrit autrement : même son, une ou plusieurs fautes, deux mots collés ; un numéro sans ses zéros ou avec un chiffre faux. */
function resembling(term: Term, text: Text) {
  if (term.digits) {
    if (!text.compact || term.text.length < 3) return 0;
    // « RC126 » pour RC-2026-000126 : l'année du milieu ne se dit pas toujours.
    const parts = partsOf(text);
    const numbers = [text.compact, ...parts, parts.filter((part) => !/^20\d\d$/.test(part)).join("")];
    if (numbers.some((number) => withoutZeros(number) === withoutZeros(term.text))) return 0.85;
    // Un numéro de téléphone supporte deux chiffres faux ; un matricule, un seul : ils se suivent.
    const wrong = /^\d{8,}$/.test(term.text) ? 2 : 1;
    return term.text.length > 5 && numbers.some((number) => distance(term.text, number, wrong) <= wrong) ? 0.65 : 0;
  }
  if (term.text.length < 3) return 0;
  if (text.firm) return wordsOf(text).some((word) => word.sound === term.sound) ? 0.84 : 0;
  let top = 0;
  const compare = (word: Word) => {
    if (word.asker !== term.id) {
      word.asker = term.id;
      word.mark = word.sound === term.sound ? 0.84
        : (term.sound.length > 2 && word.sound.startsWith(term.sound)) || (term.bare && word.sound === term.bare.sound) ? 0.8
        : Math.max(typo(term.text, word.text, term.letters, word.letters), term.text.length > 3 ? typo(term.sound, word.sound, term.heard, word.heard) : 0);
    }
    top = Math.max(top, word.mark);
  };
  wordsOf(text).forEach(compare);
  if (term.text.length > 4 && top < 0.8) pairsOf(text).forEach(compare);
  return top;
}

// Petits mots qui n'empêchent jamais de trouver : « comment ajouter un étudiant », « madame Bemba ».
const SMALL_WORDS = new Set("a ai au aux avec ce ces cette comment d dans de des du elle en est et faire fait faut il j je l la le les leur m ma madame mademoiselle me mes mlle mme mon monsieur mr n ne nous on ou par pas peut peux pour qu quand que quel quelle qui quoi s sa se ses son sur t un une veut veux vouloir y".split(" "));

let terms = 0;
function termOf(text: string): Term {
  terms += 1;
  const digits = /\d/.test(text);
  // « lappel », « dacces » : l'apostrophe oubliée.
  const bare = !digits && text.length > 4 && /^[dl][aeiouyh]/.test(text) ? wordOf(text.slice(1)) : null;
  return { ...wordOf(text), id: terms, digits, bare };
}
function ask(query: string): Asked {
  const typed = normalizeSearch(query).split(" ").filter(Boolean);
  // « 06 512 34 56 » est un seul numéro.
  const parts: string[] = [];
  typed.forEach((part, index) => {
    if (index && /^\d{1,3}$/.test(part) && /^\d{1,3}$/.test(typed[index - 1])) parts[parts.length - 1] += part;
    else parts.push(part);
  });
  const heavy = parts.filter((part) => !SMALL_WORDS.has(part));
  const needed = heavy.length ? heavy : parts;
  const whole = needed.length > 1 && needed.every((part) => !/\d/.test(part)) ? needed.join("") : "";
  return {
    needed: needed.map(termOf),
    extra: heavy.length ? parts.filter((part) => SMALL_WORDS.has(part)).map(termOf) : [],
    whole: whole.length > 3 && whole.length < 25 ? termOf(whole) : null,
  };
}

/** La meilleure note d'un mot tapé parmi les textes d'un élément ; à égalité, le premier texte (le nom) l'emporte. */
function best(term: Term, texts: Text[], compare: (term: Term, text: Text) => number) {
  let top = 0;
  for (let rank = 0; rank < texts.length; rank += 1) top = Math.max(top, compare(term, texts[rank]) - Math.min(rank, 10) * 0.002);
  return top;
}

const levelOf = (mark: number) => (mark > 0.87 ? 4 : mark > 0.74 ? 3 : mark > 0.57 ? 2 : mark > 0 ? 1 : 0);
const mean = (marks: number[]) => marks.reduce((total, mark) => total + mark, 0) / marks.length;

/** 4 : c'est écrit ainsi ; 3 : ça se prononce pareil ; 2 : presque ; 1 : de loin ; 0,5 : une partie seulement ; 0 : rien. */
function weigh(asked: Asked, texts: Text[], exactOnly: boolean) {
  const bonus = asked.extra.filter((term) => best(term, texts, written) > 0.94).length * 0.004;
  const exact = asked.needed.map((term) => best(term, texts, written));
  const glued = asked.whole ? best(asked.whole, texts, written) - 0.02 : 0;
  if (Math.min(...exact) > 0.87) return { level: 4, score: mean(exact) + bonus };
  if (glued > 0.87) return { level: 4, score: glued + bonus };
  if (exactOnly) return { level: 0, score: 0 };
  const marks = exact.map((mark, index) => (mark > 0.87 ? mark : Math.max(mark, best(asked.needed[index], texts, resembling))));
  const level = levelOf(Math.min(...marks));
  const near = asked.whole ? best(asked.whole, texts, resembling) - 0.02 : 0;
  if (near > 0.57 && levelOf(near) > level) return { level: levelOf(near), score: near + bonus };
  const sure = marks.filter((mark) => mark > 0.57).length;
  return { level: !level && marks.length > 1 && sure * 2 >= marks.length ? 0.5 : level, score: mean(marks) + bonus };
}

const CLOSE = 4;
const FAR = 12;

/** Ce qui correspond, le plus ressemblant d'abord, avec quelques noms voisins après les bons si on le veut. */
function find(query: string, list: Texts[], wide: boolean) {
  const asked = ask(query);
  if (!asked.needed.length) return null;
  const texts = list.map(textsOf);
  const single = asked.needed.length === 1 && !asked.needed[0].digits ? asked.needed[0].text : "";
  const more = wide && single.length > 3;
  const measure = (exactOnly: boolean) => texts.map((item, index) => ({ index, ...weigh(asked, item, exactOnly) })).filter((line) => line.level > 0)
    .sort((a, b) => b.level - a.level || b.score - a.score || a.index - b.index);
  // D'abord ce qui est écrit ainsi ; le reste seulement si on en a besoin.
  let found = more ? [] : measure(true);
  if (!found.length) found = measure(false);
  if (!found.length) return { level: 0, rows: [] };
  const top = found[0].level;
  const level = (value: number) => found.filter((line) => line.level === value);
  const kept = top < 2 ? level(top).slice(0, FAR)
    : !wide || !single ? level(top)
    : top === 2 ? [...level(2), ...level(1).slice(0, CLOSE)]
    : [...found.filter((line) => line.level > 2), ...level(2).slice(0, CLOSE)];
  return { level: top, rows: kept.map((line) => line.index) };
}

/** À quel point un élément ressemble à ce qui est tapé : 4 exact, 3 même son, 2 presque, 1 de loin, 0,5 en partie, 0 rien. */
export function matchLevel(query: string, ...texts: Texts) {
  const asked = ask(query);
  return asked.needed.length ? weigh(asked, textsOf(texts), false).level : 4;
}

/**
 * Ce qui correspond, le plus ressemblant d'abord. Après les bons résultats
 * viennent quelques noms voisins ; « strict » les laisse de côté dans les listes
 * qui servent à compter de l'argent ou à choisir en bloc.
 */
export const softFilter = <T,>(items: T[], query: string, text: (item: T) => Texts, strict = false) => searchIn(items, query, text, strict).rows;

/** La même recherche ; « near » dit que rien ne s'écrit ni ne se prononce ainsi : la liste montre seulement ce qui y ressemble. */
export function searchIn<T>(items: T[], query: string, text: (item: T) => Texts, strict?: boolean): { rows: T[]; near: boolean };
export function searchIn<T>(items: T[] | null | undefined, query: string, text: (item: T) => Texts, strict?: boolean): { rows: T[] | null; near: boolean };
export function searchIn<T>(items: T[] | null | undefined, query: string, text: (item: T) => Texts, strict = false) {
  const found = items && find(query, items.map(text), !strict);
  return { rows: found ? found.rows.map((index) => items[index]) : items ?? null, near: Boolean(found && found.level > 0 && found.level < 3) };
}

// Des mots qui reviennent partout : ils comptent moins que celui qui dit de quoi on parle.
const COMMON_WORDS = new Set("ajouter ajoute changer chercher corriger creer donner enregistrer faire gerer imprimer mettre modifier noter nouveau nouveaux nouvelle nouvelles ouvrir regarder retrouver saisir savoir sortir supprimer trouver voir".split(" "));
const weightOf = (term: Term) => (COMMON_WORDS.has(term.text) ? 0.3 : 1);

/**
 * Ce qu'on peut faire, à partir d'un mot ou d'une phrase entière : « comment ajouter
 * une filière », « encaicer de l'argent ». « text » donne d'abord le nom, puis les
 * autres mots. À égalité, le nom qui reprend le plus de mots tapés l'emporte.
 * « told » : la part de ce qui est demandé que l'élément contient ;
 * « named » : la part de son nom qui est demandée.
 * « forgiving » : un mot que rien ne contient, le nom d'une personne par exemple,
 * est laissé de côté ; « known » est le nombre de mots qui restent, « share » leur part.
 */
export function rankAnswers<T>(items: T[], query: string, text: (item: T) => Array<string | null | undefined>, forgiving = false) {
  const { needed: asked, extra } = ask(query);
  if (!asked.length || normalizeSearch(query).length < 2) return [];
  const typed = [textOf(query)];
  const mark = (term: Term, texts: Text[]) => {
    const exact = best(term, texts, written);
    const value = exact > 0.87 ? exact : Math.max(exact, best(term, texts, resembling));
    return value > 0.57 ? value : 0;
  };
  const lines = items.map((item, index) => {
    const [title, ...others] = text(item).map((value) => textsOf([value]));
    const rest = others.flat();
    // Les petits mots départagent : « qui n'a pas payé » et « payer un fournisseur ».
    const alike = Math.min(4, extra.filter((term) => best(term, title, written) > 0.94).length) * 0.02;
    return { item, index, alike, marks: asked.map((term) => Math.max(mark(term, title), mark(term, rest) * 0.93)) };
  });
  const kept = asked.map((term, place) => ({ term, place })).filter(({ place }) => !forgiving || lines.some((line) => line.marks[place] > 0.75));
  const total = kept.reduce((sum, { term }) => sum + weightOf(term), 0);
  if (!total) return [];
  const share = total / asked.reduce((sum, term) => sum + weightOf(term), 0);
  const found = lines.map(({ item, index, alike, marks }) => ({ item, index, alike, told: kept.reduce((sum, { term, place }) => sum + marks[place] * weightOf(term), 0) / total }))
    .filter((line) => line.told >= 0.45)
    .map((line) => {
      const name = ask(text(line.item)[0] ?? "").needed;
      const named = name.reduce((sum, term) => sum + mark(term, typed) * weightOf(term), 0) / Math.max(0.3, name.reduce((sum, term) => sum + weightOf(term), 0));
      return { ...line, named, score: line.told + named * 0.2 + line.alike, known: kept.length, share };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);
  return found.filter((line) => line.score > found[0].score - 0.3);
}
export const bestAnswers = <T,>(items: T[], query: string, text: (item: T) => Array<string | null | undefined>) => rankAnswers(items, query, text).map((line) => line.item);

/** Le même nom à l'oreille, dans un sens ou dans l'autre : « Filipe Mabyala » et « MABIALA Philippe ». */
export const sameName = (first: string, second: string) => {
  const heard = (name: string) => normalizeSearch(name).split(" ").map((word) => wordOf(word).sound).sort().join(" ");
  return heard(first) === heard(second);
};
