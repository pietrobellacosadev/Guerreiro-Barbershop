import { Button, Checkbox } from "glisse";
import * as m from "motion/react-m";
import { type FormEvent, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router";
import { corrigeEmail } from "../../compartilhado/regras.ts";
import { api, type Conta, hoje, telefone, useGlobal } from "../comum/api.ts";
import { Campo, CampoData, Erro, Icone, useAcao } from "../comum/ui.tsx";
import { useAntirrobo } from "./antirrobo.ts";
import { BotaoGoogle } from "./BotaoGoogle.tsx";
import { aperto, Fachada, surge } from "./Inicio.tsx";

const DEMO = [["Cliente", "cliente", "pessoa"], ["Barbeiro", "barbeiro", "agenda"], ["Recepção", "recepcao", "pessoas"], ["Dono", "dono", "grafico"]] as const;
const LINK = "min-h-9 underline underline-offset-4";

/** Os dados de quem é cliente, no cadastro e em Minha conta. O formulário em volta lê pelo `name`. */
export function CamposDaFicha({ digitado }: { digitado?: Partial<Conta> }) {
  const conta = useGlobal().conta ?? digitado;
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <Campo className="max-w-none!" rotulo="Nome" name="nome" autoComplete="given-name" required maxLength={60} autoFocus defaultValue={conta?.nome} />
        <Campo className="max-w-none!" rotulo="Sobrenome" name="sobrenome" autoComplete="family-name" required maxLength={80} defaultValue={conta?.sobrenome} />
      </div>
      <Campo className="max-w-none!" rotulo="Celular com DDD" name="telefone" type="tel" autoComplete="tel-national" required defaultValue={telefone(conta?.telefone ?? "")} dica="A recepção usa para falar com você sobre o horário." />
      <CampoData className="max-w-none!" rotulo="Data de aniversário" name="nascimento" nascimento min="1900-01-01" autoComplete="bday" required max={hoje()} defaultValue={conta?.nascimento} />
    </>
  );
}

/** O pedido do código fica guardado até vencer: no iPhone, ir ler o e-mail pode recarregar esta página. */
const pedidoSalvo = () => {
  const p = JSON.parse(sessionStorage.codigo ?? "null") as { email: string; pedido: string; codigo?: string; ate: number } | null;
  return p && p.ate > Date.now() ? p : null;
};

export function Entrar() {
  const { loja, conta, recarregarConta } = useGlobal();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const acao = useAcao();
  const [salvo] = useState(pedidoSalvo);
  const pedida = params.get("volta") ?? "";
  const volta = /^\/(?![/\\])[^\t\n\r]*$/.test(pedida) ? pedida : ""; // só caminhos deste site; o navegador apaga tab e quebra de linha, e "/<tab>/x" viraria "//x"
  const motivo = volta.startsWith("/agendar") ? "agendar" : volta.startsWith("/workshops") ? "se inscrever" : "";
  const inicio = motivo && !state?.acabou ? "convite" : "email"; // quem só perdeu o acesso já tem conta
  const [etapa, setEtapa] = useState<"convite" | "email" | "codigo" | "cadastro">(salvo ? "codigo" : inicio);
  const [nova, setNova] = useState<boolean>(); // o que a pessoa respondeu no convite; muda só os textos, porque o código serve para os dois
  const [email, setEmail] = useState(salvo?.email ?? "");
  const [pedido, setPedido] = useState(salvo?.pedido ?? "");
  const [codigo, setCodigo] = useState("");
  const [credencial, setCredencial] = useState(""); // de quem veio pelo Google: faz o papel do código no cadastro
  const [teste, setTeste] = useState(salvo?.codigo ?? "");
  const [aceite, setAceite] = useState(false);
  const [duvida, setDuvida] = useState(""); // o e-mail que parece digitado errado, até a pessoa responder
  const provaDeGente = useAntirrobo();
  const desafio = useRef<HTMLDivElement>(null);
  const [digitado, setDigitado] = useState<Partial<Conta>>(); // a ficha sobrevive a pedir outro código

  if (conta) {
    const equipe = conta.papel !== "cliente";
    return <Navigate to={volta && volta.startsWith("/painel") === equipe ? volta : equipe ? "/painel" : "/conta"} replace />;
  }

  const pedirCodigo = (para = email) =>
    acao.executar(async () => {
      const r = await api<{ pedido: string; codigo?: string }>("/codigo", { email: para, ficha: await provaDeGente(desafio.current!) });
      sessionStorage.codigo = JSON.stringify({ ...r, email: para, ate: Date.now() + 600_000 });
      setEmail(para);
      setDuvida("");
      setPedido(r.pedido);
      setTeste(r.codigo ?? "");
      setCodigo("");
      setEtapa("codigo");
    });
  const entrou = () => (sessionStorage.removeItem("codigo"), recarregarConta());
  const conferir = (digitos: string) =>
    acao.executar(async () => {
      if ((await api<{ cadastro: boolean }>("/entrar", { email, pedido, codigo: digitos })).cadastro) setEtapa("cadastro");
      else await entrou();
    });
  const comGoogle = (credencial: string) =>
    acao.executar(async () => {
      const r = await api<{ cadastro: boolean; email: string; nome: string; sobrenome: string }>("/google", { credencial });
      if (!r.cadastro) return entrou();
      setCredencial(credencial);
      setEmail(r.email);
      setDigitado({ nome: r.nome, sobrenome: r.sobrenome });
      setEtapa("cadastro");
    });
  const digitar = (v: string) => {
    if (acao.ocupado && codigo.length === 6) return; // corrigir no meio da conferência deixaria o erro da primeira na tela seguinte
    const digitos = v.replace(/\D/g, "").slice(0, 6);
    setCodigo(digitos);
    if (digitos.length === 6 && digitos !== codigo) conferir(digitos); // colado ou digitado, o último número já entra
  };
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (acao.ocupado) return;
    if (etapa === "email") return corrigeEmail(email) ? setDuvida(email) : pedirCodigo(); // Enter de novo não vale como "está certo"
    if (etapa === "codigo") return conferir(codigo);
    const ficha = Object.fromEntries(new FormData(e.currentTarget));
    acao.executar(async () => (await api("/cadastro", { ...ficha, ...(credencial ? { credencial } : { email, pedido, codigo }), aceite }), await entrou()));
  };
  /** Só na demonstração deste computador, onde o servidor devolve o código em vez de mandar por e-mail. */
  const entrarComo = (quem: string) =>
    acao.executar(async () => {
      const para = `${quem}@demo.test`;
      await api("/entrar", { email: para, ...(await api<{ pedido: string; codigo: string }>("/codigo", { email: para })) });
      await recarregarConta();
    });

  return (
    <div className="relative -mt-19 lg:-mb-20 lg:grid lg:min-h-[max(46rem,100dvh)] lg:grid-cols-2">
      <div className="relative h-58 overflow-hidden text-white [--l:8.5rem] [--topo:3rem] lg:h-auto lg:[--l:21rem] lg:[--topo:7rem]">
        <Fachada nome={loja.nome} />
        {loja.slogan && <m.p {...surge(0)} className="absolute bottom-10 left-4 max-w-56 font-titulo leading-[0.9] max-lg:hidden xl:left-[max(2.5rem,calc(50vw-35rem))]" style={{ fontSize: `calc(3rem / ${aperto(loja.slogan)})` }}>{loja.slogan}</m.p>}
      </div>
      <m.form
        key={etapa} initial={etapa === inicio ? false : { opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} onSubmit={enviar}
        className="mx-auto grid w-full max-w-md grid-cols-1 content-center gap-5 px-4 pt-8 lg:pt-24 lg:pb-12"
      >
        {etapa === "convite" && (
          <>
            <h1 className="text-5xl leading-none sm:text-6xl">Entre para {motivo}</h1>
            <p className="text-balance text-cinza">Com a sua conta, a barbearia sabe quem vem e você acompanha tudo por aqui. Primeira vez? Crie a sua, sem senha.</p>
            {loja.google && (
              <>
                <BotaoGoogle ocupado={acao.ocupado} aoEntrar={comGoogle} aoFalhar={acao.setErro} />
                <p className="flex items-center gap-3 text-sm text-cinza before:h-px before:flex-1 before:bg-linha after:h-px after:flex-1 after:bg-linha">ou com seu e-mail</p>
              </>
            )}
            <Erro>{acao.erro}</Erro>
            <div className="grid gap-3">
              <Button type="button" variant="filled" size="lg" className="min-h-12" onClick={() => (setNova(false), setEtapa("email"))}>Já tenho conta</Button>
              <Button type="button" size="lg" className="min-h-12" onClick={() => (setNova(true), setEtapa("email"))}>Criar conta</Button>
            </div>
          </>
        )}

        {etapa === "email" && (
          <>
            <h1 className="text-5xl leading-none sm:text-6xl">{nova === undefined ? "Entrar ou criar conta" : nova ? "Criar conta" : "Entrar"}</h1>
            {state?.acabou && <p role="alert" className="rounded-xl border border-linha bg-tinta/5 px-3 py-2 text-sm">Seu acesso terminou. Entre de novo.</p>}
            <p className="text-balance text-cinza">{nova ? "Primeiro, confirme seu e-mail com um código. Depois é só completar seus dados." : nova === undefined && loja.google ? "Use sua conta do Google ou receba um código no seu e-mail. Não precisa de senha." : "Digite seu e-mail e enviamos um código. Não precisa de senha."}</p>
            {inicio === "email" && loja.google && (
              <>
                <BotaoGoogle ocupado={acao.ocupado} aoEntrar={comGoogle} aoFalhar={acao.setErro} />
                <p className="flex items-center gap-3 text-sm text-cinza before:h-px before:flex-1 before:bg-linha after:h-px after:flex-1 after:bg-linha">ou com seu e-mail</p>
              </>
            )}
            <Campo className="max-w-none!" rotulo="E-mail" type="email" autoComplete="email" required autoFocus={nova !== undefined} value={email} onValueChange={setEmail} />
            <Erro>{acao.erro}</Erro>
            {duvida && duvida === email ? (
              <div role="alert" className="cartao grid gap-3">
                <p className="wrap-anywhere">Esse e-mail parece ter um erro. Você quis dizer <strong>{corrigeEmail(email)}</strong>?</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="filled" size="lg" loading={acao.ocupado} onClick={() => pedirCodigo(corrigeEmail(email))}>Sim, corrigir</Button>
                  <Button type="button" size="lg" disabled={acao.ocupado} onClick={() => pedirCodigo()}>Não, está certo</Button>
                </div>
              </div>
            ) : <Button type="submit" variant="filled" size="lg" className="min-h-12" loading={acao.ocupado}>Receber código</Button>}
            <p className="text-sm text-cinza">Veja o que guardamos na <Link to="/privacidade" className="underline underline-offset-4">política de privacidade</Link>.</p>
            {inicio === "convite" && <p className="text-sm"><button type="button" className={LINK} disabled={acao.ocupado} onClick={() => (acao.setErro(""), setDuvida(""), setEtapa("convite"))}>Voltar</button></p>}
          </>
        )}
        {(etapa === "convite" || etapa === "email") && import.meta.env.DEV && (
          <section aria-labelledby="t-demo" className="mt-4 border-t border-linha pt-5">
            <h2 id="t-demo" className="font-sans! text-sm! font-medium tracking-normal!">Acesso rápido da demonstração</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {DEMO.map(([nome, quem, icone]) => (
                <button key={quem} type="button" className="acao flex min-h-12 items-center gap-2.5 rounded-xl" disabled={acao.ocupado} onClick={() => entrarComo(quem)}>
                  <Icone nome={icone} className="size-5 text-vermelho" />{nome}
                </button>
              ))}
            </div>
          </section>
        )}

        {etapa === "codigo" && (
          <>
            <h1 className="text-5xl leading-none sm:text-6xl">Digite o código</h1>
            <p className="text-cinza wrap-anywhere">Enviado para <strong className="text-tinta">{email}</strong>. Vale por 10 minutos. Se não chegar, olhe também no spam.</p>
            {import.meta.env.DEV && teste && <p className="cartao text-sm">Nesta demonstração o e-mail não é enviado. Seu código: <strong className="tabular-nums">{teste}</strong></p>}
            <div className="[&_input]:text-center! [&_input]:text-3xl! [&_input]:tracking-[0.35em]! [&_input]:tabular-nums">
              <Campo className="h-16! max-w-none!" rotulo="Código de 6 números" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" title="São 6 números." required autoFocus value={codigo} onValueChange={digitar} />
            </div>
            <Erro>{acao.erro}</Erro>
            <Button type="submit" variant="filled" size="lg" className="min-h-12" loading={acao.ocupado}>Entrar</Button>
            <p className="flex flex-wrap gap-x-5 text-sm">
              <button type="button" className={LINK} disabled={acao.ocupado} onClick={() => pedirCodigo()}>Enviar outro código</button>
              <button type="button" className={LINK} disabled={acao.ocupado} onClick={() => (acao.setErro(""), sessionStorage.removeItem("codigo"), setEtapa("email"))}>Trocar o e-mail</button>
            </p>
          </>
        )}

        {etapa === "cadastro" && (
          <>
            <h1 className="text-5xl leading-none sm:text-6xl">Falta pouco</h1>
            <p className="text-cinza wrap-anywhere"><strong className="text-tinta">{email}</strong> confirmado. Complete seus dados para a barbearia saber quem vem.</p>
            <CamposDaFicha digitado={digitado} />
            <label className="flex items-start gap-3 text-sm">
              <Checkbox required checked={aceite} onCheckedChange={setAceite} />
              <span>Li e aceito a <Link to="/privacidade" target="_blank" className="underline underline-offset-4">política de privacidade</Link>.</span>
            </label>
            <Erro>{acao.erro}</Erro>
            <Button type="submit" variant="filled" size="lg" className="min-h-12" loading={acao.ocupado}>Criar conta</Button>
            <p className="text-sm">{credencial ? <button type="button" className={LINK} disabled={acao.ocupado} onClick={() => (acao.setErro(""), setCredencial(""), setEmail(""), setDigitado(undefined), setEtapa(inicio))}>Usar outra conta</button> : <button type="button" className={LINK} disabled={acao.ocupado} onClick={(e) => (setDigitado(Object.fromEntries(new FormData(e.currentTarget.form!)) as Partial<Conta>), pedirCodigo())}>Enviar outro código</button>}</p>
          </>
        )}
        <div ref={desafio} className="empty:hidden" />
      </m.form>
    </div>
  );
}
