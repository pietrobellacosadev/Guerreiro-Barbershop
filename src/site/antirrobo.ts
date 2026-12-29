import { useGlobal } from "../comum/api.ts";
import { carregaScript } from "../comum/script.ts";

type Turnstile = { render: (alvo: HTMLElement, opcoes: Record<string, unknown>) => string; remove: (id: string) => void };
const carrega = () => carregaScript("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit", "A verificação de segurança não carregou. Confira a internet, desligue bloqueadores e tente de novo.")
  .then(() => (window as unknown as { turnstile: Turnstile }).turnstile);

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
