import { useSyncExternalStore } from "react";
import { api } from "./api.ts";

/** O site como aplicativo: instalar na tela de início e receber o lembrete do horário. */

type Convite = Event & { prompt: () => Promise<unknown> };
let convite: Convite | null = null; // o navegador só entrega quando ainda dá para instalar
const ouvintes = new Set<() => void>();
const guarda = (c: Convite | null) => ((convite = c), ouvintes.forEach((f) => f()));
/** Chamada em main.tsx, antes da primeira tela: o convite chega uma vez só, logo depois de a página carregar. */
export function esperaConvite() {
  addEventListener("beforeinstallprompt", (e) => (e.preventDefault(), guarda(e as Convite)));
  addEventListener("appinstalled", () => guarda(null));
}
export const useConvite = () => useSyncExternalStore((f) => (ouvintes.add(f), () => void ouvintes.delete(f)), () => convite);
export const instalar = () => convite?.prompt().finally(() => guarda(null)); // cada convite vale uma vez

export const podeAvisar = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** O iPhone só recebe avisos com o site na tela de início. O iPad se apresenta como Mac, mas com tela de toque. */
export const noIphone = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

const inscricao = async () => (podeAvisar() ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);

/** Se este aparelho já avisa, passa os avisos para a conta de quem entrou agora. */
export async function confereLembrete() {
  const atual = await inscricao();
  if (atual) await api("/avisos", { endereco: atual.endpoint }).catch(() => {}); // sem internet, a tela ainda mostra que está ligado
  return !!atual;
}
export async function ligaLembrete(chave: string) {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Para receber o lembrete, toque de novo e escolha Permitir. Se a pergunta não aparecer, libere as notificações nas configurações do navegador.");
  await navigator.serviceWorker.register("/sw.js").catch(() => {
    throw new Error("Sem conexão. Confira a internet e tente de novo.");
  });
  const { pushManager } = await navigator.serviceWorker.ready;
  await (await pushManager.getSubscription())?.unsubscribe(); // uma inscrição antiga, de outra chave, impediria a nova
  const nova = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave }).catch(() => {
    throw new Error("Este navegador não conseguiu ligar o lembrete. Tente pelo Chrome, ou pelo Safari no iPhone.");
  });
  await api("/avisos", { endereco: nova.endpoint });
}
export async function desligaLembrete() {
  const atual = await inscricao();
  if (!atual) return;
  await api("/avisos/desligar", { endereco: atual.endpoint });
  await atual.unsubscribe();
}
