import { Button, Glass, SearchField, SegmentedControl } from "glisse";
import * as m from "motion/react-m";
import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { agora } from "../../compartilhado/regras.ts";
import { api, type Avaliacao, type Barbeiro, cnpj, dataLonga, mesLongo, type Produto, quando, reais, semAcento, telefone, useApi, useGlobal, type Workshop, zap } from "../comum/api.ts";
import { Carregando, Erro, Estrelas, Fundo, notaTexto, sobe, useAcao, Vazio } from "../comum/ui.tsx";

export const NotaDoBarbeiro = ({ b }: { b: Barbeiro }) =>
  b.nota ? (
    <span className="inline-flex flex-wrap items-center gap-x-2 text-sm">
      <Estrelas nota={b.nota} /> <span className="tabular-nums">{notaTexto(b.nota)} <span className="text-cinza">({b.avaliacoes})</span></span>
    </span>
  ) : <span className="text-sm text-cinza">Ainda sem avaliações</span>;

const Comentario = ({ d }: { d: Avaliacao }) => (
  <li className="cartao flex flex-col">
    <Estrelas nota={d.nota} className="self-start text-lg" />
    <blockquote className="mt-2 text-lg text-pretty wrap-anywhere">{d.texto}</blockquote>
    <p className="mt-auto pt-3 text-sm text-cinza">
      {d.nome}, {mesLongo(d.dia)} de {d.dia.slice(0, 4)}
    </p>
  </li>
);

export function PaginaBarbeiro() {
  const { loja } = useGlobal();
  const ir = useNavigate();
  const { id } = useParams();
  const b = loja.barbeiros.find((x) => String(x.id) === id);
  const { dados, erro } = useApi<Avaliacao[]>(b ? `/depoimentos?barbeiro=${b.id}` : null);
  if (!b) return <Navigate to="/" replace />;
  return (
    <div className="mx-auto max-w-4xl px-4 pt-6 md:pt-10">
      <div className="flex flex-wrap items-center gap-6 sm:flex-nowrap">
        <Retrato b={b} className="size-32 shrink-0 rounded-3xl sm:size-52" />
        <div className="grid gap-3">
          <h1 className="text-6xl leading-none sm:text-7xl">{b.nome}</h1>
          <NotaDoBarbeiro b={b} />
          <Button variant="filled" size="lg" className="justify-self-start" onClick={() => ir(`/agendar?b=${b.id}`)}>Agendar com {b.nome}</Button>
        </div>
      </div>
      <section className="mt-14">
        <h2>O que dizem</h2>
        <Erro>{erro}</Erro>
        {dados?.length ? <ul className="mt-6 grid gap-3 md:grid-cols-2">{dados.map((d) => <Comentario key={d.id} d={d} />)}</ul>
          : dados && <div className="mt-6"><Vazio>Nenhum comentário publicado ainda. Quem corta aqui avalia em Minha conta, depois da visita.</Vazio></div>}
      </section>
    </div>
  );
}

/** Foto do barbeiro ou, enquanto não houver uma, um dos sete desenhos de public/barbeiros: sempre o mesmo para cada um. */
export const Retrato = ({ b, className = "" }: { b: { id: number; foto: string }; className?: string }) =>
  <img src={b.foto || `/barbeiros/${(b.id - 1) % 7}.svg`} alt="" loading="lazy" className={`bg-marinho object-cover ${className}`} />;

function CartaoProduto({ p, i }: { p: Produto; i: number }) {
  return (
    <m.li {...sobe(i)} className="cartao flex flex-col overflow-hidden">
      {p.foto && <img src={p.foto} alt="" loading="lazy" className="-mx-4 -mt-4 mb-4 aspect-square w-[calc(100%+2rem)] max-w-none object-cover sm:-mx-5 sm:-mt-5 sm:w-[calc(100%+2.5rem)]" />}
      <p className="text-sm text-cinza">{p.marca}</p>
      <h3 className="mt-1 font-sans! text-base! leading-snug! font-medium tracking-normal!">{p.nome}</h3>
      {p.descricao && <p className="mt-2 text-sm text-cinza">{p.descricao}</p>}
      <p className="mt-auto pt-4 font-titulo text-3xl leading-none">{p.preco ? reais(p.preco) : "Consulte"}</p>
    </m.li>
  );
}

export function Produtos() {
  const { loja } = useGlobal();
  const { dados, erro } = useApi<Produto[]>("/produtos");
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("");
  if (!dados) return erro ? <div className="p-4"><Erro>{erro}</Erro></div> : <Carregando />;
  const lista = dados.filter((p) => (!categoria || p.categoria === categoria) && semAcento(`${p.nome} ${p.marca}`).includes(semAcento(busca.trim())));
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 md:pt-10">
      <h1 className="text-6xl leading-none sm:text-7xl">Produtos</h1>
      <p className="mt-3 max-w-xl text-cinza">Para ver, sentir o cheiro e levar na barbearia. A compra é feita no balcão.</p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="w-full sm:w-72"><SearchField size="lg" clearable={false} aria-label="Buscar produto" placeholder="Buscar" value={busca} onValueChange={setBusca} /></div>
        <div className="-mx-4 max-w-[100vw] overflow-x-auto px-4 py-1 [scrollbar-width:none]">
          <SegmentedControl aria-label="Categoria" value={categoria} onValueChange={setCategoria} items={[{ value: "", label: "Todos" }, ...[...new Set(dados.map((p) => p.categoria))].filter(Boolean).map((c) => ({ value: c, label: c }))]} />
        </div>
      </div>
      <ul className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{lista.map((p, i) => <CartaoProduto key={p.id} p={p} i={i} />)}</ul>
      {!dados.length ? <Vazio>Nenhum produto cadastrado ainda.</Vazio> : !lista.length && <Vazio>Nenhum produto com esse nome. {loja.whatsapp && <a className="text-tinta underline underline-offset-4" href={zap(loja.whatsapp, `Oi! Vocês têm ${busca}?`)}>Perguntar no WhatsApp</a>}</Vazio>}
    </div>
  );
}

const youtube = (url: string) => /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/)([\w-]{11})/.exec(url)?.[1];

function Video({ url, titulo }: { url: string; titulo: string }) {
  const id = youtube(url);
  return id ? (
    <iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title={titulo} loading="lazy" allowFullScreen className={`w-full ${url.includes("/shorts/") ? "aspect-9/16" : "aspect-video"}`} />
  ) : (
    <a href={url} target="_blank" rel="noreferrer" className="grid aspect-square place-items-center bg-marinho p-6 text-center text-white underline underline-offset-4">Assistir ao vídeo</a>
  );
}

export function Conteudo() {
  const { loja } = useGlobal();
  const { dados, erro } = useApi<{ id: number; tipo: "foto" | "video"; titulo: string; url: string }[]>("/conteudos");
  if (!dados) return erro ? <div className="p-4"><Erro>{erro}</Erro></div> : <Carregando />;
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 md:pt-10">
      <h1 className="text-6xl leading-none sm:text-7xl">Cortes da casa</h1>
      <ul className="mt-8 columns-2 gap-3 md:columns-3">
        {dados.map((c, i) => (
          <m.li key={c.id} {...sobe(i)} className="mb-3 break-inside-avoid overflow-hidden rounded-2xl border border-linha bg-chapa">
            {c.tipo === "foto" ? <img src={c.url} alt={c.titulo} loading="lazy" className="w-full" /> : <Video {...c} />}
            <p className="p-3 text-sm">{c.titulo}</p>
          </m.li>
        ))}
      </ul>
      {!dados.length && <Vazio>As primeiras fotos e vídeos entram em breve. {loja.instagram && <a className="text-tinta underline underline-offset-4" href={loja.instagram}>Ver no Instagram</a>}</Vazio>}
    </div>
  );
}

const vagas = (w: Workshop) => Math.max(w.vagas - w.ocupadas, 0);
const abertas = (n: number) => (n === 1 ? "1 vaga aberta" : `${n} vagas abertas`);

export function Workshops() {
  const { dados, erro } = useApi<Workshop[]>("/workshops");
  if (!dados) return erro ? <div className="p-4"><Erro>{erro}</Erro></div> : <Carregando />;
  const abertos = dados.filter((w) => w.inicio > agora()).reverse();
  const feitos = dados.filter((w) => w.inicio <= agora());
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 md:pt-10">
      <h1 className="text-6xl leading-none sm:text-7xl">Workshops</h1>
      <p className="mt-3 max-w-xl text-cinza">Para quem quer viver da navalha e da tesoura. Reserve a vaga aqui; o pagamento é combinado com a barbearia.</p>
      <ul className="mt-8 grid gap-4">
        {abertos.map((w, i) => (
          <m.li key={w.id} {...sobe(i)}>
            <Link to={`/workshops/${w.slug}`} className="cartao grid gap-4 hover:border-tinta/40 sm:grid-cols-[9rem_1fr_auto] sm:items-center">
              <span className="font-titulo text-5xl leading-none">{w.inicio.slice(8, 10)}/{w.inicio.slice(5, 7)}</span>
              <span><span className="block font-titulo text-3xl leading-none">{w.titulo}</span><span className="mt-1.5 block text-cinza">{w.resumo}</span></span>
              <span className="text-sm">{vagas(w) ? abertas(vagas(w)) : "Lista de espera"}</span>
            </Link>
          </m.li>
        ))}
      </ul>
      {!abertos.length && <Vazio>Nenhuma turma aberta agora.</Vazio>}
      {!!feitos.length && (
        <section className="mt-16">
          <h2>Já aconteceram</h2>
          <ul className="mt-5 divide-y divide-linha border-y border-linha">
            {feitos.map((w) => <li key={w.id}><Link to={`/workshops/${w.slug}`} className="flex justify-between gap-4 py-4"><span className="font-medium">{w.titulo}</span><span className="text-cinza">{dataLonga(w.inicio)}</span></Link></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

export function PaginaWorkshop() {
  const { slug } = useParams();
  const { loja, conta } = useGlobal();
  const ir = useNavigate();
  const { dados, erro, recarregar } = useApi<Workshop[]>("/workshops");
  const acao = useAcao();
  const [situacao, setSituacao] = useState("");
  if (!dados) return erro ? <div className="p-4"><Erro>{erro}</Erro></div> : <Carregando />;
  const w = dados.find((x) => x.slug === slug);
  if (!w) return <NaoEncontrada />;
  const passou = w.inicio <= agora();
  const reservar = () => {
    if (!conta) return ir(`/entrar?volta=${encodeURIComponent(`/workshops/${w.slug}`)}`);
    acao.executar(async () => {
      setSituacao((await api<{ status: string }>(`/workshops/${w.id}/inscrever`, {})).status);
      await recarregar();
    });
  };
  return (
    <article>
      <div className="relative -mt-17 overflow-hidden">
        <Fundo foto={w.foto} />
        <div className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-fundo to-transparent" />
        <div className="relative mx-auto max-w-6xl px-4 pt-32 pb-10 sm:pt-52">
          <Glass variant="regular" style={{ borderRadius: 28, padding: 24, maxWidth: 720 }}>
            <h1 className="text-5xl leading-none sm:text-7xl">{w.titulo}</h1>
            <p className="mt-3 text-lg">{w.resumo}</p>
          </Glass>
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-10 md:grid-cols-[1fr_20rem]">
        <div className="grid content-start gap-8">
          <p className="max-w-prose whitespace-pre-line text-lg">{w.descricao}</p>
          {w.video && <div className="overflow-hidden rounded-2xl"><Video url={w.video} titulo={w.titulo} /></div>}
        </div>
        <aside className="cartao self-start">
          <dl className="grid gap-3">
            <div><dt className="text-sm text-cinza">Quando</dt><dd className="first-letter:uppercase">{quando(w.inicio)} {w.inicio.slice(0, 10) === w.fim.slice(0, 10) ? `às ${w.fim.slice(11)}` : `até ${quando(w.fim)}`}</dd></div>
            {w.local && <div><dt className="text-sm text-cinza">Onde</dt><dd>{w.local}</dd></div>}
            {w.instrutor && <div><dt className="text-sm text-cinza">Com</dt><dd>{w.instrutor}</dd></div>}
            {!passou && <div><dt className="text-sm text-cinza">Vagas</dt><dd>{vagas(w) ? `${abertas(vagas(w))} de ${w.vagas}` : "Esgotadas, com lista de espera"}</dd></div>}
          </dl>
          <p className="mt-5 font-titulo text-4xl leading-none">{w.preco ? reais(w.preco) : "Gratuito"}</p>
          {passou ? (
            <p className="mt-4 text-cinza">Este workshop já aconteceu.</p>
          ) : situacao ? (
            <p role="status" className="mt-4">{situacao === "espera" ? "Você entrou na lista de espera." : "Pedido de vaga enviado. A recepção vai confirmar."} <Link to="/conta" className="underline underline-offset-4">Acompanhar</Link></p>
          ) : conta && conta.papel !== "cliente" ? (
            <p className="mt-4 text-sm text-cinza">Só contas de cliente podem reservar vaga.</p>
          ) : (
            <div className="mt-5 grid gap-3">
              <Erro>{acao.erro}</Erro>
              <Button variant="filled" size="lg" loading={acao.ocupado} onClick={reservar}>{!conta ? "Entrar para se inscrever" : vagas(w) ? "Reservar vaga" : "Entrar na lista de espera"}</Button>
              {!!w.preco && <p className="text-sm text-cinza">O pagamento é combinado com a barbearia, fora do site.</p>}
            </div>
          )}
          {loja.whatsapp && <a className="mt-4 inline-block text-sm underline underline-offset-4" href={zap(loja.whatsapp, `Oi! Quero saber sobre o workshop ${w.titulo}.`)}>Tirar dúvida no WhatsApp</a>}
        </aside>
      </div>
    </article>
  );
}

export function Privacidade() {
  const { loja } = useGlobal();
  // Sem nenhum contato cadastrado, sobra o balcão.
  const contato = [loja.email && `pelo e-mail ${loja.email}`, loja.whatsapp && `pelo WhatsApp ${telefone(loja.whatsapp)}`].filter(Boolean).join(" ou ") || "na barbearia";
  return (
    <article className="mx-auto grid max-w-2xl gap-6 px-4 pt-6 wrap-anywhere md:pt-10 [&_h2]:text-3xl!">
      <h1 className="text-6xl leading-none">Privacidade</h1>
      <h2>Quem responde</h2>
      <p>Este site é da {loja.nome}{loja.razao_social && ` (${loja.razao_social})`}{loja.cnpj && `, CNPJ ${cnpj(loja.cnpj)}`}{loja.endereco && `, ${loja.endereco}`}. Ela responde pelos seus dados. Fale sobre eles {contato}.</p>
      <h2>O que guardamos</h2>
      <p>Nome, sobrenome, data de aniversário, telefone, e-mail, seus agendamentos, presenças, {loja.pontos_visita > 0 && "pontos, "}inscrições em workshops e avaliações. A senha que você cria não é guardada: fica só uma versão embaralhada dela, que serve para conferir. Ao pedir o código ou entrar com a senha, guardamos também o endereço de internet do aparelho por até duas horas, para evitar abuso.{loja.avisos && " Se você ligar o lembrete, guardamos o endereço de notificação do aparelho até você desligar."}</p>
      <h2>Para quê</h2>
      <p>Marcar e confirmar horários, falar com você sobre eles{loja.pontos_visita > 0 && ", dar pontos"} e lembrar do seu aniversário. Não vendemos seus dados e não pedimos dados de cartão: o pagamento é feito na barbearia.</p>
      <h2>Por quanto tempo</h2>
      <p>Enquanto a sua conta existir. Quando ela é excluída, nome, telefone, e-mail, aniversário e avaliações são apagados na hora, e podem continuar por até 90 dias nas cópias de segurança. Os valores dos atendimentos ficam, sem o seu nome.</p>
      <h2>Quem vê</h2>
      <p>A equipe da barbearia e quem cuida do site para ela, que também guarda as cópias de segurança. Sua avaliação aparece no site com o primeiro nome e a inicial do sobrenome. Outras empresas também participam, e podem guardar dados fora do Brasil:</p>
      <ul className="-mt-3 grid list-disc gap-2 pl-5">
        <li>A Cloudflare hospeda o site e o banco de dados, recebe o endereço de internet de cada visita{loja.antirrobo && " e confere, no acesso, se é mesmo uma pessoa"}.</li>
        <li>O código de acesso é enviado pelo Resend, que recebe o seu endereço de e-mail.</li>
        {loja.google && <li>O botão "Continuar com o Google" vem do próprio Google, que recebe o endereço de internet do aparelho quando a tela de entrada é aberta. Se você usar, ele nos informa seu nome e seu e-mail. A senha da sua conta do Google nunca chega aqui.</li>}
        {loja.avisos && <li>O lembrete passa pelo serviço de notificações do seu navegador, como Google ou Apple. Eles sabem que chegou um aviso, mas não o que ele diz.</li>}
        <li>O mapa da página inicial é do Google, e alguns vídeos são do YouTube. Eles recebem o endereço de internet do aparelho quando a página é aberta.</li>
      </ul>
      <h2>Menores de idade</h2>
      <p>Quem tem menos de 12 anos não cria conta: o responsável marca pela conta dele. De 12 a 17 anos, crie a conta com o conhecimento do seu responsável.</p>
      <h2>Cookies</h2>
      <p>Usamos um só, para manter você conectado. Ele vence sozinho, e então é preciso entrar de novo. A escolha entre modo claro e escuro fica guardada no seu aparelho.</p>
      <h2>Seus direitos</h2>
      <p>Você pode corrigir seus dados e excluir a conta em <Link to="/conta" className="underline underline-offset-4">Minha conta</Link>. Para receber uma cópia deles, ou tirar seu nome de um horário ou de uma venda que a recepção anotou sem ligação com a sua conta, fale {contato}.</p>
    </article>
  );
}

export function NaoEncontrada() {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-10">
      <h1 className="text-6xl leading-none">Página não encontrada</h1>
      <Link to="/" className="mt-6 inline-block underline underline-offset-4">Voltar ao início</Link>
    </div>
  );
}
