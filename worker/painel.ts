import { Buffer } from "node:buffer";
import { type Context, Hono } from "hono";
import { agendar } from "./agenda.ts";
import { apagaCliente, type App, type Papel, corpo, dia, eu, exige, falha, horario, ids, inteiro, link, texto } from "./comum.ts";
import { agora, semAcento, somaDias } from "../compartilhado/regras.ts";

/** Agenda, presença, clientes e cadastros. */
export const painel = new Hono<App>();
painel.use("*", exige("barbeiro", "recepcao", "dono"));
const balcao = exige("recepcao", "dono");
const recepcao = exige("recepcao"); // o dono não vê nem responde pedidos: só a agenda de cada barbeiro
const dono = exige("dono");

const BLOQUEADO = "EXISTS (SELECT 1 FROM bloqueios x WHERE x.barbeiro_id = agendamentos.barbeiro_id AND x.inicio < agendamentos.fim AND x.fim > agendamentos.inicio)";
/** Recebido no caixa. Com o caixa desligado ninguém consegue estornar, então a venda antiga não pode travar a presença. */
const PAGO = (id: string) => `EXISTS (SELECT 1 FROM vendas, loja WHERE loja.caixa = 1 AND agendamento_id = ${id} AND estornada_em = '')`;
const AGENDAMENTO = `SELECT a.id, a.cliente_id, a.cliente_nome, a.cliente_telefone, a.barbeiro_id, b.nome AS barbeiro, a.inicio, a.fim, a.status, a.observacao,
  (SELECT group_concat(nome, ' + ') FROM agendamento_servicos WHERE agendamento_id = a.id) AS servicos,
  (SELECT sum(preco) FROM agendamento_servicos WHERE agendamento_id = a.id) AS total,
  ${PAGO("a.id")} AS pago
  FROM agendamentos a JOIN barbeiros b ON b.id = a.barbeiro_id`;

const semTelefone = (a: any) => ({ ...a, cliente_telefone: "" }); // o barbeiro vê horário, nome e serviço

painel.get("/agenda", async (c) => {
  const d = dia(c.req.query("dia"));
  const so = eu(c).papel === "barbeiro" ? (eu(c).barbeiro_id ?? -1) : 0; // barbeiro vê só a própria agenda
  const [a, x] = await c.env.DB.batch([
    c.env.DB.prepare(`${AGENDAMENTO} WHERE a.inicio >= ?1 AND a.inicio < ?2 AND (?3 = 0 OR a.barbeiro_id = ?3) AND a.status NOT IN ('recusado', 'cancelado', ?4) ORDER BY a.inicio`)
      .bind(d, somaDias(d, 1), so, eu(c).papel === "dono" ? "pendente" : ""),
    c.env.DB.prepare(
      `SELECT x.id, x.barbeiro_id, b.nome AS barbeiro, x.inicio, x.fim, x.motivo FROM bloqueios x JOIN barbeiros b ON b.id = x.barbeiro_id
       WHERE x.inicio < ?2 AND x.fim > ?1 AND (?3 = 0 OR x.barbeiro_id = ?3) ORDER BY x.inicio`,
    ).bind(d, somaDias(d, 1), so),
  ]);
  return c.json({ agendamentos: so ? a.results.map(semTelefone) : a.results, bloqueios: x.results });
});

painel.get("/pendencias", exige("barbeiro", "recepcao"), async (c) => {
  const u = eu(c);
  const so = u.papel === "barbeiro" ? (u.barbeiro_id ?? -1) : 0;
  const desde = somaDias(agora().slice(0, 10), -30);
  const [p, i, s] = await c.env.DB.batch([
    // Pedido com hora vencida continua na fila: o cliente pode ter vindo, e só aceitando dá para registrar.
    c.env.DB.prepare(`${AGENDAMENTO} WHERE a.status = 'pendente' AND a.inicio > ? AND ? = 0 ORDER BY a.criado_em`).bind(desde, so),
    c.env.DB.prepare(
      `SELECT i.id, i.status, w.titulo, w.vagas, u.nome || ' ' || u.sobrenome AS cliente_nome, u.telefone AS cliente_telefone,
       (SELECT count(*) FROM inscricoes WHERE workshop_id = w.id AND status = 'confirmada') AS confirmadas
       FROM inscricoes i JOIN workshops w ON w.id = i.workshop_id JOIN usuarios u ON u.id = i.cliente_id
       WHERE i.status IN ('pendente', 'espera') AND w.inicio > ? AND ? = 0 ORDER BY i.status DESC, i.criado_em`,
    ).bind(agora(), so),
    c.env.DB.prepare(`${AGENDAMENTO} WHERE a.status = 'confirmado' AND a.inicio < ?1 AND a.fim < ?1 AND a.inicio > ?2 AND (?3 = 0 OR a.barbeiro_id = ?3) ORDER BY a.inicio DESC LIMIT 100`).bind(agora(), desde, so),
  ]);
  return c.json({ pedidos: p.results, inscricoes: i.results, semRegistro: so ? s.results.map(semTelefone) : s.results });
});

painel.post("/agendamentos/:id/responder", recepcao, async (c) => {
  const d = await corpo(c);
  const id = c.req.param("id");
  const r = await c.env.DB.prepare(`UPDATE agendamentos SET status = ?1, resposta = ?2 WHERE id = ?3 AND status = 'pendente' AND (?1 = 'recusado' OR NOT ${BLOQUEADO})`)
    .bind(d.aceitar === true ? "confirmado" : "recusado", texto(d.resposta, "a resposta", 200, false), id).run();
  if (!r.meta.changes) {
    const pendente = await c.env.DB.prepare("SELECT 1 FROM agendamentos WHERE id = ? AND status = 'pendente'").bind(id).first();
    falha(409, pendente ? "O barbeiro bloqueou esse horário. Remova o bloqueio ou recuse o pedido." : "Esse pedido já foi respondido ou cancelado.");
  }
  return c.json({ ok: true });
});

/** Compareceu ganha pontos; faltou e desistiu ficam só no histórico e nos gráficos. */
painel.post("/agendamentos/:id/presenca", async (c) => {
  const u = eu(c);
  const status = texto((await corpo(c)).status, "a presença");
  if (!["confirmado", "concluido", "faltou", "desistiu", "cancelado"].includes(status)) falha(400, "Presença inválida.");
  const db = c.env.DB;
  const a = await db.prepare(`${AGENDAMENTO} WHERE a.id = ?`).bind(c.req.param("id")).first<{ id: string; barbeiro_id: number; inicio: string; status: string; pago: number }>();
  if (!a || (u.papel === "barbeiro" && a.barbeiro_id !== u.barbeiro_id)) falha(404, "Atendimento não encontrado.");
  if (!["confirmado", "concluido", "faltou", "desistiu"].includes(a.status)) falha(409, "Esse pedido ainda não foi aceito.");
  if (status === "cancelado" && (u.papel === "barbeiro" || a.status !== "confirmado")) falha(409, "Só a recepção desmarca, e só um horário confirmado.");
  if (status !== "concluido" && (await db.prepare("SELECT 1 FROM depoimentos WHERE agendamento_id = ?").bind(a.id).first())) falha(409, "O cliente já avaliou este atendimento. O dono precisa apagar a avaliação antes.");
  if (a.pago) falha(409, "Esse atendimento já foi recebido no caixa. Estorne a venda antes de mudar a presença.");
  if (status === "concluido" && a.inicio.slice(0, 10) > agora().slice(0, 10)) falha(409, "Só dá para marcar presença a partir do dia do atendimento.");
  if (status === "faltou" && a.inicio > agora()) falha(409, "O horário ainda não chegou. Se o cliente avisou, marque desistência.");
  // As condições se repetem no comando porque o caixa pode receber, ou o barbeiro bloquear, no mesmo instante.
  const [r] = await db.batch([
    db.prepare(
      `UPDATE agendamentos SET status = ?1 WHERE id = ?2 AND NOT ${PAGO("?2")}
       AND NOT (?1 = 'confirmado' AND inicio > ?3 AND ${BLOQUEADO})`,
    ).bind(status, a.id, agora()),
    db.prepare("DELETE FROM pontos WHERE agendamento_id = ?").bind(a.id),
    db.prepare(PONTOS_DA_VISITA).bind(agora(), a.id),
  ]);
  if (!r.meta.changes) falha(409, status === "confirmado" ? "O barbeiro bloqueou esse horário. Remova o bloqueio antes." : "Esse atendimento acabou de ser recebido no caixa.");
  return c.json({ ok: true });
});

/** Só credita se o atendimento estiver concluído e o cliente tiver conta no site. */
export const PONTOS_DA_VISITA = `INSERT INTO pontos (cliente_id, agendamento_id, valor, motivo, criado_em)
  SELECT a.cliente_id, a.id, l.pontos_visita, 'Atendimento', ?1 FROM agendamentos a, loja l
  WHERE a.id = ?2 AND a.status = 'concluido' AND a.cliente_id IS NOT NULL AND l.pontos_visita > 0 ON CONFLICT DO NOTHING`;

painel.post("/agendamentos", balcao, async (c) => {
  const d = await corpo(c);
  // A recepção escolhe a conta na busca. Ligar sozinho pelo telefone seria inseguro: ele não é verificado.
  const conta = d.cliente
    ? ((await c.env.DB.prepare("SELECT id FROM usuarios WHERE id = ? AND papel = 'cliente' AND ativo = 1").bind(inteiro(d.cliente, "cliente", 1)).first<{ id: number }>()) ?? falha(404, "Cliente não encontrado."))
    : null;
  const novo = await agendar(c.env.DB, {
    id: d.id, dia: dia(d.dia), hora: horario(d.hora), barbeiro: inteiro(d.barbeiro, "barbeiro"), servicos: ids(d.servicos, "um serviço"),
    cliente: { id: conta?.id ?? null, nome: texto(d.nome, "o nome do cliente", 120), telefone: texto(d.telefone, "o telefone", 30, false).replace(/\D/g, "") },
    observacao: texto(d.observacao, "a observação", 300, false), status: "confirmado",
  }, 0);
  return c.json(novo, 201);
});

painel.post("/bloqueios", async (c) => {
  const u = eu(c);
  const d = await corpo(c);
  const barbeiro = u.papel === "barbeiro" ? (u.barbeiro_id ?? 0) : inteiro(d.barbeiro, "barbeiro", 1);
  const inicio = `${dia(d.dia)} ${horario(d.de)}`;
  const fim = `${dia(d.ate_dia ?? d.dia)} ${horario(d.ate)}`;
  if (fim <= inicio) falha(400, "O fim do bloqueio precisa ser depois do início.");
  const [, marcados] = await c.env.DB.batch<{ n: number }>([
    c.env.DB.prepare("INSERT INTO bloqueios (barbeiro_id, inicio, fim, motivo) VALUES (?, ?, ?, ?)").bind(barbeiro, inicio, fim, texto(d.motivo, "o motivo", 100, false)),
    c.env.DB.prepare("SELECT count(*) AS n FROM agendamentos WHERE barbeiro_id = ? AND status IN ('confirmado', ?) AND inicio < ? AND fim > ?").bind(barbeiro, u.papel === "dono" ? "" : "pendente", fim, inicio),
  ]);
  return c.json({ marcados: marcados.results[0].n }, 201); // quem já estava marcado continua: a tela avisa para remarcar
});

painel.delete("/bloqueios/:id", async (c) => {
  const u = eu(c);
  await c.env.DB.prepare("DELETE FROM bloqueios WHERE id = ?1 AND (?2 = 0 OR barbeiro_id = ?2)").bind(c.req.param("id"), u.papel === "barbeiro" ? (u.barbeiro_id ?? -1) : 0).run();
  return c.json({ ok: true });
});

painel.post("/inscricoes/:id", recepcao, async (c) => {
  const status = texto((await corpo(c)).status, "a resposta");
  if (!["confirmada", "recusada"].includes(status)) falha(400, "Resposta inválida.");
  const id = c.req.param("id");
  const r = await c.env.DB.prepare(
    `UPDATE inscricoes SET status = ?1 WHERE id = ?2 AND status IN ('pendente', 'espera') AND (?1 = 'recusada' OR
     (SELECT count(*) FROM inscricoes i WHERE i.workshop_id = inscricoes.workshop_id AND i.status = 'confirmada') < (SELECT vagas FROM workshops w WHERE w.id = inscricoes.workshop_id))`,
  ).bind(status, id).run();
  if (!r.meta.changes) {
    const aberta = await c.env.DB.prepare("SELECT 1 FROM inscricoes WHERE id = ? AND status IN ('pendente', 'espera')").bind(id).first();
    falha(409, aberta ? "As vagas acabaram. Para incluir mais alguém, o dono precisa aumentar as vagas em Cadastros, Workshops." : "Essa inscrição já foi respondida ou cancelada.");
  }
  return c.json({ ok: true });
});

/** Filtros e ordens da lista de clientes. Cada um lê só os horários de que precisa: a busca roda a cada pausa na digitação. */
const VEIO = "SELECT inicio FROM agendamentos WHERE cliente_id = u.id AND status = 'concluido'";
const AUSENTE = "u.id IN (SELECT cliente_id FROM agendamentos WHERE status IN ('faltou', 'desistiu') AND cliente_id IS NOT NULL)";
const ORDEM: Record<string, string> = {
  dia: "substr(u.nascimento, 9, 2)",
  recentes: `(${VEIO} ORDER BY inicio DESC LIMIT 1) DESC`,
  visitas: "(SELECT count(*) FROM agendamentos WHERE cliente_id = u.id AND status = 'concluido') DESC",
};

painel.get("/clientes", balcao, async (c) => {
  const { busca: digitado = "", mes, visita, ausencia, barbeiro, ordem = "" } = c.req.query();
  const busca = digitado.trim().slice(0, 60);
  const onde = ["u.papel = 'cliente'", "u.ativo = 1"];
  const dados: (string | number)[] = [];
  const filtra = (sql: string, ...valores: (string | number)[]) => (onde.push(sql), dados.push(...valores));
  if (mes) filtra("substr(u.nascimento, 6, 2) = ?", mes);
  if (visita === "nunca") filtra(`NOT EXISTS (${VEIO})`);
  else if (visita) {
    const [, recente, dias] = /^(ate|mais)(\d{1,3})$/.exec(visita) ?? falha(400, "Filtro inválido.");
    const desde = somaDias(agora().slice(0, 10), -Number(dias));
    if (recente === "ate") filtra(`EXISTS (${VEIO} AND inicio >= ?)`, desde);
    else filtra(`EXISTS (${VEIO}) AND NOT EXISTS (${VEIO} AND inicio >= ?)`, desde);
  }
  if (ausencia) filtra(ausencia === "com" ? AUSENTE : `NOT ${AUSENTE}`);
  if (barbeiro) filtra("u.id IN (SELECT cliente_id FROM agendamentos WHERE barbeiro_id = ? AND status = 'concluido')", inteiro(Number(barbeiro), "barbeiro", 1));
  const porNome = !Object.hasOwn(ORDEM, ordem);
  const { results: todos } = await c.env.DB.prepare(
    `SELECT u.id, u.nome || ' ' || u.sobrenome AS nome, u.telefone FROM usuarios u WHERE ${onde.join(" AND ")} ${porNome ? "" : `ORDER BY ${ORDEM[ordem]}`}`,
  ).bind(...dados).all<{ id: number; nome: string; telefone: string }>();
  if (porNome) todos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const achados = todos.filter((u) => semAcento(u.nome).includes(semAcento(busca)) || u.telefone.includes(busca)).map((u) => u.id);
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.nome || ' ' || u.sobrenome AS nome, u.telefone, u.nascimento,
     (SELECT coalesce(sum(valor), 0) FROM pontos WHERE cliente_id = u.id) AS pontos,
     count(a.id) FILTER (WHERE a.status = 'concluido') AS visitas, count(a.id) FILTER (WHERE a.status = 'faltou') AS faltas,
     count(a.id) FILTER (WHERE a.status = 'desistiu') AS desistencias, max(a.inicio) FILTER (WHERE a.status = 'concluido') AS ultima
     FROM json_each(?) j JOIN usuarios u ON u.id = j.value LEFT JOIN agendamentos a ON a.cliente_id = u.id GROUP BY u.id ORDER BY j.key`,
  ).bind(JSON.stringify(achados.slice(0, 100))).all();
  return c.json({ total: achados.length, clientes: results });
});

/** Os últimos horários do cliente, para a ficha dele. */
painel.get("/clientes/:id/horarios", balcao, async (c) =>
  c.json((await c.env.DB.prepare(`${AGENDAMENTO} WHERE a.cliente_id = ? AND a.status <> ? ORDER BY a.inicio DESC LIMIT 8`)
    .bind(inteiro(Number(c.req.param("id")), "cliente", 1), eu(c).papel === "dono" ? "pendente" : "").all()).results),
);

painel.post("/clientes/:id/excluir", dono, async (c) => {
  const id = inteiro(Number(c.req.param("id")), "cliente", 1);
  if (!(await c.env.DB.prepare("SELECT 1 FROM usuarios WHERE id = ? AND papel = 'cliente' AND ativo = 1").bind(id).first())) falha(404, "Cliente não encontrado.");
  await apagaCliente(c.env.DB, id);
  return c.json({ ok: true });
});

painel.post("/clientes/:id/resgatar", balcao, async (c) => {
  const cliente = inteiro(Number(c.req.param("id")), "cliente", 1);
  const r = await c.env.DB.prepare(
    `INSERT INTO pontos (cliente_id, valor, motivo, criado_em) SELECT ?1, -r.pontos, 'Troca: ' || r.nome, ?2 FROM recompensas r
     WHERE r.id = ?3 AND r.ativo = 1 AND r.pontos <= (SELECT coalesce(sum(valor), 0) FROM pontos WHERE cliente_id = ?1)`,
  ).bind(cliente, agora(), inteiro((await corpo(c)).recompensa, "recompensa", 1)).run();
  if (!r.meta.changes) falha(409, "O cliente não tem pontos suficientes para essa recompensa.");
  return c.json({ ok: true });
});

// ---------- Cadastros do dono ----------
type Leitor = (v: unknown, campo: string) => string | number;
const t = (max: number, obrigatorio = true): Leitor => (v, campo) => texto(v, campo, max, obrigatorio);
const n = (min = 0, max = 100_000_000): Leitor => (v, campo) => inteiro(v, campo, min, max);
const sim: Leitor = (v) => (v ? 1 : 0);
const url: Leitor = (v, campo) => link(v, campo);
/** Corte sai no site sem aprovação: só foto enviada pelo painel ou vídeo do YouTube ou do Instagram, como a tela pede (VIDEO em Cadastros.tsx). */
const midia: Leitor = (v, campo) => {
  const s = link(v, campo, true);
  return /^(\/fotos\/|https?:\/\/((www|m)\.)?(youtube\.com|youtu\.be|instagram\.com)\/.)/.test(s) ? s : falha(400, "Envie uma foto ou use um link do YouTube ou do Instagram.");
};
/** Com a comissão desligada, a tela não manda: um barbeiro novo começa em 0. */
const percentual: Leitor = (v = 0, campo) => (typeof v === "number" && v >= 0 && v <= 100 ? v : falha(400, `${campo}: use de 0 a 100.`));
const momento: Leitor = (v, campo) => {
  const [d, h] = String(v ?? "").replace("T", " ").split(" ");
  return `${dia(d, campo)} ${horario(h, campo)}`;
};
const um = (...opcoes: string[]): Leitor => (v, campo) => (opcoes.includes(String(v)) ? String(v) : falha(400, `${campo}: opção inválida.`));

// Os nomes de tabela e coluna usados no SQL saem só daqui, nunca do pedido.
const CADASTROS: Record<string, { campos: Record<string, Leitor>; apaga?: true }> = {
  servicos: { campos: { nome: t(80), descricao: t(400, false), categoria: t(40, false), preco: n(), a_partir: sim, duracao: n(5, 480), ativo: sim } },
  produtos: { campos: { nome: t(120), marca: t(60, false), categoria: t(40, false), descricao: t(600, false), preco: n(), foto: url, destaque: sim, ativo: sim } },
  barbeiros: { campos: { nome: t(60), foto: url, comissao_servico: percentual, comissao_produto: percentual, ativo: sim } },
  recompensas: { campos: { nome: t(80), pontos: n(1, 100_000), ativo: sim } },
  conteudos: { campos: { tipo: um("foto", "video"), titulo: t(120), url: midia, ativo: sim }, apaga: true },
  workshops: {
    campos: {
      slug: (v) => texto(v, "o endereço", 80).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || falha(400, "Preencha o endereço da página."),
      titulo: t(120), resumo: t(200, false), descricao: t(3000, false), instrutor: t(80, false), local: t(200, false),
      inicio: momento, fim: momento, vagas: n(1, 1000), preco: n(), foto: url, video: url, ativo: sim,
    },
  },
  despesas: { campos: { data: (v) => dia(v), categoria: t(40), descricao: t(120), valor: n(1) }, apaga: true },
};
/** A recepção cuida de produtos e barbeiros, sem ver nem mudar a comissão; o barbeiro, dos cortes que ele publicou. O resto é do dono. */
const DE_CADA_UM: Partial<Record<Papel, string[]>> = { recepcao: ["produtos", "barbeiros"], barbeiro: ["conteudos"] };
const cadastro = (c: Context<App>, nome: string): (typeof CADASTROS)[string] => {
  if (!Object.hasOwn(CADASTROS, nome)) falha(404, "Cadastro não encontrado.");
  const { papel } = eu(c);
  if (papel === "dono") return CADASTROS[nome];
  if (!DE_CADA_UM[papel]?.includes(nome)) falha(403, "Só o dono mexe nesse cadastro.");
  return { ...CADASTROS[nome], campos: Object.fromEntries(Object.entries(CADASTROS[nome].campos).filter(([campo]) => !campo.startsWith("comissao"))) };
};
/** O barbeiro só alcança os cortes que ele publicou. Os outros respondem como se não existissem. */
const soDele = (c: Context<App>) => (eu(c).papel === "barbeiro" ? ` AND barbeiro_id = ${Number(eu(c).barbeiro_id)}` : "");
const SUMIU = "Esse cadastro não existe mais. Recarregue a página.";
const valores = (campos: Record<string, Leitor>, dados: Record<string, unknown>) => {
  const v = Object.fromEntries(Object.entries(campos).map(([k, ler]) => [k, ler(dados[k], k)]));
  if ("fim" in v && v.fim <= v.inicio) falha(400, "O fim precisa ser depois do início.");
  return Object.values(v);
};
/** Foto trocada ou apagada sai do banco: quem retira a autorização de imagem precisa que ela suma de verdade. */
const FOTO: Record<string, string> = { produtos: "foto", barbeiros: "foto", workshops: "foto", conteudos: "url" };
/** Se um cadastro ainda usa, a foto fica: a recepção, apontando um produto para a foto de um workshop, apagaria a foto do dono. */
export const FOTO_SEM_USO = `'/fotos/' || id NOT IN (${Object.entries(FOTO).map(([tabela, campo]) => `SELECT ${campo} FROM ${tabela}`).join(" UNION ALL ")})`;
async function comFoto(c: Context<App>, nome: string, muda: () => Promise<unknown>) {
  const antes = FOTO[nome] && (await c.env.DB.prepare(`SELECT ${FOTO[nome]} FROM ${nome} WHERE id = ?`).bind(c.req.param("id")!).first<string>(FOTO[nome]));
  await muda();
  if (!antes?.startsWith("/fotos/")) return;
  await c.env.DB.prepare(`DELETE FROM fotos WHERE id = ? AND ${FOTO_SEM_USO}`).bind(antes.slice(7)).run();
}

/** O que a lista mostra além dos campos da tabela. */
const EXTRA: Record<string, string> = {
  conteudos: ", (SELECT nome FROM barbeiros WHERE id = conteudos.barbeiro_id) AS barbeiro",
  workshops: `, (SELECT group_concat(u.nome || ' ' || u.sobrenome, ', ') FROM inscricoes i JOIN usuarios u ON u.id = i.cliente_id WHERE i.workshop_id = workshops.id AND i.status = 'confirmada') AS inscritos`,
};

painel.get("/cadastros/:nome", async (c) => {
  const nome = c.req.param("nome");
  const { campos } = cadastro(c, nome);
  return c.json((await c.env.DB.prepare(`SELECT id, ${Object.keys(campos)}${EXTRA[nome] ?? ""} FROM ${nome} WHERE true${soDele(c)} ORDER BY id DESC LIMIT 500`).all()).results);
});

painel.post("/cadastros/:nome", async (c) => {
  const nome = c.req.param("nome");
  const { campos } = cadastro(c, nome);
  const v = valores(campos, await corpo(c));
  const colunas = Object.keys(campos);
  if (eu(c).papel === "barbeiro") {
    colunas.push("barbeiro_id");
    v.push(eu(c).barbeiro_id ?? falha(409, "Seu acesso não está ligado a um barbeiro. Fale com o dono."));
  }
  const r = await c.env.DB.prepare(`INSERT INTO ${nome} (${colunas}) VALUES (${v.map(() => "?")}) ON CONFLICT DO NOTHING RETURNING id`).bind(...v).first();
  return r ? c.json(r, 201) : falha(409, "Já existe um cadastro com esse endereço.");
});

painel.put("/cadastros/:nome/:id", async (c) => {
  const nome = c.req.param("nome");
  const { campos } = cadastro(c, nome);
  const atual = await c.env.DB.prepare(`SELECT ${Object.keys(campos)} FROM ${nome} WHERE id = ?${soDele(c)}`).bind(c.req.param("id")).first();
  if (!atual) falha(404, SUMIU);
  // A tela manda só o que mudou: dono e recepção mexem na mesma ficha, e um não pode desfazer o que o outro gravou.
  const v = valores(campos, { ...atual, ...(await corpo(c)) });
  try {
    await comFoto(c, nome, () => c.env.DB.prepare(`UPDATE ${nome} SET ${Object.keys(campos).map((k) => `${k} = ?`)} WHERE id = ?`).bind(...v, c.req.param("id")).run());
  } catch (e) {
    if (String(e).includes("UNIQUE")) falha(409, "Já existe um cadastro com esse endereço.");
    throw e;
  }
  return c.json({ ok: true });
});

painel.delete("/cadastros/:nome/:id", exige("barbeiro", "dono"), async (c) => {
  const nome = c.req.param("nome");
  if (!cadastro(c, nome).apaga) falha(409, "Esse cadastro tem histórico. Desative em vez de apagar.");
  await comFoto(c, nome, async () => {
    const r = await c.env.DB.prepare(`DELETE FROM ${nome} WHERE id = ?${soDele(c)}`).bind(c.req.param("id")).run();
    if (!r.meta.changes) falha(404, SUMIU);
  });
  return c.json({ ok: true });
});

// ---------- Avaliações: o barbeiro lê as próprias; só o dono publica, oculta ou apaga o comentário ----------
painel.get("/avaliacoes", exige("barbeiro", "dono"), async (c) => {
  const so = eu(c).papel === "barbeiro" ? (eu(c).barbeiro_id ?? -1) : 0;
  const [barbeiros, avaliacoes] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT id, nome, avaliacoes, round(1.0 * soma_notas / nullif(avaliacoes, 0), 1) AS nota FROM barbeiros WHERE (?1 = 0 AND ativo = 1) OR id = ?1 ORDER BY nota DESC, avaliacoes DESC").bind(so),
    c.env.DB.prepare(
      `SELECT d.id, d.nome, d.nota, d.texto, d.ativo, substr(d.criado_em, 1, 10) AS dia, d.barbeiro_id, b.nome AS barbeiro
       FROM (SELECT *, row_number() OVER (PARTITION BY barbeiro_id ORDER BY id DESC) AS n FROM depoimentos) d JOIN barbeiros b ON b.id = d.barbeiro_id
       WHERE (d.n <= 100 OR d.texto <> '') ${so ? "AND d.barbeiro_id = ?" : ""} ORDER BY d.id DESC`,
    ).bind(...(so ? [so] : [])),
  ]);
  return c.json({ barbeiros: barbeiros.results, avaliacoes: avaliacoes.results });
});

painel.put("/avaliacoes/:id", dono, async (c) => {
  await c.env.DB.prepare("UPDATE depoimentos SET ativo = ? WHERE id = ?").bind((await corpo(c)).ativo ? 1 : 0, c.req.param("id")).run();
  return c.json({ ok: true });
});

painel.delete("/avaliacoes/:id", dono, async (c) => {
  await c.env.DB.prepare("DELETE FROM depoimentos WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

painel.get("/barbeiros/:id/jornada", balcao, async (c) => {
  const id = c.req.param("id");
  const [j, s] = await c.env.DB.batch<any>([
    c.env.DB.prepare("SELECT dia_semana, inicio, fim FROM jornadas WHERE barbeiro_id = ? ORDER BY dia_semana, inicio").bind(id),
    c.env.DB.prepare("SELECT servico_id FROM barbeiro_servicos WHERE barbeiro_id = ?").bind(id),
  ]);
  return c.json({ jornada: j.results, servicos: s.results.map((l) => l.servico_id) });
});

painel.put("/barbeiros/:id/jornada", balcao, async (c) => {
  const id = inteiro(Number(c.req.param("id")), "barbeiro", 1);
  const d = await corpo(c);
  const jornada = (Array.isArray(d.jornada) ? d.jornada : []).slice(0, 28).map((j) => {
    const f = { dia: inteiro(j?.dia_semana, "dia", 0, 6), inicio: horario(j?.inicio), fim: horario(j?.fim) };
    return f.fim > f.inicio ? f : falha(400, "Na jornada, o fim precisa ser depois do início.");
  });
  const servicos = (Array.isArray(d.servicos) ? d.servicos : []).map((s) => inteiro(s, "serviço", 1));
  const db = c.env.DB;
  await db.batch([
    db.prepare("DELETE FROM jornadas WHERE barbeiro_id = ?").bind(id),
    db.prepare("INSERT OR IGNORE INTO jornadas SELECT ?, value ->> 'dia', value ->> 'inicio', value ->> 'fim' FROM json_each(?)").bind(id, JSON.stringify(jornada)),
    db.prepare("DELETE FROM barbeiro_servicos WHERE barbeiro_id = ?").bind(id),
    db.prepare("INSERT OR IGNORE INTO barbeiro_servicos SELECT ?, value FROM json_each(?)").bind(id, JSON.stringify(servicos)),
  ]);
  return c.json({ ok: true });
});

painel.get("/equipe", dono, async (c) =>
  c.json((await c.env.DB.prepare("SELECT id, nome, email, papel, barbeiro_id, ativo, (SELECT b.nome FROM barbeiros b WHERE b.id = usuarios.barbeiro_id) AS barbeiro FROM usuarios WHERE papel <> 'cliente' ORDER BY nome").all()).results),
);

painel.post("/equipe", dono, async (c) => {
  const d = await corpo(c);
  const email = texto(d.email, "o e-mail").toLowerCase();
  const papel = String(um("barbeiro", "recepcao", "dono")(d.papel, "Acesso"));
  const barbeiro = papel === "barbeiro" ? inteiro(d.barbeiro_id, "Escolha o barbeiro", 1) : null;
  if (!/^\S+@\S+\.\S+$/.test(email)) falha(400, "Confira o e-mail.");
  const r = await c.env.DB.prepare(
    // Quem foi desativado volta pelo mesmo formulário, já com o acesso certo: a tela não edita nome nem função.
    `INSERT INTO usuarios (papel, nome, email, barbeiro_id, criado_em) VALUES (?, ?, ?, ?, ?) ON CONFLICT (email) DO UPDATE
     SET papel = excluded.papel, nome = excluded.nome, barbeiro_id = excluded.barbeiro_id, ativo = 1 WHERE usuarios.papel <> 'cliente' AND usuarios.ativo = 0 RETURNING id`,
  ).bind(papel, texto(d.nome, "o nome", 60), email, barbeiro, agora()).first();
  return r ? c.json(r, 201) : falha(409, "Já existe uma conta com esse e-mail. Se for da equipe, desative o acesso e adicione de novo. Se for a conta de cliente da pessoa, ela precisa excluir em Minha conta antes, ou use outro e-mail.");
});

painel.put("/equipe/:id", dono, async (c) => {
  const id = inteiro(Number(c.req.param("id")), "acesso", 1);
  if (id === eu(c).id) falha(409, "Você não pode desativar o próprio acesso.");
  const ativo = (await corpo(c)).ativo ? 1 : 0;
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE usuarios SET ativo = ?1, senha = CASE ?1 WHEN 1 THEN senha ELSE '' END WHERE id = ?2 AND papel <> 'cliente'").bind(ativo, id),
    // Desativar apaga a senha e derruba os aparelhos: reativar não pode devolver acesso a um celular perdido.
    c.env.DB.prepare("DELETE FROM sessoes WHERE usuario_id = (SELECT id FROM usuarios WHERE id = ?1 AND papel <> 'cliente' AND ativo = 0)").bind(id),
  ]);
  return c.json({ ok: true });
});

painel.put("/loja", dono, async (c) => {
  const d = await corpo(c);
  const whatsapp = texto(d.whatsapp, "o WhatsApp", 30, false).replace(/\D/g, "");
  if (d.whatsapp && !/^(55)?\d{10,11}$/.test(whatsapp)) falha(400, "Informe o WhatsApp com DDD.");
  const cnpj = texto(d.cnpj, "o CNPJ", 20, false).toUpperCase().replace(/[^0-9A-Z]/g, ""); // desde julho de 2026 pode ter letras
  if (cnpj && !/^[0-9A-Z]{12}\d\d$/.test(cnpj)) falha(400, "Confira o CNPJ: são 14 caracteres.");
  const email = texto(d.email, "o e-mail", 200, false).toLowerCase();
  if (email && !/^\S+@\S+\.\S+$/.test(email)) falha(400, "Confira o e-mail.");
  await c.env.DB.prepare("UPDATE loja SET nome = ?, slogan = ?, sobre = ?, endereco = ?, whatsapp = ?, instagram = ?, google_url = ?, razao_social = ?, cnpj = ?, email = ?, pontos_visita = coalesce(?, pontos_visita), caixa = coalesce(?, caixa), comissao = coalesce(?, comissao)").bind(
    texto(d.nome, "o nome", 80), texto(d.slogan, "a frase", 80, false), texto(d.sobre, "o texto sobre", 600, false), texto(d.endereco, "o endereço", 200, false),
    whatsapp, link(d.instagram, "Instagram"), link(d.google_url, "Google"), texto(d.razao_social, "a razão social", 150, false), cnpj, email, d.pontos_visita === undefined ? null : inteiro(d.pontos_visita, "Pontos por visita", 0, 10_000),
    d.caixa === undefined ? null : sim(d.caixa, "Caixa"), d.comissao === undefined ? null : sim(d.comissao, "Comissão"),
  ).run();
  return c.json({ ok: true });
});

painel.post("/fotos", async (c) => {
  const tipo = c.req.header("content-type") ?? "";
  if (!["image/webp", "image/jpeg", "image/png"].includes(tipo)) falha(400, "Envie uma foto JPG, PNG ou WebP.");
  if (Number(c.req.header("content-length") ?? 0) > 600_000) falha(413, "A foto passou de 600 KB.");
  const dados = await c.req.arrayBuffer();
  if (!dados.byteLength || dados.byteLength > 600_000) falha(413, "A foto passou de 600 KB.");
  const id = crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO fotos (id, tipo, criado_em, dados) VALUES (?, ?, ?, ?)").bind(id, tipo, Date.now(), Buffer.from(dados).toString("base64")).run();
  return c.json({ url: `/fotos/${id}` }, 201);
});
