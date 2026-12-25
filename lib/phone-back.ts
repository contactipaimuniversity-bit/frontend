import { useEffect, useEffectEvent } from "react";

// Sur un téléphone, le bouton « retour » ferme d'abord ce qui est ouvert par-dessus l'écran
// (fenêtre, menu, aide) ; on ne quitte l'écran qu'à l'appui suivant. Ce qui s'ouvre pose donc
// une étape dans l'historique, retirée quand on le ferme autrement.

const STEP = "ipaimStep";
const onPhone = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;
const onStep = () => Boolean((window.history.state as Record<string, unknown> | null)?.[STEP]);
const address = () => window.location.pathname + window.location.search;

let layers: Array<() => void> = [];
let watching = false;
// L'écran sur lequel l'étape est posée.
let screen = "";
// Notre propre retour en arrière est parti : ce qui doit le suivre attend qu'il arrive.
let waiting: Array<() => void> | null = null;
// Le prochain retour quitte vraiment l'écran, même si une fenêtre est encore là.
let leaving = false;

function settle() {
  if (waiting) return;
  if (layers.length && !onStep()) {
    screen = address();
    window.history.pushState({ ...(window.history.state as object | null), [STEP]: true }, "");
  } else if (!layers.length && onStep()) {
    waiting = [];
    window.history.back();
  }
}
// Une fenêtre peut en remplacer une autre : on attend que l'écran soit redessiné.
const settleSoon = () => void window.setTimeout(settle, 0);

function onPop(event: PopStateEvent) {
  if (waiting) {
    event.stopImmediatePropagation();
    const next = waiting;
    waiting = null;
    next.forEach((run) => run());
    settleSoon();
    return;
  }
  if (leaving || !layers.length || onStep()) {
    leaving = false;
    settleSoon();
    return;
  }
  // Même adresse : seule l'étape de la fenêtre est partie, l'écran n'a rien à relire.
  if (address() === screen) event.stopImmediatePropagation();
  layers[layers.length - 1]();
  settleSoon();
}

/** Ce qui est ouvert se ferme aussi avec le bouton « retour » du téléphone. */
export function useBackCloses(onBack: () => void, active = true) {
  const back = useEffectEvent(onBack);
  useEffect(() => {
    if (!active || !onPhone()) return;
    if (!watching) {
      watching = true;
      window.addEventListener("popstate", onPop, true);
    }
    const layer = () => back();
    layers = [...layers, layer];
    settleSoon();
    return () => {
      layers = layers.filter((item) => item !== layer);
      settleSoon();
    };
  }, [active]);
}

/** Vrai quand une fenêtre a posé une étape : « run » est alors rejoué une fois l'étape retirée. */
export function afterStep(run: () => void) {
  if (waiting) {
    waiting.push(run);
    return true;
  }
  if (!onStep()) return false;
  waiting = [run];
  window.history.back();
  return true;
}

/** Quitter l'écran pour celui d'avant. */
export function leaveScreen() {
  leaving = true;
  window.history.back();
}
