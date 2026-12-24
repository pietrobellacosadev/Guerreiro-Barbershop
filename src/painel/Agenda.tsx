import { Button, Checkbox, Dialog, Modal, Select } from "glisse";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { agora, diaDaSemana, type Faixa, hora as emHora, LIMITE_DIAS, minutos, noDia, raias, somaDias } from "../../compartilhado/regras.ts";
import { api, dataCurta, dataLonga, diaSemana, hoje, type Livres, quando, reais, telefone, useApi, useGlobal, zap } from "../comum/api.ts";
import { avisar, Campo, Carregando, Erro, EscolheDia, Icone, Situacao, STATUS, Texto, useAcao, Vazio } from "../comum/ui.tsx";
import { type Atendimento, type Pendencias, usePendencias } from "./pendencias.ts";

type Bloqueio = { id: number; barbeiro_id: number; barbeiro: string; inicio: string; fim: string; motivo: string };
type Item = Atendimento | Bloqueio;
type Aviso = { id: string; titulo: string; telefone: string; texto: string };
type Recarregar = () => Promise<unknown>;

const PRINCIPAL = "acao border-tinta bg-tinta text-fundo hover:bg-tinta/85";
const SUBLINHADO = "min-h-9 text-sm underline underline-offset-4";
const hora = (momento: string) => momento.slice(11, 16);
const ehAtendimento = (i: Item): i is Atendimento => "cliente_nome" in i;
/** Respondido, o item sai e os outros ocupam o lugar dele. */
const SAI = { layout: "position", exit: { opacity: 0, scale: 0.9, pointerEvents: "none" } } as const;

export function Agenda() {
  const { conta } = useGlobal();
  const balcao = conta!.papel !== "barbeiro";
  const pendencias = usePendencias();
  const [dia, setDia] = useState(hoje);
  const [quem, setQuem] = useState(0); // no celular aparece um barbeiro por vez
  const [janela, setJanela] = useState<"novo" | "bloqueio" | "dia" | null>(null);
  const agenda = useApi<{ agendamentos: Atendimento[]; bloqueios: Bloqueio[] }>(`/painel/agenda?dia=${dia}`, 60_000);
  const recarregar = () => Promise.all([agenda.recarregar(), pendencias.recarregar()]);
  const [marcados, setMarcados] = useState(0);
  const fechar = () => setJanela(null);
  const verDia = (p: Atendimento) => (setDia(p.inicio.slice(0, 10)), setQuem(p.barbeiro_id), document.getElementById("do-dia")?.scrollIntoView());

  // Se a troca de dia falhar, useApi ainda devolve o dia anterior: o filtro impede marcar presença no dia errado,
  // e `semLeitura` evita dizer que o dia está vazio sem ter lido.
  const itens = [...(agenda.dados?.agendamentos ?? []), ...(agenda.dados?.bloqueios ?? [])]
    .filter((i) => i.inicio.slice(0, 10) <= dia && i.fim >= dia)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const atendimentos = itens.filter(ehAtendimento);
  const semLeitura = !!agenda.erro && !atendimentos.length;

  return (
    <div className="grid gap-6">
      <header className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-titulo text-4xl leading-none sm:text-5xl" aria-live="polite">{dataLonga(dia)}</h1>
          <div className="flex flex-wrap gap-2">
            {balcao && <Button variant="filled" size="lg" onClick={() => setJanela("novo")}>Novo horário</Button>}
            <Button size="lg" onClick={() => setJanela("bloqueio")}>Bloquear horário</Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Semana dia={dia} aoMudar={setDia} />
          <button type="button" className="acao min-h-11" disabled={dia === hoje()} onClick={() => setDia(hoje())}>Hoje</button>
          <button type="button" className="acao flex min-h-11 items-center gap-2" onClick={() => setJanela("dia")}><Icone nome="agenda" className="size-4" />Ver o mês</button>
        </div>
      </header>

      {marcados > 0 && (
        <div role="alert" className="cartao flex flex-wrap items-center justify-between gap-3">
          <p>{marcados === 1 ? "1 cliente já estava marcado" : `${marcados} clientes já estavam marcados`} no horário que você bloqueou. O bloqueio não desmarca ninguém: {balcao ? "avise e remarque." : "peça para a recepção remarcar."}</p>
          <button type="button" className="acao" onClick={() => setMarcados(0)}>Entendi</button>
        </div>
      )}
      {balcao && pendencias.dados && <Fila pedidos={pendencias.dados.pedidos} recarregar={recarregar} verDia={verDia} />}
      {!!pendencias.dados?.inscricoes.length && (
        <Gaveta titulo="Inscrições em workshops" quantos={pendencias.dados.inscricoes.length}>
          <ul className="divide-y divide-linha">{pendencias.dados.inscricoes.map((i) => <Inscricao key={i.id} i={i} recarregar={recarregar} />)}</ul>
        </Gaveta>
      )}
      {!!pendencias.dados?.semRegistro.length && <SemRegistro lista={pendencias.dados.semRegistro} recarregar={recarregar} />}

      <section id="do-dia" className="grid scroll-mt-4 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h2 className="text-3xl!">Agenda do dia{atendimentos.length > 0 && ` (${atendimentos.length})`}</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1">{Object.keys(STATUS).filter((s) => atendimentos.some((a) => a.status === s)).map((s) => <Situacao key={s} status={s} />)}</div>
        </div>
        <Erro>{agenda.erro}</Erro>
        {agenda.carregando ? <Carregando /> : !semLeitura && <Horarios key={dia} dia={dia} itens={itens} quem={quem} setQuem={setQuem} recarregar={recarregar} />}
      </section>

      <Janela titulo="Escolher o dia" aberta={janela === "dia"} aoFechar={fechar}>
        {/* A seta do teclado também muda o dia e dispara um clique, com detail 0: quem fecha é o toque ou o Enter. */}
        <div
          onClick={(e) => e.detail > 0 && (e.target as Element).closest("label") && fechar()}
          onKeyDown={(e) => e.key === "Enter" && (e.target as Element).closest("label") && fechar()}
        >
          <EscolheDia rotulo="Escolher o dia" dia={dia} aoMudar={setDia} />
        </div>
      </Janela>
      <Janela titulo="Novo horário" aberta={janela === "novo"} aoFechar={fechar}>
        <NovoHorario diaInicial={dia} aoSalvar={() => (fechar(), recarregar())} />
      </Janela>
      <Janela titulo="Bloquear horário" aberta={janela === "bloqueio"} aoFechar={fechar}>
        <NovoBloqueio diaInicial={dia} aoSalvar={(n) => (fechar(), setMarcados(n), recarregar())} />
      </Janela>
    </div>
  );
}

/** De segunda a domingo. As setas pulam uma semana; para ir mais longe, "Ver o mês". */
function Semana({ dia, aoMudar }: { dia: string; aoMudar: (dia: string) => void }) {
  const segunda = somaDias(dia, -((diaDaSemana(dia) + 6) % 7));
  const seta = "grid min-h-11 w-9 shrink-0 place-items-center rounded-full hover:bg-tinta/10";
  return (
    <div role="group" aria-label="Dias da semana" className="flex items-center rounded-2xl border border-linha bg-chapa p-1 max-sm:w-full sm:w-128">
      <button type="button" className={seta} aria-label="Semana anterior" onClick={() => aoMudar(somaDias(dia, -7))}><Icone nome="antes" className="size-5" /></button>
      {[0, 1, 2, 3, 4, 5, 6].map((n) => {
        const d = somaDias(segunda, n);
        return (
          <button
            key={n} type="button" aria-label={dataLonga(d)} aria-pressed={d === dia} aria-current={d === hoje() ? "date" : undefined} onClick={() => aoMudar(d)}
            className="relative grid min-w-0 flex-1 justify-items-center rounded-xl py-1.5 hover:bg-tinta/10 aria-pressed:text-fundo"
          >
            {d === dia && <m.span layoutId="dia-da-agenda" className="absolute inset-0 rounded-xl bg-tinta" />}
            <span className="relative text-xs">{d === hoje() ? "hoje" : diaSemana(d)}</span>
            <span className="relative font-titulo text-2xl leading-none">{Number(d.slice(8))}</span>
          </button>
        );
      })}
      <button type="button" className={seta} aria-label="Próxima semana" onClick={() => aoMudar(somaDias(dia, 7))}><Icone nome="depois" className="size-5" /></button>
    </div>
  );
}

/** O dia em escala: cada minuto tem `PX` de altura e cada barbeiro, uma coluna. No celular aparece um barbeiro por vez. */
const PX = 2;
const MENOR = 20; // minutos: serviço de 10 ganha a altura de 20 para caber o nome. É o passo da grade, então o seguinte começa depois.

function Horarios({ dia, itens, quem, setQuem, recarregar }: { dia: string; itens: Item[]; quem: number; setQuem: (id: number) => void; recarregar: Recarregar }) {
  const { loja, conta } = useGlobal();
  const [tocado, setTocado] = useState<Item>();
  const [aberta, setAberta] = useState<Item["id"]>();
  const nomes = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const escolhido = nomes.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (escolhido) nomes.current!.scrollLeft = escolhido.offsetLeft - 16; // no celular a fileira não cabe inteira
  }, [quem]);
  const semana = diaDaSemana(dia);
  // Quem foi desativado e ainda tem cliente no dia também ganha coluna.
  const colunas = [...new Map([...loja.barbeiros.map((b) => [b.id, b.nome] as const), ...itens.map((i) => [i.barbeiro_id, i.barbeiro] as const)])]
    .filter(([id]) => conta!.papel !== "barbeiro" || id === conta!.barbeiro_id);
  const turnos = (id: number): Faixa[] => loja.barbeiros.find((b) => b.id === id)?.jornada.filter((j) => j.dia_semana === semana) ?? [];

  // Bloqueio não estica a tela: só o expediente e quem está marcado definem as horas.
  const pontas = [...colunas.flatMap(([id]) => turnos(id)), ...itens.filter(ehAtendimento).map((i) => noDia(i, dia))].flatMap((f) => [minutos(f.inicio), minutos(f.fim)]);
  if (!pontas.length) return <Vazio>Ninguém atende neste dia.</Vazio>;
  const abre = Math.floor(Math.min(...pontas) / 60) * 60;
  const fecha = Math.ceil(Math.max(...pontas) / 60) * 60;
  const faixa = (de: number, ate: number) => ({ top: (Math.max(de, abre) - abre) * PX, height: (Math.min(ate, fecha) - Math.max(de, abre)) * PX });
  const agoraMin = dia === hoje() ? minutos(hora(agora())) : -1;
  const mostraAgora = agoraMin >= abre && agoraMin <= fecha;
  const visivel = colunas.some(([id]) => id === quem) ? quem : colunas[0][0];
  // O aberto acompanha a atualização; quando sai da agenda, a janela fecha.
  const atual = tocado && itens.find((i) => i.id === tocado.id && ehAtendimento(i) === ehAtendimento(tocado));
  const fechar = () => setAberta(undefined);
  /** Com a rede lenta dá para abrir outro antes de o primeiro terminar de gravar: só fecha a janela de quem foi gravado. */
  const gravou = (id: Item["id"]) => async () => (await recarregar(), setAberta((a) => (a === id ? undefined : a)));

  return (
    <>
      {colunas.length > 1 && (
        <div ref={nomes} role="group" aria-label="Barbeiro" className="relative -mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:hidden">
          {colunas.map(([id, nome]) => (
            <button key={id} type="button" aria-pressed={id === visivel} onClick={() => setQuem(id)} className={`${id === visivel ? PRINCIPAL : "acao"} min-h-11 shrink-0`}>
              {nome} <span className="font-normal tabular-nums opacity-70">{itens.filter((i) => i.barbeiro_id === id && ehAtendimento(i)).length}</span>
            </button>
          ))}
        </div>
      )}
      {/* Rolar de lado prende os nomes dentro da caixa: só vale quando as colunas não cabem. `isolate`: sem ele, as horas passam por cima do menu aberto no celular. */}
      <div className={`isolate flex overflow-clip rounded-2xl border border-linha bg-chapa ${colunas.length === 1 ? "max-w-2xl" : colunas.length > 7 ? "md:overflow-x-auto" : "md:max-xl:overflow-x-auto"}`}>
        <div aria-hidden className={`sticky left-0 z-20 w-13 shrink-0 bg-chapa ${colunas.length > 1 ? "md:pt-11" : ""}`}>
          <div className="relative" style={{ height: (fecha - abre) * PX }}>
            {Array.from({ length: (fecha - abre) / 60 }, (_, i) => <span key={i} className="absolute right-2 text-xs text-cinza tabular-nums" style={{ top: i * 60 * PX + 2 }}>{emHora(abre + i * 60)}</span>)}
            {mostraAgora && <span className="absolute right-1 z-10 -translate-y-1/2 rounded bg-vermelho px-1 text-xs font-semibold text-white tabular-nums" style={{ top: (agoraMin - abre) * PX }}>{emHora(agoraMin)}</span>}
          </div>
        </div>
        {colunas.map(([id, nome]) => {
          const dele = itens.filter((i) => i.barbeiro_id === id).map((i) => {
            const f = noDia(i, dia);
            const de = minutos(f.inicio);
            return { i, de, ate: Math.max(minutos(f.fim), de + MENOR) };
          }).filter(({ de, ate }) => ate > abre && de < fecha);
          const lugar = raias(dele);
          return (
            <section key={id} aria-label={nome} className={`min-w-30 flex-1 border-l border-linha ${id === visivel ? "" : "max-md:hidden"}`}>
              {colunas.length > 1 && <h3 className="sticky top-0 z-10 flex h-11 items-center justify-center border-b border-linha bg-chapa px-2 text-xl! max-md:hidden">{nome}</h3>}
              <div className="fechado relative isolate" style={{ height: (fecha - abre) * PX, "--hora": `${60 * PX}px` } as CSSProperties}>
                {turnos(id).map((t) => <div key={t.inicio} className="absolute inset-x-0 bg-chapa" style={faixa(minutos(t.inicio), minutos(t.fim))} />)}
                <div className="horas absolute inset-0" />
                {mostraAgora && <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 -translate-y-1/2 bg-vermelho" style={{ top: (agoraMin - abre) * PX }} />}
                <ul>
                  {dele.map(({ i, de, ate }, n) => (
                    <m.li
                      key={`${ehAtendimento(i)} ${i.id}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute p-px"
                      style={{ ...faixa(de, ate), left: `${(lugar[n].raia / lugar[n].total) * 100}%`, width: `${100 / lugar[n].total}%` }}
                    >
                      <Bloco i={i} alto={ate - de >= 40} estreito={lugar[n].total > 1} aoTocar={() => (setTocado(i), setAberta(i.id))} recarregar={recarregar} />
                    </m.li>
                  ))}
                </ul>
              </div>
            </section>
          );
        })}
      </div>
      <Janela titulo={!tocado ? "" : ehAtendimento(tocado) ? tocado.cliente_nome : "Horário bloqueado"} aberta={!!atual && aberta === atual.id} aoFechar={fechar}>
        {atual && (ehAtendimento(atual)
          ? <Detalhe a={atual} fechar={fechar} recarregar={gravou(atual.id)} />
          : <DetalheDoBloqueio b={atual} recarregar={gravou(atual.id)} />)}
      </Janela>
    </>
  );
}

const APAGADO = ["faltou", "desistiu"];

/** Um horário na grade. A cor nunca é o único sinal: a situação também vem escrita ou com ícone. */
function Bloco({ i, alto, estreito, aoTocar, recarregar }: { i: Item; alto: boolean; estreito: boolean; aoTocar: () => void; recarregar: Recarregar }) {
  const caixa = "relative flex size-full flex-col overflow-hidden rounded-lg text-left text-xs leading-3.5 hover:brightness-110";
  const { ocupado, executar } = useAcao();
  if (!ehAtendimento(i)) return (
    <button type="button" className={`${caixa} fechado bg-chapa px-2 py-1 text-cinza border border-linha`} onClick={aoTocar}>
      <span className="block truncate font-semibold">Bloqueado</span>{i.motivo && <span className="block truncate">{i.motivo}</span>}
    </button>
  );
  const apagado = APAGADO.includes(i.status);
  const chegou = !estreito && i.status === "confirmado" && i.inicio <= agora(); // estreito, o botão não deixaria ler o nome
  const compareceu = () =>
    executar(async () => {
      await api(`/painel/agendamentos/${i.id}/presenca`, { status: "concluido" }).catch((e: Error) => { avisar(e.message); throw e; });
      await recarregar();
    }, "Presença registrada.");
  return (
    <>
      <button
        type="button" onClick={aoTocar} aria-label={`${hora(i.inicio)}, ${i.cliente_nome}, ${i.servicos}, ${STATUS[i.status].nome}`}
        className={`${caixa} bg-chapa py-0.5 pl-2.5 ${chegou ? "pr-9" : "pr-1"} ${i.status === "pendente" ? "border border-dashed border-[#fbb315]" : ""}`}
      >
        <span aria-hidden className={`absolute inset-0 opacity-20 ${STATUS[i.status].cor}`} />
        <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${STATUS[i.status].cor}`} />
        <span className={`relative flex items-center gap-1 text-sm leading-4.5 font-semibold ${apagado ? "text-cinza line-through" : ""}`}>
          {i.status === "concluido" && <Icone nome="certo" className="size-3.5 shrink-0" />}<span className="truncate">{i.cliente_nome}</span>
        </span>
        <span className="relative block truncate">{apagado || i.status === "pendente" ? STATUS[i.status].nome : i.servicos}</span>
        {alto && <span className="relative block truncate text-cinza tabular-nums">{hora(i.inicio)} às {hora(i.fim)}{!!i.pago && ", pago"}</span>}
      </button>
      {chegou && (
        <button type="button" title="Compareceu" aria-label={`${i.cliente_nome} compareceu`} disabled={ocupado} onClick={compareceu} className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full border border-linha bg-chapa hover:bg-tinta hover:text-fundo disabled:opacity-50">
          <Icone nome="certo" className="size-4" />
        </button>
      )}
    </>
  );
}

function Detalhe({ a, fechar, recarregar }: { a: Atendimento; fechar: () => void; recarregar: Recarregar }) {
  const { conta } = useGlobal();
  const verPedidos = () => (fechar(), document.getElementById("pedidos")?.scrollIntoView({ block: "center" }));
  return (
    <div className="grid gap-4 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="font-titulo text-3xl leading-none">{hora(a.inicio)} às {hora(a.fim)}</p>
        <Situacao status={a.status} />
      </div>
      <dl className="divide-y divide-linha border-y border-linha *:flex *:justify-between *:gap-6 *:py-2.5 [&_dd]:text-right [&_dt]:text-cinza">
        <div><dt>Serviço</dt><dd>{a.servicos}</dd></div>
        <div><dt>Barbeiro</dt><dd>{a.barbeiro}</dd></div>
        <div><dt>Valor</dt><dd className="tabular-nums">{reais(a.total)}{!!a.pago && ", pago"}</dd></div>
        {a.observacao && <div><dt>Observação</dt><dd>{a.observacao}</dd></div>}
      </dl>
      <Zap numero={a.cliente_telefone} />
      {a.status === "pendente" && conta!.papel !== "barbeiro" && <button type="button" className={`${PRINCIPAL} justify-self-start`} onClick={verPedidos}>Responder ao pedido</button>}
      {a.pago ? <p className="text-sm text-cinza">Já recebido no caixa. Para mudar a presença, estorne a venda antes.</p> : <Presenca a={a} recarregar={recarregar} />}
    </div>
  );
}

function DetalheDoBloqueio({ b, recarregar }: { b: Bloqueio; recarregar: Recarregar }) {
  const { ocupado, erro, executar } = useAcao();
  const remover = () =>
    executar(async () => {
      await api(`/painel/bloqueios/${b.id}`, undefined, "DELETE");
      await recarregar();
    }, "Bloqueio removido.");
  const umDia = b.inicio.slice(0, 10) === b.fim.slice(0, 10);
  return (
    <div className="grid gap-4 wrap-anywhere">
      <p className="font-titulo text-3xl leading-none">{umDia ? `${hora(b.inicio)} às ${hora(b.fim)}` : `${dataCurta(b.inicio)} ${hora(b.inicio)} até ${dataCurta(b.fim)} ${hora(b.fim)}`}</p>
      <p>{b.barbeiro}{b.motivo && `: ${b.motivo}`}</p>
      <Erro>{erro}</Erro>
      <Button size="lg" loading={ocupado} className="justify-self-end" onClick={remover}>Remover bloqueio</Button>
    </div>
  );
}

/** Modal com o botão de fechar em português: o do Glisse é lido "Close". O conteúdo desmonta ao fechar, então o formulário volta vazio. */
export const Janela = ({ titulo, aberta, aoFechar, children }: { titulo: string; aberta: boolean; aoFechar: () => void; children: ReactNode }) => (
  <Modal open={aberta} dismissible={false} onOpenChange={(a) => a || aoFechar()}>
    <Modal.Header><Modal.Title>{titulo}</Modal.Title><Modal.Close aria-label="Fechar" data-side="far" /></Modal.Header>
    {children}
  </Modal>
);

export const Zap = ({ numero }: { numero: string }) =>
  numero ? <a href={zap(numero)} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center text-sm underline underline-offset-4">WhatsApp {telefone(numero)}</a> : null;

const Ponto = ({ status }: { status: string }) => <span className={`size-2.5 shrink-0 rounded-full ${STATUS[status].cor}`} aria-hidden />;

/** Lista que fica fechada até alguém precisar: a agenda do dia não desce por causa dela. */
const Gaveta = ({ titulo, quantos, children }: { titulo: string; quantos: number; children: ReactNode }) => (
  <details className="cartao group py-0! wrap-anywhere">
    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
      <h2 className="text-2xl!">{titulo} ({quantos})</h2>
      <Icone nome="depois" className="size-5 shrink-0 rotate-90 transition-transform group-open:-rotate-90" />
    </summary>
    <div className="border-t border-linha">{children}</div>
  </details>
);

function Fila({ pedidos, recarregar, verDia }: { pedidos: Atendimento[]; recarregar: Recarregar; verDia: (p: Atendimento) => void }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  if (!pedidos.length && !avisos.length) return <p id="pedidos" className="text-sm text-cinza">Nenhum pedido aguardando.</p>;
  return (
    <section id="pedidos" className="grid gap-3">
      <h2 className="text-3xl!">Pedidos aguardando ({pedidos.length})</h2>
      {avisos.map((v) => (
        <div key={v.id} className="cartao flex flex-wrap items-center justify-between gap-3">
          <p>{v.titulo}</p>
          <div className="flex flex-wrap gap-2">
            <a href={zap(v.telefone, v.texto)} target="_blank" rel="noreferrer" className={`${PRINCIPAL} inline-flex items-center`}>Avisar no WhatsApp</a>
            <button type="button" className="acao" onClick={() => setAvisos((l) => l.filter((x) => x.id !== v.id))}>Fechar</button>
          </div>
        </div>
      ))}
      {!!pedidos.length && (
        <ul className="cartao divide-y divide-linha py-0! wrap-anywhere">
          <AnimatePresence initial={false} mode="popLayout">
            {pedidos.map((p) => (
              <m.li key={p.id} {...SAI} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="grid gap-x-5 gap-y-2 py-3 md:grid-cols-[11rem_1fr_auto] md:items-center xl:grid-cols-[15rem_1fr_auto]">
                <Pedido p={p} verDia={verDia} aoResponder={(v) => (v.telefone && setAvisos((l) => [...l, v]), recarregar())} />
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

function Pedido({ p, aoResponder, verDia }: { p: Atendimento; aoResponder: (v: Aviso) => Promise<unknown>; verDia: (p: Atendimento) => void }) {
  const { loja } = useGlobal();
  const { ocupado, erro, setErro, executar } = useAcao();
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const passou = p.inicio <= agora();
  const responder = (aceitar: boolean) =>
    executar(async () => {
      await api(`/painel/agendamentos/${p.id}/responder`, { aceitar, resposta: aceitar ? "" : motivo });
      setRecusando(false);
      const ola = `Olá, ${p.cliente_nome.split(" ")[0]}! Aqui é da ${loja.nome}.`;
      const horario = `${p.servicos}, ${dataLonga(p.inicio)} às ${hora(p.inicio)}, com ${p.barbeiro}`;
      await aoResponder({
        id: p.id, telefone: passou && aceitar ? "" : p.cliente_telefone, titulo: `Pedido de ${p.cliente_nome} ${aceitar ? "aceito" : "recusado"}.`,
        texto: aceitar
          ? `${ola} Seu horário está confirmado: ${horario}. Até lá!`
          : [`${ola} Não vamos conseguir atender este pedido: ${horario}.`, motivo.trim() && `Motivo: ${motivo.trim()}`, "Quer escolher outro horário?"].filter(Boolean).join("\n"),
      });
    }, aceitar ? "Pedido aceito." : "Pedido recusado.");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 md:block">
        <p className="font-semibold first-letter:uppercase">{quando(p.inicio)}</p>
        <button type="button" className={`${SUBLINHADO} text-cinza hover:text-tinta`} onClick={() => verDia(p)}>Ver o dia</button>
      </div>
      <div>
        <p className="font-medium">{p.cliente_nome}</p>
        <p className="text-sm text-cinza">{p.servicos}, {reais(p.total)}, com {p.barbeiro}</p>
        {p.observacao && <p className="text-sm">Observação: {p.observacao}</p>}
        {passou && <p className="text-sm text-cinza">O horário já passou. Se a pessoa veio, aceite e registre a presença.</p>}
        {!recusando && <Erro>{erro}</Erro>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-2 max-md:w-full"><Zap numero={p.cliente_telefone} /></span>
        <button type="button" className={PRINCIPAL} disabled={ocupado} onClick={() => responder(true)}>Aceitar</button>
        <button type="button" className="acao" disabled={ocupado} onClick={() => (setErro(""), setRecusando(true))}>Recusar</button>
      </div>
      <Janela titulo={`Recusar o pedido de ${p.cliente_nome}`} aberta={recusando} aoFechar={() => setRecusando(false)}>
        <div className="grid gap-4">
          <Texto rotulo="Motivo que o cliente verá (opcional)" valor={motivo} aoMudar={setMotivo} linhas={3} max={200} />
          <Erro>{erro}</Erro>
          <Button destructive size="lg" loading={ocupado} className="justify-self-end" onClick={() => responder(false)}>Recusar pedido</Button>
        </div>
      </Janela>
    </>
  );
}

function Inscricao({ i, recarregar }: { i: Pendencias["inscricoes"][number]; recarregar: Recarregar }) {
  const { ocupado, erro, setErro, executar } = useAcao();
  const [recusando, setRecusando] = useState(false);
  const responder = (status: "confirmada" | "recusada") =>
    executar(async () => {
      await api(`/painel/inscricoes/${i.id}`, { status });
      await recarregar();
    }, status === "confirmada" ? "Vaga confirmada." : "Inscrição recusada.");
  return (
    <li className="grid gap-x-5 gap-y-2 py-3 md:grid-cols-[1fr_auto] md:items-center">
      <div>
        <p className="flex flex-wrap items-center gap-x-3 font-medium">{i.cliente_nome} <Situacao status={i.status} /></p>
        <p className="text-sm text-cinza">{i.titulo}: {i.confirmadas}/{i.vagas} vagas confirmadas</p>
        <Zap numero={i.cliente_telefone} />
        {!recusando && <Erro>{erro}</Erro>}
      </div>
      <div className="flex gap-2">
        <button type="button" className={PRINCIPAL} disabled={ocupado} onClick={() => responder("confirmada")}>Confirmar vaga</button>
        <button type="button" className="acao" disabled={ocupado} onClick={() => (setErro(""), setRecusando(true))}>Recusar</button>
      </div>
      <Dialog
        open={recusando} onOpenChange={setRecusando} title={`Recusar a inscrição de ${i.cliente_nome}?`}
        description="Não dá para desfazer, e a pessoa não poderá pedir vaga neste workshop de novo."
        actions={<><Button onClick={() => setRecusando(false)}>Manter</Button><Button destructive loading={ocupado} onClick={() => responder("recusada")}>Recusar</Button></>}
      >
        <Erro>{erro}</Erro>
      </Dialog>
    </li>
  );
}

function SemRegistro({ lista, recarregar }: { lista: Atendimento[]; recarregar: Recarregar }) {
  const [todos, setTodos] = useState(false);
  return (
    <Gaveta titulo="Sem registro de presença" quantos={lista.length}>
      <p className="pt-3 text-sm text-cinza">Sem o registro, o atendimento não entra nos gráficos. Faltou: não veio e não avisou. Desistiu: avisou que não vinha.</p>
      <ul className="divide-y divide-linha">
        <AnimatePresence initial={false} mode="popLayout">
          {(todos ? lista : lista.slice(0, 8)).map((a) => (
            <m.li key={a.id} {...SAI} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div>
                <p className="font-medium">{a.cliente_nome}</p>
                <p className="text-sm text-cinza first-letter:uppercase">{quando(a.inicio)}, com {a.barbeiro}. {a.servicos}</p>
              </div>
              <Presenca a={a} recarregar={recarregar} />
            </m.li>
          ))}
        </AnimatePresence>
      </ul>
      {!todos && lista.length > 8 && <button type="button" className="acao mb-4" onClick={() => setTodos(true)}>Ver todos ({lista.length})</button>}
    </Gaveta>
  );
}

/** As três respostas para um horário confirmado, ou desfazer a que já foi dada. Os limites de dia e hora são os mesmos da API. */
function Presenca({ a, recarregar }: { a: Atendimento; recarregar: Recarregar }) {
  const { loja, conta } = useGlobal();
  const { ocupado, erro, setErro, executar } = useAcao();
  const [desmarcando, setDesmarcando] = useState(false);
  const marcar = (status: string, aviso: string) =>
    executar(async () => {
      await api(`/painel/agendamentos/${a.id}/presenca`, { status });
      await recarregar();
    }, aviso);
  if (a.status === "pendente") return null;
  const pontos = a.cliente_id && loja.pontos_visita ? ` ${a.cliente_nome} ganhou ${loja.pontos_visita} ${loja.pontos_visita === 1 ? "ponto" : "pontos"}.` : "";
  const opcoes = [
    { status: "concluido", dica: "O cliente veio", aviso: `Presença registrada.${pontos}`, pode: a.inicio.slice(0, 10) <= hoje() },
    { status: "faltou", dica: "Não veio e não avisou", aviso: "Falta registrada.", pode: a.inicio <= agora() },
    { status: "desistiu", dica: "Avisou que não vem", aviso: "Desistência registrada.", pode: true },
  ];
  return (
    <div className="grid gap-2">
      <div role="group" aria-label={`Presença de ${a.cliente_nome}`} className="flex flex-wrap gap-x-2 gap-y-1.5">
        {a.status === "confirmado" ? opcoes.filter((o) => o.pode).map((o) => (
          <button key={o.status} type="button" title={o.dica} className="acao inline-flex items-center gap-1.5" disabled={ocupado} onClick={() => marcar(o.status, o.aviso)}>
            <Ponto status={o.status} />{STATUS[o.status].nome}
          </button>
        )) : (
          <button
            type="button" className={`${SUBLINHADO} text-cinza hover:text-tinta disabled:opacity-50`}
            disabled={ocupado} onClick={() => marcar("confirmado", "Registro desfeito.")}
          >
            Desfazer
          </button>
        )}
        {a.status === "confirmado" && conta!.papel !== "barbeiro" && <button type="button" title="A barbearia não pode atender" className={`${SUBLINHADO} text-cinza hover:text-tinta disabled:opacity-50`} disabled={ocupado} onClick={() => (setErro(""), setDesmarcando(true))}>Desmarcar</button>}
      </div>
      {desmarcando ? (
        <Dialog
          open onOpenChange={setDesmarcando} title={`Desmarcar ${a.cliente_nome}?`}
          description="Use quando é a barbearia que não pode atender. Não conta como desistência. O horário sai da agenda e não dá para desfazer: avise o cliente antes."
          actions={<><Button onClick={() => setDesmarcando(false)}>Manter</Button><Button destructive loading={ocupado} onClick={() => marcar("cancelado", "Horário desmarcado.")}>Desmarcar</Button></>}
        >
          <Erro>{erro}</Erro>
        </Dialog>
      ) : <Erro>{erro}</Erro>}
    </div>
  );
}

type Formulario = { diaInicial: string; aoSalvar: (marcados: number) => void };
const LARGO = { maxWidth: "none" }; // o CSS do Glisse limita campos a 360px e vence as classes do Tailwind

type Achado = { id: number; nome: string; telefone: string };

/** Nome livre para quem não tem conta, com sugestões de quem tem. */
function NomeDoCliente({ nome, aoMudar, aoEscolher }: { nome: string; aoMudar: (v: string) => void; aoEscolher: (c: Achado) => void }) {
  const [termo, setTermo] = useState("");
  const titulo = useId();
  useEffect(() => {
    const t = setTimeout(() => setTermo(nome.trim().length > 2 ? nome.trim() : ""), 300);
    return () => clearTimeout(t);
  }, [nome]);
  const achados = useApi<{ clientes: Achado[] }>(termo ? `/painel/clientes?busca=${encodeURIComponent(termo)}` : null).dados?.clientes ?? [];
  return (
    <div className="grid gap-2">
      <Campo rotulo="Nome do cliente" required maxLength={120} autoComplete="off" value={nome} onValueChange={aoMudar} style={LARGO} />
      {!!termo && achados.length > 0 && (
        <div className="grid gap-1">
          <p id={titulo} className="text-sm text-cinza">Já tem conta? Toque para ligar o horário a ela.</p>
          <ul aria-labelledby={titulo} className="flex flex-wrap gap-1.5">
            {achados.slice(0, 5).map((c) => <li key={c.id}><button type="button" className="acao" onClick={() => aoEscolher(c)}>{c.nome} <span className="font-normal text-cinza">{telefone(c.telefone)}</span></button></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function NovoHorario({ diaInicial, aoSalvar }: Formulario) {
  const { loja } = useGlobal();
  const [id] = useState(() => crypto.randomUUID()); // sem resposta do servidor, enviar de novo não pode marcar duas vezes
  const { ocupado, erro, setErro, executar } = useAcao();
  const [nome, setNome] = useState("");
  const [fone, setFone] = useState("");
  const [cliente, setCliente] = useState<Achado>();
  const [servicos, setServicos] = useState<number[]>([]);
  const [barbeiro, setBarbeiro] = useState("0");
  const [dia, setDia] = useState(diaInicial < hoje() ? hoje() : diaInicial);
  const [escolhida, setEscolhida] = useState("");
  const [observacao, setObservacao] = useState("");
  const livres = useApi<Livres>(servicos.length ? `/horarios?dia=${dia}&servicos=${servicos}&barbeiro=${barbeiro}` : null);
  const horarios = [...new Set(livres.dados?.flatMap((b) => b.horarios))].sort();
  const trabalha = (d: string) => loja.barbeiros.some((b) => (barbeiro === "0" || String(b.id) === barbeiro) && servicos.every((s) => b.servicos.includes(s)) && b.jornada.some((j) => j.dia_semana === diaDaSemana(d)));

  const marcar = async (e: FormEvent) => {
    e.preventDefault();
    const numero = fone.replace(/\D/g, "");
    if (numero && (numero.length < 10 || numero.length > 13)) return setErro("Informe o telefone com DDD.");
    if (!horarios.includes(escolhida)) return setErro("Escolha os serviços e um horário livre.");
    const marcou = await executar(async () => {
      const novo = await api<{ barbeiro: string }>("/painel/agendamentos", { id, cliente: cliente?.id, dia, hora: escolhida, barbeiro: Number(barbeiro), servicos, nome, telefone: numero, observacao });
      avisar(`Horário marcado: ${quando(`${dia} ${escolhida}`)}, com ${novo.barbeiro}.`);
      aoSalvar(0);
    });
    if (!marcou) livres.recarregar();
  };
  return (
    <form onSubmit={marcar} className="grid gap-4">
      {cliente ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-linha p-3">
          <div><p className="font-medium">{cliente.nome}</p><p className="text-sm text-cinza">Tem conta no site: o horário aparece em Minha conta e conta como visita.</p></div>
          <button type="button" className="acao shrink-0" onClick={() => (setCliente(undefined), setNome(""), setFone(""))}>Trocar</button>
        </div>
      ) : <NomeDoCliente nome={nome} aoMudar={setNome} aoEscolher={(c) => (setCliente(c), setNome(c.nome), setFone(c.telefone))} />}
      <Campo rotulo="Telefone com DDD (opcional)" type="tel" autoComplete="off" value={fone} onValueChange={setFone} style={LARGO} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Serviços</legend>
        <div className="grid max-h-52 overflow-y-auto rounded-2xl border border-linha p-2 sm:grid-cols-2">
          {loja.servicos.map((s) => (
            <label key={s.id} className="flex min-h-9 items-center gap-2 px-1 text-sm">
              <Checkbox checked={servicos.includes(s.id)} onCheckedChange={(sim) => setServicos(sim ? [...servicos, s.id] : servicos.filter((id) => id !== s.id))} />
              {s.nome}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1.5 text-sm font-medium">
        Barbeiro
        <Select
          size="lg" value={barbeiro} onValueChange={setBarbeiro}
          items={[{ value: "0", label: "Qualquer um" }, ...loja.barbeiros.map((b) => ({ value: String(b.id), label: b.nome, disabled: !servicos.every((s) => b.servicos.includes(s)) }))]}
        />
      </label>
      <EscolheDia rotulo="Dia" dia={dia} aoMudar={setDia} de={hoje()} ate={somaDias(hoje(), LIMITE_DIAS)} pode={trabalha} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Horário</legend>
        {!servicos.length ? <p className="text-sm text-cinza">Escolha os serviços para ver os horários livres.</p>
          : livres.erro ? <Erro>{livres.erro}</Erro>
          : !horarios.length ? (
            <p className="text-sm text-cinza">
              {livres.carregando ? "Buscando horários." : livres.dados?.length ? "Nenhum horário livre nesse dia."
                : `${barbeiro === "0" ? "Nenhum barbeiro faz" : "Esse barbeiro não faz"} todos os serviços escolhidos.`}
            </p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1.5">
              {horarios.map((h) => (
                <button
                  key={h} type="button" aria-pressed={h === escolhida} disabled={livres.carregando} onClick={() => setEscolhida(h)}
                  className={`${h === escolhida ? PRINCIPAL : "acao"} tabular-nums`}
                >
                  {h}
                </button>
              ))}
            </div>
          )}
      </fieldset>
      <Texto rotulo="Observação (opcional)" valor={observacao} aoMudar={setObservacao} linhas={2} max={300} />
      <Erro>{erro}</Erro>
      <Button type="submit" variant="filled" size="lg" loading={ocupado} className="justify-self-end">Marcar horário</Button>
    </form>
  );
}

function NovoBloqueio({ diaInicial, aoSalvar }: Formulario) {
  const { loja, conta } = useGlobal();
  const { ocupado, erro, executar } = useAcao();
  const [barbeiro, setBarbeiro] = useState("");
  const [dia, setDia] = useState(diaInicial < hoje() ? hoje() : diaInicial);
  const [ateDia, setAteDia] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [motivo, setMotivo] = useState("");
  const bloquear = (e: FormEvent) => {
    e.preventDefault();
    executar(async () => {
      aoSalvar((await api<{ marcados: number }>("/painel/bloqueios", { barbeiro: Number(barbeiro), dia, ate_dia: ateDia || undefined, de, ate, motivo })).marcados);
    }, "Horário bloqueado.");
  };
  return (
    <form onSubmit={bloquear} className="grid gap-4">
      {conta!.papel !== "barbeiro" && (
        <label className="grid gap-1.5 text-sm font-medium">
          Barbeiro
          <Select
            size="lg" required value={barbeiro} onValueChange={setBarbeiro}
            items={[{ value: "", label: "Escolha o barbeiro", disabled: true }, ...loja.barbeiros.map((b) => ({ value: String(b.id), label: b.nome }))]}
          />
        </label>
      )}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Campo rotulo="Dia" type="date" required min={hoje()} value={dia} onValueChange={setDia} />
        <Campo rotulo="Até o dia (opcional)" type="date" min={dia} value={ateDia} onValueChange={setAteDia} dica="Bloqueia sem intervalo, do primeiro ao último dia." />
        <Campo rotulo="De" type="time" required value={de} onValueChange={setDe} />
        <Campo rotulo="Até" type="time" required value={ate} onValueChange={setAte} />
      </div>
      <Campo rotulo="Motivo (opcional)" maxLength={100} value={motivo} onValueChange={setMotivo} style={LARGO} />
      <Erro>{erro}</Erro>
      <Button type="submit" variant="filled" size="lg" loading={ocupado} className="justify-self-end">Bloquear</Button>
    </form>
  );
}
