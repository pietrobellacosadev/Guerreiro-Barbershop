import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import { lazy, StrictMode, Suspense, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import "./estilo.css";
import { esperaConvite } from "./comum/aplicativo.ts";
import { type Conta, Global, type Loja, useApi } from "./comum/api.ts";
import { Agendar } from "./site/Agendar.tsx";
import { Entrar } from "./site/Entrar.tsx";
import { Inicio } from "./site/Inicio.tsx";
import { MinhaConta } from "./site/MinhaConta.tsx";
import { Conteudo, NaoEncontrada, PaginaBarbeiro, PaginaWorkshop, Privacidade, Produtos, Workshops } from "./site/Paginas.tsx";
import { Site } from "./site/Site.tsx";
import { Avisos, Carregando, Erro } from "./comum/ui.tsx";

addEventListener("vite:preloadError", () => location.reload()); // publicação nova com a página aberta: o arquivo antigo não existe mais
addEventListener("pageshow", (e) => e.persisted && location.reload()); // o Voltar traz a página da memória, com a conta de quem já saiu
esperaConvite();
// Só dificulta abrir as ferramentas do navegador: quem conhece abre assim mesmo. O que protege os dados são as regras do servidor.
if (import.meta.env.PROD) {
  addEventListener("keydown", (e) => {
    const inspecionar = ((e.ctrlKey && e.shiftKey) || (e.metaKey && e.altKey)) && ["KeyI", "KeyJ", "KeyC", "KeyK"].includes(e.code);
    if (e.key === "F12" || inspecionar || ((e.ctrlKey || e.metaKey) && e.code === "KeyU")) e.preventDefault();
  }, true);
  addEventListener("contextmenu", (e) => {
    // Num campo, o botão direito serve para colar; no celular, segurar o dedo serve para copiar.
    if (!(e.target as Element).closest("input, textarea") && (e as PointerEvent).pointerType !== "touch") e.preventDefault();
  });
}
const Painel = lazy(() => import("./painel/Painel.tsx")); // o cliente não baixa o painel nem os gráficos

function App() {
  const loja = useApi<Loja>("/loja", 600_000); // preço ou serviço mudado chega a quem está com a página aberta
  const conta = useApi<Conta | null>("/eu");
  const { recarregar, dados: eu } = conta;
  const { pathname, search, state } = useLocation();
  const ir = useNavigate();
  useEffect(() => {
    const venceu = async () => {
      if (!eu) return; // código errado em Entrar também responde 401
      await recarregar(); // antes de trocar de tela: com conta, Entrar mandaria de volta
      ir(`/entrar?volta=${encodeURIComponent(pathname + search)}`, { replace: true, state: { acabou: true } });
    };
    addEventListener("sem-sessao", venceu);
    return () => removeEventListener("sem-sessao", venceu);
  }, [recarregar, eu, ir, pathname, search]);
  // Sem ler a conta, quem está conectado pareceria desconectado.
  const erro = (!loja.dados && loja.erro) || (!conta.dados && conta.erro);
  if (erro) return <div className="grid justify-items-start gap-3 p-6"><Erro>{erro}</Erro><button type="button" className="acao" onClick={() => location.reload()}>Tentar de novo</button></div>;
  if (!loja.dados || conta.carregando) return <Carregando />;
  return (
    <Global value={{ loja: loja.dados, conta: conta.dados ?? null, recarregarConta: conta.recarregar, recarregarLoja: loja.recarregar }}>
      <Suspense fallback={<Carregando />}>
        <Routes>
          <Route path="/painel/*" element={<Painel />} />
          <Route element={<Site />}>
            <Route index element={<Inicio />} />
            <Route path="agendar" element={conta.dados ? <Agendar /> : <Navigate to={`/entrar?volta=${encodeURIComponent(pathname + search)}`} replace />} />
            <Route path="barbeiros/:id" element={<PaginaBarbeiro />} />
            <Route path="produtos" element={<Produtos />} />
            <Route path="cortes" element={<Conteudo />} />
            <Route path="workshops" element={<Workshops />} />
            <Route path="workshops/:slug" element={<PaginaWorkshop />} />
            <Route path="entrar" element={<Entrar key={search + !!state?.acabou} />} />
            <Route path="conta" element={<MinhaConta />} />
            <Route path="privacidade" element={<Privacidade />} />
            <Route path="*" element={<NaoEncontrada />} />
          </Route>
        </Routes>
      </Suspense>
      <Avisos />
    </Global>
  );
}

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    {/* Quem pediu menos movimento no aparelho vê só o aparecer e sumir. */}
    <MotionConfig reducedMotion="user" transition={{ type: "spring", visualDuration: 0.35, bounce: 0 }}>
      <LazyMotion features={domAnimation} strict><BrowserRouter useTransitions={false}><App /></BrowserRouter></LazyMotion>
    </MotionConfig>
  </StrictMode>,
); // com transições, dois toques rápidos em Agendar partiam da mesma lista e um se perdia
