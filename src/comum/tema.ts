import { type MouseEvent, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export type Tema = "light" | "dark";
const raiz = document.documentElement;
const ouvintes = new Set<() => void>();
const atual = () => raiz.dataset.theme as Tema; // definido no index.html, antes da primeira pintura
const assinar = (f: () => void) => (ouvintes.add(f), () => void ouvintes.delete(f));

export const useTema = () => useSyncExternalStore(assinar, atual);
function troca() {
  raiz.dataset.theme = atual() === "dark" ? "light" : "dark";
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = getComputedStyle(raiz).getPropertyValue("--color-fundo");
  try {
    localStorage.tema = atual();
  } catch {} // armazenamento bloqueado: a escolha vale só nesta visita
  ouvintes.forEach((f) => f());
}

/** O tema novo abre em círculo a partir do botão tocado. Sem suporte no navegador, ou com "reduzir movimento" ligado, troca na hora. */
export function trocarTema(e: MouseEvent<HTMLElement>) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return troca();
  const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
  const x = left + width / 2, y = top + height / 2;
  const ate = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(() => flushSync(troca)).ready.then(
    () => raiz.animate({ clipPath: [0, ate].map((raio) => `circle(${raio}px at ${x}px ${y}px)`) }, { duration: 600, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" }),
    () => {}, // outro toque no meio pula a animação, e o tema já trocou
  );
}
