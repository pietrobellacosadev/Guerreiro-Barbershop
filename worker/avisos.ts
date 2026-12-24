import { Buffer } from "node:buffer";
import { Hono } from "hono";
import { type App, corpo, eu, exige, falha, texto } from "./comum.ts";
import { agora } from "../compartilhado/regras.ts";

/** Lembrete no celular (Web Push). O aviso sai vazio e o aparelho busca o texto aqui: Google e Apple não veem o horário de ninguém. */
export const avisos = new Hono<App>();
const ANTES = 2 * 3600_000; // a tela Minha conta diz "2 horas antes"
const daquiAPouco = () => agora(new Date(Date.now() + ANTES));

// O servidor vai chamar esse endereço: só os serviços de notificação dos navegadores, nunca um que o cliente escolha.
const SERVICO = /^https:\/\/([\w-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)\//;
const doNavegador = (e: string) => SERVICO.test(e) || (!!import.meta.env?.DEV && e.startsWith("http://localhost:"));

avisos.post("/", exige("cliente"), async (c) => {
  const endereco = texto((await corpo(c)).endereco, "o aparelho", 1000);
  if (!doNavegador(endereco)) falha(400, "Este navegador não recebe lembretes.");
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO aparelhos VALUES (?, ?, ?) ON CONFLICT (endereco) DO UPDATE SET usuario_id = excluded.usuario_id, criado_em = excluded.criado_em").bind(endereco, eu(c).id, Date.now()),
    c.env.DB.prepare("DELETE FROM aparelhos WHERE usuario_id = ?1 AND endereco NOT IN (SELECT endereco FROM aparelhos WHERE usuario_id = ?1 ORDER BY criado_em DESC LIMIT 3)").bind(eu(c).id),
  ]);
  return c.json({ ok: true }, 201);
});

// Estas duas não pedem login: o aparelho responde ao aviso mesmo com o acesso vencido, e só ele conhece o próprio endereço.
avisos.post("/desligar", async (c) => {
  await c.env.DB.prepare("DELETE FROM aparelhos WHERE endereco = ?").bind(texto((await corpo(c)).endereco, "o aparelho", 1000)).run();
  return c.json({ ok: true });
});

avisos.post("/texto", async (c) => {
  // Todos os das próximas 2 horas, e não só um: na mesma conta o pai marca o dele e o do filho, e o segundo aviso troca o primeiro no aparelho.
  const { results: horarios } = await c.env.DB.prepare(
    `SELECT a.inicio, b.nome AS barbeiro, (SELECT group_concat(nome, ' + ') FROM agendamento_servicos WHERE agendamento_id = a.id) AS servicos
     FROM aparelhos p JOIN agendamentos a ON a.cliente_id = p.usuario_id JOIN barbeiros b ON b.id = a.barbeiro_id
     WHERE p.endereco = ? AND a.status = 'confirmado' AND a.inicio > ? AND a.inicio <= ? ORDER BY a.inicio`,
  ).bind(texto((await corpo(c)).endereco, "o aparelho", 1000), agora(), daquiAPouco()).all<{ inicio: string; barbeiro: string; servicos: string }>();
  if (!horarios.length) return c.json(null);
  const horas = new Intl.ListFormat("pt-BR").format(horarios.map((h) => h.inicio.slice(11)));
  return c.json({ titulo: `${horarios.length > 1 ? "Seus horários:" : "Seu horário é às"} ${horas}`, texto: horarios.map((h) => `${h.servicos} com ${h.barbeiro}`).join(" · ") });
});

const b64 = (b: string | ArrayBuffer | Uint8Array) => Buffer.from(b as Uint8Array).toString("base64url");
/** Prova ao serviço de notificação que o aviso saiu deste site (VAPID, RFC 8292). Vale para todos os aparelhos do mesmo serviço. */
export async function credencial(env: App["Bindings"], servico: string) {
  const ponto = Buffer.from(env.AVISOS_CHAVE, "base64url"); // 1 byte fixo, 32 de x e 32 de y
  const chave = await crypto.subtle.importKey(
    "jwk", { kty: "EC", crv: "P-256", x: b64(ponto.subarray(1, 33)), y: b64(ponto.subarray(33)), d: env.AVISOS_SEGREDO }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"],
  );
  const contato = env.REMETENTE.match(/[^<\s]+@[^>\s]+/)?.[0];
  const dados = `${b64('{"typ":"JWT","alg":"ES256"}')}.${b64(JSON.stringify({ aud: servico, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: `mailto:${contato}` }))}`;
  return `vapid t=${dados}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, chave, Buffer.from(dados)))}, k=${env.AVISOS_CHAVE}`;
}

/** A cada 15 minutos: avisa quem tem horário confirmado nas próximas 2 horas. */
export async function lembra(env: App["Bindings"]) {
  if (!env.AVISOS_CHAVE || !env.AVISOS_SEGREDO) return;
  // Marca antes de enviar: se algo falhar no meio, melhor perder um aviso do que repetir a cada 15 minutos.
  // O limite cabe nos 50 pedidos por execução do plano grátis, com 3 aparelhos por pessoa. Quem sobrar sai na próxima rodada.
  const { results: marcados } = await env.DB.prepare(
    `UPDATE agendamentos SET lembrado_em = ?1 WHERE id IN (SELECT id FROM agendamentos WHERE status = 'confirmado' AND inicio > ?1 AND inicio <= ?2 AND lembrado_em = ''
     AND cliente_id IN (SELECT usuario_id FROM aparelhos) ORDER BY inicio LIMIT 15) RETURNING cliente_id`,
  ).bind(agora(), daquiAPouco()).all<{ cliente_id: number }>();
  if (!marcados.length) return;
  const { results: aparelhos } = await env.DB.prepare("SELECT endereco FROM aparelhos WHERE usuario_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(marcados.map((m) => m.cliente_id))).all<{ endereco: string }>();
  const credenciais: Record<string, Promise<string>> = {};
  const mortos = await Promise.all(aparelhos.map(async ({ endereco }) => {
    const { origin } = new URL(endereco);
    try {
      const r = await fetch(endereco, { method: "POST", headers: { authorization: await (credenciais[origin] ??= credencial(env, origin)), ttl: String(ANTES / 1000), urgency: "high" }, signal: AbortSignal.timeout(10_000) });
      if (r.status === 404 || r.status === 410) return endereco; // o cliente desinstalou ou bloqueou
      if (!r.ok) console.error("Lembrete", origin, r.status, await r.text());
    } catch (e) {
      console.error("Lembrete", origin, String(e));
    }
  }));
  await env.DB.prepare("DELETE FROM aparelhos WHERE endereco IN (SELECT value FROM json_each(?))").bind(JSON.stringify(mortos.filter(Boolean))).run();
}
