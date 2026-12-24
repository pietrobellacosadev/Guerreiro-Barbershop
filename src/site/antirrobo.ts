import { useGlobal } from "../comum/api.ts";

type Turnstile = { render: (alvo: HTMLElement, opcoes: Record<string, unknown>) => string; remove: (id: string) => void };
let carga: Promise<Turnstile> | undefined;
const carrega = () =>
  (carga ??= new Promise((pronto, falhou) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.onload = () => pronto((window as unknown as { turnstile: Turnstile }).turnstile);
    s.onerror = () => {
      carga = undefined; // deixa tentar de novo
      s.remove();
      falhou(new Error("A verificação de segurança não carregou. Confira a internet, desligue bloqueadores e tente de novo."));
    };
    document.head.append(s);
  }));

/** Turnstile, da Cloudflare. Quase sempre passa sozinho; quando desconfia, mostra uma caixa em `alvo`. Cada ficha vale um pedido. */
export function useAntirrobo() {
  const { antirrobo } = useGlobal().loja;
  return async (alvo: HTMLElement) => {
    if (!antirrobo) return "";
    const turnstile = await carrega();
    return new Promise<string>((pronto, falhou) => {
      const fim = (f: () => void) => () => (turnstile.remove(id), f());
      const erro = fim(() => falhou(new Error("A verificação de segurança falhou. Tente de novo.")));
      const id = turnstile.render(alvo, {
        sitekey: antirrobo, language: "pt-br", size: "flexible", appearance: "interaction-only", retry: "never",
        theme: document.documentElement.dataset.theme,
        // Num celular baixo a caixa abre atrás do menu. O aviso vem antes de ela crescer: por isso a espera.
        "before-interactive-callback": () => setTimeout(() => alvo.scrollIntoView({ block: "center" }), 300),
        callback: (ficha: string) => fim(() => pronto(ficha))(), "error-callback": erro, "timeout-callback": erro, "expired-callback": erro,
      });
    });
  };
}
