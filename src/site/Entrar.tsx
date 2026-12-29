import { Button, Checkbox } from "glisse";
import * as m from "motion/react-m";
import { type FormEvent, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router";
import { chaveDaSenha, corrigeEmail } from "../../compartilhado/regras.ts";
import { api, type Conta, hoje, telefone, useGlobal } from "../comum/api.ts";
import { avisar, Campo, CampoData, Erro, Icone, useAcao } from "../comum/ui.tsx";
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

function CampoSenha({ nova, ...input }: { nova?: boolean; value: string; onValueChange: (v: string) => void }) {
  const [mostra, setMostra] = useState(false);
  return (
    <Campo
      {...input} className="max-w-none!" rotulo={nova ? "Crie uma senha" : "Senha"} type={mostra ? "text" : "password"} autoComplete={nova ? "new-password" : "current-password"}
      required minLength={nova ? 8 : undefined} maxLength={100} autoCapitalize="none" autoCorrect="off" spellCheck={false} dica={nova ? "Pelo menos 8 caracteres." : undefined}
      trailing={<button type="button" aria-label="Mostrar a senha" aria-pressed={mostra} onClick={() => setMostra(!mostra)} className={`-mr-2 grid size-9 place-items-center rounded-full hover:bg-tinta/10 ${mostra ? "text-tinta" : "text-cinza"}`}><Icone nome="olho" className="size-5" /></button>}
    />
  );
}

type Ficha = Partial<Conta> & { aceite?: boolean };
/** `ficha` e `chave` (a senha já calculada) são de quem está criando a conta; sem elas, o código serve para criar outra senha. */
type Pedido = { pedido: string; email: string; codigo?: string; ficha?: Ficha; chave?: string; ate: number };
/** O pedido do código fica guardado até vencer: no iPhone, ir ler o e-mail pode recarregar esta página. */
const pedidoSalvo = () => {
  const p = JSON.parse(sessionStorage.codigo ?? "null") as Pedido | null;
  if (p && p.ate > Date.now()) return p;
  sessionStorage.removeItem("codigo");
  return null;
};

export function Entrar() {
  const { loja, conta, recarregarConta } = useGlobal();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const acao = useAcao();
  const [pedido, setPedido] = useState(pedidoSalvo);
  const pedida = params.get("volta") ?? "";
  const volta = /^\/(?![/\\])[^\t\n\r]*$/.test(pedida) ? pedida : ""; // só caminhos deste site; o navegador apaga tab e quebra de linha, e "/<tab>/x" viraria "//x"
  const motivo = volta.startsWith("/agendar") ? "agendar" : volta.startsWith("/workshops") ? "se inscrever" : "";
  const inicio = motivo && !state?.acabou ? "convite" : "entrar"; // quem só perdeu o acesso já tem conta
  const [etapa, setEtapa] = useState<"convite" | "entrar" | "email" | "codigo" | "cadastro">(pedido ? "codigo" : inicio);
  const [senha, setSenha] = useState("");
  const [email, setEmail] = useState(pedido?.email ?? "");
  const [codigo, setCodigo] = useState("");
  const [credencial, setCredencial] = useState(""); // de quem veio pelo Google: faz o papel do código no cadastro
  const [aceite, setAceite] = useState(!!pedido?.ficha);
  const [duvida, setDuvida] = useState(""); // o e-mail que parece digitado errado, até a pessoa responder
  const provaDeGente = useAntirrobo();
  const desafio = useRef<HTMLDivElement>(null);
  const [digitado, setDigitado] = useState<Ficha | undefined>(pedido?.ficha); // a ficha sobrevive a voltar para trocar o e-mail

  if (conta) {
    const equipe = conta.papel !== "cliente";
    return <Navigate to={volta && volta.startsWith("/painel") === equipe ? volta : equipe ? "/painel" : "/conta"} replace />;
  }

  const pedirCodigo = (para: string, ficha?: Ficha, chave?: string) =>
    acao.executar(async () => {
      if (ficha) await api("/ficha", ficha);
      if (ficha) chave ??= await chaveDaSenha(para, senha);
      const r = await api<{ pedido: string; codigo?: string }>("/codigo", { email: para, ficha: await provaDeGente(desafio.current!) });
      const novo = { ...r, email: para, ficha, chave, ate: Date.now() + 600_000 };
      sessionStorage.codigo = JSON.stringify(novo);
      setPedido(novo);
      setEmail(para);
      setDuvida("");
      setCodigo("");
      setEtapa("codigo");
    });
  const entrou = () => (sessionStorage.removeItem("codigo"), recarregarConta());
  const conferir = (digitos: string) =>
    acao.executar(async () => {
      const { email, pedido: id, ficha, chave } = pedido!;
      const prova = { email, pedido: id, codigo: digitos, senha: chave ?? (await chaveDaSenha(email, senha)) };
      // Quem já tinha conta entra direto, com a senha que acabou de escolher.
      if (!(await api<{ cadastro: boolean }>("/entrar", prova)).cadastro) return entrou();
      if (ficha) return await api("/cadastro", { ...ficha, ...prova }), entrou();
      sessionStorage.removeItem("codigo");
      avisar("Esse e-mail ainda não tem conta. Preencha seus dados para criar.");
      setEtapa("cadastro");
    });
  const vai = (para: typeof etapa) => (acao.setErro(""), setDuvida(""), setSenha(""), setEtapa(para));
  const trocarEmail = () => (acao.setErro(""), sessionStorage.removeItem("codigo"), setEtapa(pedido?.ficha ? "cadastro" : "email"));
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
    if (digitos.length === 6 && digitos !== codigo && pedido?.ficha) conferir(digitos); // colado ou digitado, o último número já entra
  };
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (acao.ocupado) return;
    if (etapa === "entrar") return acao.executar(async () => (await api("/entrar-senha", { email, senha: await chaveDaSenha(email, senha) }), await entrou()));
    if (etapa === "codigo") return conferir(codigo);
    const form = e.currentTarget;
    if (credencial) return acao.executar(async () => (await api("/cadastro", { ...lerFicha(form), credencial }), await entrou()));
    if (corrigeEmail(email)) setDuvida(email); // Enter de novo não vale como "está certo"
    else continuar(form);
  };
  const lerFicha = (form: HTMLFormElement): Ficha => ({ ...Object.fromEntries(new FormData(form)), aceite });
  const continuar = (form: HTMLFormElement, para = email) => {
    if (!form.reportValidity()) return;
    const ficha = etapa === "cadastro" ? lerFicha(form) : undefined;
    setDigitado(ficha);
    pedirCodigo(para, ficha);
  };
  /** Só na demonstração deste computador, onde o servidor devolve o código em vez de mandar por e-mail. */
  const entrarComo = (quem: string) =>
    acao.executar(async () => {
      const para = `${quem}@demo.test`;
      await api("/entrar", { email: para, ...(await api<{ pedido: string; codigo: string }>("/codigo", { email: para })) });
      await recarregarConta();
    });

  const google = loja.google && (
    <>
      <BotaoGoogle ocupado={acao.ocupado} aoEntrar={comGoogle} aoFalhar={acao.setErro} />
      <p className="flex items-center gap-3 text-sm text-cinza before:h-px before:flex-1 before:bg-linha after:h-px after:flex-1 after:bg-linha">ou com seu e-mail</p>
    </>
  );

  const botaoDoCodigo = (texto: string) => duvida && duvida === email ? (
    <div role="alert" className="cartao grid gap-3">
      <p className="wrap-anywhere">Esse e-mail parece ter um erro. Você quis dizer <strong>{corrigeEmail(email)}</strong>?</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="filled" size="lg" loading={acao.ocupado} onClick={(e) => continuar(e.currentTarget.form!, corrigeEmail(email))}>Sim, corrigir</Button>
        <Button type="button" size="lg" disabled={acao.ocupado} onClick={(e) => continuar(e.currentTarget.form!)}>Não, está certo</Button>
      </div>
    </div>
  ) : <Button type="submit" variant="filled" size="lg" className="min-h-12" loading={acao.ocupado}>{texto}</Button>;

  return (
    <div className="relative -mt-19 lg:-mb-20 lg:grid lg:min-h-[max(46rem,100dvh)] lg:grid-cols-2">
      <div className="relative h-58 overflow-hidden text-white [--l:8.5rem] [--topo:3rem] lg:h-auto lg:[--l:21rem] lg:[--topo:7rem]">
        <Fachada nome={loja.nome} />
        {loja.slogan && <m.p {...surge(0)} className="absolute bottom-10 left-4 max-w-56 font-titulo leading-[0.9] max-lg:hidden xl:left-[max(2.5rem,calc(50vw-35rem))]" style={{ fontSize: `calc(3rem / ${aperto(loja.slogan)})` }}>{loja.slogan}</m.p>}
      </div>
      <m.form
        key={etapa + !!credencial} initial={etapa === inicio ? false : { opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} onSubmit={enviar}
        className="mx-auto grid w-full max-w-md grid-cols-1 content-center gap-5 px-4 pt-8 lg:pt-24 lg:pb-12"
      >
        {etapa === "convite" && (
          <>
            <h1 className="text-5xl leading-none sm:text-6xl">Entre para {motivo}</h1>
            <p className="text-balance text-cinza">Com a sua conta, a barbearia sabe quem vem e você acompanha tudo por aqui. Primeira vez? Crie a sua.</p>
            {google}
            <Erro>{acao.erro}</Erro>
            <div className="grid gap-3">
              <Button type="button" variant="filled" size="lg" className="min-h-12" onClick={() => vai("entrar")}>Já tenho conta</Button>
              <Button type="button" size="lg" className="min-h-12" onClick={() => vai("cadastro")}>Criar conta</Button>
            </div>
          </>
        )}

        {etapa === "entrar" && (
          <>
            <h1 className="text-5xl leading-none sm:text-6xl">Entrar</h1>
            {state?.acabou && <p role="alert" className="rounded-xl border border-linha bg-tinta/5 px-3 py-2 text-sm">Seu acesso terminou. Entre de novo.</p>}
            {inicio === "entrar" && google}
            <Campo className="max-w-none!" rotulo="E-mail" type="email" autoComplete="username" required value={email} onValueChange={setEmail} />
            <CampoSenha value={senha} onValueChange={setSenha} />
            <Erro>{acao.erro}</Erro>
            <Button type="submit" variant="filled" size="lg" className="min-h-12" loading={acao.ocupado}>Entrar</Button>
            <div className="text-sm">
              <p>Ainda não tem conta? <button type="button" className={`${LINK} font-medium`} disabled={acao.ocupado} onClick={() => vai("cadastro")}>Cadastre-se</button></p>
              <p><button type="button" className={LINK} disabled={acao.ocupado} onClick={() => vai("email")}>Esqueci ou não tenho senha</button></p>
            </div>
          </>
        )}

        {etapa === "email" && (
          <>
            <h1 className="text-5xl leading-none sm:text-6xl">Criar senha</h1>
            <p className="text-balance text-cinza">Enviamos um código para o seu e-mail. Com ele, você escolhe uma senha nova.</p>
            <Campo className="max-w-none!" rotulo="E-mail" type="email" autoComplete="email" required autoFocus value={email} onValueChange={setEmail} />
            <Erro>{acao.erro}</Erro>
            {botaoDoCodigo("Receber código")}
            <p className="text-sm"><button type="button" className={LINK} disabled={acao.ocupado} onClick={() => vai("entrar")}>Voltar</button></p>
          </>
        )}
        {(etapa === "convite" || etapa === "entrar") && import.meta.env.DEV && (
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

        {etapa === "codigo" && pedido && (
          <>
            <h1 className="text-5xl leading-none sm:text-6xl">Digite o código</h1>
            <p className="text-cinza wrap-anywhere">Enviado para <strong className="text-tinta">{email}</strong>. Vale por 10 minutos. Se não chegar, olhe também no spam.</p>
            {import.meta.env.DEV && pedido.codigo && <p className="cartao text-sm">Nesta demonstração o e-mail não é enviado. Seu código: <strong className="tabular-nums">{pedido.codigo}</strong></p>}
            <div className="[&_input]:text-center! [&_input]:text-3xl! [&_input]:tracking-[0.35em]! [&_input]:tabular-nums">
              <Campo className="h-16! max-w-none!" rotulo="Código de 6 números" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" title="São 6 números." required autoFocus value={codigo} onValueChange={digitar} />
            </div>
            {!pedido.ficha && (
              <>
                <input type="email" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />{/* diz ao celular de quem é a senha que ele vai guardar */}
                <CampoSenha nova value={senha} onValueChange={setSenha} />
              </>
            )}
            <Erro>{acao.erro}</Erro>
            <Button type="submit" variant="filled" size="lg" className="min-h-12" loading={acao.ocupado}>{pedido.ficha ? "Criar conta" : "Salvar e entrar"}</Button>
            <p className="flex flex-wrap gap-x-5 text-sm">
              <button type="button" className={LINK} disabled={acao.ocupado} onClick={() => pedirCodigo(email, pedido.ficha, pedido.chave)}>Enviar outro código</button>
              <button type="button" className={LINK} disabled={acao.ocupado} onClick={trocarEmail}>Trocar o e-mail</button>
            </p>
          </>
        )}

        {etapa === "cadastro" && (
          <>
            <h1 className="text-5xl leading-none sm:text-6xl">{credencial ? "Falta pouco" : "Criar conta"}</h1>
            {credencial
              ? <p className="text-cinza wrap-anywhere"><strong className="text-tinta">{email}</strong> confirmado. Complete seus dados para a barbearia saber quem vem.</p>
              : inicio === "entrar" && google}
            <CamposDaFicha digitado={digitado} />
            {!credencial && (
              <>
                <Campo className="max-w-none!" rotulo="E-mail" type="email" autoComplete="email" required value={email} onValueChange={setEmail} dica="Enviamos um código para confirmar que ele é seu." />
                <CampoSenha nova value={senha} onValueChange={setSenha} />
              </>
            )}
            <label className="flex items-start gap-3 text-sm">
              <Checkbox required checked={aceite} onCheckedChange={setAceite} />
              <span>Li e aceito a <Link to="/privacidade" target="_blank" className="underline underline-offset-4">política de privacidade</Link>.</span>
            </label>
            <Erro>{acao.erro}</Erro>
            {botaoDoCodigo("Criar conta")}
            <p className="text-sm">{credencial ? <button type="button" className={LINK} disabled={acao.ocupado} onClick={() => (acao.setErro(""), setCredencial(""), setEmail(""), setDigitado(undefined), setEtapa(inicio))}>Usar outra conta</button> : <>Já tem conta? <button type="button" className={LINK} disabled={acao.ocupado} onClick={() => vai("entrar")}>Entre</button></>}</p>
          </>
        )}
        <div ref={desafio} className="empty:hidden" />
      </m.form>
    </div>
  );
}
