import type { D1Database } from "@cloudflare/workers-types";
import { Hono } from "hono";
import { type App, chave, corpo, dia, eu, exige, falha, inteiro, texto } from "./comum.ts";
import { PONTOS_DA_VISITA } from "./painel.ts";
import { agora, comissao, saldoCaixa, somaDias } from "../compartilhado/regras.ts";

/** Caixa do dia, comissões e resultado. Só registra o que foi pago no balcão: nenhum dado de cartão passa por aqui. */
export const financeiro = new Hono<App>();
const balcao = exige("recepcao", "dono");
const dono = exige("dono");
const FORMAS = ["dinheiro", "pix", "debito", "credito"];

// O dinheiro que deve estar na gaveta. Também usado dentro dos comandos que não podem confiar numa leitura anterior.
const ESPERADO = `(caixas.troco + (SELECT coalesce(sum(total), 0) FROM vendas WHERE caixa_id = caixas.id AND forma = 'dinheiro' AND estornada_em = '')
  + (SELECT coalesce(sum(CASE tipo WHEN 'suprimento' THEN valor ELSE -valor END), 0) FROM movimentos WHERE caixa_id = caixas.id))`;

async function caixaAberto(db: D1Database) {
  const c = await db.prepare(
    `SELECT c.id, c.aberto_em, c.troco, u.nome AS aberto_por,
     (SELECT coalesce(sum(total), 0) FROM vendas WHERE caixa_id = c.id AND forma = 'dinheiro' AND estornada_em = '') AS dinheiro,
     (SELECT coalesce(sum(valor), 0) FROM movimentos WHERE caixa_id = c.id AND tipo = 'suprimento') AS suprimentos,
     (SELECT coalesce(sum(valor), 0) FROM movimentos WHERE caixa_id = c.id AND tipo = 'sangria') AS sangrias
     FROM caixas c JOIN usuarios u ON u.id = c.aberto_por WHERE c.fechado_em = ''`,
  ).first<{ id: number; aberto_em: string; troco: number; aberto_por: string; dinheiro: number; suprimentos: number; sangrias: number }>();
  return c && { ...c, esperado: saldoCaixa(c) };
}
/** O caixa esquecido aberto juntaria dois dias num fechamento só. */
const exigeCaixa = async (db: D1Database) => {
  const c = (await caixaAberto(db)) ?? falha(409, "Abra o caixa antes de registrar.");
  if (c.aberto_em < agora().slice(0, 10)) falha(409, "O caixa de outro dia ainda está aberto. Feche e abra outro.");
};

financeiro.get("/caixa", balcao, async (c) => {
  const db = c.env.DB;
  const caixa = await caixaAberto(db);
  const [vendas, movimentos, receber, produtos] = await db.batch([
    db.prepare(
      `SELECT v.id, v.cliente_nome, v.forma, v.total, v.criado_em, v.estornada_em, (SELECT group_concat(nome, ' + ') FROM venda_itens WHERE venda_id = v.id) AS itens
       FROM vendas v WHERE caixa_id = ? ORDER BY v.criado_em DESC, v.rowid DESC`,
    ).bind(caixa?.id ?? 0),
    db.prepare("SELECT id, tipo, valor, descricao, criado_em FROM movimentos WHERE caixa_id = ? ORDER BY id DESC").bind(caixa?.id ?? 0),
    db.prepare(
      `SELECT a.id, a.cliente_nome, a.barbeiro_id, b.nome AS barbeiro, a.inicio, a.status,
       (SELECT json_group_array(json_object('id', servico_id, 'nome', nome, 'valor', preco)) FROM agendamento_servicos WHERE agendamento_id = a.id) AS servicos
       FROM agendamentos a JOIN barbeiros b ON b.id = a.barbeiro_id WHERE a.inicio >= ?1 AND a.inicio < ?2 AND a.inicio >= (SELECT substr(aberto_em, 1, 10) FROM caixas ORDER BY id LIMIT 1)
       AND (a.status = 'concluido' OR (a.status = 'confirmado' AND a.inicio >= ?3)) AND NOT EXISTS (SELECT 1 FROM vendas WHERE agendamento_id = a.id AND estornada_em = '') ORDER BY a.inicio`,
    ).bind(somaDias(agora().slice(0, 10), -7), somaDias(agora().slice(0, 10), 1), agora().slice(0, 10)), // quem veio e não pagou fica uma semana na lista. shortcut: antes do primeiro caixa nada entra, mas o período de um caixa desligado e religado entra; guardar a data de religar se isso incomodar
    db.prepare("SELECT id, nome, preco FROM produtos WHERE ativo = 1 ORDER BY nome"),
  ]);
  return c.json({
    caixa, vendas: vendas.results, movimentos: movimentos.results, produtos: produtos.results,
    receber: (receber.results as any[]).map((r) => ({ ...r, servicos: JSON.parse(r.servicos) })),
  });
});

financeiro.post("/caixa/abrir", balcao, async (c) => {
  const troco = inteiro((await corpo(c)).troco, "Troco");
  const r = await c.env.DB.prepare("INSERT INTO caixas (aberto_em, aberto_por, troco) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(agora(), eu(c).id, troco).run();
  if (!r.meta.changes) falha(409, "Já existe um caixa aberto.");
  return c.json({ ok: true }, 201);
});

financeiro.post("/caixa/movimento", balcao, async (c) => {
  const d = await corpo(c);
  await exigeCaixa(c.env.DB);
  const tipo = d.tipo === "suprimento" ? "suprimento" : "sangria";
  const r = await c.env.DB.prepare(
    `INSERT INTO movimentos (id, caixa_id, tipo, valor, descricao, criado_em)
     SELECT ?5, id, ?1, ?2, ?3, ?4 FROM caixas WHERE fechado_em = '' AND (?1 = 'suprimento' OR ?2 <= ${ESPERADO}) ON CONFLICT DO NOTHING`,
  ).bind(tipo, inteiro(d.valor, "Valor", 1), texto(d.descricao, "o motivo", 120), agora(), d.id === undefined ? null : inteiro(d.id, "Movimento", 1, Number.MAX_SAFE_INTEGER)).run();
  if (!r.meta.changes) falha(409, "Não há esse valor em dinheiro no caixa, ou o movimento já foi registrado. Confira a lista.");
  return c.json({ ok: true }, 201);
});

financeiro.post("/caixa/fechar", balcao, async (c) => {
  const d = await corpo(c);
  const contado = inteiro(d.contado, "Valor contado");
  const r = await c.env.DB.prepare(`UPDATE caixas SET fechado_em = ?, fechado_por = ?, esperado = ${ESPERADO}, contado = ?, observacao = ? WHERE fechado_em = '' RETURNING esperado`)
    .bind(agora(), eu(c).id, contado, texto(d.observacao, "a observação", 300, false)).first<{ esperado: number }>();
  if (!r) falha(409, "Não há caixa aberto. Ele pode ter sido fechado em outro computador.");
  return c.json({ esperado: r.esperado, contado, diferenca: contado - r.esperado });
});

financeiro.post("/vendas", balcao, async (c) => {
  const d = await corpo(c);
  const db = c.env.DB;
  const forma = String(d.forma);
  if (!FORMAS.includes(forma)) falha(400, "Escolha como o cliente pagou.");
  const itens = (Array.isArray(d.itens) ? d.itens : []).map((i) => ({
    tipo: i?.tipo === "produto" ? ("produto" as const) : ("servico" as const),
    id: inteiro(i?.id, "Item", 1),
    qtd: inteiro(i?.qtd, "Quantidade", 1, 99),
    valor: inteiro(i?.valor, "Valor do item"), // unitário: a recepção pode ajustar o preço "a partir de"
    barbeiro: i?.barbeiro ? inteiro(i.barbeiro, "Barbeiro", 1) : null,
  }));
  if (!itens.length || itens.length > 20) falha(400, "Inclua de 1 a 20 itens na venda.");
  if (itens.some((i) => i.tipo === "servico" && !i.barbeiro)) falha(400, "Informe quem fez cada serviço.");
  await exigeCaixa(db);

  const [s, p, b, a] = await db.batch<any>([
    db.prepare("SELECT id, nome FROM servicos"),
    db.prepare("SELECT id, nome FROM produtos"),
    db.prepare("SELECT b.id, b.comissao_servico * l.comissao AS comissao_servico, b.comissao_produto * l.comissao AS comissao_produto FROM barbeiros b, loja l"), // desligada, dá 0
    db.prepare("SELECT id, cliente_nome FROM agendamentos WHERE id = ? AND status IN ('confirmado', 'concluido') AND inicio < ?").bind(d.agendamento ?? "", somaDias(agora().slice(0, 10), 1)),
  ]);
  const agendamento = a.results[0];
  if (d.agendamento && !agendamento) falha(409, "Esse atendimento não pode ser recebido. Confira a presença.");

  const linhas = itens.map((i) => {
    const nome = (i.tipo === "servico" ? s : p).results.find((l) => l.id === i.id)?.nome ?? falha(400, "Item não encontrado.");
    const barbeiro = i.barbeiro ? (b.results.find((l) => l.id === i.barbeiro) ?? falha(400, "Barbeiro não encontrado.")) : null;
    const valor = i.valor * i.qtd;
    return { ...i, nome, valor, comissao: barbeiro ? comissao(valor, i.tipo === "servico" ? barbeiro.comissao_servico : barbeiro.comissao_produto) : 0 };
  });
  const id = chave(d.id);
  const venda = [
    // Se o caixa fechar neste instante, nada entra, e os itens falham junto pela chave estrangeira.
    db.prepare("INSERT INTO vendas (id, caixa_id, agendamento_id, cliente_nome, forma, total, criado_em, criado_por) SELECT ?, id, ?, ?, ?, ?, ?, ? FROM caixas WHERE fechado_em = ''")
      .bind(id, agendamento?.id ?? null, agendamento?.cliente_nome ?? texto(d.cliente, "o cliente", 120, false), forma, linhas.reduce((t, l) => t + l.valor, 0), agora(), eu(c).id),
    ...linhas.map((l) =>
      db.prepare("INSERT INTO venda_itens (venda_id, tipo, nome, qtd, valor, barbeiro_id, comissao) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, l.tipo, l.nome, l.qtd, l.valor, l.barbeiro, l.comissao),
    ),
  ];
  // Quem pagou compareceu: marca a presença e credita os pontos junto.
  if (agendamento) venda.push(db.prepare("UPDATE agendamentos SET status = 'concluido' WHERE id = ?").bind(agendamento.id), db.prepare(PONTOS_DA_VISITA).bind(agora(), agendamento.id));
  try {
    await db.batch(venda);
  } catch (e) {
    if (String(e).includes("vendas.id")) falha(409, "Essa venda já foi registrada. Feche esta janela e confira em Vendas.");
    if (String(e).includes("UNIQUE")) falha(409, "Esse atendimento já foi recebido.");
    if (String(e).includes("FOREIGN KEY")) falha(409, "O caixa foi fechado agora. Abra outro para registrar.");
    throw e;
  }
  return c.json({ id }, 201);
});

financeiro.post("/vendas/:id/estornar", dono, async (c) => {
  const id = c.req.param("id");
  // Venda lançada por engano num horário que ainda não chegou: a presença criada por ela sai junto.
  const futuro = "(SELECT agendamento_id FROM vendas v JOIN agendamentos a ON a.id = v.agendamento_id WHERE v.id = ?1 AND v.estornada_em <> '' AND a.inicio > ?2 AND NOT EXISTS (SELECT 1 FROM vendas o WHERE o.agendamento_id = a.id AND o.estornada_em = ''))";
  const [r] = await c.env.DB.batch([c.env.DB.prepare(
    `UPDATE vendas SET estornada_em = ?1 WHERE id = ?2 AND estornada_em = '' AND caixa_id = (SELECT id FROM caixas WHERE fechado_em = '')
     AND NOT EXISTS (SELECT 1 FROM venda_itens WHERE venda_id = ?2 AND comissao_paga_em <> '')`,
  ).bind(agora(), id),
    c.env.DB.prepare(`DELETE FROM pontos WHERE agendamento_id = ${futuro}`).bind(id, agora()),
    c.env.DB.prepare(`UPDATE agendamentos SET status = 'confirmado' WHERE status = 'concluido' AND id = ${futuro}`).bind(id, agora()),
  ]);
  if (!r.meta.changes) {
    const paga = await c.env.DB.prepare("SELECT 1 FROM venda_itens WHERE venda_id = ? AND comissao_paga_em <> ''").bind(id).first();
    falha(409, paga ? "A comissão desta venda já foi paga, então ela não pode mais ser estornada." : "Só dá para estornar vendas do caixa aberto.");
  }
  return c.json({ ok: true });
});

const PERIODO = "v.estornada_em = '' AND v.criado_em >= ?1 AND v.criado_em < ?2";
/** Com o caixa desligado ninguém registra venda: cada atendimento concluído faz o papel de uma, com o preço que tinha ao ser marcado. */
const SEM_CAIXA = `WITH vendas AS (SELECT id, inicio AS criado_em, '' AS estornada_em, '' AS forma,
    (SELECT coalesce(sum(preco), 0) FROM agendamento_servicos WHERE agendamento_id = agendamentos.id) AS total FROM agendamentos WHERE status = 'concluido'),
  venda_itens AS (SELECT s.agendamento_id AS venda_id, 'servico' AS tipo, s.nome, 1 AS qtd, s.preco AS valor, a.barbeiro_id, 0 AS comissao, '' AS comissao_paga_em
    FROM agendamento_servicos s JOIN agendamentos a ON a.id = s.agendamento_id) `;

financeiro.get("/financeiro", dono, async (c) => {
  const de = dia(c.req.query("de"), "a data inicial");
  const ate = dia(c.req.query("ate"), "a data final");
  const dias = Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000) + 1;
  if (dias < 1 || dias > 366) falha(400, "Escolha um período de até um ano.");
  const db = c.env.DB;
  const fim = somaDias(ate, 1);
  const origem = (await db.prepare("SELECT caixa FROM loja").first<number>("caixa")) ? "" : SEM_CAIXA;
  const consulta = (sql: string, inicio = de, termino = fim) => db.prepare(origem + sql).bind(inicio, termino);
  const r = await db.batch<any>([
    // Os totais do período anterior. Os do atual saem das listas abaixo, sem ler as mesmas linhas de novo.
    consulta(`SELECT v.*, a.*, (SELECT coalesce(sum(i.comissao), 0) FROM venda_itens i JOIN vendas v ON v.id = i.venda_id WHERE ${PERIODO}) AS comissoes,
      (SELECT coalesce(sum(valor), 0) FROM despesas WHERE data >= ?1 AND data < ?2) AS despesas
      FROM (SELECT coalesce(sum(total), 0) AS faturamento, count(*) AS vendas FROM vendas v WHERE ${PERIODO}) v,
      (SELECT count(*) FILTER (WHERE status = 'concluido') AS presencas, count(*) FILTER (WHERE status = 'faltou') AS faltas, count(*) FILTER (WHERE status = 'desistiu') AS desistencias
       FROM agendamentos WHERE inicio >= ?1 AND inicio < ?2) a`, somaDias(de, -dias), de),
    consulta(`SELECT substr(v.criado_em, 1, 10) AS dia, sum(i.valor) FILTER (WHERE i.tipo = 'servico') AS servicos, sum(i.valor) FILTER (WHERE i.tipo = 'produto') AS produtos
      FROM vendas v JOIN venda_itens i ON i.venda_id = v.id WHERE ${PERIODO} GROUP BY 1 ORDER BY 1`),
    consulta(`SELECT substr(inicio, 1, 10) AS dia, count(*) FILTER (WHERE status = 'concluido') AS presencas, count(*) FILTER (WHERE status = 'faltou') AS faltas,
      count(*) FILTER (WHERE status = 'desistiu') AS desistencias FROM agendamentos WHERE inicio >= ?1 AND inicio < ?2 AND status IN ('concluido', 'faltou', 'desistiu') GROUP BY 1 ORDER BY 1`),
    // O "a pagar" não tem data inicial: comissão esquecida de antes do período continua devida.
    consulta(`SELECT b.id, b.nome, b.comissao_servico, b.comissao_produto, b.ativo, coalesce(f.servicos, 0) AS servicos, coalesce(f.produtos, 0) AS produtos,
      coalesce(f.comissao, 0) AS comissao, coalesce(q.a_pagar, 0) AS a_pagar, coalesce(p.presencas, 0) AS presencas, coalesce(p.ausencias, 0) AS ausencias FROM barbeiros b
      LEFT JOIN (SELECT i.barbeiro_id, sum(i.valor) FILTER (WHERE i.tipo = 'servico') AS servicos, sum(i.valor) FILTER (WHERE i.tipo = 'produto') AS produtos,
        sum(i.comissao) AS comissao
        FROM venda_itens i JOIN vendas v ON v.id = i.venda_id WHERE ${PERIODO} GROUP BY 1) f ON f.barbeiro_id = b.id
      LEFT JOIN (SELECT i.barbeiro_id, sum(i.comissao) AS a_pagar FROM venda_itens i JOIN vendas v ON v.id = i.venda_id
        WHERE i.comissao > 0 AND i.comissao_paga_em = '' AND v.estornada_em = '' AND v.criado_em < ?2 GROUP BY 1) q ON q.barbeiro_id = b.id
      LEFT JOIN (SELECT barbeiro_id, count(*) FILTER (WHERE status = 'concluido') AS presencas, count(*) FILTER (WHERE status IN ('faltou', 'desistiu')) AS ausencias
        FROM agendamentos WHERE inicio >= ?1 AND inicio < ?2 GROUP BY 1) p ON p.barbeiro_id = b.id
      WHERE b.ativo = 1 OR f.barbeiro_id IS NOT NULL OR p.presencas > 0 OR p.ausencias > 0 OR q.a_pagar > 0 ORDER BY coalesce(f.servicos, 0) + coalesce(f.produtos, 0) DESC, b.nome`),
    consulta(`SELECT forma, sum(total) AS total, count(*) AS vendas FROM vendas v WHERE ${PERIODO} GROUP BY 1 ORDER BY 2 DESC`),
    consulta(`SELECT i.nome, sum(i.qtd) AS qtd, sum(i.valor) AS total FROM venda_itens i JOIN vendas v ON v.id = i.venda_id WHERE ${PERIODO} AND i.tipo = 'servico' GROUP BY 1 ORDER BY 3 DESC LIMIT 8`),
    consulta(`SELECT cast(strftime('%w', substr(inicio, 1, 10)) AS INTEGER) AS dia, cast(substr(inicio, 12, 2) AS INTEGER) AS hora, count(*) AS n
      FROM agendamentos WHERE status = 'concluido' AND inicio >= ?1 AND inicio < ?2 GROUP BY 1, 2`),
    consulta("SELECT id, data, categoria, descricao, valor FROM despesas WHERE data >= ?1 AND data < ?2 ORDER BY data DESC, id DESC"),
    consulta(`SELECT c.id, c.aberto_em, c.fechado_em, c.esperado, c.contado, c.observacao, u.nome AS fechado_por FROM caixas c LEFT JOIN usuarios u ON u.id = c.fechado_por
      WHERE c.fechado_em <> '' AND c.fechado_em >= ?1 AND c.fechado_em < ?2 ORDER BY c.id DESC LIMIT 31`),
  ]);
  const [anterior, porDia, presenca, barbeiros, formas, servicos, horas, despesas, caixas] = r.map((x) => x.results);
  const soma = (lista: any[], campo: string) => lista.reduce((t, i) => t + i[campo], 0);
  const resumo = {
    faturamento: soma(formas, "total"), vendas: soma(formas, "vendas"), comissoes: soma(barbeiros, "comissao"), despesas: soma(despesas, "valor"),
    presencas: soma(presenca, "presencas"), faltas: soma(presenca, "faltas"), desistencias: soma(presenca, "desistencias"),
  };
  return c.json({ resumo, anterior: anterior[0], porDia, presenca, barbeiros, formas, servicos, horas, despesas, caixas });
});

financeiro.post("/comissoes/:barbeiro/pagar", dono, async (c) => {
  const d = await corpo(c);
  // Quita só o valor que o dono viu: uma venda registrada nesse meio tempo não pode entrar como paga.
  const aberto = `barbeiro_id = ?2 AND comissao_paga_em = '' AND venda_id IN (SELECT id FROM vendas WHERE estornada_em = '' AND criado_em < ?1)`;
  const r = await c.env.DB.prepare(`UPDATE venda_itens SET comissao_paga_em = ?3 WHERE ${aberto} AND ?4 = (SELECT sum(comissao) FROM venda_itens WHERE ${aberto})`)
    .bind(somaDias(dia(d.ate), 1), inteiro(Number(c.req.param("barbeiro")), "barbeiro", 1), agora(), inteiro(d.valor, "Valor", 1)).run();
  if (!r.meta.changes) falha(409, "O valor mudou porque entrou outra venda. Confira o novo valor.");
  return c.json({ ok: true });
});
