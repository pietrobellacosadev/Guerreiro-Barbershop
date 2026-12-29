import type { D1Database, Fetcher } from "@cloudflare/workers-types";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { agora } from "../compartilhado/regras.ts";

export type Papel = "cliente" | "barbeiro" | "recepcao" | "dono";
export type Usuario = { id: number; papel: Papel; nome: string; sobrenome: string; nascimento: string; telefone: string; email: string; barbeiro_id: number | null };
export type App = {
  /** Os opcionais são segredos: ficam em `wrangler secret put`, nunca em wrangler.jsonc. */
  Bindings: {
    DB: D1Database; ASSETS: Fetcher;
    REMETENTE: string; RESEND_SEGREDO?: string;
    TURNSTILE_CHAVE: string; TURNSTILE_SEGREDO?: string;
    GOOGLE_CLIENTE: string;
    AVISOS_CHAVE: string; AVISOS_SEGREDO?: string;
  };
  Variables: { usuario: Usuario | null };
};

export function falha(status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503, erro: string): never {
  throw new HTTPException(status, { message: erro });
}

export const hash = async (token: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))].map((b) => b.toString(16).padStart(2, "0")).join("");

export const sessao = createMiddleware<App>(async (c, next) => {
  const token = getCookie(c, "sessao");
  c.set(
    "usuario",
    token
      ? await c.env.DB.prepare(
          `SELECT u.id, u.papel, u.nome, u.sobrenome, u.nascimento, u.telefone, u.email, u.barbeiro_id FROM sessoes s
           JOIN usuarios u ON u.id = s.usuario_id WHERE s.token = ? AND s.expira_em > ? AND u.ativo = 1`,
        ).bind(await hash(token), Date.now()).first<Usuario>()
      : null,
  );
  await next();
});

export const exige = (...papeis: Papel[]) =>
  createMiddleware<App>(async (c, next) => {
    const u = c.get("usuario");
    if (!u) falha(401, "Entre na sua conta para continuar.");
    if (papeis.length && !papeis.includes(u.papel)) falha(403, "Seu acesso não permite essa ação.");
    await next();
  });

export const eu = (c: Context<App>) => c.get("usuario")!;

export async function corpo(c: Context): Promise<Record<string, unknown>> {
  const dados = await c.req.json().catch(() => null);
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) falha(400, "Dados inválidos.");
  return dados as Record<string, unknown>;
}

export function texto(v: unknown, campo: string, max = 200, obrigatorio = true) {
  const s = typeof v === "string" ? v.trim() : "";
  if (obrigatorio && !s) falha(400, `Preencha ${campo}.`);
  if (s.length > max) falha(400, `${campo}: use até ${max} caracteres.`);
  return s;
}

export function inteiro(v: unknown, campo: string, min = 0, max = 100_000_000) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) falha(400, `${campo}: valor inválido.`);
  return v;
}

/** O número criado na tela: sem resposta do servidor, enviar de novo não grava duas vezes. */
export const chave = (v: unknown) => (/^[0-9a-f-]{36}$/.test(String(v)) ? String(v) : crypto.randomUUID());

export function dia(v: unknown, campo = "a data") {
  const s = String(v ?? "");
  const d = new Date(`${s}T12:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) falha(400, `Confira ${campo}.`);
  return s;
}

export function horario(v: unknown, campo = "o horário") {
  const s = String(v ?? "");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) falha(400, `Confira ${campo}.`);
  return s;
}

export function ids(v: unknown, campo: string) {
  const lista = Array.isArray(v) ? [...new Set(v.map(Number))] : [];
  if (!lista.length || lista.length > 10 || lista.some((n) => !Number.isInteger(n) || n <= 0)) falha(400, `Escolha ${campo}.`);
  return lista;
}

/** LGPD: apaga os dados pessoais e mantém só o histórico financeiro, sem identificação. */
export const apagaCliente = (db: D1Database, id: number) =>
  db.batch([
    db.prepare("UPDATE vendas SET cliente_nome = 'Conta excluída' WHERE agendamento_id IN (SELECT id FROM agendamentos WHERE cliente_id = ?)").bind(id),
    db.prepare("DELETE FROM depoimentos WHERE agendamento_id IN (SELECT id FROM agendamentos WHERE cliente_id = ?)").bind(id),
    db.prepare(
      `UPDATE agendamentos SET cliente_nome = 'Conta excluída', cliente_telefone = '', observacao = '', resposta = '',
       status = CASE WHEN status = 'pendente' THEN 'cancelado' WHEN status = 'confirmado' AND inicio > ?2 THEN 'desistiu' ELSE status END WHERE cliente_id = ?1`,
    ).bind(id, agora()),
    db.prepare("DELETE FROM inscricoes WHERE cliente_id = ?").bind(id),
    db.prepare("DELETE FROM pontos WHERE cliente_id = ?").bind(id),
    db.prepare("DELETE FROM sessoes WHERE usuario_id = ?").bind(id),
    db.prepare("DELETE FROM aparelhos WHERE usuario_id = ?").bind(id),
    db.prepare("UPDATE codigos SET email = '' WHERE email = (SELECT email FROM usuarios WHERE id = ?)").bind(id),
    db.prepare("DELETE FROM senhas_erradas WHERE email = (SELECT email FROM usuarios WHERE id = ?)").bind(id),
    db.prepare("UPDATE usuarios SET nome = 'Conta excluída', senha = '', sobrenome = '', nascimento = '', telefone = '', email = 'excluida-' || id, ativo = 0 WHERE id = ?").bind(id),
  ]);

/** Endereços guardados viram href/src na página: só http(s) ou foto enviada pelo painel. */
export function link(v: unknown, campo: string, obrigatorio = false) {
  const s = texto(v, campo, 500, obrigatorio);
  if (s && !/^(https?:\/\/|\/fotos\/)/.test(s)) falha(400, `${campo}: use um endereço que comece com https://`);
  return s;
}
