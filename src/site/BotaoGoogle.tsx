import { useEffect } from "react";
import { useGlobal } from "../comum/api.ts";
import { carregaScript } from "../comum/script.ts";

type OAuth = { initTokenClient: (o: Record<string, unknown>) => { requestAccessToken: () => void } };
const carrega = () => carregaScript("https://accounts.google.com/gsi/client", "O Google não carregou. Tente de novo ou use seu e-mail.")
  .then(() => (window as unknown as { google: { accounts: { oauth2: OAuth } } }).google.accounts.oauth2);
/** Instagram e Facebook abrem o site dentro deles, e ali o Google recusa qualquer entrada. */
const DENTRO_DE_APP = /Instagram|FBAN|FBAV/.test(navigator.userAgent);

/** Abre a janela do Google. A credencial que ela devolve é conferida no servidor. */
export function BotaoGoogle({ ocupado, aoEntrar, aoFalhar }: { ocupado: boolean; aoEntrar: (credencial: string) => void; aoFalhar: (aviso: string) => void }) {
  const { google } = useGlobal().loja;
  useEffect(() => void (DENTRO_DE_APP || carrega().catch(() => {})), []); // antes do toque: o iPhone bloqueia a janela que demora a abrir
  const abrir = () => {
    aoFalhar("");
    carrega().then((o) => o.initTokenClient({
      client_id: google, scope: "openid email profile",
      callback: (r: { access_token?: string }) => r.access_token && aoEntrar(r.access_token),
      error_callback: (e: { type: string }) => e.type === "popup_failed_to_open" && aoFalhar("O navegador bloqueou a janela do Google. Libere e toque de novo."),
    }).requestAccessToken()).catch((e: Error) => aoFalhar(e.message));
  };
  if (DENTRO_DE_APP) return <p className="cartao text-sm">Para entrar com o Google, abra este site no navegador: toque nos três pontinhos e em "Abrir no navegador".</p>;
  return (
    <button type="button" className="acao flex min-h-12 w-full items-center justify-center gap-3 rounded-full" disabled={ocupado} onClick={abrir}>
      <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      Continuar com o Google
    </button>
  );
}
