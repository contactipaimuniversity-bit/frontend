import { useEffect, useEffectEvent } from "react";

const LAYER = "stuSheet";

/** Ferme ce qui est ouvert par-dessus l'écran, comme le bouton « retour » du téléphone. */
export const closeLayer = () => window.history.back();

/** Ce qui s'ouvre par-dessus l'écran se ferme aussi avec le bouton « retour » du téléphone. */
export function useLayer(onClose: () => void) {
  const closed = useEffectEvent(onClose);
  useEffect(() => {
    if (!(window.history.state as Record<string, unknown> | null)?.[LAYER]) window.history.pushState({ [LAYER]: true }, "");
    const onPop = () => closed();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeLayer(); };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, []);
}
