import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
  SidebarProvider, SidebarTrigger,
} from "glisse";
import { domLayout, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import { lazy, Suspense, useEffect, useRef } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router";
import { type Conta, sair, useApi, useGlobal } from "../comum/api.ts";
import { avisar, BotaoTema, Carregando, Erro, Icone, Logo } from "../comum/ui.tsx";
import { Agenda } from "./Agenda.tsx";
import { Avaliacoes } from "./Avaliacoes.tsx";
import { Clientes } from "./Clientes.tsx";
import { type Pendencias, Pendente } from "./pendencias.ts";

const Caixa = lazy(() => import("./Caixa.tsx").then((m) => ({ default: m.Caixa })));
const Financeiro = lazy(() => import("./Financeiro.tsx").then((m) => ({ default: m.Financeiro })));
const Cadastros = lazy(() => import("./Cadastros.tsx").then((m) => ({ default: m.Cadastros })));
const Cortes = lazy(() => import("./Cadastros.tsx").then((m) => ({ default: m.Cortes })));

type Papel = Conta["papel"];
const MENU: { rota: string; nome: string; icone: Parameters<typeof Icone>[0]["nome"]; papeis: Papel[] }[] = [
  { rota: "", nome: "Agenda", icone: "agenda", papeis: ["barbeiro", "recepcao", "dono"] },
  { rota: "caixa", nome: "Caixa", icone: "caixa", papeis: ["recepcao", "dono"] },
  { rota: "clientes", nome: "Clientes", icone: "pessoas", papeis: ["recepcao", "dono"] },
  { rota: "cortes", nome: "Cortes", icone: "imagem", papeis: ["barbeiro"] },
  { rota: "avaliacoes", nome: "Avaliações", icone: "estrela", papeis: ["barbeiro", "dono"] },
  { rota: "financeiro", nome: "Financeiro", icone: "grafico", papeis: ["dono"] },
  { rota: "cadastros", nome: "Cadastros", icone: "ajustes", papeis: ["recepcao", "dono"] },
];

export default function Painel() {
  const { conta, loja } = useGlobal();
  const daEquipe = !!conta && conta.papel !== "cliente";
  const pendencias = useApi<Pendencias>(daEquipe && conta.papel !== "dono" ? "/painel/pendencias" : null, 30_000, conta?.papel !== "barbeiro"); // o dono vê só a agenda
  const { pathname, search } = useLocation();

  // O título da aba e um aviso mostram pedidos novos mesmo com a recepção em outra tela.
  const aguardando = (pendencias.dados?.pedidos.length ?? 0) + (pendencias.dados?.inscricoes.length ?? 0);
  useEffect(() => {
    document.title = `${aguardando ? `(${aguardando}) ` : ""}Painel ${loja.nome}`;
    return () => void (document.title = loja.nome);
  }, [aguardando, loja.nome]);
  const antes = useRef<string[] | null>(null);
  useEffect(() => {
    if (!pendencias.dados) return;
    const ids = [...pendencias.dados.pedidos, ...pendencias.dados.inscricoes].map((p) => p.id); // pela quantidade, um que sai esconderia um que chega
    if (antes.current && ids.some((id) => !antes.current!.includes(id))) avisar("Chegou um pedido novo.");
    antes.current = ids;
  }, [pendencias.dados]);

  if (!daEquipe) return <Navigate to={conta ? "/conta" : `/entrar?volta=${encodeURIComponent(pathname + search)}`} replace />;
  const itens = MENU.filter((i) => i.papeis.includes(conta.papel) && (i.rota !== "caixa" || loja.caixa));
  const atual = pathname.replace(/^\/painel\/?/, "").split("/")[0];
  return (
    // As listas do painel também se reorganizam; essa parte do Motion o cliente não baixa.
    <LazyMotion features={domLayout} strict>
    <Pendente value={pendencias}>
      <div data-glisse-refraction="off" className="min-h-dvh">
        <SidebarProvider defaultOpen={innerWidth >= 768}>
          <Sidebar aria-label="Painel" value={atual}>
            <SidebarHeader>
              <SidebarTrigger aria-label="Recolher ou abrir o menu" className="max-md:hidden!" />
              <Link to="/painel" className="flex items-center gap-3 px-2 pb-2"><Logo className="h-14 w-auto" /><span className="font-titulo text-xl leading-none">{loja.nome}</span></Link>
            </SidebarHeader>
            <SidebarContent>
              <SidebarGroup>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {itens.map((i) => (
                      <SidebarMenuItem key={i.rota}>
                        <SidebarMenuButton value={i.rota} render={<Link to={`/painel/${i.rota}`} />}><Icone nome={i.icone} /><span>{i.nome}</span></SidebarMenuButton>
                        {!i.rota && aguardando > 0 && conta.papel !== "barbeiro" && <SidebarMenuBadge>{aguardando}</SidebarMenuBadge>}
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            </SidebarContent>
            <SidebarFooter>
              <BotaoTema className="max-md:hidden" />
              <SidebarMenu>
                <SidebarMenuItem><SidebarMenuButton render={<Link to="/" />}><Icone nome="inicio" /><span>Página inicial</span></SidebarMenuButton></SidebarMenuItem>
                <SidebarMenuItem><SidebarMenuButton onClick={() => sair().catch((e: Error) => avisar(e.message))}><Icone nome="sair" /><span>Sair ({conta.nome})</span></SidebarMenuButton></SidebarMenuItem>
              </SidebarMenu>
            </SidebarFooter>
          </Sidebar>
          <SidebarInset>
            <div className="mx-auto w-full max-w-7xl p-4 sm:p-6 md:pl-[calc(1.5rem+var(--lg-sidebar-trigger-room))]">
              <div className="mb-4 flex items-center gap-3 md:hidden"><SidebarTrigger aria-label="Abrir o menu" /><Logo className="h-10 w-auto" /><span className="font-titulo text-2xl">{loja.nome}</span><BotaoTema className="ml-auto" /></div>
              {pendencias.erro && !pendencias.dados && <div className="mb-4"><Erro>Não deu para ler os pedidos: {pendencias.erro}</Erro></div>}
              <m.div key={atual} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
              <Suspense fallback={<Carregando />}>
                <Routes>
                  <Route index element={<Agenda />} />
                  {itens.some((i) => i.rota === "caixa") && <Route path="caixa" element={<Caixa />} />}
                  {itens.some((i) => i.rota === "clientes") && <Route path="clientes" element={<Clientes />} />}
                  {itens.some((i) => i.rota === "cortes") && <Route path="cortes" element={<Cortes />} />}
                  {itens.some((i) => i.rota === "avaliacoes") && <Route path="avaliacoes" element={<Avaliacoes />} />}
                  {itens.some((i) => i.rota === "financeiro") && <Route path="financeiro" element={<Financeiro />} />}
                  {itens.some((i) => i.rota === "cadastros") && <Route path="cadastros" element={<Cadastros />} />}
                  <Route path="*" element={<Navigate to="/painel" replace />} />
                </Routes>
              </Suspense>
              </m.div>
            </div>
          </SidebarInset>
        </SidebarProvider>
      </div>
    </Pendente>
    </LazyMotion>
  );
}
