import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { pbkdf2Sync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { agora, chaveDaSenha, comissao, corrigeEmail, horariosLivres, ics, lerData, mascaraData, noDia, raias, rede, saldoCaixa, semana, somaDias } from "../compartilhado/regras.ts";
import { centavos } from "../src/comum/api.ts";
import { credencial, lembra } from "../worker/avisos.ts";
import { enviaCodigo } from "../worker/email.ts";
import { FOTO_SEM_USO } from "../worker/painel.ts";

test("horários livres respeitam almoço, ocupados, duração e hora atual", () => {
  const jornada = [{ inicio: "09:00", fim: "10:20" }, { inicio: "13:00", fim: "14:00" }];
  assert.deepEqual(horariosLivres(jornada, [], 40), ["09:00", "09:20", "09:40", "13:00", "13:20"]);
  assert.deepEqual(horariosLivres(jornada, [{ inicio: "09:40", fim: "10:20" }], 40), ["09:00", "13:00", "13:20"]);
  assert.deepEqual(horariosLivres(jornada, [], 40, 13 * 60 + 5), ["13:20"]);
  assert.deepEqual(horariosLivres([], [], 40), []);
});

test("a semana junta só os dias seguidos com o mesmo horário", () => {
  const f = (dias: number[], fecha: string) => dias.map((dia_semana) => ({ dia_semana, abre: "09:00", fecha }));
  const nomes = (x: ReturnType<typeof f>) => semana(x).map((g) => `${g.nome}: ${g.horas}`);
  assert.deepEqual(nomes([...f([1, 2, 3, 4, 5], "18:30"), ...f([6], "17:00")]), ["Segunda a sexta: 09:00 às 18:30", "Sábado: 09:00 às 17:00", "Domingo: Fechado"]);
  assert.deepEqual(nomes([...f([2, 4], "18:00"), ...f([6, 0], "12:00")]), ["Segunda: Fechado", "Terça: 09:00 às 18:00", "Quarta: Fechado", "Quinta: 09:00 às 18:00", "Sexta: Fechado", "Sábado e domingo: 09:00 às 12:00"]);
});

test("e-mail com jeito de erro de digitação ganha correção, e os outros passam", () => {
  for (const errado of ["gmial.com", "gmai.com", "gmaill.com", "gamil.com", "gmail.con", "gmail.co", "gmail.com.br"]) assert.equal(corrigeEmail(`Ana@${errado}`), "ana@gmail.com", errado);
  assert.equal(corrigeEmail("ana@hotmal.com"), "ana@hotmail.com");
  assert.equal(corrigeEmail("ana@yaho.com.br"), "ana@yahoo.com.br");
  for (const certo of ["gmail.com", "ymail.com", "email.com", "uol.com.br", "bol.com.br", "outlook.com.br", "empresa.com.br", ""]) assert.equal(corrigeEmail(`ana@${certo}`), "", certo);
});

test("no IPv6, trocar de endereço dentro da mesma rede não zera a contagem", () => {
  assert.equal(rede("177.10.20.30"), "177.10.20.30");
  assert.equal(rede("2804:14c:5b:1::a"), rede("2804:14c:5b:1:9:8:7:6"));
  assert.equal(rede("2804:14c::a"), rede("2804:14c:0:0:9:8:7:6"));
  assert.notEqual(rede("2804:14c:5b:1::a"), rede("2804:14c:5b:2::a"));
});

test("a credencial do lembrete confere com a chave pública", async () => {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const AVISOS_CHAVE = Buffer.from(await crypto.subtle.exportKey("raw", par.publicKey)).toString("base64url");
  const AVISOS_SEGREDO = (await crypto.subtle.exportKey("jwk", par.privateKey)).d;
  const texto = await credencial({ AVISOS_CHAVE, AVISOS_SEGREDO, REMETENTE: "Loja <oi@loja.test>" } as Parameters<typeof credencial>[0], "https://fcm.googleapis.com");
  const [, dados, assinatura, k] = texto.match(/^vapid t=([\w-]+\.[\w-]+)\.([\w-]+), k=([\w-]+)$/)!;
  assert.equal(k, AVISOS_CHAVE);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, par.publicKey, Buffer.from(assinatura, "base64url"), Buffer.from(dados)));
  const { aud, sub, exp } = JSON.parse(Buffer.from(dados.split(".")[1], "base64url").toString());
  assert.deepEqual([aud, sub], ["https://fcm.googleapis.com", "mailto:oi@loja.test"]);
  assert.ok(exp > Date.now() / 1000 && exp < Date.now() / 1000 + 24 * 3600, "os serviços recusam prazo acima de 24 horas");
});

test("a conta da senha nunca muda, e não depende de como o e-mail e o acento foram digitados", async () => {
  const certa = pbkdf2Sync("a\u00e7\u00e3o 1234", "barbearia:ana@x.com", 600_000, 32, "sha256").toString("hex");
  assert.equal(await chaveDaSenha(" Ana@X.com", "ac\u0327a\u0303o 1234"), certa);
  assert.notEqual(await chaveDaSenha("bia@x.com", "a\u00e7\u00e3o 1234"), certa);
});

test("o código sai pelo Resend com o nome da loja protegido, e a recusa vira erro", async (t) => {
  const pedidos: { url: string; cab: Record<string, string>; corpo: Record<string, string> }[] = [];
  let resposta = Response.json({ id: "1" });
  t.mock.method(globalThis, "fetch", async (url: string, o: { headers: Record<string, string>; body: string }) => (pedidos.push({ url, cab: o.headers, corpo: JSON.parse(o.body) }), resposta));
  const env = { REMETENTE: "Loja <oi@loja.test>", RESEND_SEGREDO: "abc", DB: { prepare: () => ({ first: async () => "Zé & <b>Filhos</b>" }) } } as unknown as Parameters<typeof enviaCodigo>[0];
  await enviaCodigo(env, "https://loja.test", "ana@gmail.com", "012345");
  const [{ url, cab, corpo }] = pedidos;
  assert.equal(url, "https://api.resend.com/emails");
  assert.equal(cab.authorization, "Bearer abc");
  assert.ok(cab["user-agent"], "sem ele o Resend responde 403");
  assert.deepEqual([corpo.from, corpo.to, corpo.subject], ["Loja <oi@loja.test>", ["ana@gmail.com"], "012345 é o seu código de acesso"]);
  assert.ok(corpo.html.includes("Zé &amp; &lt;b&gt;Filhos&lt;/b&gt;") && corpo.html.includes("012345") && corpo.html.includes('src="https://loja.test/apple-touch-icon.png"'));
  assert.ok(corpo.text.includes("012345"));
  resposta = Response.json({ name: "daily_quota_exceeded" }, { status: 429 });
  await assert.rejects(enviaCodigo(env, "https://loja.test", "ana@gmail.com", "012345"), /429 .*daily_quota_exceeded/);
});

test("bloqueio de vários dias ocupa o dia inteiro", () => {
  const ferias = { inicio: "2026-12-20 08:00", fim: "2026-12-26 12:00" };
  assert.deepEqual(noDia(ferias, "2026-12-22"), { inicio: "00:00", fim: "24:00" });
  assert.deepEqual(noDia(ferias, "2026-12-26"), { inicio: "00:00", fim: "12:00" });
});

test("na agenda, só quem se cruza divide a coluna", () => {
  const f = (de: number, ate: number) => ({ de, ate });
  assert.deepEqual(raias([f(0, 20), f(20, 40)]), [{ raia: 0, total: 1 }, { raia: 0, total: 1 }]);
  // Um bloqueio longo por cima de dois atendimentos seguidos: eles dividem a segunda raia. O último já não cruza ninguém.
  assert.deepEqual(raias([f(0, 100), f(10, 30), f(30, 60), f(100, 120)]), [{ raia: 0, total: 2 }, { raia: 1, total: 2 }, { raia: 1, total: 2 }, { raia: 0, total: 1 }]);
  assert.deepEqual(raias([f(0, 30), f(0, 30), f(10, 40)]).map((r) => r.raia), [0, 1, 2]);
});

test("comissão arredonda para centavo e caixa fecha", () => {
  assert.equal(comissao(5990, 12.5), 749);
  assert.equal(comissao(6000, 0), 0);
  assert.equal(saldoCaixa({ troco: 10000, dinheiro: 18000, suprimentos: 2000, sangrias: 5000 }), 25000);
});

test("calendário usa UTC e escapa vírgulas", () => {
  const e = ics({ id: "x", titulo: "Corte", local: "Av. Tiradentes, 804", descricao: "", inicio: "2026-12-22 22:00", fim: "2026-12-22 22:40" });
  assert.match(e, /DTSTART:20261223T010000Z/);
  assert.match(e, /LOCATION:Av\. Tiradentes\\, 804/);
  assert.equal(somaDias("2026-12-31", 1), "2027-01-01");
});

test("banco recusa horário duplicado e segundo caixa aberto", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../db/migrations/0001_inicial.sql", import.meta.url), "utf8"));
  db.exec(`INSERT INTO barbeiros (id, nome) VALUES (1, 'A'), (2, 'B');
    INSERT INTO usuarios (id, papel, nome, email, criado_em) VALUES (1, 'dono', 'D', 'd@x', '');`);
  const agenda = (id: string, barbeiro: number, inicio: string, fim: string, status = "pendente") =>
    db.prepare("INSERT INTO agendamentos (id, cliente_nome, barbeiro_id, inicio, fim, status, criado_em) VALUES (?, 'C', ?, ?, ?, ?, '')")
      .run(id, barbeiro, `2026-12-22 ${inicio}`, `2026-12-22 ${fim}`, status);
  agenda("a", 1, "10:00", "10:40");
  assert.throws(() => agenda("b", 1, "10:20", "11:00"), /horario_ocupado/);
  agenda("c", 1, "10:40", "11:20"); // encostado pode
  agenda("d", 2, "10:00", "10:40"); // outro barbeiro pode
  agenda("e", 1, "10:00", "10:40", "recusado");
  assert.throws(() => db.exec("UPDATE agendamentos SET status = 'confirmado' WHERE id = 'e'"), /horario_ocupado/);
  db.exec("UPDATE agendamentos SET status = 'confirmado' WHERE id = 'a'");

  db.exec("INSERT INTO caixas (aberto_em, aberto_por, troco) VALUES ('x', 1, 0)");
  assert.throws(() => db.exec("INSERT INTO caixas (aberto_em, aberto_por, troco) VALUES ('y', 1, 0)"), /UNIQUE/);
});

test("limpeza de fotos leva só as que nenhum cadastro usa", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("db/migrations/0001_inicial.sql", "utf8"));
  for (const f of ["sobra", "corte", "produto"]) db.prepare("INSERT INTO fotos (id, tipo, dados) VALUES (?, 'image/png', '')").run(f);
  db.exec("INSERT INTO conteudos (tipo, titulo, url) VALUES ('foto', 'a', '/fotos/corte'), ('video', 'b', 'https://youtu.be/sobra')");
  db.exec("INSERT INTO produtos (nome, preco, foto, ativo) VALUES ('a', 1, '/fotos/produto', 0)");
  assert.deepEqual(db.prepare(`SELECT id FROM fotos WHERE ${FOTO_SEM_USO}`).all().map((f) => f.id), ["sobra"]);
});

test("valor digitado: ponto só separa milhar", () => {
  assert.equal(centavos("1.234,50"), 123450);
  assert.equal(centavos("R$ 60"), 6000);
  assert.equal(centavos("45,5"), 4550);
  for (const errado of ["45.50", "1.23,4", "", "-5", "12,345"]) assert.ok(Number.isNaN(centavos(errado)), errado);
});

test("lembrete: só o confirmado das próximas 2 horas, uma vez, e esquece o aparelho que sumiu", async (t) => {
  const db = new DatabaseSync(":memory:");
  for (const m of ["0001_inicial", "0002_avisos"]) db.exec(readFileSync(`db/migrations/${m}.sql`, "utf8"));
  db.exec("INSERT INTO barbeiros (id, nome) VALUES (1, 'a'); INSERT INTO usuarios (id, papel, nome, email, criado_em) VALUES (1, 'cliente', 'a', 'a', '')");
  const emMinutos = (m: number) => agora(new Date(Date.now() + m * 60_000));
  const marca = db.prepare("INSERT INTO agendamentos (id, cliente_id, cliente_nome, cliente_telefone, barbeiro_id, inicio, fim, status, criado_em) VALUES (?, 1, '', '', 1, ?, ?, ?, '')");
  for (const [id, minutos, status] of [["perto", 90, "confirmado"], ["pendente", 60, "pendente"], ["longe", 180, "confirmado"], ["passou", -30, "confirmado"]] as const) marca.run(id, emMinutos(minutos), emMinutos(minutos + 5), status);
  for (const a of ["vivo", "morto"]) db.prepare("INSERT INTO aparelhos VALUES (?, 1, 0)").run(`https://fcm.googleapis.com/${a}`);
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const env = {
    DB: { prepare: (q: string) => ({ bind: (...a: string[]) => ({ all: async () => ({ results: db.prepare(q).all(...a) }), run: async () => db.prepare(q).run(...a) }) }) },
    REMETENTE: "a@b.com", AVISOS_CHAVE: Buffer.from(await crypto.subtle.exportKey("raw", par.publicKey)).toString("base64url"), AVISOS_SEGREDO: (await crypto.subtle.exportKey("jwk", par.privateKey)).d,
  } as unknown as Parameters<typeof lembra>[0];
  const chamados: string[] = [];
  t.mock.method(globalThis, "fetch", async (u: string) => (chamados.push(u.split("/").at(-1)!), new Response(null, { status: u.endsWith("morto") ? 410 : 201 })));
  await lembra(env);
  await lembra(env);
  assert.deepEqual(chamados.toSorted(), ["morto", "vivo"]);
  assert.deepEqual(db.prepare("SELECT id FROM agendamentos WHERE lembrado_em <> ''").all().map((l) => l.id), ["perto"]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM aparelhos").get()!.n, 1);
});

test("cópia do banco: foto grande vira pedaços que cabem no D1 e volta igual", () => {
  const pasta = mkdtempSync(`${tmpdir()}/copia-`);
  const dados = "aB3+/".repeat(50_000);
  const comeco = "CREATE TABLE fotos (id TEXT, tipo TEXT, dados TEXT);\n";
  writeFileSync(`${pasta}/copia.sql`, `${comeco}INSERT INTO "fotos" ("id","tipo","dados") VALUES('x-1','image/webp','${dados}');\nINSERT INTO "fotos" ("id","tipo","dados") VALUES('x-2','image/png','abc');\n`);
  execFileSync(process.execPath, ["ferramentas/prepara-copia.mjs", `${pasta}/copia.sql`]);
  const pronta = readFileSync(`${pasta}/copia-pronta.sql`, "utf8");
  rmSync(pasta, { recursive: true });
  assert.ok(pronta.split("\n").every((l) => Buffer.byteLength(l) <= 100_000));
  const db = new DatabaseSync(":memory:");
  db.exec(pronta);
  assert.deepEqual(db.prepare("SELECT dados FROM fotos ORDER BY id").all().map((l) => l.dados), [dados, "abc"]);
});

test("data digitada: a máscara põe as barras e só vale dia que existe", () => {
  assert.equal(mascaraData("3112"), "31/12");
  assert.equal(mascaraData("31122000"), "31/12/2000");
  assert.equal(mascaraData("5/"), "05");
  assert.equal(mascaraData("5/3/2000"), "05/03/2000");
  assert.equal(mascaraData("2000-12-31"), "31/12/2000");
  assert.equal(lerData("31/12/2000"), "2000-12-31");
  assert.equal(lerData("29/02/2024"), "2024-02-29");
  for (const ruim of ["", "31/12", "29/02/2023", "31/04/2024", "00/01/2024", "01/13/2024", "01/01/0024"]) assert.equal(lerData(ruim), "", ruim);
});
