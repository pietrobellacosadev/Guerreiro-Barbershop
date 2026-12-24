import { Button, Glass, TabBar } from "glisse";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { sair, useApi, useGlobal, zap } from "../comum/api.ts";
import { instalar, useConvite } from "../comum/aplicativo.ts";
import { trocarTema, useTema } from "../comum/tema.ts";
import { avisar, Icone, Logo, WhatsApp } from "../comum/ui.tsx";

const ABAS = [
  { value: "/", label: "Início", icon: <Icone nome="inicio" />, href: "/" },
  { value: "/produtos", label: "Produtos", icon: <Icone nome="pote" />, href: "/produtos" },
  { value: "/agendar", label: "Agendar", icon: <Icone nome="agenda" />, href: "/agendar" },
  { value: "/cortes", label: "Cortes", icon: <Icone nome="imagem" />, href: "/cortes" },
  { value: "/workshops", label: "Workshops", icon: <Icone nome="capelo" />, href: "/workshops" },
];
const LinkAba = ({ href, ...p }: { href: string }) => <Link to={href} {...p} />;

/** Se a página já rolou mais que `limite()` pixels. */
function usePassou(limite: () => number) {
  const [passou, setPassou] = useState(false);
  useEffect(() => {
    const ver = () => setPassou(scrollY > limite());
    ver();
    addEventListener("scroll", ver, { passive: true });
    return () => removeEventListener("scroll", ver);
  }, []);
  return passou;
}

const Vidro = m.create(Glass);

/** Tudo da conta num botão só. No alto da página ele mostra o nome; rolando, vira uma bolinha e acompanha o menu.
 * Não é o Menu do Glisse: no celular, o toque num item dele também aperta o que está por baixo na página. */
function MenuDaConta() {
  const { loja, conta } = useGlobal();
  const claro = useTema() === "light";
  const cliente = conta?.papel === "cliente";
  const { pathname } = useLocation();
  const paraInstalar = useConvite();
  const parado = useReducedMotion();
  const rolou = usePassou(() => 20);
  const [aberto, setAberto] = useState(false);
  // Com a fidelidade desligada, nada de pontos aparece nem é buscado. Sem repetir a busca: são páginas públicas, e sessão vencida levaria ao login.
  const pontos = useApi<{ pontos: number }>(cliente && loja.pontos_visita ? "/meus" : null).dados?.pontos;
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const fecha = () => {
    setAberto(false);
    botao.current?.focus({ preventScroll: true });
  };
  useEffect(() => setAberto(false), [pathname]); // o Voltar do navegador troca a página sem tocar no menu
  useEffect(() => {
    if (!aberto) return;
    const some = () => setAberto(false); // tocar no mapa ou num vídeo só chega aqui como perda de foco da janela
    const fora = (e: Event) => !caixa.current?.contains(e.target as Node) && setAberto(false);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && fecha();
    addEventListener("pointerdown", fora);
    addEventListener("focusin", fora);
    addEventListener("keydown", tecla);
    addEventListener("blur", some);
    return () => {
      removeEventListener("pointerdown", fora);
      removeEventListener("focusin", fora);
      removeEventListener("keydown", tecla);
      removeEventListener("blur", some);
    };
  }, [aberto]);
  const nome = conta ? "Minha conta" : "Conta";
  return (
    <div ref={caixa} className="conta relative" data-bolinha={rolou || undefined}>
      <Button ref={botao} aria-label={nome} aria-expanded={aberto} aria-controls="menu-da-conta" icon={<><Icone nome="pessoa" /><span className="conta-nome">{nome}</span></>} onClick={() => setAberto(!aberto)} />
      <AnimatePresence>
        {aberto && (
          // A animação fica no próprio vidro: com opacidade num elemento de fora, o navegador desliga o desfoque.
          <Vidro
            id="menu-da-conta" variant="regular" onClick={fecha}
            initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: parado ? 1 : 0.3, transition: { duration: 0.18 } }}
            transition={{ type: "spring", visualDuration: 0.3, bounce: 0.25, opacity: { duration: 0.15 } }}
            className="absolute! top-full right-0 mt-2 grid w-52 origin-top-right rounded-3xl p-1.5 *:flex *:min-h-11 *:items-center *:gap-3 *:rounded-[1.125rem] *:px-3 *:text-left *:hover:bg-tinta/10 [&_svg]:size-5 [&_svg]:shrink-0"
          >
            {conta ? <Link to={cliente ? "/conta" : "/painel"}><Icone nome="pessoa" />{cliente ? "Minha conta" : "Painel"}</Link> : <Link to="/entrar"><Icone nome="pessoa" />Entrar</Link>}
            {pontos !== undefined && <Link to="/conta"><Icone nome="estrela" />{pontos} pontos</Link>}
            <button type="button" onClick={trocarTema}><Icone nome={claro ? "lua" : "sol"} />{claro ? "Modo escuro" : "Modo claro"}</button>
            {paraInstalar && <button type="button" onClick={instalar}><Icone nome="baixar" />Instalar aplicativo</button>}
            {conta && <button type="button" onClick={() => sair().catch((e: Error) => avisar(e.message))}><Icone nome="sair" />Sair</button>}
          </Vidro>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Site() {
  const { loja } = useGlobal();
  const { pathname } = useLocation();
  const passouDaCapa = usePassou(() => innerHeight * 0.8);
  const [abriuNaCapa] = useState(pathname === "/");
  useEffect(() => {
    window.scrollTo(0, 0); // com chaves: em navegadores novos scrollTo devolve uma Promise
  }, [pathname]);
  return (
    <div className="min-h-dvh overflow-x-clip">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-tinta focus:p-3 focus:text-fundo">Pular para o conteúdo</a>
      <header className="relative z-30 mx-auto flex max-w-6xl px-4 py-3">
        <Link to="/" className={`flex items-center gap-3 ${["/", "/entrar"].includes(pathname) ? "invisible" : ""}`}>{/* nestas, a logo grande já está logo abaixo */}
          <Logo className="h-13 w-auto" />
          <span className="font-titulo text-xl tracking-wide max-lg:sr-only">{loja.nome}</span>
        </Link>
      </header>
      <div className="fixed top-3.5 right-[max(1rem,env(safe-area-inset-right),calc(50%-35rem))] z-50 md:top-2.5"><MenuDaConta /></div>
      {/* A faixa vai de ponta a ponta para centralizar o menu, mas só o menu recebe toque: senão ela cobre o que está ao lado. */}
      <nav aria-label="Principal" className={`${abriuNaCapa ? "entra-depois" : ""} pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-3 *:pointer-events-auto md:top-1 md:bottom-auto`}>
        <TabBar items={ABAS} value={ABAS.findLast((a) => pathname === a.value || pathname.startsWith(`${a.value}/`))?.value ?? null} link={LinkAba} />
      </nav>
      {/* Só a opacidade: mover a página tiraria do lugar a barra fixa de Agendar. */}
      <m.main key={pathname} id="conteudo" className="pb-[calc(7rem+var(--folga,0px))] md:pb-[calc(5rem+var(--folga,0px))]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}><Outlet /></m.main>
      {/* No celular o contato fica em Minha conta; na página inicial, a bolinha espera a capa sair da tela. */}
      {loja.whatsapp && (pathname !== "/" || passouDaCapa) && (
        <m.a
          href={zap(loja.whatsapp)} target="_blank" rel="noreferrer" aria-label="Falar no WhatsApp" title="Falar no WhatsApp"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          className="fixed right-4 bottom-[calc(1rem+var(--folga,0px))] z-20 hidden size-12 place-items-center rounded-full bg-[#25d366] text-white shadow-lg hover:brightness-110 md:grid lg:bottom-4"
        >
          <WhatsApp className="size-6.5" />
        </m.a>
      )}
    </div>
  );
}
