import { Button, Dialog, SearchField, Select } from "glisse";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useState } from "react";
import { agora, semAcento } from "../../compartilhado/regras.ts";
import { api, dataCurta, hoje, mesLongo, porNome, useApi, useGlobal } from "../comum/api.ts";
import { Carregando, Erro, Icone, Situacao, sobe, useAcao, Vazio } from "../comum/ui.tsx";
import { Janela, Zap } from "./Agenda.tsx";
import type { Atendimento } from "./pendencias.ts";

type Cliente = { id: number; nome: string; telefone: string; nascimento: string; pontos: number; visitas: number; faltas: number; desistencias: number; ultima: string | null };

const POR_VEZ = 20;
const conta = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const relativo = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
/** "há 5 dias"; a partir de dois meses, "há 3 meses". */
const haQuanto = (momento: string) => {
  const dias = Math.round((Date.parse(hoje()) - Date.parse(momento.slice(0, 10))) / 86_400_000);
  return dias < 60 ? relativo.format(-dias, "day") : relativo.format(-Math.floor(dias / 30), "month");
};

const MESES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
const SEM_FILTRO = { visita: "", barbeiro: "", ausencia: "", mes: "", ordem: "" };
type Filtro = typeof SEM_FILTRO;

export function Clientes() {
  const { loja } = useGlobal();
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [filtro, setFiltro] = useState(SEM_FILTRO);
  const [aberto, setAberto] = useState(false); // só no celular: no computador os filtros cabem e ficam à vista
  useEffect(() => {
    // O banco guarda o telefone só com números, e a lista mostra "(19) 99999-0000". Copiado do WhatsApp, ele vem com o 55.
    const t = setTimeout(() => setTermo(/^[\d\s()+-]+$/.test(busca) ? busca.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "") : busca.trim()), 300);
    return () => clearTimeout(t);
  }, [busca]);
  // Escolher um mês já ordena pelo dia do aniversário; tirar o mês volta para o nome.
  const mudar = (campo: keyof Filtro, valor: string) => setFiltro((f) => ({ ...f, ...(campo === "mes" && { ordem: valor && "dia" }), [campo]: valor }));
  const ativos = [filtro.visita, filtro.barbeiro, filtro.ausencia, filtro.mes].filter(Boolean).length;
  const campos: { campo: keyof Filtro; rotulo: string; opcoes: [valor: string, nome: string][] }[] = [
    { campo: "visita", rotulo: "Última visita", opcoes: [["", "Qualquer data"], ["ate30", "Nos últimos 30 dias"], ["mais30", "Há mais de 30 dias"], ["mais60", "Há mais de 60 dias"], ["mais90", "Há mais de 90 dias"], ["nunca", "Ainda não veio"]] },
    { campo: "barbeiro", rotulo: "Já cortou com", opcoes: [["", "Qualquer um"], ...porNome(loja.barbeiros).map((b): [string, string] => [String(b.id), b.nome])] },
    { campo: "ausencia", rotulo: "Faltas e desistências", opcoes: [["", "Todos"], ["com", "Com alguma"], ["sem", "Sem nenhuma"]] },
    { campo: "mes", rotulo: "Aniversário", opcoes: [["", "Qualquer mês"], ...MESES.map((m): [string, string] => [m, mesLongo(`2024-${m}-01`).replace(/^./, (l) => l.toUpperCase()) + (m === hoje().slice(5, 7) ? " (este mês)" : "")])] },
    { campo: "ordem", rotulo: "Ordenar por", opcoes: [["", "Nome, de A a Z"], ["recentes", "Última visita"], ["visitas", "Mais visitas"], ...(filtro.mes ? [["dia", "Dia do aniversário"] as [string, string]] : [])] },
  ];
  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="font-titulo text-4xl">Clientes</h1>
      <section aria-label="Filtros" className="cartao grid grid-cols-1 gap-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1"><SearchField size="lg" clearable={false} aria-label="Buscar por nome ou telefone" placeholder="Nome ou telefone" value={busca} onValueChange={setBusca} style={{ maxWidth: "none" }} /></div>
          <button type="button" aria-expanded={aberto} onClick={() => setAberto(!aberto)} className="acao flex min-h-10 items-center gap-2 md:hidden"><Icone nome="ajustes" className="size-4" />Filtros{ativos > 0 && ` (${ativos})`}</button>
        </div>
        <div className={`grid gap-3 min-[22rem]:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 ${aberto ? "" : "max-md:hidden"}`}>
          {campos.map(({ campo, rotulo, opcoes }) => (
            <label key={campo} className="grid grid-cols-1 content-end gap-1.5 text-sm font-medium [&_select]:max-w-full min-[22rem]:max-md:last:col-span-2">
              {rotulo}
              <Select size="lg" value={filtro[campo]} onValueChange={(v) => mudar(campo, v)} items={opcoes.map(([value, label]) => ({ value, label }))} style={{ width: "100%", maxWidth: "none" }} />
            </label>
          ))}
        </div>
      </section>
      <Lista key={JSON.stringify(filtro)} termo={termo} filtro={filtro} limpar={ativos || busca ? () => (setFiltro(SEM_FILTRO), setBusca("")) : undefined} />
    </div>
  );
}

/** Uma por filtro (`key`): enquanto a resposta não chega, useApi devolve a lista anterior, que está em outra ordem. */
function Lista({ termo, filtro, limpar }: { termo: string; filtro: Filtro; limpar?: () => void }) {
  const [abertos, setAbertos] = useState<number[]>([]); // várias de uma vez: fechar a de cima empurraria a nova para fora da tela
  const [mostrar, setMostrar] = useState(POR_VEZ);
  const lista = useApi<{ total: number; clientes: Cliente[] }>(`/painel/clientes?${new URLSearchParams({ busca: termo, ...filtro })}`);
  const total = lista.dados?.total ?? 0;
  const aniversario = filtro.ordem === "dia";

  // Em ordem de nome ou de aniversário, a lista quebra quando a letra ou o dia muda. Nas outras ordens é uma lista só.
  const grupos: { titulo: string; clientes: Cliente[] }[] = [];
  for (const c of lista.dados?.clientes.slice(0, mostrar) ?? []) {
    const titulo = aniversario ? c.nascimento.slice(8) : filtro.ordem ? "" : semAcento(c.nome).charAt(0).toUpperCase();
    if (grupos.at(-1)?.titulo !== titulo) grupos.push({ titulo, clientes: [] });
    grupos.at(-1)!.clientes.push(c);
  }

  return (
    <>
      <Erro>{lista.erro}</Erro>
      {!lista.dados ? !lista.erro && <Carregando /> : (
        <div aria-busy={lista.carregando}>
          <div className="mb-3 flex min-h-9 items-center justify-between gap-3">
            <p role="status" className="text-sm text-cinza">{conta(total, "cliente", "clientes")}</p>
            {limpar && <button type="button" className="acao" onClick={limpar}>Limpar filtros</button>}
          </div>
          {!total && <Vazio>Nenhum cliente encontrado.</Vazio>}
          {grupos.map((g, i) => {
            const fazHoje = aniversario && g.clientes[0].nascimento.slice(5) === hoje().slice(5);
            return (
            <m.section key={g.titulo} {...sobe(i)} className={`grid border-t-4 border-tinta pb-8 ${g.titulo ? "grid-cols-[3.25rem_minmax(0,1fr)] sm:grid-cols-[5rem_minmax(0,1fr)]" : "grid-cols-1"}`}>
              {g.titulo && <h2 className={`sticky top-3 self-start pt-3 text-5xl! sm:text-6xl! ${fazHoje ? "text-vermelho" : ""}`}>
                {g.titulo}{aniversario && <span className="block font-sans text-sm tracking-normal">{fazHoje ? "hoje" : mesLongo(g.clientes[0].nascimento).slice(0, 3)}</span>}
              </h2>}
              <ul className="divide-y divide-linha">
                {g.clientes.map((c) => <Linha key={c.id} c={c} aberta={abertos.includes(c.id)} aoTocar={() => setAbertos(abertos.includes(c.id) ? abertos.filter((id) => id !== c.id) : [...abertos, c.id])} recarregar={lista.recarregar} />)}
              </ul>
            </m.section>
            );
          })}
          {lista.dados.clientes.length > mostrar ? <button type="button" className="acao" onClick={() => setMostrar(mostrar + POR_VEZ)}>Mostrar mais {Math.min(POR_VEZ, lista.dados.clientes.length - mostrar)}</button>
            : total > 100 && <p className="text-sm text-cinza">A lista mostra os 100 primeiros. Use a busca ou os filtros para achar os outros.</p>}
        </div>
      )}
    </>
  );
}

function Linha({ c, aberta, aoTocar, recarregar }: { c: Cliente; aberta: boolean; aoTocar: () => void; recarregar: () => Promise<void> }) {
  const ausencias = [c.faltas && conta(c.faltas, "falta", "faltas"), c.desistencias && conta(c.desistencias, "desistência", "desistências")].filter(Boolean).join(", ");
  return (
    <li>
      <div className="flex items-center gap-4">
        <button type="button" aria-expanded={aberta} onClick={aoTocar} className="group grid min-h-16 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-x-4 gap-y-0.5 py-3 text-left md:grid-cols-[minmax(0,1.4fr)_5.5rem_minmax(0,1.2fr)_minmax(0,1fr)_1.25rem]">
          <span className="min-w-0">
            <span className="block text-lg leading-snug font-medium wrap-anywhere group-hover:underline group-hover:underline-offset-4">{c.nome}</span>
            <span className="block text-sm text-cinza md:hidden">{c.ultima ? `Veio ${haQuanto(c.ultima)}` : "Ainda não veio"}</span>
            {ausencias && <span className="block text-sm text-ruim md:hidden">{ausencias}</span>}
          </span>
          <span className="flex items-baseline gap-1.5 max-md:justify-end"><span className="font-titulo text-3xl leading-none tabular-nums">{c.visitas}</span><span className="text-sm text-cinza">{c.visitas === 1 ? "visita" : "visitas"}</span></span>
          <span className="text-sm text-ruim max-md:hidden">{ausencias}</span>
          <span className="text-sm max-md:hidden">{c.ultima ? `Veio ${haQuanto(c.ultima)}` : <span className="text-cinza">Ainda não veio</span>}</span>
          <Icone nome="depois" className={`size-5 text-cinza transition-transform ${aberta ? "-rotate-90" : "rotate-90"}`} />
        </button>
        <span className="max-lg:hidden"><Zap numero={c.telefone} /></span>
      </div>
      <AnimatePresence initial={false}>
        {aberta && (
          <m.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <Ficha c={c} recarregar={recarregar} />
          </m.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function Ficha({ c, recarregar }: { c: Cliente; recarregar: () => Promise<void> }) {
  const { loja, conta: eu } = useGlobal();
  const fidelidade = loja.pontos_visita > 0;
  const [trocando, setTrocando] = useState(false);
  const [apagando, setApagando] = useState(false);
  const acao = useAcao();
  const { dados, erro } = useApi<Atendimento[]>(`/painel/clientes/${c.id}/horarios`);
  const idade = c.nascimento && Number(hoje().slice(0, 4)) - Number(c.nascimento.slice(0, 4)) - (hoje().slice(5) < c.nascimento.slice(5) ? 1 : 0);
  return (
    <div className="mb-4 grid gap-x-10 gap-y-6 rounded-2xl bg-chapa p-4 sm:p-6 lg:grid-cols-[18rem_1fr]">
      <div className="grid content-start gap-5">
        <dl className="grid grid-cols-3 gap-3">
          {([["Visitas", c.visitas], ["Faltas", c.faltas], ["Desistências", c.desistencias]] as const).map(([nome, n]) => (
            <div key={nome} className="flex flex-col-reverse justify-end">
              <dt className="text-sm text-cinza">{nome}</dt>
              <dd className={`font-titulo text-6xl leading-none tabular-nums ${n && nome !== "Visitas" ? "text-ruim" : ""}`}>{n}</dd>
            </div>
          ))}
        </dl>
        {c.nascimento && <p className="text-sm"><span className="text-cinza">Aniversário</span> {Number(c.nascimento.slice(8))} de {mesLongo(c.nascimento)}, {conta(idade as number, "ano", "anos")}</p>}
        {fidelidade && <p className="text-sm"><span className="text-cinza">Pontos</span> {c.pontos}</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Zap numero={c.telefone} />
          {fidelidade && <button type="button" className="acao" aria-label={`Trocar pontos de ${c.nome}`} onClick={() => setTrocando(true)}>Trocar pontos</button>}
          {eu!.papel === "dono" && <button type="button" className="acao" aria-label={`Apagar os dados de ${c.nome}`} onClick={() => setApagando(true)}>Apagar dados</button>}
        </div>
      </div>
      <div>
        <h3>Últimos horários</h3>
        <Erro>{erro}</Erro>
        {/* Reserva a altura da lista enquanto ela não chega, para a ficha não abrir aos saltos. */}
        <ul className="mt-2 divide-y divide-linha" style={dados || erro ? undefined : { minHeight: `${Math.min(c.visitas + c.faltas + c.desistencias, 8) * 3.6}rem` }}>
          {dados?.map((a) => (
            <li key={a.id} className="flex min-h-14 flex-wrap items-center gap-x-5 gap-y-1 py-2">
              <span className="w-24 text-sm text-cinza tabular-nums">{dataCurta(a.inicio)}/{a.inicio.slice(0, 4)}</span>
              <span className="min-w-40 flex-1">{a.servicos} com {a.barbeiro}</span>
              {a.status === "confirmado" && a.inicio > agora() ? <span className="text-sm">Marcado para {a.inicio.slice(11, 16)}</span> : <Situacao status={a.status} />}
            </li>
          ))}
        </ul>
        {dados?.length === 0 && <p className="mt-2 text-sm text-cinza">Nenhum horário marcado ainda.</p>}
      </div>
      <Janela titulo="Trocar pontos" aberta={trocando} aoFechar={() => setTrocando(false)}>
        <Troca cliente={c} aoTrocar={() => (setTrocando(false), recarregar())} />
      </Janela>
      <Dialog
        open={apagando} onOpenChange={setApagando} title={`Apagar os dados de ${c.nome}?`}
        description="Use quando a própria pessoa pedir. Somem nome, telefone, e-mail, aniversário e avaliações, e os horários marcados são desmarcados. Os valores dos atendimentos ficam, sem o nome. Não dá para desfazer."
        actions={<>
          <Button onClick={() => setApagando(false)}>Manter</Button>
          <Button destructive loading={acao.ocupado} onClick={() => acao.executar(async () => (await api(`/painel/clientes/${c.id}/excluir`, {}), await recarregar()), "Dados apagados.")}>Apagar</Button>
        </>}
      >
        <Erro>{acao.erro}</Erro>
      </Dialog>
    </div>
  );
}

function Troca({ cliente, aoTrocar }: { cliente: Cliente; aoTrocar: () => void }) {
  const recompensas = useApi<{ id: number; nome: string; pontos: number }[]>("/recompensas");
  const { ocupado, erro, executar } = useAcao();
  return (
    <div className="grid gap-4">
      <p>{cliente.nome} tem {conta(cliente.pontos, "ponto", "pontos")}.</p>
      <Erro>{erro || recompensas.erro}</Erro>
      {recompensas.carregando ? <Carregando /> : recompensas.dados?.length === 0 ? <Vazio>Nenhuma recompensa cadastrada.</Vazio> : (
        <ul className="divide-y divide-linha">
          {recompensas.dados?.map((r) => {
            const faltam = r.pontos - cliente.pontos;
            const trocar = () =>
              executar(async () => {
                await api(`/painel/clientes/${cliente.id}/resgatar`, { recompensa: r.id });
                aoTrocar();
              }, `${cliente.nome} trocou ${r.pontos} pontos por ${r.nome}.`);
            return (
              <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{r.nome}</p>
                  <p className="text-sm text-cinza">{r.pontos} pontos{faltam > 0 && `. ${faltam === 1 ? "Falta 1" : `Faltam ${faltam}`}.`}</p>
                </div>
                <button type="button" className="acao" aria-label={`Trocar por ${r.nome}`} disabled={ocupado || faltam > 0} onClick={trocar}>Trocar</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
