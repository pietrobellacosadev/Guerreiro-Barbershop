import { Button, Combobox, Dialog, Modal, SegmentedControl, Select, Stepper } from "glisse";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { type FormEvent, useId, useState } from "react";
import { api, centavos, dataCurta, emReais, hoje, quando, reais, semAcento, useApi, useGlobal } from "../comum/api.ts";
import { Campo, Carregando, Erro, Situacao, Texto, useAcao, Vazio } from "../comum/ui.tsx";
import { usePendencias } from "./pendencias.ts";

type Receber = { id: string; cliente_nome: string; barbeiro_id: number; barbeiro: string; inicio: string; status: string; servicos: { id: number; nome: string; valor: number }[] };
type Vendida = { id: string; cliente_nome: string; forma: string; total: number; criado_em: string; estornada_em: string; itens: string };
type Resposta = {
  caixa: { id: number; aberto_em: string; aberto_por: string; troco: number; dinheiro: number; suprimentos: number; sangrias: number; esperado: number } | null;
  vendas: Vendida[];
  movimentos: { id: number; tipo: "sangria" | "suprimento"; valor: number; descricao: string; criado_em: string }[];
  receber: Receber[];
  produtos: { id: number; nome: string; preco: number }[];
};

export const FORMAS: Record<string, string> = { dinheiro: "Dinheiro", pix: "Pix", debito: "Débito", credito: "Crédito" };
export const diferenca = (d: number) => (d ? `${d > 0 ? "Sobra" : "Falta"} de ${reais(Math.abs(d))}` : "Certo");
const soma = (valores: number[]) => valores.reduce((t, v) => t + v, 0);
const hora = (m: string) => (m.slice(0, 10) === hoje() ? "" : `${dataCurta(m)} `) + m.slice(11);

export function Caixa() {
  const { conta } = useGlobal();
  const pendencias = usePendencias();
  const { dados, erro, recarregar } = useApi<Resposta>("/painel/caixa", 60_000);
  const [modal, setModal] = useState<"avulsa" | "sangria" | "suprimento" | "fechar" | Receber | null>(null);
  const [estorno, setEstorno] = useState<Vendida | null>(null);
  if (!dados) return erro ? <Erro>{erro}</Erro> : <Carregando />;

  const { caixa, vendas, movimentos, receber, produtos } = dados;
  const validas = vendas.filter((v) => !v.estornada_em);
  const concluir = () => {
    setModal(null);
    setEstorno(null);
    recarregar();
    pendencias.recarregar(); // receber também marca a presença
  };
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-titulo text-4xl">Caixa</h1>
        {caixa && (
          <div className="flex flex-wrap gap-2">
            <Button size="lg" variant="filled" onClick={() => setModal("avulsa")}>Venda avulsa</Button>
            <Button size="lg" onClick={() => setModal("sangria")}>Sangria</Button>
            <Button size="lg" onClick={() => setModal("suprimento")}>Suprimento</Button>
            <Button size="lg" onClick={() => setModal("fechar")}>Fechar caixa</Button>
          </div>
        )}
      </div>
      <Erro>{erro}</Erro>

      {caixa ? (
        <>
          <p className="text-sm text-cinza">Aberto por {caixa.aberto_por}, {quando(caixa.aberto_em)}.</p>
          {caixa.aberto_em < hoje() && <Erro>Este caixa é de outro dia. Feche e abra outro para registrar vendas.</Erro>}
          <div className="grid gap-4 md:grid-cols-2">
            <section className="cartao">
              <h2 className="mb-3 text-2xl">Dinheiro na gaveta</h2>
              <Lista
                linhas={[["Troco inicial", caixa.troco], ["Vendas em dinheiro", caixa.dinheiro], ["Suprimentos", caixa.suprimentos], ["Sangrias", 0 - caixa.sangrias]]}
                total={["Esperado", caixa.esperado]}
              />
            </section>
            <section className="cartao">
              <h2 className="mb-3 text-2xl">Vendido neste caixa</h2>
              <Lista
                linhas={Object.entries(FORMAS).map(([forma, nome]) => [nome, soma(validas.filter((v) => v.forma === forma).map((v) => v.total))])}
                total={["Total", soma(validas.map((v) => v.total))]}
              />
            </section>
          </div>
        </>
      ) : (
        <Abrir aoAbrir={recarregar} />
      )}

      <section className="cartao">
        <h2 className="mb-3 text-2xl">A receber</h2>
        {!caixa && receber.length > 0 && <p className="mb-2 text-sm text-cinza">Abra o caixa para receber.</p>}
        {receber.length ? (
          <ul>
            <AnimatePresence initial={false} mode="popLayout">
            {receber.map((a) => (
              <m.li key={a.id} layout="position" exit={{ opacity: 0, x: 60 }} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-linha/60 py-2.5 last:border-0">
                <span className="min-w-12 font-medium tabular-nums">{hora(a.inicio)}</span>
                <div className="min-w-40 flex-1">
                  <p className="font-medium">{a.cliente_nome}</p>
                  <p className="text-sm text-cinza">{a.servicos.map((s) => s.nome).join(" + ")} com {a.barbeiro}</p>
                </div>
                <Situacao status={a.status} />
                <div className="ml-auto flex items-center gap-3">
                  <span className="num min-w-20">{reais(soma(a.servicos.map((s) => s.valor)))}</span>
                  <button type="button" className="acao" disabled={!caixa} aria-label={`Receber de ${a.cliente_nome}, ${hora(a.inicio)}`} onClick={() => setModal(a)}>Receber</button>
                </div>
              </m.li>
            ))}
            </AnimatePresence>
          </ul>
        ) : <Vazio>Nenhum atendimento para receber.</Vazio>}
      </section>

      {caixa && (
        <>
          <section className="cartao min-w-0">
            <h2 className="mb-3 text-2xl">Vendas</h2>
            {vendas.length ? (
              <div className="overflow-x-auto">
                <table className="tabela">
                  <thead>
                    <tr>
                      <th scope="col">Hora</th><th scope="col">Cliente</th><th scope="col">Itens</th><th scope="col">Pagamento</th>
                      <th scope="col" className="num">Total</th><th scope="col" aria-label="Estorno" />
                    </tr>
                  </thead>
                  <tbody>
                    {vendas.map((v) => (
                      <tr key={v.id} className={v.estornada_em ? "text-cinza line-through" : undefined}>
                        <td className="whitespace-nowrap tabular-nums">{hora(v.criado_em)}</td>
                        <td>{v.cliente_nome || "Sem nome"}</td>
                        <td className="min-w-40">{v.itens}</td>
                        <td>{FORMAS[v.forma]}</td>
                        <td className="num">{reais(v.total)}</td>
                        <td className="num">
                          {v.estornada_em ? <span className="inline-block">Estornada {hora(v.estornada_em)}</span> : conta!.papel === "dono" && (
                            <button type="button" className="acao" aria-label={`Estornar venda de ${reais(v.total)}, ${hora(v.criado_em)}`} onClick={() => setEstorno(v)}>Estornar</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Vazio>Nenhuma venda neste caixa.</Vazio>}
          </section>
          <section className="cartao min-w-0">
            <h2 className="mb-3 text-2xl">Sangrias e suprimentos</h2>
            {movimentos.length ? (
              <div className="overflow-x-auto">
                <table className="tabela">
                  <thead><tr><th scope="col">Hora</th><th scope="col">Tipo</th><th scope="col">Motivo</th><th scope="col" className="num">Valor</th></tr></thead>
                  <tbody>
                    {movimentos.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap tabular-nums">{hora(m.criado_em)}</td>
                        <td>{m.tipo === "sangria" ? "Sangria" : "Suprimento"}</td>
                        <td className="min-w-40">{m.descricao}</td>
                        <td className="num">{reais(m.tipo === "sangria" ? -m.valor : m.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Vazio>Nenhuma sangria ou suprimento neste caixa.</Vazio>}
          </section>
        </>
      )}

      {(modal === "avulsa" || (modal && typeof modal === "object")) && (
        <Venda atendimento={modal === "avulsa" ? null : modal} produtos={produtos} aoFechar={concluir} aoConcluir={concluir} />
      )}
      {(modal === "sangria" || modal === "suprimento") && <Movimento tipo={modal} aoFechar={concluir} />}
      {modal === "fechar" && <Fechamento esperado={caixa?.esperado ?? 0} aoFechar={concluir} />}
      {estorno && <Estorno venda={estorno} aoFechar={() => setEstorno(null)} aoConcluir={concluir} />}
    </div>
  );
}

const Lista = ({ linhas, total }: { linhas: [string, number][]; total: [string, number] }) => (
  <dl className="grid gap-1.5 text-sm">
    {linhas.map(([nome, valor]) => (
      <div key={nome} className="flex justify-between gap-4"><dt className="text-cinza">{nome}</dt><dd className="tabular-nums">{reais(valor)}</dd></div>
    ))}
    <div className="mt-1 flex justify-between gap-4 border-t border-linha pt-2 text-lg font-semibold"><dt>{total[0]}</dt><dd className="tabular-nums">{reais(total[1])}</dd></div>
  </dl>
);

function Abrir({ aoAbrir }: { aoAbrir: () => void }) {
  const [troco, setTroco] = useState("");
  const { ocupado, erro, executar } = useAcao();
  const abrir = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await executar(async () => {
      const valor = centavos(troco);
      if (Number.isNaN(valor)) throw new Error("Informe o troco, como 100,00. Sem troco, use 0.");
      await api("/painel/caixa/abrir", { troco: valor });
    }, "Caixa aberto.");
    if (ok) aoAbrir();
  };
  return (
    <form onSubmit={abrir} className="cartao grid max-w-md gap-4">
      <h2 className="text-2xl">O caixa está fechado</h2>
      <Campo rotulo="Troco inicial" dica="Dinheiro que já está na gaveta." inputMode="decimal" placeholder="0,00" value={troco} onValueChange={setTroco} />
      <Erro>{erro}</Erro>
      <Button type="submit" size="lg" variant="filled" loading={ocupado} className="justify-self-start">Abrir caixa</Button>
    </form>
  );
}

type Linha = { tipo: "servico" | "produto"; id: number; nome: string; qtd: number; valor: string; barbeiro: string };

function Venda({ atendimento, produtos, aoFechar, aoConcluir }: { atendimento: Receber | null; produtos: Resposta["produtos"]; aoFechar: () => void; aoConcluir: () => void }) {
  const { loja } = useGlobal();
  const [id] = useState(() => crypto.randomUUID()); // sem resposta do servidor, enviar de novo não pode gravar outra venda
  const [itens, setItens] = useState<Linha[]>(
    () => atendimento?.servicos.map((s) => ({ tipo: "servico", id: s.id, nome: s.nome, qtd: 1, valor: emReais(s.valor), barbeiro: String(atendimento.barbeiro_id) })) ?? [],
  );
  const [cliente, setCliente] = useState("");
  const [forma, setForma] = useState<string | null>(null);
  const [recebido, setRecebido] = useState("");
  const { ocupado, erro, setErro, executar } = useAcao();

  // Quem foi desativado hoje some da loja, mas ainda pode ter atendimento a receber.
  const barbeiros = loja.barbeiros.map((b) => ({ value: String(b.id), label: b.nome }));
  if (atendimento && !loja.barbeiros.some((b) => b.id === atendimento.barbeiro_id)) barbeiros.push({ value: String(atendimento.barbeiro_id), label: atendimento.barbeiro });

  const total = soma(itens.map((i) => centavos(i.valor) * i.qtd));
  const troco = centavos(recebido) - total;
  const mudar = (n: number, novo: Partial<Linha>) => setItens(itens.map((i, k) => (k === n ? { ...i, ...novo } : i)));
  const incluir = (tipo: Linha["tipo"], lista: { id: number; nome: string; preco: number }[]) => (escolhido: string | null) => {
    const item = lista.find((i) => String(i.id) === escolhido);
    if (!item) return;
    const barbeiro = tipo === "servico" ? (itens.findLast((i) => i.tipo === "servico")?.barbeiro ?? (atendimento ? String(atendimento.barbeiro_id) : "")) : "";
    setItens([...itens, { tipo, id: item.id, nome: item.nome, qtd: 1, valor: emReais(item.preco), barbeiro }]);
  };
  const opcoes = (lista: { id: number; nome: string; preco: number }[]) => lista.map((i) => ({ value: String(i.id), label: `${i.nome}, ${reais(i.preco)}` }));

  const registrar = async () => {
    const ok = await executar(async () => {
      if (Number.isNaN(total)) throw new Error("Confira o valor dos itens. Use o formato 60,00.");
      await api("/painel/vendas", {
        id, agendamento: atendimento?.id, cliente, forma,
        itens: itens.map((i) => ({ tipo: i.tipo, id: i.id, qtd: i.qtd, valor: centavos(i.valor), barbeiro: Number(i.barbeiro) || null })),
      });
    }, "Pagamento registrado.");
    if (ok) aoConcluir();
  };
  return (
    <Modal
      open
      onOpenChange={(aberto) => !aberto && aoFechar()}
      dismissible={false}
      size="lg"
      className="[--lg-modal-width:640px]"
      title={atendimento ? `Receber de ${atendimento.cliente_nome}` : "Venda avulsa"}
      footer={<><Modal.Close>Cancelar</Modal.Close><Button variant="filled" loading={ocupado} onClick={registrar}>Receber{total > 0 && ` ${reais(total)}`}</Button></>}
    >
      <div className="grid gap-4">
        <p className="text-sm text-cinza">
          Registra o pagamento já feito no balcão, não cobra do cliente.{atendimento && " Também marca que ele compareceu."}
        </p>
        {!atendimento && <Campo rotulo="Cliente (opcional)" maxLength={120} value={cliente} onValueChange={setCliente} />}

        {itens.length > 0 && (
          <ul className="border-t border-linha">
            {itens.map((i, n) => (
              <li key={n} className="grid gap-2 border-b border-linha py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">{i.nome}</span>
                  <button type="button" className="acao" aria-label={`Remover ${i.nome}`} onClick={() => setItens(itens.filter((_, k) => k !== n))}>Remover</button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_8rem_auto]">
                  <label className="col-span-2 grid gap-1.5 text-sm font-medium sm:col-span-1">
                    {i.tipo === "servico" ? "Quem fez" : "Quem vendeu"}
                    <Select
                      aria-label={`${i.tipo === "servico" ? "Quem fez" : "Quem vendeu"} ${i.nome}`}
                      items={[{ value: "", label: i.tipo === "servico" ? "Escolha o barbeiro" : "Sem barbeiro" }, ...barbeiros]}
                      value={i.barbeiro}
                      onValueChange={(barbeiro) => mudar(n, { barbeiro })}
                    />
                  </label>
                  <Campo
                    rotulo="Valor unitário" className="min-w-0" aria-label={`Valor unitário de ${i.nome}`} inputMode="decimal"
                    value={i.valor} onValueChange={(valor) => mudar(n, { valor })}
                  />
                  <div className="grid content-start gap-1.5 text-sm font-medium">
                    Quantidade
                    <div className="flex items-center gap-3">
                      <Stepper aria-label={`Quantidade de ${i.nome}`} min={1} max={99} value={i.qtd} onValueChange={(qtd) => mudar(n, { qtd })} />
                      <span className="text-base tabular-nums" aria-live="polite">{i.qtd}</span>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Combobox
            aria-label="Adicionar serviço" placeholder="Adicionar serviço" empty="Nada encontrado" filter={(i, busca) => semAcento(i.label!).includes(semAcento(busca.trim()))}
            items={opcoes(loja.servicos)} value={null} onValueChange={incluir("servico", loja.servicos)}
          />
          <Combobox
            aria-label="Adicionar produto" placeholder="Adicionar produto" empty="Nada encontrado" filter={(i, busca) => semAcento(i.label!).includes(semAcento(busca.trim()))}
            items={opcoes(produtos)} value={null} onValueChange={incluir("produto", produtos)}
          />
        </div>

        <p className="flex items-baseline justify-between gap-4 text-xl font-semibold">
          Total <span className="tabular-nums">{Number.isNaN(total) ? "Confira os valores" : reais(total)}</span>
        </p>
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Como o cliente pagou</span>
          <SegmentedControl
            aria-label="Como o cliente pagou" className="justify-self-start max-sm:[--lg-tab-width:72px]!"
            items={Object.entries(FORMAS).map(([value, label]) => ({ value, label }))} value={forma} onValueChange={(f) => (setForma(f), setErro(""))}
          />
        </div>
        {forma === "dinheiro" && (
          <div className="grid items-end gap-3 sm:grid-cols-2">
            <Campo rotulo="Recebido (opcional)" inputMode="decimal" placeholder="0,00" value={recebido} onValueChange={setRecebido} />
            <p role="status" className="pb-2 text-lg font-medium">
              {recebido && (Number.isNaN(troco) ? "Confira o valor recebido." : troco < 0 ? `Faltam ${reais(-troco)}` : `Troco: ${reais(troco)}`)}
            </p>
          </div>
        )}
        <Erro>{erro}</Erro>
      </div>
    </Modal>
  );
}

function Movimento({ tipo, aoFechar }: { tipo: "sangria" | "suprimento"; aoFechar: () => void }) {
  const [id] = useState(Date.now); // como na venda: enviar de novo não pode gravar outro
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const { ocupado, erro, executar } = useAcao();
  const form = useId();
  const sangria = tipo === "sangria";
  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await executar(async () => {
      const v = centavos(valor);
      if (!(v > 0)) throw new Error("Informe o valor, como 50,00.");
      await api("/painel/caixa/movimento", { id, tipo, valor: v, descricao });
    }, sangria ? "Sangria registrada." : "Suprimento registrado.");
    if (ok) aoFechar();
  };
  return (
    <Modal
      open
      onOpenChange={(aberto) => !aberto && aoFechar()}
      size="lg"
      title={sangria ? "Sangria" : "Suprimento"}
      footer={<><Modal.Close>Cancelar</Modal.Close><Button type="submit" form={form} variant="filled" loading={ocupado}>{sangria ? "Retirar" : "Colocar"}</Button></>}
    >
      <form id={form} onSubmit={salvar} className="grid gap-4">
        <p className="text-sm text-cinza">
          {sangria ? "Dinheiro que sai da gaveta sem ser troco de venda, como um depósito no banco ou uma compra." : "Dinheiro que entra na gaveta sem ser venda, como um reforço de troco."}
        </p>
        <Campo rotulo="Valor" inputMode="decimal" placeholder="0,00" value={valor} onValueChange={setValor} />
        <Campo rotulo="Motivo" maxLength={120} value={descricao} onValueChange={setDescricao} />
        <Erro>{erro}</Erro>
      </form>
    </Modal>
  );
}

function Fechamento({ esperado, aoFechar }: { esperado: number; aoFechar: () => void }) {
  const [contado, setContado] = useState("");
  const [observacao, setObservacao] = useState("");
  const [resultado, setResultado] = useState<{ esperado: number; contado: number; diferenca: number } | null>(null);
  const { ocupado, erro, executar } = useAcao();
  const form = useId();
  const valor = centavos(contado);
  const salvar = (e: FormEvent) => {
    e.preventDefault();
    executar(async () => {
      if (Number.isNaN(valor)) throw new Error("Informe o valor contado, como 350,00.");
      setResultado(await api("/painel/caixa/fechar", { contado: valor, observacao }));
    });
  };
  return (
    <Modal
      open
      onOpenChange={(aberto) => !aberto && aoFechar()}
      size="lg"
      title={resultado ? "Caixa fechado" : "Fechar caixa"}
      footer={resultado
        ? <Modal.Close variant="filled">Concluir</Modal.Close>
        : <><Modal.Close>Cancelar</Modal.Close><Button type="submit" form={form} variant="filled" loading={ocupado}>Fechar caixa</Button></>}
    >
      {resultado ? (
        <div role="status" className="grid gap-3">
          <p className="text-2xl font-semibold">{resultado.diferenca ? diferenca(resultado.diferenca) : "O caixa bateu certo."}</p>
          <p className="text-cinza">Esperado {reais(resultado.esperado)}, contado {reais(resultado.contado)}.</p>
        </div>
      ) : (
        <form id={form} onSubmit={salvar} className="grid gap-4">
          <p className="flex justify-between gap-4 text-lg">Esperado em dinheiro <strong className="tabular-nums">{reais(esperado)}</strong></p>
          <Campo rotulo="Valor contado" dica="Conte só o dinheiro da gaveta, com o troco." inputMode="decimal" placeholder="0,00" value={contado} onValueChange={setContado} />
          <p role="status" className="min-h-7 text-lg font-medium">{!Number.isNaN(valor) && diferenca(valor - esperado)}</p>
          <Texto rotulo="Observação (opcional)" linhas={2} max={300} valor={observacao} aoMudar={setObservacao} />
          <Erro>{erro}</Erro>
        </form>
      )}
    </Modal>
  );
}

function Estorno({ venda, aoFechar, aoConcluir }: { venda: Vendida; aoFechar: () => void; aoConcluir: () => void }) {
  const { ocupado, erro, executar } = useAcao();
  const estornar = async () => (await executar(() => api(`/painel/vendas/${venda.id}/estornar`, {}), "Venda estornada.")) && aoConcluir();
  return (
    <Dialog
      open
      onOpenChange={(aberto) => !aberto && aoFechar()}
      title={`Estornar a venda de ${reais(venda.total)}?`}
      description={`${venda.cliente_nome || "Sem nome"}, ${venda.itens}, ${FORMAS[venda.forma]}. Ela sai dos totais e não volta. Devolva o valor ao cliente no balcão. Se ele não foi atendido, corrija também a presença na Agenda.`}
      actions={<><Button onClick={aoFechar}>Cancelar</Button><Button destructive loading={ocupado} onClick={estornar}>Estornar</Button></>}
    >
      {erro && <div className="mt-3"><Erro>{erro}</Erro></div>}
    </Dialog>
  );
}
