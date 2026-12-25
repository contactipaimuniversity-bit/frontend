// Une impression, du clic jusqu'à l'imprimante : une fenêtre s'ouvre tout de
// suite (préparation), puis propose d'imprimer, de voir ou d'envoyer le
// document. Il n'y a rien à aller chercher dans les téléchargements.

export const PRINT_EVENT = "ipaim-print";

/**
 * « keep » : on veut en garder une copie, pas l'imprimer ; « now » : déjà vu à l'écran, l'imprimante s'ouvre
 * tout de suite ; « note » : ce qu'il faut savoir devant l'imprimante.
 */
type Wish = { keep?: boolean; now?: boolean; note?: string };
export type PrintProgress =
  | { phase: "start"; label?: string }
  | ({ phase: "ready"; url: string; file: File } & Wish)
  | { phase: "failed"; message: string }
  // L'écran qui imprime a eu une erreur : la préparation en cours, s'il y en a une, s'arrête là.
  | { phase: "aborted"; message: string }
  // Fin d'une préparation qui n'a rien produit (rien à imprimer) : la fenêtre se ferme.
  | { phase: "end" };

function emit(detail: PrintProgress) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PRINT_EVENT, { detail }));
}

/** Ouvre la fenêtre de préparation (sans libellé : garde celui déjà affiché). */
export function printStarted(label?: string) {
  emit({ phase: "start", label });
}

/** Une erreur de l'écran qui imprime : la fenêtre de préparation la dit au lieu d'attendre sans fin. */
export const printAborted = (message: string) => emit({ phase: "aborted", message });

/** Le document est fini : la fenêtre propose quoi en faire. */
export function savePdf(pdf: { output(type: "blob"): Blob; save(fileName: string): unknown }, fileName: string, wish: Wish = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    pdf.save(fileName);
    return;
  }
  const file = new File([pdf.output("blob")], fileName, { type: "application/pdf" });
  emit({ phase: "ready", url: URL.createObjectURL(file), file, ...wish });
}

/** Met une copie dans les téléchargements. */
export function keepFile(url: string, fileName: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/** Un téléphone envoie (WhatsApp, email…) plus souvent qu'il n'imprime. */
export const canSend = (file: File) =>
  window.matchMedia("(hover: none) and (pointer: coarse)").matches && Boolean(navigator.canShare?.({ files: [file] }));

let frame: HTMLIFrameElement | null = null;
/** Ouvre la fenêtre d'impression de l'ordinateur, sans quitter l'écran. */
export function printFile(url: string) {
  frame?.remove();
  const sheet = document.createElement("iframe");
  frame = sheet;
  sheet.className = "print-frame";
  sheet.title = "Document à imprimer";
  sheet.onload = () => {
    try {
      sheet.contentWindow!.focus();
      sheet.contentWindow!.print();
    } catch {
      // Ce navigateur n'imprime pas ainsi : le document s'ouvre, avec son bouton d'impression.
      window.open(url, "_blank", "noopener");
    }
  };
  sheet.src = url;
  document.body.appendChild(sheet);
}

/** Une impression qui commence par rassembler ses données : la fenêtre s'ouvre tout de suite. */
export async function printTask<T>(label: string, task: () => Promise<T>): Promise<T> {
  printStarted(label);
  try {
    const result = await task();
    emit({ phase: "end" });
    return result;
  } catch (failure) {
    emit({ phase: "failed", message: failure instanceof Error ? failure.message : "Le document n'a pas pu être préparé." });
    throw failure;
  }
}
