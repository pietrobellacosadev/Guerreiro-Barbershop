import { Button, Dialog } from "glisse";
import * as m from "motion/react-m";
import { type FormEvent, useId, useRef, useState } from "react";
import { somaDias } from "../../compartilhado/regras.ts";
import { api, centavos, dataCurta, diaSemana, hoje, mesLongo, reais, useApi, useGlobal } from "../comum/api.ts";
import { Campo, Carregando, Erro, useAcao, Vazio } from "../comum/ui.tsx";
import { diferenca, FORMAS } from "./Caixa.tsx";
import { barras, calor, colunas, Grafico } from "./Grafico.tsx";

type Periodo = { de: string; ate: string };
type Resumo = { faturamento: number; vendas: number; comissoes: number; despesas: number; presencas: number; faltas: number; desistencias: number };
type Barbeiro = {
  id: number; nome: string; comissao_servico: number; comissao_produto: number; servicos: number; produtos: number; comissao: number; a_pagar: number; presencas: number; ausencias: number;
};
type Despesa = { id: number; data: string; categoria: string; descricao: string; valor: number };
type Resposta = {
  resumo: Resumo; anterior: Resumo; barbeiros: Barbeiro[]; despesas: Despesa[];
  porDia: { dia: string; servicos: number | null; produtos: number | null }[];
  presenca: { dia: string; presencas: number; faltas: number; desistencias: number }[];
  formas: { forma: string; total: number; vendas: number }[];
  servicos: { nome: string; qtd: number; total: number }[];
  horas: { dia: number; hora: number; n: number }[];
  caixas: { id: number; fechado_em: string; esperado: number; contado: number; observacao: string; fechado_por: string }[];
};

const reaisCurto = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const curto = (c: number) => reaisCurto.format(c / 100);
const porcento = (n: number) => n.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const soma = <T,>(lista: T[], valor: (i: T) => number | null) => lista.reduce((t, i) => t + (valor(i) ?? 0), 0);

export function Financeiro() {
  const { loja } = useGlobal();
  const h = hoje();
  const [periodo, setPeriodo] = useState<Periodo>({ de: somaDias(h, -29), ate: h });
  const [campos, setCampos] = useState(periodo); // o que está nos campos, talvez com a data pela metade
  const { dados, erro, carregando, recarregar } = useApi<Resposta>(`/painel/financeiro?de=${periodo.de}&ate=${periodo.ate}`);
  // Enquanto recarrega, a tela mostra os dados do período anterior: datas dos gráficos e pagamentos seguem esses dados.
  const mostrado = useRef(periodo);
  if (!carregando && !erro) mostrado.current = periodo;

  const mudar = (novo: Periodo) => {
    setCampos(novo);
    if (novo.de >= "2000" && novo.ate >= novo.de) setPeriodo(novo);
  };
  const atalhos = { Hoje: h, "7 dias": somaDias(h, -6), "30 dias": somaDias(h, -29), "Este mês": `${h.slice(0, 7)}-01`, "90 dias": somaDias(h, -89) };
  return (
    <div className="grid gap-4">
      <h1 className="font-titulo text-4xl">Financeiro</h1>
      {loja.demo ? <p className="rounded-xl border border-linha px-3 py-2 text-sm">Demonstração: os números desta tela são fictícios.</p> : null}
      <div role="group" aria-label="Período" className="cartao grid items-end gap-x-6 gap-y-4 lg:grid-cols-[1fr_22rem]">
        <div className="grid gap-1.5">
          <p className="text-sm font-medium">Período</p>
          <div className="grid grid-cols-5 rounded-full border border-linha p-0.5">
            {Object.entries(atalhos).map(([nome, de]) => {
              const escolhido = campos.de === de && campos.ate === h;
              return (
                <button
                  key={nome} type="button" className={`relative min-h-8.5 rounded-full text-xs font-medium sm:text-sm ${escolhido ? "text-fundo" : "hover:bg-tinta/10"}`}
                  aria-pressed={escolhido} onClick={() => mudar({ de, ate: h })}
                >
                  {escolhido && <m.span layoutId="periodo" className="absolute inset-0 rounded-full bg-tinta" />}
                  <span className="relative">{nome}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid gap-3 min-[22rem]:grid-cols-2">
          <Campo rotulo="De" type="date" value={campos.de} onValueChange={(de) => mudar({ ...campos, de })} />
          <Campo rotulo="Até" type="date" value={campos.ate} onValueChange={(ate) => mudar({ ...campos, ate })} />
        </div>
        {campos !== periodo && <p className="text-sm text-cinza lg:col-span-2">Preencha as duas datas. A final não pode ser antes da inicial.</p>}
      </div>
      <Erro>{erro}</Erro>
      {dados ? (
        <div aria-busy={carregando} className={`grid gap-4 transition-opacity motion-reduce:transition-none ${carregando || (erro && mostrado.current !== periodo) ? "opacity-50" : ""}`}>
          <Indicadores atual={dados.resumo} anterior={dados.anterior} />
          <Graficos dados={dados} periodo={mostrado.current} />
          <Barbeiros barbeiros={dados.barbeiros} periodo={mostrado.current} recarregar={recarregar} />
          {!!loja.caixa && <Despesas despesas={dados.despesas} periodo={mostrado.current} recarregar={recarregar} />}
          {!!loja.caixa && <Fechamentos caixas={dados.caixas} />}
        </div>
      ) : !erro && <Carregando />}
    </div>
  );
}

function Indicadores({ atual, anterior }: { atual: Resumo; anterior: Resumo }) {
  const { caixa, comissao } = useGlobal().loja;
  const ausencias = (r: Resumo) => r.faltas + r.desistencias;
  const taxa = ausencias(atual) / (atual.presencas + ausencias(atual) || 1);
  const itens: { nome: string; valor: (r: Resumo) => number; texto?: (n: number) => string; subirERuim?: true }[] = [
    { nome: "Faturamento", valor: (r) => r.faturamento },
    { nome: "Atendimentos", valor: (r) => r.presencas, texto: (n) => n.toLocaleString("pt-BR") },
    { nome: "Ticket médio", valor: (r) => (r.vendas ? r.faturamento / r.vendas : 0) },
    ...(comissao ? [{ nome: "Comissões", valor: (r: Resumo) => r.comissoes, subirERuim: true as const }] : []),
    ...(caixa ? [
      { nome: "Despesas", valor: (r: Resumo) => r.despesas, subirERuim: true as const },
      { nome: "Resultado", valor: (r: Resumo) => r.faturamento - (comissao ? r.comissoes : 0) - r.despesas },
    ] : []),
    { nome: "Faltas e desistências", valor: ausencias, texto: (n) => `${n.toLocaleString("pt-BR")} (${porcento(taxa)})`, subirERuim: true },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {itens.map(({ nome, valor, texto = reais, subirERuim }) => {
        const antes = valor(anterior);
        const variacao = antes ? (valor(atual) - antes) / Math.abs(antes) : 0;
        const cor = !variacao ? "text-cinza" : variacao > 0 === !subirERuim ? "text-bom" : "text-ruim";
        return (
          <div key={nome} className="cartao">
            <dt className="text-sm text-cinza">{nome}</dt>
            <dd className="mt-1 text-lg font-semibold sm:text-2xl">{texto(valor(atual))}</dd>
            <dd className="mt-1 text-xs text-cinza">
              {antes ? (
                <>
                  <span className={`font-medium ${cor}`}>
                    <span aria-hidden>{variacao > 0 ? "▲ " : variacao < 0 ? "▼ " : ""}</span>{variacao > 0 && "+"}{porcento(variacao)}
                  </span> vs. período anterior
                </>
              ) : "sem comparação"}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Com o caixa desligado, o faturamento é o dos atendimentos: sem produtos e sem forma de pagamento. */
function Graficos({ dados, periodo }: { dados: Resposta; periodo: Periodo }) {
  const { caixa } = useGlobal().loja;
  const dias: string[] = [];
  for (let d = periodo.de; d <= periodo.ate; d = somaDias(d, 1)) dias.push(d);
  const porMes = dias.length > 92;
  const chave = (d: string) => (porMes ? d.slice(0, 7) : d);
  const grupos = [...new Set(dias.map(chave))];
  const nomes = grupos.map((g) => (porMes ? `${mesLongo(`${g}-01`)} de ${g.slice(0, 4)}` : `${diaSemana(g)}, ${dataCurta(g)}`));
  const curtos = grupos.map((g) => (porMes ? mesLongo(`${g}-01`).slice(0, 3) : dataCurta(g)));
  const somar = <T extends { dia: string }>(linhas: T[], valor: (l: T) => number | null) => grupos.map((g) => soma(linhas.filter((l) => chave(l.dia) === g), valor));

  const servicos = somar(dados.porDia, (l) => l.servicos);
  const produtos = somar(dados.porDia, (l) => l.produtos);
  const vieram = somar(dados.presenca, (l) => l.presencas);
  const faltas = somar(dados.presenca, (l) => l.faltas);
  const desistencias = somar(dados.presenca, (l) => l.desistencias);
  const inteiro = (n: number) => n.toLocaleString("pt-BR");

  const barbeiros = dados.barbeiros.map((b) => ({ nome: b.nome, valor: b.servicos + b.produtos }));
  const semBarbeiro = dados.resumo.faturamento - soma(barbeiros, (b) => b.valor);
  if (semBarbeiro) barbeiros.push({ nome: "Sem barbeiro", valor: semBarbeiro });
  const formas = dados.formas.map((f) => ({ nome: FORMAS[f.forma], valor: f.total, vendas: f.vendas }));
  const mais = dados.servicos.map((s) => ({ nome: s.nome, valor: s.total, qtd: s.qtd }));

  const semana = [1, 2, 3, 4, 5, 6, 0].filter((d) => d || dados.horas.some((x) => x.dia === 0));
  const todas = dados.horas.map((x) => x.hora);
  const horas = todas.length ? Array.from({ length: Math.max(...todas) - Math.min(...todas) + 1 }, (_, n) => Math.min(...todas) + n) : [];
  const cheios = semana.map((d) => horas.map((hora) => dados.horas.find((x) => x.dia === d && x.hora === hora)?.n ?? 0));
  const pico = dados.horas.reduce((a, b) => (b.n > a.n ? b : a), { dia: 0, hora: 0, n: 0 });

  const unidade = porMes ? "mês" : "dia";
  const coluna = porMes ? "Mês" : "Dia";
  const maior = (valores: number[]) => valores.indexOf(Math.max(...valores));
  const totais = servicos.map((s, i) => s + produtos[i]);
  const ranking = (itens: { nome: string; valor: number }[]) => itens.map((i) => `${i.nome}: ${reais(i.valor)}`).join("; ");
  const altura = (itens: unknown[]) => itens.length * 34;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Grafico
        titulo={`Faturamento por ${unidade}`}
        resumo={`Total de ${reais(soma(totais, (t) => t))}. Maior valor em ${nomes[maior(totais)]}: ${reais(Math.max(...totais))}.`}
        opcao={colunas(nomes, curtos, [{ nome: "Serviços", valores: servicos }, ...(caixa ? [{ nome: "Produtos", valores: produtos }] : [])], reais, curto)}
        cabecalho={caixa ? [coluna, "Serviços", "Produtos", "Total"] : [coluna, "Total"]}
        linhas={soma(totais, (t) => t) ? nomes.map((n, i) => [n, ...(caixa ? [reais(servicos[i]), reais(produtos[i])] : []), reais(totais[i])]) : []}
      />
      <Grafico
        titulo={`Presença por ${unidade}`}
        resumo={`${inteiro(soma(vieram, (n) => n))} compareceram, ${inteiro(soma(faltas, (n) => n))} faltaram e ${inteiro(soma(desistencias, (n) => n))} desistiram.`}
        opcao={colunas(nomes, curtos, [{ nome: "Compareceu", valores: vieram }, { nome: "Faltou", valores: faltas }, { nome: "Desistiu", valores: desistencias }], inteiro, inteiro)}
        cabecalho={[coluna, "Compareceu", "Faltou", "Desistiu"]}
        linhas={dados.presenca.length ? nomes.map((n, i) => [n, inteiro(vieram[i]), inteiro(faltas[i]), inteiro(desistencias[i])]) : []}
      />
      <Grafico
        titulo="Faturamento por barbeiro" resumo={ranking(barbeiros)} altura={altura(barbeiros)} opcao={barras("Faturamento", barbeiros, reais)}
        cabecalho={["Barbeiro", "Faturamento"]} linhas={barbeiros.some((b) => b.valor) ? barbeiros.map((b) => [b.nome, reais(b.valor)]) : []}
      />
      {!!caixa && <Grafico
        titulo="Formas de pagamento" resumo={ranking(formas)} altura={altura(formas)} opcao={barras("Recebido", formas, reais)}
        cabecalho={["Forma", "Vendas", "Total"]} linhas={formas.map((f) => [f.nome, inteiro(f.vendas), reais(f.valor)])}
      />}
      <Grafico
        titulo="Serviços que mais faturam" resumo={ranking(mais)} altura={altura(mais)} opcao={barras("Faturamento", mais, reais)}
        cabecalho={["Serviço", "Quantidade", "Total"]} linhas={mais.map((s) => [s.nome, inteiro(s.qtd), reais(s.valor)])}
      />
      <Grafico
        titulo="Horários mais cheios" resumo={`Pico: ${SEMANA[pico.dia]} às ${pico.hora}h, com ${inteiro(pico.n)} atendimentos no período.`}
        opcao={calor(semana.map((d) => SEMANA[d]), horas.map((x) => `${x}h`), cheios, "atendimentos")}
        cabecalho={["Dia", ...horas.map((x) => `${x}h`)]} linhas={horas.length ? semana.map((d, y) => [SEMANA[d], ...cheios[y].map(inteiro)]) : []}
      />
    </div>
  );
}

const percentual = (s: string) => (/^\d{1,3}([.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(",", ".")) : NaN);

/** Com a comissão desligada, sobram as vendas e a presença de cada um. */
function Barbeiros({ barbeiros, periodo, recarregar }: { barbeiros: Barbeiro[]; periodo: Periodo; recarregar: () => Promise<void> }) {
  const { caixa, comissao } = useGlobal().loja;
  const acao = useAcao();
  const pagamento = useAcao();
  const [pagar, setPagar] = useState<number | null>(null);
  const escolhido = barbeiros.find((b) => b.id === pagar);
  const salvar = (b: Barbeiro, servico: string, produto: string) =>
    acao.executar(async () => {
      const novo = { comissao_servico: percentual(servico), comissao_produto: percentual(produto) };
      if (!(novo.comissao_servico <= 100 && novo.comissao_produto <= 100)) throw new Error(`Confira a comissão de ${b.nome}: use de 0 a 100, como 42,5.`);
      await api(`/painel/cadastros/barbeiros/${b.id}`, novo, "PUT");
      await recarregar();
    }, "Comissão atualizada.");
  const confirmar = async () => {
    if (await pagamento.executar(() => api(`/painel/comissoes/${pagar}/pagar`, { ate: periodo.ate, valor: escolhido!.a_pagar }), "Comissão marcada como paga.")) {
      setPagar(null);
    }
    recarregar(); // se entrou outra venda, a janela passa a mostrar o valor novo
  };
  const total = (valor: (b: Barbeiro) => number) => soma(barbeiros, valor);
  return (
    <section className="cartao min-w-0">
      <h2 className="text-2xl">{comissao ? "Comissões" : "Barbeiros"}</h2>
      <p className="mt-1 mb-3 text-sm text-cinza">{!caixa ? "O valor é o dos serviços marcados, somado quando o cliente comparece." : <>{!!comissao && "Mudar o percentual vale para as próximas vendas. As já registradas não mudam. A pagar soma tudo o que está em aberto até a data final, mesmo de antes do período. "}Produto vendido sem barbeiro não entra nesta tabela.</>}</p>
      <div className="overflow-x-auto">
        <table className="tabela">
          <thead>
            <tr>
              <th scope="col">Barbeiro</th><th scope="col" className="num">{caixa ? "Serviços" : "Faturamento"}</th>{!!caixa && <th scope="col" className="num">Produtos</th>}<th scope="col" className="num">Atendimentos</th>
              <th scope="col" className="num min-w-24 whitespace-normal">Faltas e desistências</th>
              {!!comissao && <><th scope="col" className="num">% serviço</th><th scope="col" className="num">% produto</th><th scope="col" className="num">Comissão</th><th scope="col" className="num">A pagar</th><th scope="col" aria-label="Pagamento" /></>}
            </tr>
          </thead>
          <tbody>
            {barbeiros.map((b) => (
              <Linha
                key={`${b.id} ${b.comissao_servico} ${b.comissao_produto}`} barbeiro={b} ocupado={acao.ocupado} salvar={salvar}
                pagar={async () => {
                  await recarregar(); // confirma o valor de agora, não o de quando a tela abriu
                  pagamento.setErro("");
                  setPagar(b.id);
                }}
              />
            ))}
          </tbody>
          <tfoot className="font-semibold">
            <tr>
              <th scope="row">Total</th><td className="num">{reais(total((b) => b.servicos))}</td>{!!caixa && <td className="num">{reais(total((b) => b.produtos))}</td>}
              <td className="num">{total((b) => b.presencas).toLocaleString("pt-BR")}</td><td className="num">{total((b) => b.ausencias)}</td>
              {!!comissao && <><td /><td /><td className="num">{reais(total((b) => b.comissao))}</td><td className="num">{reais(total((b) => b.a_pagar))}</td><td /></>}
            </tr>
          </tfoot>
        </table>
      </div>
      {acao.erro && <div className="mt-3"><Erro>{acao.erro}</Erro></div>}
      {escolhido && (
        <Dialog
          open
          onOpenChange={(aberto) => !aberto && setPagar(null)}
          title={`Marcar ${reais(escolhido.a_pagar)} como pagos?`}
          description={`Comissão de ${escolhido.nome}, tudo em aberto até ${dataCurta(periodo.ate)}. Só registra o pagamento, e não dá para desfazer.`}
          actions={<><Button onClick={() => setPagar(null)}>Cancelar</Button><Button variant="filled" loading={pagamento.ocupado} onClick={confirmar}>Marcar como paga</Button></>}
        >
          {pagamento.erro && <div className="mt-3"><Erro>{pagamento.erro}</Erro></div>}
        </Dialog>
      )}
    </section>
  );
}

function Linha({ barbeiro: b, ocupado, salvar, pagar }: { barbeiro: Barbeiro; ocupado: boolean; salvar: (b: Barbeiro, servico: string, produto: string) => void; pagar: () => void }) {
  const { caixa, comissao } = useGlobal().loja;
  const inicial = [b.comissao_servico, b.comissao_produto].map((n) => String(n).replace(".", ","));
  const [servico, setServico] = useState(inicial[0]);
  const [produto, setProduto] = useState(inicial[1]);
  const mudou = servico !== inicial[0] || produto !== inicial[1];
  const campo = (rotulo: string, valor: string, mudar: (v: string) => void) => (
    <input
      aria-label={`${rotulo} de ${b.nome}, em %`} inputMode="decimal" maxLength={6} value={valor} onChange={(e) => mudar(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && mudou && salvar(b, servico, produto)}
      className="min-h-9 w-16 rounded-lg border border-linha bg-tinta/5 px-2 text-right text-base tabular-nums"
    />
  );
  return (
    <tr>
      <th scope="row" className="border-linha/60 text-tinta">{b.nome}</th>
      <td className="num">{reais(b.servicos)}</td>{!!caixa && <td className="num">{reais(b.produtos)}</td>}<td className="num">{b.presencas}</td><td className="num">{b.ausencias}</td>
      {!!comissao && <>
        <td className="num">{campo("Comissão de serviço", servico, setServico)}</td><td className="num">{campo("Comissão de produto", produto, setProduto)}</td>
        <td className="num">{reais(b.comissao)}</td><td className="num font-semibold">{reais(b.a_pagar)}</td>
        <td className="num">
          {mudou ? <button type="button" className="acao" disabled={ocupado} aria-label={`Salvar comissão de ${b.nome}`} onClick={() => salvar(b, servico, produto)}>Salvar</button>
            : b.a_pagar > 0 ? <button type="button" className="acao" aria-label={`Pagar a comissão de ${b.nome}`} onClick={pagar}>Pagar</button>
            : b.comissao > 0 && "Paga"}
        </td>
      </>}
    </tr>
  );
}

const CATEGORIAS = ["Aluguel", "Energia e água", "Produtos", "Internet", "Salários", "Impostos", "Manutenção", "Divulgação"];

function Despesas({ despesas, periodo, recarregar }: { despesas: Despesa[]; periodo: Periodo; recarregar: () => Promise<void> }) {
  const nova = { data: hoje(), categoria: "", descricao: "", valor: "" };
  const [form, setForm] = useState(nova);
  const [apagar, setApagar] = useState<Despesa | null>(null);
  const envio = useAcao();
  const remocao = useAcao();
  const lista = useId();
  const mudar = (campo: keyof typeof nova) => (valor: string) => setForm({ ...form, [campo]: valor });
  const adicionar = async (e: FormEvent) => {
    e.preventDefault();
    const fora = form.data < periodo.de || form.data > periodo.ate;
    const ok = await envio.executar(async () => {
      const valor = centavos(form.valor);
      if (!(valor > 0)) throw new Error("Informe o valor, como 150,00.");
      await api("/painel/cadastros/despesas", { ...form, valor });
    }, fora ? `Despesa de ${dataCurta(form.data)} registrada, fora do período mostrado.` : "Despesa registrada.");
    if (!ok) return;
    setForm({ ...nova, data: form.data });
    recarregar();
  };
  const confirmar = async () => {
    if (await remocao.executar(() => api(`/painel/cadastros/despesas/${apagar!.id}`, undefined, "DELETE"), "Despesa apagada.")) {
      setApagar(null);
      recarregar();
    }
  };
  const categorias = [...new Set(despesas.map((d) => d.categoria))]
    .map((nome) => ({ nome, total: soma(despesas.filter((d) => d.categoria === nome), (d) => d.valor) })).sort((a, b) => b.total - a.total);
  return (
    <section className="cartao grid min-w-0 gap-4">
      <h2 className="text-2xl">Despesas</h2>
      <form onSubmit={adicionar} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[10rem_1fr_2fr_9rem_auto]">
        <Campo rotulo="Data" type="date" required min="2000-01-01" value={form.data} onValueChange={mudar("data")} />
        <Campo rotulo="Categoria" className="max-w-none!" list={lista} required maxLength={40} value={form.categoria} onValueChange={mudar("categoria")} />
        <datalist id={lista}>{[...new Set([...CATEGORIAS, ...categorias.map((c) => c.nome)])].map((c) => <option key={c} value={c} />)}</datalist>
        <Campo rotulo="Descrição" className="max-w-none!" required maxLength={120} value={form.descricao} onValueChange={mudar("descricao")} />
        <Campo rotulo="Valor" className="min-w-0" inputMode="decimal" placeholder="0,00" required value={form.valor} onValueChange={mudar("valor")} />
        <Button type="submit" size="lg" variant="filled" loading={envio.ocupado}>Adicionar</Button>
      </form>
      <Erro>{envio.erro}</Erro>
      {despesas.length ? (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_16rem]">
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead>
                <tr><th scope="col">Data</th><th scope="col">Categoria</th><th scope="col">Descrição</th><th scope="col" className="num">Valor</th><th scope="col" aria-label="Apagar" /></tr>
              </thead>
              <tbody>
                {despesas.map((d) => (
                  <tr key={d.id}>
                    <td className="tabular-nums">{dataCurta(d.data)}</td><td>{d.categoria}</td><td className="min-w-32">{d.descricao}</td><td className="num">{reais(d.valor)}</td>
                    <td className="num">
                      <button type="button" className="acao" aria-label={`Apagar ${d.descricao}, ${reais(d.valor)}`} onClick={() => (remocao.setErro(""), setApagar(d))}>Apagar</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <table className="tabela">
            <thead><tr><th scope="col">Por categoria</th><th scope="col" className="num">Total</th></tr></thead>
            <tbody>{categorias.map((c) => <tr key={c.nome}><th scope="row" className="border-linha/60 font-normal">{c.nome}</th><td className="num">{reais(c.total)}</td></tr>)}</tbody>
            <tfoot className="font-semibold"><tr><th scope="row">Total</th><td className="num">{reais(soma(despesas, (d) => d.valor))}</td></tr></tfoot>
          </table>
        </div>
      ) : <Vazio>Nenhuma despesa neste período.</Vazio>}
      {apagar && (
        <Dialog
          open
          onOpenChange={(aberto) => !aberto && setApagar(null)}
          title="Apagar esta despesa?"
          description={`${apagar.descricao}, ${reais(apagar.valor)}, de ${dataCurta(apagar.data)}. Não dá para desfazer.`}
          actions={<><Button onClick={() => setApagar(null)}>Cancelar</Button><Button destructive loading={remocao.ocupado} onClick={confirmar}>Apagar</Button></>}
        >
          {remocao.erro && <div className="mt-3"><Erro>{remocao.erro}</Erro></div>}
        </Dialog>
      )}
    </section>
  );
}

const Fechamentos = ({ caixas }: { caixas: Resposta["caixas"] }) => (
  <section className="cartao min-w-0">
    <h2 className="mb-3 text-2xl">Fechamentos de caixa</h2>
    {caixas.length ? (
      <div className="overflow-x-auto">
        <table className="tabela">
          <thead>
            <tr>
              <th scope="col">Fechado em</th><th scope="col">Por</th><th scope="col" className="num">Esperado</th><th scope="col" className="num">Contado</th>
              <th scope="col">Diferença</th><th scope="col">Observação</th>
            </tr>
          </thead>
          <tbody>
            {caixas.map((c) => (
              <tr key={c.id}>
                <td className="whitespace-nowrap tabular-nums">{dataCurta(c.fechado_em)} {c.fechado_em.slice(11)}</td>
                <td>{c.fechado_por}</td><td className="num">{reais(c.esperado)}</td><td className="num">{reais(c.contado)}</td>
                <td className={`whitespace-nowrap ${c.contado === c.esperado ? "text-cinza" : "font-medium"}`}>{diferenca(c.contado - c.esperado)}</td><td className="min-w-40">{c.observacao}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : <Vazio>Nenhum caixa fechado neste período.</Vazio>}
    {caixas.length === 31 && <p className="mt-3 text-sm text-cinza">Mostrando os 31 mais recentes.</p>}
  </section>
);
