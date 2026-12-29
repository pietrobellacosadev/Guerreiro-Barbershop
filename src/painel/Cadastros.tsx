import { Button, Checkbox, Dialog, type InputProps, Modal, SearchField, Select, Switch } from "glisse";
import * as m from "motion/react-m";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, centavos, cnpj, dataCurta, diaSemana, emReais, type Loja, porNome, reais, semAcento, telefone, useApi, useGlobal } from "../comum/api.ts";
import { Retrato } from "../site/Paginas.tsx";
import { avisar, Campo, Carregando, Erro, Icone, Texto, useAcao, Vazio } from "../comum/ui.tsx";

type Registro = { id: number; ativo: number; [campo: string]: string | number | null };
type Valores = Record<string, string | boolean>;
type Definicao = Pick<InputProps, "required" | "maxLength" | "min" | "max" | "step" | "pattern" | "title" | "placeholder"> & {
  nome: string; rotulo: string; dica?: string; opcoes?: { value: string; label: string }[];
  tipo: "text" | "email" | "tel" | "url" | "number" | "datetime-local" | "longo" | "dinheiro" | "sim" | "opcoes" | "barbeiro" | "foto"; // em inglês, os do próprio <input>
  se?: (v: Valores) => boolean;
  depoisDe?: string;
};
type Cadastro = {
  titulo: string; nota?: string; novo?: string; campos: Definicao[]; apaga?: true;
  alterna?: [ligar: string, desligar: string]; // no lugar de "Editar"
  estados?: [ligado: string, desligado: string];
  colunas: { nome: string; num?: true; ver: (r: Registro, loja: Loja) => ReactNode }[];
  recentes?: true; // o mais novo primeiro; os outros vão em ordem alfabética
  ajustar?: (antes: Valores, depois: Valores, novo: boolean) => Valores;
};

const endereco = (titulo: unknown) => semAcento(String(titulo)).replace(/[^a-z0-9]+/g, "-").slice(0, 80).replace(/^-|-$/g, "");
const PAPEIS: Record<string, string> = { barbeiro: "Barbeiro", recepcao: "Recepção", dono: "Dono" };
const VIDEO = {
  tipo: "url", maxLength: 500, placeholder: "https://", title: "Use um link do YouTube ou do Instagram.",
  pattern: "https?://(www\\.|m\\.)?(youtube\\.com|youtu\\.be|instagram\\.com)/.+",
  dica: "Cole o link do YouTube ou do Instagram. O vídeo fica hospedado lá.",
} as const;
/** "seg a sáb", ou os dias um a um quando há folga no meio. */
const diasDeTrabalho = (jornada: { dia_semana: number }[]) => {
  const dias = [1, 2, 3, 4, 5, 6, 0].filter((d) => jornada.some((j) => j.dia_semana === d)).map((d) => (d || 7) - 1);
  const nomes = dias.map((d) => diaSemana(`2024-01-0${d + 1}`)); // 1º de janeiro de 2024 foi segunda
  return dias.length > 2 && dias.at(-1)! - dias[0] === dias.length - 1 ? `${nomes[0]} a ${nomes.at(-1)}` : nomes.join(", ");
};
const FALTA = <span className="text-ruim">Falta definir</span>;
const COMISSAO = { tipo: "number", required: true, min: 0, max: 100, step: "any" } as const;

// Espelha CADASTROS em worker/painel.ts.
const CADASTROS: Record<string, Cadastro> = {
  barbeiros: {
    titulo: "Barbeiros", novo: "Novo barbeiro", nota: "Um barbeiro novo só recebe agendamentos depois de ganhar horários e serviços. Ao desativar alguém, desative também em Acessos da equipe.",
    colunas: [
      { nome: "Atende", ver: (r, loja) => r.ativo ? diasDeTrabalho(loja.barbeiros.find((b) => b.id === r.id)?.jornada ?? []) || FALTA : "" },
      { nome: "Serviços", ver: (r, loja) => r.ativo ? loja.barbeiros.find((b) => b.id === r.id)?.servicos.filter((s) => loja.servicos.some((x) => x.id === s)).length || FALTA : "" },
      { nome: "Comissão em serviços", num: true, ver: (r) => `${String(r.comissao_servico).replace(".", ",")}%` },
      { nome: "Comissão em produtos", num: true, ver: (r) => `${String(r.comissao_produto).replace(".", ",")}%` },
    ],
    campos: [
      { nome: "nome", rotulo: "Nome", tipo: "text", required: true, maxLength: 60 },
      { nome: "foto", rotulo: "Foto", tipo: "foto", dica: "Sem foto, o site mostra um desenho no lugar." },
      { nome: "comissao_servico", rotulo: "Comissão em serviços (%)", ...COMISSAO },
      { nome: "comissao_produto", rotulo: "Comissão em produtos (%)", ...COMISSAO },
      { nome: "ativo", rotulo: "Ativo no site e na agenda", tipo: "sim" },
    ],
  },
  servicos: {
    titulo: "Serviços", novo: "Novo serviço", nota: "Depois de criar um serviço, marque quem faz em Barbeiros, “Horários e serviços”.",
    colunas: [
      { nome: "Categoria", ver: (r) => r.categoria },
      { nome: "Duração", num: true, ver: (r) => `${r.duracao} min` },
      { nome: "Preço", num: true, ver: (r) => `${r.a_partir ? "desde " : ""}${reais(Number(r.preco))}` },
    ],
    campos: [
      { nome: "nome", rotulo: "Nome", tipo: "text", required: true, maxLength: 80 },
      { nome: "descricao", rotulo: "Descrição", tipo: "longo", maxLength: 400 },
      { nome: "categoria", rotulo: "Categoria", tipo: "text", maxLength: 40, dica: "Agrupa os serviços no site." },
      { nome: "preco", rotulo: "Preço (R$)", tipo: "dinheiro" },
      { nome: "duracao", rotulo: "Duração (minutos)", tipo: "number", required: true, min: 5, max: 480 },
      { nome: "a_partir", rotulo: "Mostrar “desde” antes do preço", tipo: "sim" },
      { nome: "ativo", rotulo: "Ativo no site e na agenda", tipo: "sim" },
    ],
  },
  produtos: {
    titulo: "Produtos", novo: "Novo produto",
    colunas: [
      { nome: "Marca", ver: (r) => r.marca },
      { nome: "Categoria", ver: (r) => r.categoria },
      { nome: "Destaque", ver: (r) => (r.destaque ? "Sim" : "") },
      { nome: "Preço", num: true, ver: (r) => reais(Number(r.preco)) },
    ],
    campos: [
      { nome: "nome", rotulo: "Nome", tipo: "text", required: true, maxLength: 120 },
      { nome: "marca", rotulo: "Marca", tipo: "text", maxLength: 60 },
      { nome: "categoria", rotulo: "Categoria", tipo: "text", maxLength: 40 },
      { nome: "descricao", rotulo: "Descrição", tipo: "longo", maxLength: 600 },
      { nome: "preco", rotulo: "Preço (R$)", tipo: "dinheiro" },
      { nome: "foto", rotulo: "Foto", tipo: "foto" },
      { nome: "destaque", rotulo: "Destaque no site", tipo: "sim" },
      { nome: "ativo", rotulo: "Ativo no site", tipo: "sim" },
    ],
  },
  workshops: {
    titulo: "Workshops", novo: "Novo workshop", recentes: true,
    colunas: [
      { nome: "Início", ver: (r) => `${dataCurta(String(r.inicio))}/${String(r.inicio).slice(0, 4)}, ${String(r.inicio).slice(11)}` },
      { nome: "Vagas", num: true, ver: (r) => r.vagas },
      { nome: "Confirmados", ver: (r) => r.inscritos },
      { nome: "Preço", num: true, ver: (r) => reais(Number(r.preco)) },
      { nome: "Página", ver: (r) => <PaginaDoWorkshop slug={String(r.slug)} /> },
    ],
    campos: [
      { nome: "titulo", rotulo: "Título", tipo: "text", required: true, maxLength: 120 },
      {
        nome: "slug", rotulo: "Endereço da página", tipo: "text", required: true, maxLength: 80,
        dica: "Vira o link /workshops/endereço. Mudar depois quebra os links já divulgados.",
      },
      { nome: "resumo", rotulo: "Resumo", tipo: "text", maxLength: 200, dica: "Aparece na prévia do link no WhatsApp e no Instagram." },
      { nome: "descricao", rotulo: "Descrição", tipo: "longo", maxLength: 3000 },
      { nome: "instrutor", rotulo: "Instrutor", tipo: "text", maxLength: 80 },
      { nome: "local", rotulo: "Local", tipo: "text", maxLength: 200 },
      { nome: "inicio", rotulo: "Início", tipo: "datetime-local", required: true },
      { nome: "fim", rotulo: "Fim", tipo: "datetime-local", required: true, depoisDe: "inicio" },
      { nome: "vagas", rotulo: "Vagas", tipo: "number", required: true, min: 1, max: 1000 },
      { nome: "preco", rotulo: "Preço (R$)", tipo: "dinheiro", dica: "Use 0 se for gratuito." },
      { nome: "foto", rotulo: "Foto", tipo: "foto" },
      { nome: "video", rotulo: "Link do vídeo", ...VIDEO },
      { nome: "ativo", rotulo: "Publicado no site", tipo: "sim" },
    ],
    ajustar: (antes, depois, novo) =>
      novo && antes.titulo !== depois.titulo && antes.slug === endereco(antes.titulo) ? { ...depois, slug: endereco(depois.titulo) } : depois,
  },
  conteudos: {
    titulo: "Cortes", novo: "Novo corte", nota: "Fotos e vídeos da página Cortes do site. Se der para reconhecer o cliente, publique só com a autorização dele.", apaga: true, recentes: true,
    colunas: [
      { nome: "Publicado por", ver: (r) => r.barbeiro ?? "Barbearia" },
      { nome: "Tipo", ver: (r) => (r.tipo === "foto" ? "Foto" : "Vídeo") },
      {
        nome: "Prévia",
        ver: (r) => (r.tipo === "foto"
          ? <img src={String(r.url)} alt="" loading="lazy" className="inline size-12 rounded-lg object-cover" />
          : <a href={String(r.url)} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center underline underline-offset-4">Abrir vídeo</a>),
      },
    ],
    campos: [
      { nome: "tipo", rotulo: "Tipo", tipo: "opcoes", opcoes: [{ value: "foto", label: "Foto" }, { value: "video", label: "Vídeo" }] },
      { nome: "titulo", rotulo: "Título", tipo: "text", required: true, maxLength: 120 },
      { nome: "url", rotulo: "Foto", tipo: "foto", required: true, se: (v) => v.tipo === "foto" },
      { nome: "url", rotulo: "Link do vídeo", required: true, ...VIDEO, se: (v) => v.tipo === "video" },
      { nome: "ativo", rotulo: "Publicado no site", tipo: "sim" },
    ],
    ajustar: (antes, depois) => (antes.tipo === depois.tipo ? depois : { ...depois, url: "" }),
  },
  recompensas: {
    titulo: "Recompensas", novo: "Nova recompensa", nota: "O que o cliente troca por pontos no balcão.",
    colunas: [{ nome: "Pontos", num: true, ver: (r) => r.pontos }],
    campos: [
      { nome: "nome", rotulo: "Nome", tipo: "text", required: true, maxLength: 80 },
      { nome: "pontos", rotulo: "Pontos", tipo: "number", required: true, min: 1, max: 100_000 },
      { nome: "ativo", rotulo: "Disponível para troca", tipo: "sim" },
    ],
  },
  equipe: {
    titulo: "Acessos da equipe", novo: "Novo acesso", nota: "A pessoa toca em Entrar, depois em “Esqueci ou não tenho senha”, e cria a senha dela com um código enviado a esse e-mail. Só a recepção vê e aceita os pedidos: mantenha pelo menos um acesso de recepção.", alterna: ["Reativar", "Desativar"],
    colunas: [
      { nome: "E-mail", ver: (r) => r.email },
      { nome: "Acesso", ver: (r) => [PAPEIS[String(r.papel)], r.barbeiro].filter(Boolean).join(": ") },
    ],
    campos: [
      { nome: "nome", rotulo: "Nome", tipo: "text", required: true, maxLength: 60 },
      { nome: "email", rotulo: "E-mail", tipo: "email", required: true, maxLength: 200 },
      {
        nome: "papel", rotulo: "Acesso", tipo: "opcoes", opcoes: Object.entries(PAPEIS).map(([value, label]) => ({ value, label })),
        dica: "Barbeiro vê a própria agenda e publica os próprios cortes. Recepção aceita os pedidos e cuida de agenda, clientes, produtos e barbeiros. Dono cuida de tudo, menos dos pedidos.",
      },
      { nome: "barbeiro_id", rotulo: "Qual barbeiro", tipo: "barbeiro", se: (v) => v.papel === "barbeiro" },
    ],
  },
};
/** O que a recepção vê, igual a `cadastro` em worker/painel.ts. */
const DA_RECEPCAO = ["barbeiros", "produtos"];
const NOTA_DA_RECEPCAO = "Um barbeiro novo só recebe agendamentos depois de ganhar horários e serviços. O acesso dele ao painel é o dono que cria e desativa: avise o dono.";
const SECOES: Record<string, string> = { ...Object.fromEntries(Object.entries(CADASTROS).map(([k, c]) => [k, c.titulo])), barbearia: "Barbearia" };

const BARBEARIA: Definicao[] = [
  { nome: "nome", rotulo: "Nome", tipo: "text", required: true, maxLength: 80 },
  { nome: "slogan", rotulo: "Frase", tipo: "text", maxLength: 80, dica: "O texto grande no topo do site." },
  { nome: "sobre", rotulo: "Sobre", tipo: "longo", maxLength: 600 },
  { nome: "endereco", rotulo: "Endereço", tipo: "text", maxLength: 200 },
  { nome: "whatsapp", rotulo: "WhatsApp", tipo: "tel", maxLength: 30, dica: "Com DDD." },
  { nome: "instagram", rotulo: "Link do Instagram", tipo: "url", maxLength: 500, placeholder: "https://" },
  { nome: "google_url", rotulo: "Link do Google", tipo: "url", maxLength: 500, placeholder: "https://" },
  { nome: "razao_social", rotulo: "Razão social", tipo: "text", maxLength: 150, dica: "Este e os dois próximos aparecem na página Privacidade. A lei pede que o cliente saiba quem responde pelos dados dele." },
  { nome: "cnpj", rotulo: "CNPJ", tipo: "text", maxLength: 20 },
  { nome: "email", rotulo: "E-mail para falar sobre dados", tipo: "email", maxLength: 200 },
];

export function Cadastros() {
  const pedida = useSearchParams()[0].get("secao") ?? "";
  const { loja, conta } = useGlobal();
  const secoes = Object.entries(SECOES).filter(([k]) => (conta!.papel === "dono" ? k !== "recompensas" || loja.pontos_visita > 0 : DA_RECEPCAO.includes(k)));
  const secao = secoes.some(([k]) => k === pedida) ? pedida : "barbeiros";
  return (
    <div className="grid grid-cols-1 gap-5">
      <h1 className="font-titulo text-4xl">Cadastros</h1>
      <nav aria-label="Seções dos cadastros" className="-m-1 flex gap-2 overflow-x-auto p-1 pb-2 sm:flex-wrap">
        {secoes.map(([k, titulo]) => (
          <Link
            key={k} to={`?secao=${k}`} aria-current={k === secao ? "page" : undefined}
            className="acao relative flex items-center whitespace-nowrap aria-[current=page]:text-fundo"
          >
            {k === secao && <m.span layoutId="secao" className="absolute -inset-px rounded-full bg-tinta" />}
            <span className="relative">{titulo}</span>
          </Link>
        ))}
      </nav>
      {secao === "barbearia" ? <Barbearia /> : <Lista key={secao} nome={secao} />}
    </div>
  );
}

/** A tela do barbeiro: só os cortes que ele publicou. */
export const Cortes = () => <Lista nome="conteudos" />;

function Lista({ nome }: { nome: string }) {
  const { titulo, novo, apaga, alterna, ajustar, recentes, estados = ["Ativo", "Inativo"], ...cadastro } = CADASTROS[nome];
  const rota = nome === "equipe" ? "/painel/equipe" : `/painel/cadastros/${nome}`;
  const { loja, conta, recarregarLoja } = useGlobal();
  const ehDono = conta!.papel === "dono";
  // A comissão é só do dono, e só com ela ligada. "Publicado por" não diz nada ao barbeiro, que só vê os cortes dele.
  const escondido = !ehDono ? /^(comiss|publicado por)/i : loja.comissao ? /^$/ : /^comiss/i;
  const campos = cadastro.campos.filter((c) => !escondido.test(c.nome));
  const colunas = cadastro.colunas.filter((c) => !escondido.test(c.nome));
  const nota = ehDono || nome !== "barbeiros" ? cadastro.nota : NOTA_DA_RECEPCAO;
  const { dados, erro, recarregar } = useApi<Registro[]>(rota);
  useEffect(() => { if (nome === "barbeiros") recarregarLoja(); }, []); // dias e serviços vêm de lá, e outra pessoa pode ter mudado
  const acao = useAcao();
  const apagar = useAcao();
  const [busca, setBusca] = useState("");
  // A `vez` recria a janela a cada abertura, sem o que ficou digitado na anterior.
  const [edicao, setEdicao] = useState<{ vez: number; registro?: Registro }>({ vez: 0 });
  const [jornada, setJornada] = useState<{ vez: number; barbeiro: Registro; atual: JornadaAtual }>();
  const [alvo, setAlvo] = useState<Registro>();
  const [confirmando, setConfirmando] = useState(false);

  if (!dados) return erro ? <Erro>{erro}</Erro> : <Carregando />;
  const chamar = (r: Registro) => String(r.nome ?? r.titulo);
  const achados = dados.filter((r) => semAcento([r.nome, r.titulo, r.marca, r.categoria, r.texto, r.email].join(" ")).includes(semAcento(busca.trim())));
  const linhas = recentes ? achados : porNome(achados as (Registro & { nome: string })[]);
  const atualizar = () => Promise.all([recarregar(), recarregarLoja()]);
  const editar = (registro?: Registro) => setEdicao((a) => ({ vez: a.vez + 1, registro }));
  const abrirJornada = (barbeiro: Registro) => acao.executar(async () => {
    const atual = await api<JornadaAtual>(`/painel/barbeiros/${barbeiro.id}/jornada`);
    setJornada((a) => ({ vez: (a?.vez ?? 0) + 1, barbeiro, atual }));
  });

  return (
    <section className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {conta!.papel === "barbeiro" ? <h1 className="font-titulo text-4xl">Meus cortes</h1> : <h2 className="text-2xl sm:text-3xl">{titulo}</h2>}
        {novo && <Button variant="filled" size="lg" icon={<Icone nome="mais" />} onClick={() => editar()}>Adicionar</Button>}
      </div>
      {nota && <p className="text-sm text-cinza">{nota}</p>}
      <Erro>{erro ?? acao.erro}</Erro>
      {(dados.length > 15 || busca) && (
        <SearchField size="lg" clearable={false} aria-label={`Buscar em ${titulo}`} placeholder="Buscar" value={busca} onValueChange={setBusca} />
      )}
      {!linhas.length ? <Vazio>{busca ? `Nada encontrado para “${busca}”.` : "Nada por aqui ainda."}</Vazio> : (
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead className="max-lg:sr-only">
              <tr>
                <th scope="col">{campos.some((c) => c.nome === "titulo") ? "Título" : "Nome"}</th>
                {colunas.map((c) => <th key={c.nome} scope="col" className={`max-lg:hidden ${c.num ? "num" : ""}`}>{c.nome}</th>)}
                <th scope="col">Situação</th>
                <th scope="col"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((r) => (
                <tr key={r.id} className="max-lg:grid max-lg:grid-cols-[1fr_auto] max-lg:border-b max-lg:border-linha max-lg:py-2 max-lg:*:border-0!">
                  <th scope="row" className="border-linha/60 py-2.5 whitespace-normal text-tinta">
                    <span className="flex items-center gap-3">
                      {nome === "barbeiros" && <Retrato b={{ id: r.id, foto: String(r.foto) }} className="size-11 shrink-0 rounded-full" />}
                      <span>
                        {chamar(r)}
                        {/* No celular as colunas viram linhas embaixo do nome, e os botões descem para a linha de baixo. */}
                        <span className="mt-0.5 grid gap-0.5 font-normal text-cinza lg:hidden">
                          {colunas.map((c) => {
                            const v = c.ver(r, loja);
                            return v && <span key={c.nome} className="wrap-anywhere">{c.nome}: {v}</span>;
                          })}
                        </span>
                      </span>
                    </span>
                  </th>
                  {colunas.map((c) => <td key={c.nome} className={`max-lg:hidden ${c.num ? "num" : ""}`}>{c.ver(r, loja)}</td>)}
                  <td>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className={`size-2.5 rounded-full ${r.ativo ? "bg-[#0aac23]" : "bg-tinta/40"}`} aria-hidden />
                      {estados[r.ativo ? 0 : 1]}
                    </span>
                  </td>
                  <td className="py-1.5 max-lg:col-span-2">
                    <div className="flex flex-wrap gap-2 lg:justify-end">
                      {nome === "barbeiros" && (
                        <button type="button" className="acao" aria-label={`Horários e serviços de ${chamar(r)}`} onClick={() => abrirJornada(r)}>
                          Horários e serviços
                        </button>
                      )}
                      {nome === "equipe" && r.id === conta?.id ? <span className="text-cinza">Seu acesso</span> : alterna ? (
                        <button
                          type="button" className="acao" aria-label={`${alterna[r.ativo ? 1 : 0]} ${chamar(r)}`}
                          onClick={() => acao.executar(async () => (await api(`${rota}/${r.id}`, { ativo: !r.ativo }, "PUT"), await atualizar()))}
                        >
                          {alterna[r.ativo ? 1 : 0]}
                        </button>
                      ) : <button type="button" className="acao" aria-label={`Editar ${chamar(r)}`} onClick={() => editar(r)}>Editar</button>}
                      {apaga && (
                        <button type="button" className="acao" aria-label={`Apagar ${chamar(r)}`} onClick={() => (setAlvo(r), apagar.setErro(""), setConfirmando(true))}>
                          Apagar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edicao.vez > 0 && (
        <Formulario
          key={`edicao-${edicao.vez}`} titulo={edicao.registro ? `Editar ${chamar(edicao.registro)}` : novo!} campos={campos} registro={edicao.registro} ajustar={ajustar}
          salvar={async (d) => {
            const r = edicao.registro;
            const antes = r && paraApi(campos, paraTela(campos, r));
            // Editando, vai só o que mudou nesta janela: o resto pode ter sido corrigido por outra pessoa enquanto ela estava aberta.
            await (antes ? api(`${rota}/${r.id}`, Object.fromEntries(Object.entries(d).filter(([k, v]) => v !== antes[k])), "PUT") : api(rota, d));
            await atualizar();
          }}
        />
      )}
      {jornada && <Jornada key={`jornada-${jornada.vez}`} {...jornada} />}
      <Dialog
        open={confirmando} onOpenChange={setConfirmando} title={`Apagar “${alvo ? chamar(alvo) : ""}”?`} description="Não dá para desfazer."
        actions={<>
          <Button size="lg" onClick={() => setConfirmando(false)}>Cancelar</Button>
          <Button
            size="lg" destructive loading={apagar.ocupado}
            onClick={async () => {
              if (await apagar.executar(async () => (await api(`${rota}/${alvo!.id}`, undefined, "DELETE"), await atualizar()), "Apagado.")) setConfirmando(false);
            }}
          >
            Apagar
          </Button>
        </>}
      >
        <Erro>{apagar.erro}</Erro>
      </Dialog>
    </section>
  );
}

function PaginaDoWorkshop({ slug }: { slug: string }) {
  const copiar = () => navigator.clipboard.writeText(`${location.origin}/workshops/${slug}`).then(
    () => avisar("Link copiado."),
    () => avisar("Não deu para copiar. Abra a página e copie o endereço."),
  );
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Link to={`/workshops/${slug}`} target="_blank" className="inline-flex min-h-9 items-center wrap-anywhere underline underline-offset-4">/workshops/{slug}</Link>
      <button type="button" className="acao" aria-label={`Copiar o link /workshops/${slug}`} onClick={copiar}>Copiar link</button>
    </span>
  );
}

// ---------- Formulários ----------
const paraTela = (campos: Definicao[], r?: Record<string, unknown>): Valores =>
  Object.fromEntries(campos.map(({ nome, tipo, opcoes }) => {
    const v = r?.[nome];
    if (tipo === "sim") return [nome, r ? !!v : nome === "ativo"];
    if (v == null) return [nome, opcoes?.[0].value ?? ""];
    return [nome, tipo === "dinheiro" ? emReais(Number(v)) : tipo === "datetime-local" ? String(v).replace(" ", "T") : String(v)];
  }));

const visiveis = (campos: Definicao[], valores: Valores) => campos.filter((c) => c.se?.(valores) ?? true);

const paraApi = (campos: Definicao[], valores: Valores) =>
  Object.fromEntries(visiveis(campos, valores).map(({ nome, rotulo, tipo, required, depoisDe }) => {
    const v = valores[nome];
    if (depoisDe && v <= valores[depoisDe]) throw new Error("O fim precisa ser depois do início.");
    if (tipo === "number" || tipo === "barbeiro") return [nome, Number(v)];
    if (tipo === "foto" && required && !v) throw new Error("Escolha a foto.");
    if (tipo !== "dinheiro") return [nome, v];
    const valor = centavos(String(v));
    if (Number.isNaN(valor)) throw new Error(`${rotulo}: digite um valor como 45,00.`);
    return [nome, valor];
  }));

type Acao = ReturnType<typeof useAcao>;

function Janela({ titulo, acao, salvar, larga, children }: { titulo: string; acao: Acao; salvar: () => Promise<unknown>; larga?: true; children: ReactNode }) {
  const id = useId();
  const [aberta, setAberta] = useState(true);
  return (
    // Sem fechar ao tocar fora: um toque errado apagaria o que foi digitado.
    <Modal
      open={aberta} onOpenChange={setAberta} dismissible={false} closeButton={false} size="lg" className={larga && "[--lg-modal-width:50rem]"} title={<span className="text-lg">{titulo}</span>}
      footer={<>
        {acao.erro && <div className="w-full"><Erro>{acao.erro}</Erro></div>}
        <Button onClick={() => setAberta(false)}>Cancelar</Button>
        <Button variant="filled" type="submit" form={id} loading={acao.ocupado}>Salvar</Button>
      </>}
    >
      <form
        id={id} className="grid grid-cols-1 gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await acao.executar(salvar, "Salvo.")) setAberta(false);
        }}
      >
        {children}
      </form>
    </Modal>
  );
}

function Formulario({ titulo, campos, registro, ajustar = (_, depois) => depois, salvar }: {
  titulo: string; campos: Definicao[]; registro?: Registro; ajustar?: Cadastro["ajustar"]; salvar: (dados: Record<string, unknown>) => Promise<unknown>;
}) {
  const acao = useAcao();
  const [valores, setValores] = useState(() => paraTela(campos, registro));
  return (
    <Janela titulo={titulo} acao={acao} salvar={async () => salvar(paraApi(campos, valores))}>
      <Campos campos={campos} valores={valores} acao={acao} mudar={(nome, v) => setValores((a) => ajustar(a, { ...a, [nome]: v }, !registro))} />
    </Janela>
  );
}

function Campos({ campos, valores, mudar, acao }: { campos: Definicao[]; valores: Valores; mudar: (nome: string, v: string | boolean) => void; acao: Acao }) {
  const { loja } = useGlobal();
  const base = useId();
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {visiveis(campos, valores).map(({ nome, rotulo, tipo, dica, opcoes, se: _, depoisDe: __, ...input }) => {
        const valor = String(valores[nome]);
        const aoMudar = (v: string | boolean) => mudar(nome, v);
        const id = `${base}-${nome}`;
        return (
          <div key={`${nome}-${tipo}`} className={["number", "dinheiro", "datetime-local"].includes(tipo) ? "" : "sm:col-span-2"}>
            {tipo === "longo" ? <Texto rotulo={rotulo} valor={valor} aoMudar={aoMudar} max={input.maxLength} />
              : tipo === "foto" ? <CampoFoto rotulo={rotulo} dica={dica} valor={valor} aoMudar={aoMudar} acao={acao} />
              : tipo === "sim" ? (
                <label className="flex min-h-9 items-center gap-3 text-sm font-medium">
                  <Switch aria-label={rotulo} checked={!!valores[nome]} onCheckedChange={aoMudar} />{rotulo}
                </label>
              ) : tipo === "opcoes" || tipo === "barbeiro" ? (
                <div className="grid justify-items-start gap-1.5">
                  <label htmlFor={id} className="text-sm font-medium">{rotulo}</label>
                  <Select
                    id={id} size="lg" required value={valor} onValueChange={aoMudar} aria-describedby={dica && `${id}-dica`}
                    items={opcoes ?? [{ value: "", label: "Escolha o barbeiro" }, ...porNome(loja.barbeiros).map((b) => ({ value: String(b.id), label: b.nome }))]}
                  />
                  {dica && <p id={`${id}-dica`} className="text-xs text-cinza">{dica}</p>}
                </div>
              ) : (
                <Campo
                  rotulo={rotulo} dica={dica} {...input} value={valor} onValueChange={aoMudar} style={{ maxWidth: "none" }}
                  {...(tipo === "dinheiro" ? { inputMode: "decimal", required: true, placeholder: "0,00" } : { type: tipo })}
                />
              )}
          </div>
        );
      })}
    </div>
  );
}

const LIMITE_FOTO = 600_000; // o mesmo de POST /painel/fotos

async function reduzir(arquivo: File) {
  const foto = await createImageBitmap(arquivo).catch(() => {
    throw new Error("Esse arquivo não é uma foto que dê para abrir. Escolha uma imagem JPG, PNG ou WebP.");
  });
  const escala = Math.min(1, 1200 / Math.max(foto.width, foto.height));
  const tela = document.createElement("canvas");
  tela.width = Math.max(1, Math.round(foto.width * escala));
  tela.height = Math.max(1, Math.round(foto.height * escala));
  const pincel = tela.getContext("2d")!;
  pincel.drawImage(foto, 0, 0, tela.width, tela.height);
  const exportar = (tipo: string, qualidade: number) => new Promise<Blob | null>((pronto) => tela.toBlob(pronto, tipo, qualidade));
  for (const qualidade of [0.85, 0.7, 0.55, 0.4, 0.25]) {
    let blob = await exportar("image/webp", qualidade);
    if (blob?.type !== "image/webp") { // o Safari devolve PNG quando não sabe gerar WebP
      pincel.globalCompositeOperation = "destination-over"; // JPEG não tem transparência: sem o branco atrás, o fundo sairia preto
      pincel.fillStyle = "#fff";
      pincel.fillRect(0, 0, tela.width, tela.height);
      blob = await exportar("image/jpeg", qualidade);
    }
    if (blob && blob.size < LIMITE_FOTO) return blob;
  }
  throw new Error("Essa foto continua grande demais mesmo reduzida. Escolha outra.");
}

function CampoFoto({ rotulo, dica, valor, aoMudar, acao }: { rotulo: string; dica?: string; valor: string; aoMudar: (url: string) => void; acao: Acao }) {
  const seletor = useRef<HTMLInputElement>(null);
  return (
    <div role="group" aria-label={rotulo} className="grid gap-1.5">
      <span className="text-sm font-medium">{rotulo}</span>
      {valor && <img src={valor} alt="Prévia da foto" className="max-h-48 max-w-full rounded-xl" />}
      <input
        ref={seletor} type="file" accept="image/*" hidden aria-label={rotulo}
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          e.target.value = "";
          if (arquivo) acao.executar(async () => aoMudar((await api<{ url: string }>("/painel/fotos", await reduzir(arquivo))).url));
        }}
      />
      <div className="flex gap-2">
        <button type="button" className="acao" disabled={acao.ocupado} onClick={() => seletor.current!.click()}>{valor ? "Trocar" : "Escolher foto"}</button>
        {valor && <button type="button" className="acao" disabled={acao.ocupado} onClick={() => aoMudar("")}>Remover</button>}
      </div>
      {dica && !valor && <p className="text-xs text-cinza">{dica}</p>}
    </div>
  );
}

function Barbearia() {
  const { loja, recarregarLoja } = useGlobal();
  const acao = useAcao();
  const [valores, setValores] = useState(() => paraTela(BARBEARIA, { ...loja, whatsapp: telefone(loja.whatsapp), cnpj: cnpj(loja.cnpj) }));
  return (
    <form
      className="grid max-w-2xl grid-cols-1 gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        acao.executar(async () => (await api("/painel/loja", paraApi(BARBEARIA, valores), "PUT"), await recarregarLoja()), "Salvo.");
      }}
    >
      <h2 className="text-2xl sm:text-3xl">Barbearia</h2>
      <Campos campos={BARBEARIA} valores={valores} acao={acao} mudar={(nome, v) => setValores((a) => ({ ...a, [nome]: v }))} />
      <Erro>{acao.erro}</Erro>
      <Button variant="filled" size="lg" type="submit" loading={acao.ocupado} className="justify-self-start">Salvar</Button>
    </form>
  );
}

// ---------- Horários e serviços do barbeiro ----------
type JornadaAtual = { jornada: { dia_semana: number; inicio: string; fim: string }[]; servicos: number[] };
type Dia = { trabalha: boolean; inicio: string; fim: string; pausa: boolean; de: string; ate: string };
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function Jornada({ barbeiro, atual }: { barbeiro: Registro; atual: JornadaAtual }) {
  const { loja, recarregarLoja } = useGlobal();
  const acao = useAcao();
  // shortcut: uma pausa por dia, mudar a tela se alguém precisar de duas (a API já aceita).
  const [dias, setDias] = useState(() => DIAS.map((_, d): Dia => {
    const [manha, tarde] = atual.jornada.filter((j) => j.dia_semana === d);
    return {
      trabalha: !!manha, inicio: manha?.inicio ?? "09:00", fim: (tarde ?? manha)?.fim ?? "18:00",
      pausa: !!tarde, de: tarde ? manha.fim : "12:00", ate: tarde?.inicio ?? "13:00",
    };
  }));
  // Guarda também os serviços inativos que ele faz: não aparecem na lista, mas voltam na gravação.
  const [servicos, setServicos] = useState(atual.servicos);
  const mudar = (d: number, novo: Partial<Dia>) => setDias((a) => a.map((x, i) => (i === d ? { ...x, ...novo } : x)));
  const primeiro = [1, 2, 3, 4, 5, 6, 0].find((d) => dias[d].trabalha);
  const copiar = (d: number) => setDias((a) => {
    const semanaMontada = a.some((x, i) => i !== d && x.trabalha); // aí copiar não pode abrir a agenda num dia de folga
    return a.map((x) => ({ ...a[d], trabalha: !semanaMontada || x.trabalha }));
  });

  const salvar = async () => {
    const jornada = dias.flatMap(({ trabalha, inicio, fim, pausa, de, ate }, dia_semana) => {
      if (!trabalha) return [];
      const horas = pausa ? [inicio, de, ate, fim] : [inicio, fim];
      if (horas.some((h, i) => i > 0 && h <= horas[i - 1])) {
        throw new Error(`${DIAS[dia_semana]}: ${pausa ? "a pausa precisa ficar dentro do expediente" : "o fim precisa ser depois do início"}.`);
      }
      return pausa ? [{ dia_semana, inicio, fim: de }, { dia_semana, inicio: ate, fim }] : [{ dia_semana, inicio, fim }];
    });
    await api(`/painel/barbeiros/${barbeiro.id}/jornada`, { jornada, servicos }, "PUT");
    await recarregarLoja();
  };
  const hora = (d: number, campo: "inicio" | "fim" | "de" | "ate", rotulo: string) => (
    <input
      type="time" required aria-label={`${DIAS[d]}, ${rotulo}`} value={dias[d][campo]} onChange={(e) => mudar(d, { [campo]: e.target.value })}
      className="min-h-10 min-w-0 rounded-lg border border-linha bg-tinta/5 px-2 text-base"
    />
  );
  const faz = loja.servicos.filter((s) => servicos.includes(s.id)).length;
  const todos = faz === loja.servicos.length;

  return (
    <Janela larga titulo={`Horários e serviços de ${barbeiro.nome}`} acao={acao} salvar={salvar}>
      <section className="rounded-2xl border border-linha p-4">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h3>Horários</h3>
          {primeiro !== undefined && <button type="button" className="acao" onClick={() => copiar(primeiro)}>Repetir {DIAS[primeiro].toLowerCase()} nos outros dias</button>}
        </div>
        <p className="mt-1 text-sm text-cinza">Vale para os próximos agendamentos. O que já está marcado não muda.</p>
        <ul className="mt-2 divide-y divide-linha/60">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <li key={d} className="grid items-center gap-x-6 gap-y-2 py-2.5 text-sm sm:grid-cols-[6.5rem_15rem_1fr] sm:max-md:grid-cols-[6.5rem_1fr] sm:max-md:*:nth-3:col-start-2">
              <label className="flex min-h-10 items-center gap-2 text-base font-medium">
                <Checkbox checked={dias[d].trabalha} onCheckedChange={(trabalha) => mudar(d, { trabalha })} />{DIAS[d]}
              </label>
              {dias[d].trabalha ? <>
                <span className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">{hora(d, "inicio", "início")} às {hora(d, "fim", "fim")}</span>
                <span className="flex flex-wrap items-center gap-x-3">
                  <label className="flex min-h-10 items-center gap-2">
                    <Checkbox aria-label={`${DIAS[d]}, com pausa`} checked={dias[d].pausa} onCheckedChange={(pausa) => mudar(d, { pausa })} />Pausa
                  </label>
                  {dias[d].pausa && <span className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">{hora(d, "de", "início da pausa")} às {hora(d, "ate", "fim da pausa")}</span>}
                </span>
              </> : <span className="text-cinza max-sm:hidden">Folga</span>}
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-2xl border border-linha p-4">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h3>Serviços ({faz} de {loja.servicos.length})</h3>
          {/* Só mexe no que está na lista: um serviço inativo que ele faz continua guardado. */}
          {loja.servicos.length ? <button type="button" className="acao" onClick={() => setServicos((a) => [...a.filter((i) => !loja.servicos.some((s) => s.id === i)), ...(todos ? [] : loja.servicos.map((s) => s.id))])}>
            {todos ? "Desmarcar todos" : "Marcar todos"}
          </button> : <p className="text-sm text-cinza">Nenhum serviço ainda. O dono cadastra em Cadastros, Serviços.</p>}
        </div>
        {/* Em colunas, a ordem alfabética desce: a primeira coluna inteira, depois a segunda. */}
        <ul className="mt-2 gap-x-6 sm:columns-2 md:columns-3">
          {porNome(loja.servicos).map((s) => (
            <li key={s.id} className="break-inside-avoid">
              <label className="flex min-h-9 items-center gap-2 py-1 text-sm">
                <Checkbox checked={servicos.includes(s.id)} onCheckedChange={(sim) => setServicos((a) => (sim ? [...a, s.id] : a.filter((i) => i !== s.id)))} />{s.nome}
              </label>
            </li>
          ))}
        </ul>
      </section>
    </Janela>
  );
}
