import { Button, Dialog, Modal, Switch } from "glisse";
import * as m from "motion/react-m";
import { type FormEvent, useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { agora } from "../../compartilhado/regras.ts";
import { api, dataCurta, quando, sair, telefone, useApi, useGlobal, zap } from "../comum/api.ts";
import { confereLembrete, desligaLembrete, ligaLembrete, noIphone, podeAvisar } from "../comum/aplicativo.ts";
import { avisar, Carregando, Erro, Estrelas, Situacao, sobe, Texto, useAcao, Vazio } from "../comum/ui.tsx";
import { CamposDaFicha } from "./Entrar.tsx";

type Agendamento = { id: string; inicio: string; fim: string; status: string; resposta: string; barbeiro_id: number; barbeiro: string; servicos: { id: number; nome: string }[]; nota: number | null };
type Inscricao = { id: string; status: string; slug: string; titulo: string; inicio: string; fim: string; local: string };
type Meus = { agendamentos: Agendamento[]; inscricoes: Inscricao[]; pontos: number };

export function MinhaConta() {
  const { loja, conta } = useGlobal();
  const ir = useNavigate();
  const { dados, erro, recarregar } = useApi<Meus>(conta?.papel === "cliente" ? "/meus" : null, 20_000);
  const recompensas = useApi<{ id: number; nome: string; pontos: number }[]>(loja.pontos_visita ? "/recompensas" : null).dados ?? [];
  const acao = useAcao();
  const [desmarcar, setDesmarcar] = useState<Agendamento | null>(null);
  const [desistir, setDesistir] = useState<Inscricao | null>(null);
  const [avaliar, setAvaliar] = useState<Agendamento | null>(null);
  const [avaliando, setAvaliando] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [tudo, setTudo] = useState(false);
  const [corrigindo, setCorrigindo] = useState(false);
  if (!conta) return <Navigate to="/entrar" replace />;
  if (conta.papel !== "cliente") return <Navigate to="/painel" replace />;
  if (erro && !dados) return <div className="mx-auto max-w-3xl px-4 pt-8"><Erro>{erro}</Erro></div>;
  if (!dados) return <Carregando />;

  const futuro = (a: Agendamento) => a.fim > agora() && ["pendente", "confirmado"].includes(a.status);
  const proximos = dados.agendamentos.filter(futuro).reverse();
  const passados = dados.agendamentos.filter((a) => !futuro(a));
  const nomes = (a: Agendamento) => a.servicos.map((s) => s.nome).join(" + ");
  const proxima = recompensas.find((r) => r.pontos > dados.pontos);

  return (
    <div className="mx-auto grid max-w-3xl gap-14 px-4 pt-6 md:pt-10">
      <h1 className="text-6xl leading-none sm:text-7xl">Oi, {conta.nome}</h1>

      <section>
        <h2 className="text-4xl!">Próximos horários</h2>
        <ul className="mt-4 grid gap-3">
          {proximos.map((a, i) => (
            <m.li key={a.id} {...sobe(i)} className="cartao">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <p className="font-titulo text-3xl leading-none first-letter:uppercase">{quando(a.inicio)}</p>
                <Situacao status={a.status} />
              </div>
              <p className="mt-2">{nomes(a)} com {a.barbeiro}</p>
              {a.status === "pendente" && <p className="mt-1 text-sm text-cinza">O horário está guardado para você enquanto a recepção responde.</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {a.status === "confirmado" && <Calendario id={a.id} titulo={`${loja.nome}: ${nomes(a)}`} inicio={a.inicio} fim={a.fim} local={loja.endereco} />}
                <button type="button" className="acao" onClick={() => (acao.setErro(""), setDesmarcar(a))}>{a.status === "pendente" ? "Cancelar pedido" : "Desmarcar"}</button>
              </div>
            </m.li>
          ))}
        </ul>
        {!proximos.length && <Vazio>Você não tem horário marcado. <Link to="/agendar" className="text-tinta underline underline-offset-4">Escolher um horário</Link></Vazio>}
        {loja.avisos && <Lembrete chave={loja.avisos} />}
      </section>

      {loja.pontos_visita > 0 && (
        <section>
          <h2 className="text-4xl!">{dados.pontos} pontos</h2>
          <p className="mt-2 text-cinza">Cada visita vale {loja.pontos_visita} pontos, creditados quando a barbearia registra que você veio. {proxima ? `Faltam ${proxima.pontos - dados.pontos} para: ${proxima.nome}.` : recompensas.length ? "Você já pode trocar por qualquer recompensa." : ""}</p>
          <ul className="mt-4 divide-y divide-linha border-y border-linha">
            {recompensas.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-4 py-3">
                <span>{r.nome}</span>
                <span className="text-sm tabular-nums">{r.pontos <= dados.pontos ? "Disponível: peça na recepção" : `${r.pontos} pontos`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!!dados.inscricoes.length && (
        <section>
          <h2 className="text-4xl!">Meus workshops</h2>
          <ul className="mt-4 grid gap-3">
            {dados.inscricoes.map((i) => (
              <li key={i.id} className="cartao">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  {i.slug ? <Link to={`/workshops/${i.slug}`} className="font-titulo text-3xl leading-none">{i.titulo}</Link> : <p className="font-titulo text-3xl leading-none">{i.titulo}</p>}
                  <Situacao status={i.inicio <= agora() && i.status !== "confirmada" ? "recusada" : i.status} />
                </div>
                <p className="mt-2">{quando(i.inicio)}</p>
                {i.inicio > agora() && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {i.status === "confirmada" && <Calendario {...i} />}
                    {i.status !== "recusada" && <button type="button" className="acao" onClick={() => (acao.setErro(""), setDesistir(i))}>Desistir da vaga</button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!!passados.length && (
        <section>
          <h2 className="text-4xl!">Histórico</h2>
          <ul className="mt-4 divide-y divide-linha border-y border-linha">
            {(tudo ? passados : passados.slice(0, 6)).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <div>
                  <p>{nomes(a)} com {a.barbeiro}</p>
                  <p className="text-sm text-cinza">{quando(a.inicio)}{a.resposta && `. ${a.resposta}`}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Situacao status={a.status} />
                  {a.status === "concluido" && (a.nota ? <Estrelas nota={a.nota} /> : <button type="button" className="acao" onClick={() => (setAvaliar(a), setAvaliando(true))}>Avaliar {a.barbeiro}</button>)}
                  {a.status === "concluido" && <button type="button" className="acao" onClick={() => ir(`/agendar?s=${a.servicos.map((s) => s.id)}&b=${a.barbeiro_id}`)}>Repetir</button>}
                </div>
              </li>
            ))}
          </ul>
          {!tudo && passados.length > 6 && <button type="button" className="acao mt-4" onClick={() => setTudo(true)}>Ver tudo ({passados.length})</button>}
        </section>
      )}

      <section>
        <h2 className="text-4xl!">Meus dados</h2>
        <dl className="mt-4 divide-y divide-linha border-y border-linha wrap-anywhere *:flex *:flex-wrap *:justify-between *:gap-x-6 *:py-3 [&_dt]:text-cinza">
          <div><dt>Nome</dt><dd>{conta.nome} {conta.sobrenome}</dd></div>
          <div><dt>Celular</dt><dd className="tabular-nums">{telefone(conta.telefone)}</dd></div>
          <div><dt>Aniversário</dt><dd className="tabular-nums">{dataCurta(conta.nascimento)}/{conta.nascimento.slice(0, 4)}</dd></div>
          <div><dt>E-mail</dt><dd>{conta.email}</dd></div>
        </dl>
        <p className="mt-3 text-sm text-cinza">Sua conta é ligada a esse e-mail. Entre com ele em qualquer aparelho e seus horários e seu histórico aparecem.</p>
        <button type="button" className="acao mt-4" onClick={() => setCorrigindo(true)}>Corrigir meus dados</button>
        <MeusDados aberta={corrigindo} fechar={() => setCorrigindo(false)} />
      </section>

      <section className="flex flex-wrap gap-2">
        {loja.whatsapp && <a className="acao grid place-items-center" href={zap(loja.whatsapp)}>Falar com a barbearia</a>}
        <button type="button" className="acao" onClick={() => sair().catch((e: Error) => avisar(e.message))}>Sair</button>
        <button type="button" className="acao" onClick={() => (acao.setErro(""), setExcluir(true))}>Excluir minha conta</button>
        <Link to="/privacidade" className="acao grid place-items-center">Privacidade</Link>
      </section>

      <Dialog
        open={!!desmarcar} onOpenChange={(v) => !v && setDesmarcar(null)}
        title={desmarcar?.status === "pendente" ? "Cancelar este pedido?" : "Desmarcar este horário?"}
        description={desmarcar && `${nomes(desmarcar)}, ${quando(desmarcar.inicio)}. O horário volta a ficar livre para outra pessoa.${desmarcar.status === "confirmado" ? " Se você salvou no calendário do celular, apague de lá também." : ""}`}
        actions={<>
          <Button onClick={() => setDesmarcar(null)}>Manter</Button>
          <Button destructive loading={acao.ocupado} onClick={async () => {
            if (await acao.executar(async () => (await api(`/agendamentos/${desmarcar!.id}/cancelar`, {}), await recarregar()), "Horário desmarcado.")) setDesmarcar(null);
          }}>Desmarcar</Button>
        </>}
      >
        <Erro>{acao.erro}</Erro>
      </Dialog>
      <Dialog
        open={!!desistir} onOpenChange={(v) => !v && setDesistir(null)} title="Desistir da vaga?"
        description={desistir && `${desistir.titulo}, ${quando(desistir.inicio)}. Outra pessoa pode ficar com o lugar.`}
        actions={<>
          <Button onClick={() => setDesistir(null)}>Manter</Button>
          <Button destructive loading={acao.ocupado} onClick={async () => {
            if (await acao.executar(async () => (await api(`/inscricoes/${desistir!.id}/cancelar`, {}), await recarregar()), "Inscrição cancelada.")) setDesistir(null);
          }}>Desistir</Button>
        </>}
      >
        <Erro>{acao.erro}</Erro>
      </Dialog>
      <Dialog
        open={excluir} onOpenChange={setExcluir} title="Excluir sua conta?"
        description="Apagamos nome, telefone, e-mail, aniversário e avaliações, e desmarcamos seus horários. Não dá para desfazer."
        actions={<><Button onClick={() => setExcluir(false)}>Manter conta</Button><Button destructive loading={acao.ocupado} onClick={() => acao.executar(() => sair("/eu/excluir", { id: conta.id }))}>Excluir</Button></>}
      >
        <Erro>{acao.erro}</Erro>
      </Dialog>
      {avaliar && <Avaliar key={avaliar.id} a={avaliar} aberta={avaliando} fechar={() => setAvaliando(false)} pronto={recarregar} />}
    </div>
  );
}

/** Vale por aparelho: quem usa o celular e o computador liga nos dois. */
function Lembrete({ chave }: { chave: string }) {
  const acao = useAcao();
  const [ligado, setLigado] = useState(false);
  useEffect(() => void confereLembrete().then(setLigado).catch(() => {}), []);
  if (!podeAvisar()) return noIphone() && <p className="mt-4 text-sm text-cinza">Para receber um lembrete no iPhone, toque em Compartilhar, depois em Adicionar à Tela de Início, e entre na sua conta pelo ícone novo.</p>;
  const mudar = (liga: boolean) => acao.executar(async () => (await (liga ? ligaLembrete(chave) : desligaLembrete()), setLigado(liga)), liga ? "Lembrete ligado." : "Lembrete desligado.");
  return (
    <div className="mt-4 grid gap-3">
      <label className="flex items-center justify-between gap-4 rounded-2xl border border-linha p-4">
        <span>Lembrete neste aparelho<span className="block text-sm text-cinza">{acao.ocupado ? "Só um instante. Pode levar alguns segundos." : "Uma notificação 2 horas antes do horário."}</span></span>
        <Switch checked={ligado} disabled={acao.ocupado} onCheckedChange={mudar} />
      </label>
      <Erro>{acao.erro}</Erro>
    </div>
  );
}

function MeusDados({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const { conta, recarregarConta } = useGlobal();
  const acao = useAcao();
  const salvar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dados = Object.fromEntries(new FormData(e.currentTarget));
    if (await acao.executar(async () => (await api("/eu", { ...dados, id: conta!.id }, "PUT"), await recarregarConta()), "Dados salvos.")) fechar();
  };
  return (
    <Modal open={aberta} dismissible={false} onOpenChange={(v) => !v && (acao.setErro(""), fechar())}>
      <Modal.Header><Modal.Title>Meus dados</Modal.Title><Modal.Close aria-label="Fechar" data-side="far" /></Modal.Header>
      <form onSubmit={salvar} className="grid gap-5">
        <CamposDaFicha />
        <Erro>{acao.erro}</Erro>
        <Button type="submit" variant="filled" size="lg" loading={acao.ocupado} className="justify-self-end">Salvar</Button>
      </form>
    </Modal>
  );
}

function Avaliar({ a, aberta, fechar, pronto }: { a: Agendamento; aberta: boolean; fechar: () => void; pronto: () => Promise<void> }) {
  const acao = useAcao();
  const [nota, setNota] = useState(0);
  const [texto, setTexto] = useState("");
  const enviar = async () => {
    if (await acao.executar(async () => (await api("/depoimentos", { agendamento: a.id, nota, texto }), await pronto()), "Obrigado pela avaliação!")) fechar();
  };
  return (
    <Modal open={aberta} onOpenChange={(v) => !v && fechar()} footer={<Button variant="filled" disabled={!nota} loading={acao.ocupado} onClick={enviar}>Enviar avaliação</Button>}>
      <Modal.Header><Modal.Title>Como foi com {a.barbeiro}?</Modal.Title><Modal.Close aria-label="Fechar" data-side="far" /></Modal.Header>
      <div className="grid gap-4">
        <fieldset>
          <legend className="text-sm font-medium">Sua nota</legend>
          <div className="mt-1 flex">
            {[1, 2, 3, 4, 5].map((n) => (
              <m.label key={n} whileTap={{ scale: 1.3 }} className={`relative grid size-11 cursor-pointer place-items-center rounded-lg text-3xl leading-none has-focus-visible:outline-2 has-focus-visible:outline-tinta ${n <= nota ? "text-ouro" : "text-tinta/25"}`}>
                <input type="radio" name="nota" className="sr-only" aria-label={`${n} de 5`} checked={nota === n} onChange={() => setNota(n)} />★
              </m.label>
            ))}
          </div>
        </fieldset>
        <Texto rotulo="Comentário (opcional)" valor={texto} aoMudar={setTexto} max={400} />
        <p className="text-sm text-cinza">A nota entra na média de {a.barbeiro}. O comentário aparece no site depois que a barbearia ler, com seu primeiro nome e a inicial do sobrenome.</p>
        <Erro>{acao.erro}</Erro>
      </div>
    </Modal>
  );
}

function Calendario({ id, titulo, inicio, fim, local }: { id: string; titulo: string; inicio: string; fim: string; local: string }) {
  const d = (m: string) => `${m.replace(/[-:]/g, "").replace(" ", "T")}00`;
  const google = `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: titulo, dates: `${d(inicio)}/${d(fim)}`, ctz: "America/Sao_Paulo", location: local })}`;
  const [aberta, setAberta] = useState(false);
  const opcao = "grid gap-0.5 rounded-2xl border border-linha p-4 text-left transition hover:bg-tinta/10 active:scale-98";
  return (
    <>
      <button type="button" className="acao" onClick={() => setAberta(true)}>Colocar na Agenda</button>
      <Dialog
        open={aberta} onOpenChange={setAberta} title="Colocar na Agenda" description="Onde você quer guardar este horário?"
        actions={<Button onClick={() => setAberta(false)}>Cancelar</Button>}
      >
        {/* Links de verdade: é assim que o iPhone abre o próprio calendário. */}
        <div className="mt-2 grid gap-2">
          <a className={opcao} href={google} target="_blank" rel="noreferrer" onClick={() => setAberta(false)}>
            <strong>Google Agenda</strong><span className="text-sm text-cinza">Abre já preenchido. É só tocar em Salvar.</span>
          </a>
          <a className={opcao} href={`/api/calendario/${id}`} onClick={() => setAberta(false)}>
            <strong>iPhone, Outlook ou outro</strong><span className="text-sm text-cinza">Abre no calendário do aparelho e avisa 1 hora antes.</span>
          </a>
        </div>
      </Dialog>
    </>
  );
}
