import { Button } from "glisse";
import { useInView } from "motion/react";
import * as m from "motion/react-m";
import { type CSSProperties, useRef } from "react";
import { Link, useNavigate } from "react-router";
import { agora, diaDaSemana, semana, somaDias } from "../../compartilhado/regras.ts";
import { type Avaliacao, hoje, type Livres, mesLongo, type Produto, quando, reais, useApi, useGlobal, type Workshop } from "../comum/api.ts";
import { useTema } from "../comum/tema.ts";
import { Estrelas, Fundo, Icone } from "../comum/ui.tsx";
import { NotaDoBarbeiro, Retrato } from "./Paginas.tsx";

const TITULO = "text-5xl sm:text-6xl";
const SUBLINHADO = "inline-flex min-h-11 items-center underline underline-offset-4";
const LOSANGO = "[clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]";
const diaPorNome = (dia: string) => quando(`${dia} 00:00`).split(",")[0];
/** Preço de tabela: os centavos só aparecem quando existem. */
const preco = (centavos: number) => reais(centavos).replace(",00", "");

/** A frase fica ao lado da diagonal, em três linhas de 9 letras: palavra ou frase maior que isso divide o corpo por este número. */
export const aperto = (frase: string) => Math.max(1, Math.sqrt(frase.length / 24), ...frase.split(/\s+/).map((p) => p.length / 9));

export function Inicio() {
  const { loja } = useGlobal();
  const ir = useNavigate();
  const produtos = useApi<Produto[]>("/produtos").dados;
  const workshops = useApi<Workshop[]>("/workshops").dados;
  const depoimentos = useApi<Avaliacao[]>("/depoimentos").dados;
  const comFoto = produtos?.slice(0, 4).some((p) => p.foto);
  const proximo = workshops?.findLast((w) => w.inicio > agora());
  const vagas = useVagas();
  const lugar = encodeURIComponent(`${loja.nome}, ${loja.endereco}`);
  const frase = loja.slogan || loja.nome;
  const longo = loja.sobre.length > 140; // na capa cabem três linhas; mais que isso, o texto vai para baixo dela
  return (
    <>
      {/* A capa ocupa a primeira tela, nem mais nem menos: as medidas dela (`.capa` em estilo.css) saem da altura da janela. */}
      <section className="capa relative -mt-19 flex flex-col overflow-hidden text-white [&_:focus-visible]:outline-white!">
        <Fachada nome={loja.nome} />
        <div className="relative mx-auto mt-auto grid w-full max-w-6xl gap-x-10 gap-y-4 px-4 pt-[max(var(--topo)+1rem,var(--topo)+var(--l)*1.294-var(--meio)+var(--t)*3.5+2rem)] pb-22 md:gap-y-5 md:pb-12 lg:grid-cols-[1fr_21rem]">
          <m.h1 {...surge(0)} className="min-h-[calc(var(--t)*1.76)] max-w-[calc(var(--t)*3.7)] text-[calc(var(--t)/var(--p))] leading-[0.88]" style={{ "--p": aperto(frase) } as CSSProperties}>{frase}</m.h1>
          <m.div {...surge(1)} className="max-w-md lg:row-span-2 lg:self-end">
            <Button variant="filled" size="lg" className="min-h-12 w-full text-base! font-semibold!" style={{ "--lg-fill": "#fff", color: "#16171a", borderRadius: 0 } as CSSProperties} onClick={() => ir("/agendar")}>Escolher horário</Button>
            {vagas.dias[0] ? <LinhaDeHorarios {...vagas.dias[0]} servico={vagas.servico} />
              // Guarda o lugar enquanto carrega: sem isso o título e o botão pulam para cima quando os horários chegam.
              : vagas.carregando && <div inert className="invisible"><LinhaDeHorarios dia={hoje()} livres={[{ id: 0, nome: "\u00a0", horarios: ["00:00"] }]} servico={vagas.servico} /></div>}
          </m.div>
          {!longo && <m.p {...surge(2)} className="max-w-md max-md:hidden lg:text-lg">{loja.sobre}</m.p>}
        </div>
      </section>
      {loja.sobre && <p className={`mx-auto max-w-6xl px-4 pt-14 text-lg ${longo ? "" : "md:hidden"}`}>{loja.sobre}</p>}

      <Servicos />

      {!!loja.barbeiros.length && <section className="mx-auto max-w-6xl px-4 pt-20">
        <h2 className={TITULO}>Quem corta</h2>
        <ul className="mt-8 grid md:grid-cols-2 lg:flex lg:flex-wrap lg:gap-y-10" style={{ "--n": Math.min(Math.max(loja.barbeiros.length, 4), 7) } as CSSProperties}>
          {loja.barbeiros.map((b, i) => (
            <m.li
              key={b.id} className="flex items-center gap-3 md:max-lg:pr-2 lg:w-[calc(100%/var(--n))] lg:flex-col"
              initial={{ opacity: 0, scale: 0.7 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true, amount: 0.2 }} transition={{ delay: i * 0.05 }}
            >
              <Link to={`/barbeiros/${b.id}`} className="group flex min-w-0 flex-1 items-center gap-4 lg:w-full lg:flex-none lg:flex-col lg:gap-3 lg:text-center">
                {/* Azul e vermelho se alternam em xadrez: em duas colunas a ordem muda. */}
                <Retrato b={b} className={`size-28 max-[23rem]:size-20 ${i % 2 ? "max-md:bg-vermelho! lg:bg-vermelho!" : ""} ${i % 4 === 1 || i % 4 === 2 ? "md:max-lg:bg-vermelho!" : ""} lg:aspect-square lg:size-auto lg:w-full ${LOSANGO}`} />
                <span className="grid gap-1 lg:justify-items-center">
                  <span className="font-titulo text-3xl leading-none group-hover:underline group-hover:underline-offset-4">{b.nome}</span>
                  <NotaDoBarbeiro b={b} />
                </span>
              </Link>
              <ProximaVaga id={b.id} nome={b.nome} {...vagas} />
            </m.li>
          ))}
        </ul>
      </section>}

      {proximo && (
        <section className={`relative mt-24 overflow-hidden text-fundo md:[--u:min(1.25rem,2.4vw-0.5rem)] [&_:focus-visible]:outline-fundo ${proximo.foto ? "[--u:0.8rem]" : "[--u:0.46rem]"}`}>
          {proximo.foto && <Fundo foto={proximo.foto} />}
          {/* 225deg parte do canto de cima à direita: as faixas saem a 45 graus em qualquer altura de bloco. */}
          <div className="absolute inset-0 bg-[linear-gradient(225deg,transparent_calc(var(--u)*17),var(--color-vermelho)_0_calc(var(--u)*21),var(--color-fundo)_0_calc(var(--u)*22),var(--color-marinho)_0_calc(var(--u)*26),var(--color-tinta)_0)]" />
          <div className={`relative mx-auto max-w-6xl px-4 pb-12 md:py-20 ${proximo.foto ? "pt-80" : "pt-40"}`}>
            <h2 className={`text-5xl md:max-w-md md:text-7xl ${proximo.foto ? "max-w-[calc(100vw-10rem)]" : "max-w-[calc(100vw-8rem)]"}`}>{proximo.titulo}</h2>
            <p className="mt-4 max-w-sm text-lg text-balance">{proximo.resumo}</p>
            <p className="mt-2 max-w-md text-balance first-letter:uppercase">{quando(proximo.inicio)}. {Math.max(proximo.vagas - proximo.ocupadas, 0)} de {proximo.vagas} vagas abertas.</p>
            <Link to={`/workshops/${proximo.slug}`} className="mt-6 inline-flex min-h-12 items-center border-2 border-fundo px-6 font-semibold hover:bg-fundo hover:text-tinta">Ver o workshop</Link>
          </div>
        </section>
      )}

      {!!produtos?.length && (
        <section className="mx-auto max-w-6xl px-4 py-20 md:py-24">
          <div className="flex items-end justify-between gap-4">
            <h2 className={TITULO}>Para levar</h2>
            <Link to="/produtos" className={SUBLINHADO}>Todos os produtos</Link>
          </div>
          <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
            {produtos.slice(0, 4).map((p) => (
              <li key={p.id} className={`flex flex-col ${comFoto ? "" : "border-t-4 border-tinta pt-4"}`}>
                {p.foto ? <img src={p.foto} alt="" loading="lazy" className="mb-4 aspect-square w-full object-cover" />
                  : comFoto && <span aria-hidden className="mb-4 grid aspect-square place-items-center bg-tinta/5 text-cinza"><Icone nome="pote" className="size-14" /></span>}
                <h3 className="font-sans! text-base! leading-snug! font-medium tracking-normal!">{p.nome}</h3>
                <p className="mt-1 text-sm text-cinza">{p.marca}</p>
                <p className="mt-auto pt-4 font-titulo text-4xl leading-none">{p.preco ? preco(p.preco) : "Consulte"}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!!depoimentos?.length && (
        <section className={`invertido bg-fundo text-tinta ${produtos?.length ? "" : "mt-24"}`}>
          <div className="mx-auto grid max-w-6xl gap-x-14 gap-y-8 px-4 py-20 md:py-24 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h2 className={TITULO}>Quem já sentou na cadeira</h2>
            <div className="mt-8"><Fala d={depoimentos[0]} grande /></div>
          </div>
          <ul className="grid content-start gap-6 lg:row-span-2">
            {depoimentos.slice(1, 4).map((d) => <li key={d.id} className="border-t border-linha pt-6"><Fala d={d} /></li>)}
          </ul>
          {loja.google_url && <a href={loja.google_url} className={`self-end justify-self-start ${SUBLINHADO}`}>Ver as avaliações no Google</a>}
          </div>
        </section>
      )}

      {(loja.endereco || loja.instagram || !!loja.funcionamento.length) && <section className={`-mb-28 bg-marinho pb-24 md:-mb-20 md:pb-0 text-white [&_:focus-visible]:outline-white ${depoimentos?.length ? "" : produtos?.length ? "mt-4" : "mt-24"}`}>
        <div className="mx-auto grid max-w-6xl gap-x-14 gap-y-10 px-4 pt-14 md:grid-cols-2 md:py-20">
          {(loja.endereco || loja.instagram) && <div>
            <h2 className={TITULO}>Onde estamos</h2>
            <p className="mt-4 text-xl">{loja.endereco.replace(/, (?=\D)/g, ",\n").split("\n").map((linha) => <span key={linha} className="block">{linha} </span>)}</p>
            {loja.endereco && <a href={`https://www.google.com/maps/dir/?api=1&destination=${lugar}`} target="_blank" rel="noreferrer" className="mt-6 inline-flex min-h-12 items-center bg-white px-6 font-semibold text-marinho hover:bg-white/85">Como chegar</a>}
            {loja.instagram && <a href={loja.instagram} target="_blank" rel="noreferrer" className={`mt-6 ml-6 ${SUBLINHADO}`}>Instagram</a>}
          </div>}
          {/* shortcut: mapa pelo endereço, sem chave nem custo, num formato que o Google não documenta. Se parar, usar o código de "Compartilhar, Incorporar um mapa". */}
          {loja.endereco && <Mapa src={`https://www.google.com/maps?q=${lugar}&hl=pt-BR&z=16&output=embed`} title={`Mapa: ${loja.nome}, ${loja.endereco}`} />}
          {!!loja.funcionamento.length && (
            <div className="border-t border-white/40 pt-9">
              <h2 className="text-4xl">Horários</h2>
              <dl className="mt-4 tabular-nums">
                {semana(loja.funcionamento).map((g) => {
                  const ehHoje = g.dias.includes(diaDaSemana(hoje()));
                  return (
                    <div key={g.nome} className={`flex items-center justify-between gap-3 px-3 py-3 ${ehHoje ? "bg-white text-marinho" : ""}`}>
                      <dt>{g.nome}{ehHoje && <strong className="ml-2 font-semibold">Hoje</strong>}</dt>
                      <dd className="font-titulo text-3xl leading-none whitespace-nowrap">{g.horas}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          )}
        </div>
      </section>}
    </>
  );
}

/** O mapa do Google é pesado: só carrega quando a pessoa chega perto dele, e não durante a abertura da página. */
function Mapa(p: { src: string; title: string }) {
  const caixa = useRef<HTMLDivElement>(null);
  const perto = useInView(caixa, { once: true, margin: "400px" });
  return (
    <div ref={caixa} className="h-96 overflow-hidden rounded-2xl bg-white/10 md:col-start-2 md:row-span-2 md:row-start-1 md:h-full">
      {perto && <iframe {...p} allowFullScreen className="size-full" />}
    </div>
  );
}

/** Faixa a 45 graus nas medidas da logo: `c` é x - y (a posição da faixa) e `s` é x + y (onde ela começa e acaba). */
const faixa = (c1: number, c2: number, s1: number, s2: number) =>
  [[s1, c1], [s2, c1], [s2, c2], [s1, c2]].map(([s, c]) => `${(s + c) / 2},${(s - c) / 2}`).join(" ");

/** Começa e termina devagar. */
const SUAVE = [0.6, 0, 0.1, 1] as const;
const ENTRA = { duration: 1.4, ease: SUAVE };
export const surge = (i: number) => ({ initial: { opacity: 0, y: 24 }, animate: { opacity: 1, y: 0 }, transition: { duration: 1, ease: SUAVE, delay: 0.7 + i * 0.12 } });

/** A logo e, no mesmo sistema de medidas dela, as faixas que continuam as do losango e os dois planos que a apoiam. Ao abrir, os planos
 * chegam pela própria diagonal, a navalha pousa fechada e se abre, e o nome aparece. As peças são os ids de public/marca/logo-*.svg. */
export function Fachada({ nome }: { nome: string }) {
  const logo = useTema() === "light" ? "/marca/logo-claro.svg" : "/marca/logo-escuro.svg";
  return (
    <div className="fachada absolute top-(--topo) left-1/2 w-(--l) -translate-x-1/2">
      <svg viewBox="53 30.7 340.8 388.2" role="img" aria-label={nome} className="block w-full overflow-visible">
        {[[-900, 255], [594.5, 695]].map(([de, ate]) => (
          <m.g key={de} initial={{ x: -700, y: -700 }} animate={{ x: 0, y: 0 }} transition={ENTRA}>
            <polygon points={faixa(135.7, 147, de, ate)} fill="#3a4f8a" className="fill-[light-dark(#3a4f8a,#5b82d6)]" />
            <polygon points={faixa(154.2, 166.3, de, ate)} className="fill-vermelho" />
          </m.g>
        ))}
        <m.polygon initial={{ x: -350, y: 350 }} animate={{ x: 0, y: 0 }} transition={ENTRA} points={faixa(-6000, -248.2, -6000, 6000)} className="fill-marinho" />
        <m.polygon initial={{ x: 350, y: 350 }} animate={{ x: 0, y: 0 }} transition={ENTRA} points={faixa(-238, 6000, 695, 6000)} className="fill-vermelho" />
        <m.g initial={{ opacity: 0, y: 36, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...ENTRA, delay: 0.2 }}><use href={`${logo}#emblema`} /></m.g>
        <m.g initial={{ opacity: 0, x: 60, y: -45 }} animate={{ opacity: 1, x: 0, y: 0 }} transition={{ duration: 1, ease: SUAVE, delay: 0.6 }}>
          {/* Gira no pino do cabo: a origem é a posição dele dentro da caixa da lâmina. */}
          <m.g style={{ originX: 0.196, originY: 0.894 }} initial={{ rotate: -28 }} animate={{ rotate: 0 }} transition={{ type: "spring", visualDuration: 0.6, bounce: 0.2, delay: 1.35 }}><use href={`${logo}#lamina`} /></m.g>
          <use href={`${logo}#cabo`} />
        </m.g>
        <m.g initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: SUAVE, delay: 1.4 }}><use href={`${logo}#nome`} /></m.g>
      </svg>
    </div>
  );
}

const Fala = ({ d, grande }: { d: Avaliacao; grande?: boolean }) => (
  <>
    <Estrelas nota={d.nota} className={grande ? "text-2xl" : ""} />
    <blockquote className={`mt-2 text-pretty wrap-anywhere ${grande ? "text-2xl leading-snug font-medium sm:text-4xl" : "text-lg"}`}>{d.texto}</blockquote>
    <p className="mt-3 text-sm text-cinza">{d.nome}, sobre <Link to={`/barbeiros/${d.barbeiro_id}`} className="py-3.5 text-tinta underline underline-offset-4">{d.barbeiro}</Link>, {mesLongo(d.dia)} de {d.dia.slice(0, 4)}</p>
  </>
);

function Servicos() {
  const { loja } = useGlobal();
  const categorias = [...new Set(loja.servicos.map((s) => s.categoria))];
  if (!categorias.length) return null;
  return (
    <section className="mx-auto max-w-6xl px-4 pt-20">
      <h2 className={TITULO}>Serviços</h2>
      <div className="mt-8 -mb-10 gap-x-14 md:-mb-5 md:columns-2">
        {categorias.map((c) => (
          <div key={c} className="mb-10 break-inside-avoid">
            <h3 className="w-fit bg-marinho py-1.5 pr-14 pl-3 text-white [clip-path:polygon(0_0,100%_0,calc(100%-2.25rem)_100%,0_100%)]">{c}</h3>
            <ul>
              {loja.servicos.filter((s) => s.categoria === c).map((s) => (
                <li key={s.id}>
                  <Link to={`/agendar?s=${s.id}`} className="flex items-baseline gap-3 border-b border-linha py-3 hover:border-tinta">
                    <span className="font-titulo text-2xl leading-none">{s.nome}{"\u2002"}<span className="font-sans text-sm whitespace-nowrap text-cinza">{s.duracao} min</span></span>
                    <span className="ml-auto font-titulo text-2xl leading-none whitespace-nowrap">{s.a_partir ? <span className="font-sans text-sm text-cinza">desde </span> : null}{preco(s.preco)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Horários do primeiro serviço da lista nos dois próximos dias com vaga, relidos a cada minuto. */
function useVagas() {
  const { loja } = useGlobal();
  const servico = loja.servicos.at(0);
  const abertos = [0, 1, 2, 3, 4, 5, 6].map((n) => somaDias(hoje(), n)).filter((d) => loja.funcionamento.some((f) => f.dia_semana === diaDaSemana(d) && `${d} ${f.fecha}` > agora()));
  const rota = (d?: string) => (d && servico ? `/horarios?dia=${d}&servicos=${servico.id}` : null);
  const cheio = (livres?: Livres) => !!livres && !livres.some((b) => b.horarios.length);
  const a = useApi<Livres>(rota(abertos[0]), 60_000);
  const b = useApi<Livres>(rota(abertos[1]), 60_000);
  // O terceiro dia só é buscado quando um dos dois primeiros está cheio.
  const c = useApi<Livres>(cheio(a.dados) || cheio(b.dados) ? rota(abertos[2]) : null, 60_000);
  // Um dia só aparece quando os anteriores já responderam: senão "amanhã" surge e vira "hoje" logo depois.
  const falta = [a, b, c].findIndex((x) => x.carregando);
  const dias = [a, b, c].slice(0, falta < 0 ? 3 : falta).flatMap(({ dados }, i) => (dados && !cheio(dados) ? [{ dia: abertos[i], livres: dados }] : [])).slice(0, 2);
  return { servico, dias, carregando: falta >= 0 };
}
type Vagas = ReturnType<typeof useVagas>;

/** Três horas espalhadas pelo dia, cada uma com quem tem a agenda mais livre, sem repetir nome enquanto der. */
// O fundo repete a cor do plano: sem ele, a linha da diagonal passaria por cima do texto em algumas telas.
function LinhaDeHorarios({ dia, livres, servico }: Vagas["dias"][number] & { servico: Vagas["servico"] }) {
  const horas = [...new Set(livres.flatMap((b) => b.horarios))].sort();
  const escolhidas = horas.length > 3 ? [0, 1, 2].map((i) => horas[Math.floor((i * horas.length) / 3)]) : horas;
  const maisLivres = [...livres].sort((x, y) => y.horarios.length - x.horarios.length);
  const usados = new Set<number>();
  return (
    <div className="vagas bg-marinho pt-3 md:pt-6 lg:bg-vermelho">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-3xl leading-none tracking-wide">{servico!.nome} {diaPorNome(dia)}</h2>
        <Link to={`/agendar?s=${servico!.id}&d=${dia}`} className={`text-sm ${SUBLINHADO}`}>{horas.length === 1 ? "1 horário" : `${horas.length} horários`}</Link>
      </div>
      <ul className="mt-1 flex gap-2">
        {escolhidas.map((h) => {
          const podem = maisLivres.filter((b) => b.horarios.includes(h));
          const b = podem.find((x) => !usados.has(x.id)) ?? podem[0];
          usados.add(b.id);
          return (
            <li key={h} className="min-w-0 flex-1">
              <Link to={`/agendar?s=${servico!.id}&b=${b.id}&d=${dia}&h=${h}`} className="grid bg-black/20 px-2 py-2 text-center md:py-3 hover:bg-black/35">
                <span className="font-titulo text-4xl leading-none">{h}</span>
                <span className="truncate text-sm">{b.nome}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ProximaVaga({ id, nome, servico, dias }: Vagas & { id: number; nome: string }) {
  const vaga = dias.map((d) => ({ dia: d.dia, h: d.livres.find((x) => x.id === id)?.horarios[0] })).find((x) => x.h);
  if (!vaga) return null;
  return (
    <Link
      to={`/agendar?s=${servico!.id}&b=${id}&d=${vaga.dia}&h=${vaga.h}`} aria-label={`Agendar com ${nome}, ${diaPorNome(vaga.dia)}, ${vaga.h}`}
      className="grid min-h-14 w-24 max-[23rem]:w-20 shrink-0 content-center border border-tinta/40 text-center hover:bg-tinta hover:text-fundo"
    >
      <span className="text-sm first-letter:uppercase">{diaPorNome(vaga.dia).replace("-feira", "")}</span>
      <span className="font-titulo text-2xl leading-none">{vaga.h}</span>
    </Link>
  );
}
