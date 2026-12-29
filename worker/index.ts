import { Buffer } from "node:buffer";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { agendar, disponibilidade } from "./agenda.ts";
import { avisos, lembra } from "./avisos.ts";
import { apagaCliente, type App, corpo, dia, eu, exige, falha, hash, horario, ids, inteiro, type Papel, sessao, texto } from "./comum.ts";
import { enviaCodigo } from "./email.ts";
import { financeiro } from "./financeiro.ts";
import { FOTO_SEM_USO, painel } from "./painel.ts";
import { agora, ics, rede, somaDias } from "../compartilhado/regras.ts";

const app = new Hono<App>();
const UM_DIA = 24 * 3600; // segundos
const ANTECEDENCIA = 30; // minutos

app.use("/api/*", secureHeaders(), csrf(), sessao);
app.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ erro: e.message || "Pedido recusado." }, e.status);
  if (String(e).includes("horario_ocupado")) return c.json({ erro: "Esse horário já está ocupado." }, 409);
  if (String(e).includes("limite_pedidos")) return c.json({ erro: "Você já tem 3 pedidos aguardando resposta. Espere a confirmação para pedir outro." }, 409);
  console.error(e);
  return c.json({ erro: "Algo deu errado aqui. Tente de novo." }, 500);
});

// ---------- Conta ----------
/** Vencido o prazo, a pessoa entra de novo, use o site ou não. O da equipe é curto porque o painel mostra dinheiro e telefones. */
async function abreSessao(c: Context<App>, usuarioId: number, papel: Papel) {
  const prazo = papel === "cliente" ? 15 * UM_DIA : UM_DIA;
  const token = crypto.randomUUID() + crypto.randomUUID();
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessoes WHERE expira_em < ?").bind(Date.now()),
    c.env.DB.prepare("INSERT INTO sessoes VALUES (?, ?, ?)").bind(await hash(token), usuarioId, Date.now() + prazo * 1000),
  ]);
  setCookie(c, "sessao", token, { httpOnly: true, sameSite: "Lax", secure: !import.meta.env?.DEV, path: "/", maxAge: prazo });
}

/** O que o aparelho calcula com a senha: a senha digitada nunca chega aqui. Guardamos só o hash, para uma cópia do banco não abrir conta nenhuma. */
const senhaValida = (v: unknown) => (/^[0-9a-f]{64}$/.test(String(v)) ? hash(String(v)) : falha(400, "Crie uma senha com pelo menos 8 caracteres."));

const emailValido = (v: unknown) => {
  const email = texto(v, "o e-mail").toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) falha(400, "Confira o e-mail.");
  return email;
};

/** Turnstile, da Cloudflare. Sem a chave em wrangler.jsonc ele fica desligado; com a chave e sem o segredo, ninguém passa. */
async function confereGente(env: App["Bindings"], ficha: unknown) {
  if (!env.TURNSTILE_CHAVE) return;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST", body: new URLSearchParams({ secret: env.TURNSTILE_SEGREDO ?? "", response: String(ficha ?? "") }), signal: AbortSignal.timeout(10_000),
  }).then((r) => r.json() as Promise<{ success: boolean; "error-codes"?: string[] }>).catch((e) => ({ success: false, "error-codes": [String(e)] }));
  if (r.success) return;
  console.error("Turnstile", r["error-codes"]);
  falha(403, "Não deu para confirmar que você não é um robô. Recarregue a página e tente de novo.");
}

app.post("/api/codigo", async (c) => {
  const db = c.env.DB;
  const d = await corpo(c);
  const email = emailValido(d.email);
  await confereGente(c.env, d.ficha);
  const ip = rede(c.req.header("cf-connecting-ip") ?? "local");
  const agoraMs = Date.now();
  // O limite por IP é folgado porque a barbearia inteira pode estar no mesmo Wi-Fi.
  // Contar e gravar no mesmo comando impede que pedidos simultâneos furem o limite.
  // O Resend grátis envia 100 por dia: os clientes param em 75, para a equipe nunca ficar sem código.
  const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
  const pedido = crypto.randomUUID();
  const novo = await db.prepare(
    `INSERT INTO codigos (pedido, email, ip, hash, criado_em) SELECT ?1, ?2, ?3, ?4, ?5 WHERE ?6 OR (
       (SELECT count(*) FROM codigos WHERE ip = ?3) < 20 AND (SELECT count(*) FROM codigos WHERE email = ?2) < 20
       AND (SELECT count(*) FROM codigos WHERE email = ?2 AND ip = ?3) < 5
       AND ((SELECT count(*) FROM codigos) < 75 OR EXISTS (SELECT 1 FROM usuarios WHERE email = ?2 AND papel <> 'cliente' AND ativo = 1)))`,
  ).bind(pedido, email, ip, await hash(pedido + codigo), agoraMs, import.meta.env?.DEV ? 1 : 0).run();
  if (!novo.meta.changes) falha(429, "Muitos códigos pedidos. Tente de novo mais tarde.");
  if (import.meta.env?.DEV) return c.json({ pedido, codigo }); // só no computador de desenvolvimento: sai do código publicado

  try {
    await enviaCodigo(c.env, new URL(c.req.url).origin, email, codigo);
  } catch (e) {
    console.error("Resend", String(e));
    await db.prepare("DELETE FROM codigos WHERE pedido = ?").bind(pedido).run(); // não saiu: não gasta uma das tentativas da pessoa
    falha(503, "Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos ou fale com a barbearia.");
  }
  return c.json({ pedido });
});

/** Cada chamada gasta uma das 5 tentativas do pedido. */
async function confereCodigo(c: Context<App>, email: string, d: Record<string, unknown>) {
  const pedido = String(d.pedido ?? "");
  const linha = await c.env.DB.prepare(
    "UPDATE codigos SET tentativas = tentativas + 1 WHERE pedido = ? AND email = ? AND tentativas < 5 AND criado_em > ? RETURNING hash",
  ).bind(pedido, email, Date.now() - 600_000).first<{ hash: string }>();
  if (!linha || linha.hash !== (await hash(pedido + String(d.codigo ?? "")))) falha(401, "Código incorreto ou vencido. Confira ou peça outro.");
}
// Invalida sem apagar: as linhas das últimas 24 horas são a contagem do limite.
const gastaCodigo = (c: Context<App>, email: string) => c.env.DB.prepare("UPDATE codigos SET tentativas = 5 WHERE email = ?").bind(email).run();

/** A credencial do Google prova o e-mail, como o código. Vale 1 hora e serve também para terminar o cadastro. */
async function confereGoogle(c: Context<App>, credencial: unknown) {
  if (!c.env.GOOGLE_CLIENTE) falha(403, "A entrada com o Google está desligada.");
  const pergunta = (url: string, init: RequestInit) => fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? (r.json() as Promise<Record<string, unknown>>) : null));
  const token = String(credencial ?? "");
  try {
    // Primeiro, se foi dada a este site: sem isso, a credencial que a pessoa deu a outro site abriria a conta dela aqui.
    const dada = await pergunta("https://oauth2.googleapis.com/tokeninfo", { method: "POST", body: new URLSearchParams({ access_token: token }) });
    const g = dada?.aud === c.env.GOOGLE_CLIENTE && (await pergunta("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${token}` } }));
    if (g && g.email_verified === true) {
      const email = emailValido(g.email);
      return { email, nome: String(g.given_name ?? ""), sobrenome: String(g.family_name ?? ""), donoGoogle: email.endsWith("@gmail.com") || !!g.hd };
    }
  } catch (e) {
    console.error("Google", String(e));
  }
  return falha(401, "Não deu para confirmar sua conta do Google. Tente de novo.");
}

const acha = async (c: Context<App>, email: string, senha: string | null = null) => {
  const u = await c.env.DB.prepare("SELECT id, ativo, papel FROM usuarios WHERE email = ?1 AND (?2 IS NULL OR senha = ?2)").bind(email, senha).first<{ id: number; ativo: number; papel: Papel }>();
  if (u && !u.ativo) falha(403, "Este acesso foi desativado. Fale com a barbearia.");
  return u;
};

app.post("/api/google", async (c) => {
  const { donoGoogle, ...pessoa } = await confereGoogle(c, (await corpo(c)).credencial);
  const u = await acha(c, pessoa.email);
  if (!u) return c.json({ cadastro: true, ...pessoa });
  // Fora do Gmail, o Google conferiu o e-mail só no dia em que a conta dele foi criada: para o painel, isso é pouco.
  if (u.papel !== "cliente" && !donoGoogle) falha(403, "Para entrar no painel com esse e-mail, use o e-mail e a senha.");
  await abreSessao(c, u.id, u.papel);
  return c.json({ cadastro: false });
});

app.post("/api/entrar-senha", async (c) => {
  const db = c.env.DB;
  const d = await corpo(c);
  const email = emailValido(d.email);
  const senha = await senhaValida(d.senha);
  const ip = rede(c.req.header("cf-connecting-ip") ?? "local");
  // Conta antes de conferir, no mesmo comando, para tentativas simultâneas não furarem o limite. Quem passa dele ainda entra pelo código ou pelo Google.
  const pode = await db.prepare(
    `INSERT INTO senhas_erradas SELECT ?1, ?2, ?3 WHERE (SELECT count(*) FROM senhas_erradas WHERE ip = ?2 AND criado_em > ?4) < 50
       AND (SELECT count(*) FROM senhas_erradas WHERE email = ?1 AND criado_em > ?4) < 20 AND (SELECT count(*) FROM senhas_erradas WHERE email = ?1 AND ip = ?2 AND criado_em > ?4) < 10`,
  ).bind(email, ip, Date.now(), Date.now() - 3600_000).run();
  if (!pode.meta.changes) falha(429, "Muitas senhas erradas. Espere uma hora ou crie outra senha em \"Esqueci ou não tenho senha\".");
  const u = await acha(c, email, senha);
  if (!u) return falha(401, "E-mail ou senha incorretos.");
  await db.prepare("DELETE FROM senhas_erradas WHERE email = ? AND ip = ?").bind(email, ip).run();
  await abreSessao(c, u.id, u.papel);
  return c.json({ ok: true });
});

/** Entra com o código. Se vier uma senha, ela passa a valer e os outros aparelhos saem da conta. */
app.post("/api/entrar", async (c) => {
  const d = await corpo(c);
  const email = emailValido(d.email);
  const senha = d.senha === undefined ? null : await senhaValida(d.senha);
  await confereCodigo(c, email, d);
  const u = await acha(c, email);
  if (!u) {
    // E-mail verificado, falta completar os dados: o código ganha novo prazo para a pessoa preencher a ficha.
    await c.env.DB.prepare("UPDATE codigos SET tentativas = 0, criado_em = ? WHERE pedido = ?").bind(Date.now(), String(d.pedido)).run();
    return c.json({ cadastro: true });
  }
  await gastaCodigo(c, email);
  if (senha) await c.env.DB.batch([
    c.env.DB.prepare("UPDATE usuarios SET senha = ? WHERE id = ?").bind(senha, u.id),
    c.env.DB.prepare("DELETE FROM sessoes WHERE usuario_id = ?").bind(u.id),
    c.env.DB.prepare("DELETE FROM senhas_erradas WHERE email = ?").bind(email),
  ]);
  await abreSessao(c, u.id, u.papel);
  return c.json({ cadastro: false });
});

function ficha(d: Record<string, unknown>) {
  const telefone = texto(d.telefone, "o telefone", 30).replace(/\D/g, "");
  const nascimento = dia(d.nascimento, "a data de aniversário");
  const nome = texto(d.nome, "o nome", 60);
  const sobrenome = texto(d.sobrenome, "o sobrenome", 80);
  if (telefone.length < 10 || telefone.length > 13) falha(400, "Informe o telefone com DDD.");
  if (nascimento >= agora().slice(0, 10) || nascimento < "1900") falha(400, "Confira a data de aniversário.");
  // A regra está na página Privacidade. Os dados de uma criança pedem autorização dos pais.
  if (nascimento > somaDias(agora().slice(0, 10), -12 * 365.25)) falha(400, "Quem tem menos de 12 anos não cria conta. O responsável marca pela conta dele e escreve o nome da criança no recado.");
  return { nome, sobrenome, nascimento, telefone };
}

/** As mesmas regras do cadastro, antes de enviar o código: o erro aparece na tela em que dá para corrigir. */
app.post("/api/ficha", async (c) => (ficha(await corpo(c)), c.json({ ok: true })));

app.post("/api/cadastro", async (c) => {
  const d = await corpo(c);
  const { nome, sobrenome, nascimento, telefone } = ficha(d);
  if (d.aceite !== true) falha(400, "Aceite a política de privacidade para criar a conta.");
  const senha = d.credencial ? "" : await senhaValida(d.senha); // quem vem do Google entra por lá
  const email = d.credencial ? (await confereGoogle(c, d.credencial)).email : emailValido(d.email);
  if (!d.credencial) await confereCodigo(c, email, d);
  const novo = await c.env.DB.prepare(
    `INSERT INTO usuarios (papel, nome, sobrenome, nascimento, telefone, email, senha, criado_em)
     VALUES ('cliente', ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING RETURNING id`,
  ).bind(nome, sobrenome, nascimento, telefone, email, senha, agora()).first<{ id: number }>();
  if (!novo) falha(409, "Já existe uma conta com esse e-mail.");
  await gastaCodigo(c, email);
  await abreSessao(c, novo.id, "cliente");
  return c.json({ ok: true }, 201);
});

app.post("/api/sair", async (c) => {
  const token = getCookie(c, "sessao");
  if (token) await c.env.DB.prepare("DELETE FROM sessoes WHERE token = ?").bind(await hash(token)).run();
  deleteCookie(c, "sessao", { path: "/" });
  return c.json({ ok: true });
});

app.get("/api/eu", (c) => c.json(c.get("usuario")));

/** A tela diz de quem é a conta: uma aba antiga não pode mexer na de quem entrou depois no mesmo navegador. */
const mesmaConta = (c: Context<App>, dados: Record<string, unknown>) => {
  if (dados.id !== eu(c).id) falha(409, "Outra conta entrou neste navegador. Recarregue a página.");
  return eu(c).id;
};

app.put("/api/eu", exige("cliente"), async (c) => {
  const dados = await corpo(c);
  const id = mesmaConta(c, dados);
  const { nome, sobrenome, nascimento, telefone } = ficha(dados);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE usuarios SET nome = ?, sobrenome = ?, nascimento = ?, telefone = ? WHERE id = ?").bind(nome, sobrenome, nascimento, telefone, id),
    // O horário guarda o nome e o telefone de quando foi pedido: nos que ainda vão acontecer, a recepção precisa dos atuais.
    c.env.DB.prepare("UPDATE agendamentos SET cliente_nome = ?, cliente_telefone = ? WHERE cliente_id = ? AND status IN ('pendente', 'confirmado') AND inicio > ?")
      .bind(`${nome} ${sobrenome}`, telefone, id, agora()),
  ]);
  return c.json({ ok: true });
});

app.post("/api/eu/excluir", exige("cliente"), async (c) => {
  await apagaCliente(c.env.DB, mesmaConta(c, await corpo(c)));
  deleteCookie(c, "sessao", { path: "/" });
  return c.json({ ok: true });
});

// ---------- Site ----------
app.get("/api/loja", async (c) => {
  const db = c.env.DB;
  const [loja, barbeiros, servicos, faz, jornada, turnos] = await db.batch<any>([
    db.prepare("SELECT nome, slogan, sobre, endereco, whatsapp, instagram, google_url, razao_social, cnpj, email, pontos_visita, caixa, caixa * comissao AS comissao, demo FROM loja"),
    db.prepare("SELECT id, nome, foto, avaliacoes, round(1.0 * soma_notas / nullif(avaliacoes, 0), 1) AS nota FROM barbeiros WHERE ativo = 1 ORDER BY id"),
    db.prepare("SELECT id, nome, descricao, categoria, preco, a_partir, duracao FROM servicos WHERE ativo = 1 ORDER BY id"),
    db.prepare("SELECT barbeiro_id, servico_id FROM barbeiro_servicos"),
    db.prepare("SELECT dia_semana, min(inicio) AS abre, max(fim) AS fecha FROM jornadas j JOIN barbeiros b ON b.id = j.barbeiro_id AND b.ativo = 1 GROUP BY dia_semana"),
    db.prepare("SELECT barbeiro_id, dia_semana, inicio, fim FROM jornadas ORDER BY inicio"),
  ]);
  return c.json({
    ...loja.results[0],
    antirrobo: c.env.TURNSTILE_CHAVE,
    google: c.env.GOOGLE_CLIENTE,
    avisos: c.env.AVISOS_SEGREDO ? c.env.AVISOS_CHAVE : "",
    barbeiros: barbeiros.results.map((b) => ({
      ...b,
      servicos: faz.results.filter((f) => f.barbeiro_id === b.id).map((f) => f.servico_id),
      jornada: turnos.results.filter((t) => t.barbeiro_id === b.id).map(({ dia_semana, inicio, fim }) => ({ dia_semana, inicio, fim })),
    })),
    servicos: servicos.results,
    funcionamento: jornada.results,
  });
});

const lista = (rota: string, sql: string) => app.get(rota, async (c) => c.json((await c.env.DB.prepare(sql).all()).results));
lista("/api/produtos", "SELECT id, nome, marca, categoria, descricao, preco, foto, destaque FROM produtos WHERE ativo = 1 ORDER BY destaque DESC, nome");
// Os mesmos 500 da lista do dono: nada fica no site fora do alcance dele.
lista("/api/conteudos", "SELECT id, tipo, titulo, url FROM (SELECT * FROM conteudos ORDER BY id DESC LIMIT 500) WHERE ativo = 1 ORDER BY id DESC");
lista("/api/recompensas", "SELECT id, nome, pontos FROM recompensas WHERE ativo = 1 ORDER BY pontos");
lista(
  "/api/workshops",
  `SELECT w.id, slug, titulo, resumo, descricao, instrutor, local, inicio, fim, vagas, preco, foto, video,
   (SELECT count(*) FROM inscricoes i WHERE i.workshop_id = w.id AND i.status IN ('pendente', 'confirmada', 'espera')) AS ocupadas
   FROM workshops w WHERE ativo = 1 ORDER BY inicio DESC`,
);

// Só comentários publicados. Sem `barbeiro`, os mais recentes da casa.
app.get("/api/depoimentos", async (c) => {
  const barbeiro = inteiro(Number(c.req.query("barbeiro") ?? 0), "barbeiro");
  const { results } = await c.env.DB.prepare(
    `SELECT d.id, d.nome, d.nota, d.texto, substr(d.criado_em, 1, 10) AS dia, d.barbeiro_id, b.nome AS barbeiro FROM depoimentos d JOIN barbeiros b ON b.id = d.barbeiro_id
     WHERE d.ativo = 1 AND d.texto <> '' AND b.ativo = 1 ${barbeiro ? "AND d.barbeiro_id = ?" : ""} ORDER BY d.id DESC LIMIT ${barbeiro ? 30 : 12}`,
  ).bind(...(barbeiro ? [barbeiro] : [])).all();
  return c.json(results);
});

app.get("/api/horarios", async (c) => {
  const q = c.req.query();
  const r = await disponibilidade(
    c.env.DB, dia(q.dia), ids((q.servicos ?? "").split(","), "um serviço"), inteiro(Number(q.barbeiro ?? 0), "barbeiro"),
    ["recepcao", "dono"].includes(c.get("usuario")?.papel ?? "") ? 0 : ANTECEDENCIA,
  );
  return c.json(r.barbeiros.map(({ id, nome, horarios }) => ({ id, nome, horarios })));
});

// ---------- Área do cliente ----------
app.post("/api/agendamentos", exige("cliente"), async (c) => {
  const d = await corpo(c);
  const u = eu(c);
  const novo = await agendar(c.env.DB, {
    id: d.id, dia: dia(d.dia), hora: horario(d.hora), barbeiro: inteiro(d.barbeiro, "barbeiro"), servicos: ids(d.servicos, "um serviço"),
    cliente: { id: u.id, nome: `${u.nome} ${u.sobrenome}`.trim(), telefone: u.telefone },
    observacao: texto(d.observacao, "a observação", 300, false), status: "pendente",
  }, ANTECEDENCIA);
  return c.json(novo, 201);
});

app.get("/api/meus", exige(), async (c) => {
  const db = c.env.DB;
  const [a, i, p] = await db.batch<any>([
    db.prepare(
      `SELECT a.id, a.inicio, a.fim, a.status, a.resposta, a.barbeiro_id, b.nome AS barbeiro,
       (SELECT json_group_array(json_object('id', servico_id, 'nome', nome)) FROM agendamento_servicos WHERE agendamento_id = a.id) AS servicos,
       (SELECT nota FROM depoimentos WHERE agendamento_id = a.id) AS nota
       FROM agendamentos a JOIN barbeiros b ON b.id = a.barbeiro_id WHERE cliente_id = ? ORDER BY inicio DESC LIMIT 50`,
    ).bind(eu(c).id),
    db.prepare(
      `SELECT i.id, i.status, CASE WHEN w.ativo = 1 THEN w.slug ELSE '' END AS slug, w.titulo, w.inicio, w.fim, w.local FROM inscricoes i JOIN workshops w ON w.id = i.workshop_id
       WHERE i.cliente_id = ? AND i.status <> 'cancelada' ORDER BY w.inicio DESC`,
    ).bind(eu(c).id),
    db.prepare("SELECT coalesce(sum(valor), 0) AS saldo FROM pontos WHERE cliente_id = ?").bind(eu(c).id),
  ]);
  return c.json({ agendamentos: a.results.map((l) => ({ ...l, servicos: JSON.parse(l.servicos) })), inscricoes: i.results, pontos: p.results[0].saldo });
});

app.post("/api/agendamentos/:id/cancelar", exige("cliente"), async (c) => {
  const r = await c.env.DB.prepare("UPDATE agendamentos SET status = CASE status WHEN 'pendente' THEN 'cancelado' ELSE 'desistiu' END WHERE id = ? AND cliente_id = ? AND status IN ('pendente', 'confirmado') AND inicio > ?")
    .bind(c.req.param("id"), eu(c).id, agora()).run();
  if (!r.meta.changes) falha(409, "Esse horário não pode mais ser cancelado por aqui. Fale com a barbearia.");
  return c.json({ ok: true });
});

app.post("/api/depoimentos", exige("cliente"), async (c) => {
  const d = await corpo(c);
  const u = eu(c);
  const r = await c.env.DB.prepare(
    `INSERT INTO depoimentos (agendamento_id, barbeiro_id, nome, nota, texto, criado_em)
     SELECT id, barbeiro_id, ?, ?, ?, ? FROM agendamentos WHERE id = ? AND cliente_id = ? AND status = 'concluido' ON CONFLICT DO NOTHING`,
  ).bind(`${u.nome.split(" ")[0]} ${u.sobrenome.charAt(0)}.`, inteiro(d.nota, "nota", 1, 5), texto(d.texto, "o comentário", 400, false), agora(), texto(d.agendamento, "o atendimento"), u.id).run();
  if (!r.meta.changes) falha(409, "Só dá para avaliar um atendimento concluído, uma vez.");
  return c.json({ ok: true }, 201);
});

app.post("/api/workshops/:id/inscrever", exige("cliente"), async (c) => {
  const id = inteiro(Number(c.req.param("id")), "workshop", 1);
  // Vaga e fila decididas dentro do mesmo comando, para duas pessoas não levarem a última vaga. Quem já espera conta: ninguém fura a fila.
  const r = await c.env.DB.prepare(
    `INSERT INTO inscricoes (id, workshop_id, cliente_id, status, criado_em)
     SELECT ?1, w.id, ?2, CASE WHEN (SELECT count(*) FROM inscricoes WHERE workshop_id = w.id AND status IN ('pendente', 'confirmada', 'espera')) < w.vagas
       THEN 'pendente' ELSE 'espera' END, ?3 FROM workshops w WHERE w.id = ?4 AND w.ativo = 1 AND w.inicio > ?3
     ON CONFLICT (workshop_id, cliente_id) DO UPDATE SET status = excluded.status, criado_em = excluded.criado_em WHERE inscricoes.status = 'cancelada'
     RETURNING status`,
  ).bind(crypto.randomUUID(), eu(c).id, agora(), id).first<{ status: string }>();
  if (!r) falha(409, "Você já fez um pedido para este workshop, ou ele já aconteceu. Veja a resposta em Minha conta.");
  return c.json(r, 201);
});

app.post("/api/inscricoes/:id/cancelar", exige("cliente"), async (c) => {
  await c.env.DB.prepare("UPDATE inscricoes SET status = 'cancelada' WHERE id = ? AND cliente_id = ? AND status IN ('pendente', 'espera', 'confirmada')").bind(c.req.param("id"), eu(c).id).run();
  return c.json({ ok: true });
});

app.get("/api/calendario/:id", async (c, segue) => {
  if (!c.get("usuario")) return c.redirect("/entrar?volta=/conta"); // é um link: com o acesso vencido, a página mostraria só o erro
  await segue();
}, exige("cliente"), async (c) => {
  const [a, i] = await c.env.DB.batch<any>([
    c.env.DB.prepare(
      `SELECT a.id, a.inicio, a.fim, l.nome || ': ' || (SELECT group_concat(nome, ' + ') FROM agendamento_servicos WHERE agendamento_id = a.id) AS titulo,
       l.endereco AS local, 'Com ' || b.nome AS descricao FROM agendamentos a JOIN barbeiros b ON b.id = a.barbeiro_id, loja l
       WHERE a.id = ? AND a.cliente_id = ? AND a.status = 'confirmado'`,
    ).bind(c.req.param("id"), eu(c).id),
    c.env.DB.prepare(
      `SELECT i.id, w.inicio, w.fim, w.titulo, w.local, 'Com ' || w.instrutor AS descricao FROM inscricoes i JOIN workshops w ON w.id = i.workshop_id
       WHERE i.id = ? AND i.cliente_id = ? AND i.status = 'confirmada'`,
    ).bind(c.req.param("id"), eu(c).id),
  ]);
  const evento = a.results[0] ?? i.results[0];
  if (!evento) falha(404, "O calendário fica disponível depois da confirmação.");
  return c.body(ics(evento), 200, { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'inline; filename="horario.ics"' });
});

app.route("/api/avisos", avisos);
app.route("/api/painel", painel);
app.route("/api/painel", financeiro);
app.all("/api/*", (c) => c.json({ erro: "Endereço não encontrado." }, 404));

app.get("/fotos/:id", async (c) => {
  const cache = (caches as unknown as { default: Cache }).default; // evita ler o banco a cada visita
  const guardada = await cache.match(c.req.url);
  if (guardada) return guardada;
  const foto = await c.env.DB.prepare("SELECT tipo, dados FROM fotos WHERE id = ?").bind(c.req.param("id")).first<{ tipo: string; dados: string }>();
  if (!foto) return c.notFound();
  const resposta = new Response(Buffer.from(foto.dados, "base64"), {
    headers: { "content-type": foto.tipo, "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" },
  });
  c.executionCtx.waitUntil(cache.put(c.req.url, resposta.clone()));
  return resposta;
});

// Título e resumo do workshop na prévia do WhatsApp e do Instagram.
app.get("/workshops/:slug", async (c) => {
  const pagina = await c.env.ASSETS.fetch(c.req.url);
  const w = await c.env.DB.prepare("SELECT titulo, resumo, foto FROM workshops WHERE slug = ? AND ativo = 1").bind(c.req.param("slug")).first<{ titulo: string; resumo: string; foto: string }>();
  if (!w) return pagina as unknown as Response;
  const define = (valor: string) => ({ element: (e: Element) => void e.setAttribute("content", valor) });
  return new HTMLRewriter()
    .on("title", { element: (e) => void e.setInnerContent(w.titulo) })
    .on('meta[property="og:title"]', define(w.titulo))
    .on('meta[property="og:description"]', define(w.resumo))
    .on('meta[property="og:image"]', define(new URL(w.foto || "/marca/logo.png", c.req.url).href))
    .transform(pagina as unknown as Response);
});

export default {
  fetch: app.fetch,
  /** A cada 15 minutos (`triggers` em wrangler.jsonc): envia os lembretes e cumpre o prazo que a página Privacidade promete. */
  async scheduled(_: unknown, env: App["Bindings"]) {
    const limpeza = env.DB.batch([
      // Depois de uma hora a linha só serve para contar os e-mails do dia: o e-mail e o endereço de internet saem dela.
      env.DB.prepare("UPDATE codigos SET email = '', ip = '' WHERE ip <> '' AND criado_em < ?").bind(Date.now() - 3600_000),
      env.DB.prepare("DELETE FROM codigos WHERE criado_em < ?").bind(Date.now() - 86_400_000),
      env.DB.prepare("DELETE FROM sessoes WHERE expira_em < ?").bind(Date.now()),
      env.DB.prepare("DELETE FROM senhas_erradas WHERE criado_em < ?").bind(Date.now() - 3600_000),
      // Foto escolhida numa ficha que ninguém salvou. Um dia de folga para a ficha que ainda está aberta.
      env.DB.prepare(`DELETE FROM fotos WHERE ${FOTO_SEM_USO} AND criado_em < ?`).bind(Date.now() - 86_400_000),
    ]);
    for (const r of await Promise.allSettled([lembra(env), limpeza])) if (r.status === "rejected") console.error("Rotina", r.reason); // uma falha não impede a outra
  },
};

// O TypeScript do projeto usa os tipos do navegador; isto existe só no Worker.
declare const HTMLRewriter: new () => {
  on(seletor: string, h: { element: (e: Element & { setInnerContent(t: string): void }) => void }): InstanceType<typeof HTMLRewriter>;
  transform(r: Response): Response;
};
