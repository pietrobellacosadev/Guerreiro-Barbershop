import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import servidor from "../worker/index.ts";
import { agora, somaDias } from "../compartilhado/regras.ts";

/** O servidor de verdade sobre um banco em memória: não precisa de `npm run dev` nem mexe na demonstração. As pessoas: 1 dono, 2 recepção, 3 e 5 barbeiros, 4 cliente. */
function barbearia() {
  const db = new DatabaseSync(":memory:");
  for (const m of ["0001_inicial", "0002_avisos"]) db.exec(readFileSync(`db/migrations/${m}.sql`, "utf8"));
  const ontem = somaDias(agora().slice(0, 10), -1), amanha = somaDias(agora().slice(0, 10), 1);
  db.exec(`INSERT INTO loja (id, nome) VALUES (1, 'L'); INSERT INTO barbeiros (id, nome, comissao_servico) VALUES (1, 'A', 40), (2, 'B', 50); INSERT INTO servicos (id, nome, preco, duracao) VALUES (1, 'Corte', 6000, 40);
    INSERT INTO usuarios (id, papel, nome, email, barbeiro_id, criado_em) VALUES (1, 'dono', 'D', 'd@x.com', NULL, ''), (2, 'recepcao', 'R', 'r@x.com', NULL, ''), (3, 'barbeiro', 'A', 'a@x.com', 1, ''), (4, 'cliente', 'C', 'c@x.com', NULL, ''), (5, 'barbeiro', 'B', 'b@x.com', 2, '');
    INSERT INTO agendamentos (id, cliente_id, cliente_nome, barbeiro_id, inicio, fim, status, criado_em) VALUES ('do-b', 4, 'C', 2, '${ontem} 10:00', '${ontem} 10:40', 'confirmado', '');
    INSERT INTO bloqueios (id, barbeiro_id, inicio, fim) VALUES (1, 2, '${amanha} 10:00', '${amanha} 11:00')`);

  const roda = (q: string, a: any[] = []) => ({
    bind: (...x: any[]) => roda(q, x),
    first: async (c?: string) => { const l = db.prepare(q).get(...a) ?? null; return c && l ? l[c] : l; },
    all: async () => ({ results: db.prepare(q).all(...a), meta: { changes: Number(db.prepare("SELECT changes() n").get()!.n) } }),
    run: async () => ({ meta: { changes: Number(db.prepare(q).run(...a).changes) } }),
  });
  const batch = async (lista: any[]) => {
    db.exec("BEGIN");
    try {
      const r = [];
      for (const x of lista) r.push(await x.all());
      db.exec("COMMIT");
      return r;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const env = { DB: { prepare: (q: string) => roda(q), batch }, REMETENTE: "a@x.com", RESEND_SEGREDO: "x" } as any;
  const pedir = async (id: number, rota: string, corpo?: unknown, method = corpo === undefined ? "GET" : "POST") =>
    servidor.fetch(new Request(`http://x/api${rota}`, { method, body: JSON.stringify(corpo), headers: { "content-type": "application/json", origin: "http://x", cookie: `sessao=s${id}` } }), env);
  const pessoas = [1, 2, 3, 4, 5].map((id) => {
    db.prepare("INSERT INTO sessoes VALUES (?, ?, ?)").run(createHash("sha256").update(`s${id}`).digest("hex"), id, Date.now() + 1e7);
    return async (rota: string, corpo?: unknown, method?: string) => (await pedir(id, rota, corpo, method)).status;
  });
  const ler = async (id: number, rota: string, corpo?: unknown): Promise<any> => (await pedir(id, rota, corpo)).json();
  const visitante = async (rota: string, corpo?: unknown) => (await pedir(0, rota, corpo)).status;
  return { db, env, ontem, pessoas, visitante, ler, um: (q: string) => Object.values(db.prepare(q).get()!)[0] };
}

test("sem entrar na conta, ninguém agenda, se inscreve, avalia nem desmarca", async () => {
  const { um, ontem, visitante } = barbearia();
  const pedido = { id: crypto.randomUUID(), dia: somaDias(ontem, 3), hora: "10:00", barbeiro: 1, servicos: [1] };
  for (const [rota, corpo] of [["/agendamentos", pedido], ["/agendamentos/do-b/cancelar", {}], ["/workshops/1/inscrever", {}], ["/inscricoes/1/cancelar", {}], ["/depoimentos", { agendamento: "do-b", nota: 5 }], ["/avisos", {}], ["/eu/excluir", { id: 4 }], ["/meus"]] as [string, unknown?][]) {
    assert.equal(await visitante(rota, corpo), 401, rota);
  }
  assert.equal(um("SELECT (SELECT count(*) FROM agendamentos WHERE status = 'confirmado') + (SELECT count(*) FROM agendamentos)"), 2);
});

test("cada um só mexe no que é seu", async () => {
  const { db, um, pessoas: [dono, recepcao, barbeiro, cliente, outro] } = barbearia();
  assert.equal(await barbeiro("/painel/agendamentos/do-b/presenca", { status: "concluido" }), 404);
  await barbeiro("/painel/bloqueios/1", undefined, "DELETE");
  assert.equal(um("SELECT count(*) FROM bloqueios"), 1);
  assert.equal(await recepcao("/painel/clientes/4/excluir", {}), 403);
  assert.equal(await cliente("/avisos", { endereco: "https://exemplo.com/x" }), 400);

  const naRecepcao = (email: string) => dono("/painel/equipe", { nome: "Novo", email, papel: "recepcao" });
  assert.equal(await naRecepcao("b@x.com"), 409, "acesso ativo não muda de função");
  assert.equal(await naRecepcao("c@x.com"), 409, "conta de cliente não vira acesso ao painel");
  db.exec("UPDATE usuarios SET ativo = 0 WHERE id = 4");
  assert.equal(await naRecepcao("c@x.com"), 409, "nem desativada");
  assert.equal(await dono("/painel/equipe/5", { ativo: false }, "PUT"), 200);
  assert.equal(await naRecepcao("b@x.com"), 201);
  assert.deepEqual({ ...db.prepare("SELECT papel, nome, barbeiro_id, ativo FROM usuarios WHERE id = 5").get() }, { papel: "recepcao", nome: "Novo", barbeiro_id: null, ativo: 1 });
  assert.equal(await outro("/painel/pendencias"), 401, "reativar não devolve o aparelho perdido");
});

test("dinheiro: comissão só quando ligada, um caixa por dia, e venda de caixa fechado não volta", async () => {
  const { db, um, ontem, pessoas: [dono, recepcao] } = barbearia();
  const vender = () => recepcao("/painel/vendas", { agendamento: "do-b", forma: "dinheiro", itens: [{ tipo: "servico", id: 1, qtd: 1, valor: 6000, barbeiro: 2 }] });
  const estornar = () => dono(`/painel/vendas/${um("SELECT id FROM vendas ORDER BY rowid DESC")}/estornar`, {});
  const comissao = () => um("SELECT comissao FROM venda_itens ORDER BY id DESC");
  assert.equal(await recepcao("/painel/caixa/abrir", { troco: 0 }), 201);
  assert.equal(await vender(), 201);
  assert.equal(comissao(), 0);
  assert.equal(await estornar(), 200);

  assert.equal(await dono("/painel/loja", { nome: "L", comissao: true }, "PUT"), 200);
  db.exec(`UPDATE caixas SET aberto_em = '${ontem} 09:00'`);
  assert.equal(await vender(), 409, "caixa esquecido aberto");
  assert.equal(await recepcao("/painel/caixa/fechar", { contado: 0 }), 200);
  assert.equal(await recepcao("/painel/caixa/abrir", { troco: 0 }), 201);
  assert.equal(await vender(), 201);
  assert.equal(comissao(), 3000);

  db.exec("UPDATE venda_itens SET comissao_paga_em = 'x'");
  assert.equal(await estornar(), 409, "comissão já paga");
  db.exec("UPDATE venda_itens SET comissao_paga_em = ''");
  assert.equal(await recepcao("/painel/caixa/fechar", { contado: 6000 }), 200);
  assert.equal(await estornar(), 409, "caixa fechado");
});

test("sem caixa, o faturamento é o dos atendimentos concluídos, e venda antiga não trava a presença", async () => {
  const { db, ontem, ler, pessoas: [dono, recepcao] } = barbearia();
  db.exec("INSERT INTO agendamento_servicos VALUES ('do-b', 1, 'Corte', 5500)");
  const financeiro = () => ler(1, `/painel/financeiro?de=${ontem}&ate=${ontem}`);
  const presenca = (status: string) => recepcao("/painel/agendamentos/do-b/presenca", { status });
  assert.equal((await financeiro()).resumo.faturamento, 0, "confirmado ainda não conta");
  assert.equal(await presenca("concluido"), 200);
  const { resumo, barbeiros, servicos, porDia } = await financeiro();
  assert.deepEqual([resumo.faturamento, resumo.vendas, resumo.presencas], [5500, 1, 1]);
  assert.deepEqual(barbeiros.map((b: any) => [b.nome, b.servicos]), [["B", 5500], ["A", 0]]);
  assert.deepEqual([servicos, porDia], [[{ nome: "Corte", qtd: 1, total: 5500 }], [{ dia: ontem, servicos: 5500, produtos: null }]]);

  assert.equal(await dono("/painel/loja", { nome: "L", caixa: true }, "PUT"), 200);
  assert.equal((await financeiro()).resumo.faturamento, 0, "com o caixa, só o que foi recebido");
  await recepcao("/painel/caixa/abrir", { troco: 0 });
  assert.equal(await recepcao("/painel/vendas", { agendamento: "do-b", forma: "pix", itens: [{ tipo: "servico", id: 1, qtd: 1, valor: 6000, barbeiro: 2 }] }), 201);
  assert.equal(await presenca("faltou"), 409);
  assert.equal(await dono("/painel/loja", { nome: "L" }, "PUT"), 200);
  assert.equal((await ler(1, "/loja")).caixa, 1, "salvar a ficha não desliga o caixa");
  assert.equal(await dono("/painel/loja", { nome: "L", caixa: false }, "PUT"), 200);
  assert.equal(await presenca("faltou"), 200);
  assert.equal((await financeiro()).resumo.faturamento, 0, "quem faltou não conta");
});

test("o dono vê a agenda, mas não os pedidos aguardando", async () => {
  const { db, ontem, ler, pessoas: [dono, recepcao] } = barbearia();
  db.exec(`INSERT INTO agendamentos (id, cliente_id, cliente_nome, barbeiro_id, inicio, fim, status, criado_em) VALUES ('pedido', 4, 'C', 1, '${ontem} 15:00', '${ontem} 15:40', 'pendente', '')`);
  const marcados = async (id: number) => (await ler(id, "/painel/bloqueios", { barbeiro: 1, dia: ontem, de: "15:00", ate: "15:30" })).marcados;
  const agenda = async (id: number) => (await ler(id, `/painel/agenda?dia=${ontem}`)).agendamentos.map((a: any) => a.id);
  assert.deepEqual([await agenda(1), await agenda(2)], [["do-b"], ["do-b", "pedido"]]);
  assert.deepEqual([(await ler(1, "/painel/clientes/4/horarios")).length, (await ler(2, "/painel/clientes/4/horarios")).length], [1, 2]);
  assert.equal(await dono("/painel/pendencias"), 403);
  assert.equal(await dono("/painel/inscricoes/1", { status: "confirmada" }), 403);
  assert.deepEqual([await marcados(1), await marcados(2)], [0, 1], "o bloqueio não conta ao dono o pedido que ele não vê");
  db.exec("DELETE FROM bloqueios");
  assert.equal(await dono("/painel/agendamentos/pedido/responder", { aceitar: true }), 403);
  assert.equal(await recepcao("/painel/agendamentos/pedido/responder", { aceitar: true }), 200);
});

test("clientes: cada filtro acha só quem deve, e a ordem muda", async () => {
  const { db, ler, pessoas: [, recepcao] } = barbearia();
  const dia = (n: number) => somaDias(agora().slice(0, 10), -n);
  const pessoa = db.prepare("INSERT INTO usuarios (id, papel, nome, nascimento, email, criado_em) VALUES (?, 'cliente', ?, ?, ?, '')");
  const hora = db.prepare("INSERT INTO agendamentos (id, cliente_id, cliente_nome, barbeiro_id, inicio, fim, status, criado_em) VALUES (?, ?, '', ?, ?, ?, ?, '')");
  let n = 0;
  const horario = (cliente: number, barbeiro: number, d: number, status: string) => hora.run(`h${++n}`, cliente, barbeiro, `${dia(d)} 09:00`, `${dia(d)} 09:40`, status);
  [[11, "Érica", "1990-03-20"], [12, "Zeca", "1990-03-05"], [13, "Ana", "1990-07-01"]].forEach(([id, nome, nasceu]) => pessoa.run(id, nome, nasceu, `${id}@x.com`));
  horario(11, 1, 40, "concluido"), horario(11, 1, 50, "concluido"), horario(11, 1, 5, "faltou"); // Érica: sumida, com uma falta recente
  horario(12, 2, 30, "concluido"); // Zeca: exatamente 30 dias
  const acha = async (filtro: string) => (await ler(2, `/painel/clientes?${filtro}`)).clientes.map((c: any) => c.nome.trim());
  assert.deepEqual(await acha(""), ["Ana", "C", "Érica", "Zeca"]);
  assert.equal((await ler(2, "/painel/clientes")).total, 4);
  assert.deepEqual(await acha("visita=ate30"), ["Zeca"]);
  assert.deepEqual(await acha("visita=mais30"), ["Érica"], "a falta recente não conta como visita");
  assert.deepEqual(await acha("visita=nunca"), ["Ana", "C"]);
  assert.deepEqual(await acha("ausencia=com"), ["Érica"]);
  assert.deepEqual(await acha("ausencia=sem&barbeiro=2"), ["Zeca"]);
  assert.deepEqual(await acha("mes=03&ordem=dia"), ["Zeca", "Érica"]);
  assert.deepEqual((await acha("ordem=visitas")).slice(0, 2), ["Érica", "Zeca"]);
  assert.deepEqual((await acha("ordem=recentes")).slice(0, 2), ["Zeca", "Érica"]);
  assert.deepEqual(await acha("busca=erica&ordem=constructor"), ["Érica"]);
  assert.equal(await recepcao("/painel/clientes?visita=x"), 400);
});

test("Google: só entra credencial assinada por ele, para este site, com e-mail confirmado", async (t) => {
  const { db, env, um, visitante, ler } = barbearia();
  const cria = () => crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as Promise<CryptoKeyPair>;
  const [certa, falsa] = [await cria(), await cria()];
  t.mock.method(globalThis, "fetch", async () => Response.json({ keys: [{ ...(await crypto.subtle.exportKey("jwk", certa.publicKey)), kid: "k", alg: "RS256" }] }));
  t.mock.method(console, "error", () => {});
  const b64 = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
  const credencial = async (dados: object, chave = certa) => {
    const corpo = `${b64({ alg: "RS256", typ: "JWT", kid: "k" })}.${b64({ iss: "https://accounts.google.com", aud: "site", exp: Date.now() / 1000 + 60, email: "novo@gmail.com", email_verified: true, given_name: "Ana", family_name: "Lima", ...dados })}`;
    return `${corpo}.${Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", chave.privateKey, Buffer.from(corpo))).toString("base64url")}`;
  };
  const entra = async (dados: object, chave?: CryptoKeyPair) => visitante("/google", { credencial: await credencial(dados, chave) });

  assert.equal(await entra({}), 403, "sem o ID do cliente fica desligado");
  env.GOOGLE_CLIENTE = "site";
  for (const errada of [{ aud: "outro-site" }, { iss: "https://golpe.com" }, { exp: 1 }, { email_verified: false }]) assert.equal(await entra(errada), 401, JSON.stringify(errada));
  assert.equal(await entra({}, falsa), 401, "assinada por outra chave");
  assert.equal(await visitante("/google", {}), 401);

  assert.equal(await entra({ email: "C@x.com" }), 200);
  assert.equal(await entra({ email: "d@x.com" }), 403, "painel com e-mail de fora do Google pede o código");
  assert.equal(await entra({ email: "d@x.com", hd: "x.com" }), 200);
  db.exec("UPDATE usuarios SET ativo = 0 WHERE id = 4");
  assert.equal(await entra({ email: "c@x.com" }), 403);

  const nova = await credencial({});
  assert.deepEqual(await ler(0, "/google", { credencial: nova }), { cadastro: true, email: "novo@gmail.com", nome: "Ana", sobrenome: "Lima" });
  const ficha = { nome: "Ana", sobrenome: "Lima", nascimento: "1990-05-10", telefone: "19999990000", aceite: true };
  assert.equal(await visitante("/cadastro", { ...ficha, email: "d@x.com", credencial: await credencial({}, falsa) }), 401);
  assert.equal(await visitante("/cadastro", { ...ficha, email: "vitima@x.com", credencial: nova }), 201);
  assert.equal(um("SELECT group_concat(email) FROM usuarios WHERE id > 5"), "novo@gmail.com", "vale o e-mail do Google, não o que a tela mandar");
});

test("e-mails do dia: os clientes param em 75, a equipe ainda entra, e depois de uma hora o e-mail some", async (t) => {
  const { db, env, um, pessoas: [, , , cliente] } = barbearia();
  t.mock.method(globalThis, "fetch", async () => new Response("{}"));
  const antigo = db.prepare("INSERT INTO codigos VALUES (?, ?, 'ip', '', ?, 0)");
  for (let i = 0; i < 74; i++) antigo.run(`p${i}`, `c${i}@x.com`, Date.now() - 2 * 3600_000);
  await servidor.scheduled(null, env);
  assert.equal(um("SELECT count(*) FROM codigos WHERE email = '' AND ip = ''"), 74);
  assert.equal(await cliente("/codigo", { email: "novo@x.com" }), 200);
  assert.equal(await cliente("/codigo", { email: "outro@x.com" }), 429);
  assert.equal(await cliente("/codigo", { email: "r@x.com" }), 200);
});
