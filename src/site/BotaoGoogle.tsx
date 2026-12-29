import { useEffect, useRef, useState } from "react";
import { useGlobal } from "../comum/api.ts";
import { carregaScript } from "../comum/script.ts";
import { useTema } from "../comum/tema.ts";

type Google = { accounts: { id: { initialize: (o: Record<string, unknown>) => void; renderButton: (alvo: HTMLElement, o: Record<string, unknown>) => void } } };
/** Instagram e Facebook abrem o site dentro deles, e ali o Google recusa qualquer entrada. */
const DENTRO_DE_APP = /Instagram|FBAN|FBAV/.test(navigator.userAgent);

/** O botão é desenhado pelo Google. A credencial que ele devolve é conferida no servidor. */
export function BotaoGoogle({ aoEntrar }: { aoEntrar: (credencial: string) => void }) {
  const { google } = useGlobal().loja;
  const tema = useTema();
  const alvo = useRef<HTMLDivElement>(null);
  const entrar = useRef(aoEntrar);
  const [erro, setErro] = useState("");
  useEffect(() => void (entrar.current = aoEntrar));
  useEffect(() => {
    if (DENTRO_DE_APP) return;
    let vivo = true;
    carregaScript("https://accounts.google.com/gsi/client", "O botão do Google não carregou. Use seu e-mail.").then(() => {
      if (!vivo) return;
      const { id } = (window as unknown as { google: Google }).google.accounts;
      id.initialize({ client_id: google, callback: (r: { credential: string }) => entrar.current(r.credential) });
      id.renderButton(alvo.current!, { theme: tema === "dark" ? "outline" : "filled_black", size: "large", shape: "pill", text: "continue_with", locale: "pt-BR", width: Math.min(400, alvo.current!.offsetWidth) });
    }).catch((e: Error) => vivo && setErro(e.message));
    return () => void (vivo = false);
  }, [google, tema]);
  if (DENTRO_DE_APP) return <p className="cartao text-sm">Para entrar com o Google, abra este site no navegador: toque nos três pontinhos e em "Abrir no navegador".</p>;
  if (erro) return <p role="alert" className="text-sm text-cinza">{erro}</p>;
  return <div ref={alvo} className="flex min-h-11 justify-center scheme-light" />; // sem o tema claro, o navegador pinta um fundo branco atrás do botão
}
