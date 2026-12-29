/** Regras puras de agenda e dinheiro. Testadas em test/regras.test.ts. */

// shortcut: grade fixa de 20 min, tornar configurável se uma barbearia pedir outro intervalo.
const PASSO = 20;

/** Para buscar nomes: o SQLite não ignora acento. */
export const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Quem está pedindo, para contar abusos. No IPv6 cada aparelho troca de endereço à vontade dentro da própria rede: conta a rede (/64). */
export function rede(ip: string) {
  if (!ip.includes(":")) return ip;
  const [antes, depois] = ip.split("::").map((p) => (p ? p.split(":") : []));
  return [...antes, ...Array(depois ? 8 - antes.length - depois.length : 0).fill("0"), ...(depois ?? [])].slice(0, 4).join(":");
}

const PROVEDORES = ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com.br", "yahoo.com", "icloud.com", "live.com", "uol.com.br", "bol.com.br", "terra.com.br"];
const PARECIDOS = ["ymail.com", "mail.com", "email.com", "me.com", "aol.com"]; // existem de verdade
/** Uma letra a mais, a menos, trocada ou fora de ordem. */
const quaseIgual = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
};
/** "joao@gmial.com" vira "joao@gmail.com"; vazio quando não há o que corrigir. */
export function corrigeEmail(email: string) {
  const [nome, dominio = ""] = email.trim().toLowerCase().split("@");
  if ([...PROVEDORES, ...PARECIDOS].includes(dominio)) return "";
  const certo = dominio === "gmail.com.br" ? "gmail.com" : PROVEDORES.find((p) => quaseIgual(dominio, p));
  return certo ? `${nome}@${certo}` : "";
}

/**
 * O que o aparelho manda no lugar da senha. A conta pesada, que atrasa quem tenta adivinhar senhas numa cópia do banco, é feita aqui
 * porque o plano grátis da Cloudflare dá 10 ms por pedido ao servidor. Mudar qualquer coisa nela invalida todas as senhas já criadas.
 */
export async function chaveDaSenha(email: string, senha: string) {
  const bytes = (s: string) => new TextEncoder().encode(s);
  const base = await crypto.subtle.importKey("raw", bytes(senha.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const chave = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes(`barbearia:${email.trim().toLowerCase()}`), iterations: 600_000 }, base, 256);
  return [...new Uint8Array(chave)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type Faixa = { inicio: string; fim: string };

/** Até quantos dias à frente dá para marcar. */
export const LIMITE_DIAS = 365;

export const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
export const hora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function horariosLivres(jornada: Faixa[], ocupados: Faixa[], duracao: number, aPartirDe = 0) {
  const livres: string[] = [];
  for (const j of jornada) {
    for (let t = minutos(j.inicio); t + duracao <= minutos(j.fim); t += PASSO) {
      if (t >= aPartirDe && !ocupados.some((o) => t < minutos(o.fim) && t + duracao > minutos(o.inicio))) livres.push(hora(t));
    }
  }
  return livres;
}

/** Recorta um intervalo 'AAAA-MM-DD HH:MM' ao dia pedido; férias de vários dias ocupam o dia inteiro. */
export const noDia = (f: Faixa, dia: string): Faixa => ({
  inicio: f.inicio < `${dia} 00:00` ? "00:00" : f.inicio.slice(11),
  fim: f.fim > `${dia} 23:59` ? "24:00" : f.fim.slice(11),
});

/** Na agenda, quem se cruza fica lado a lado: a raia de cada um e quantas o grupo dele tem. Os itens vêm em ordem de início. */
export function raias(itens: { de: number; ate: number }[]) {
  const postas: { raia: number; total: number }[] = [];
  let grupo = 0;
  let fins: number[] = []; // onde acaba cada raia do grupo atual
  itens.forEach((i, n) => {
    if (fins.every((f) => f <= i.de)) [grupo, fins] = [n, []];
    const livre = fins.findIndex((f) => f <= i.de);
    const raia = livre < 0 ? fins.length : livre;
    fins[raia] = i.ate;
    postas.push({ raia, total: 1 });
    for (let k = grupo; k <= n; k++) postas[k].total = fins.length;
  });
  return postas;
}

export const comissao = (valor: number, percentual: number) => Math.round((valor * percentual) / 100);

export const saldoCaixa = (c: { troco: number; dinheiro: number; suprimentos: number; sangrias: number }) =>
  c.troco + c.dinheiro + c.suprimentos - c.sangrias;

/** Data e hora da barbearia, no formato gravado no banco. */
// shortcut: fuso único de Brasília, virar campo da loja ao vender fora dele.
export const agora = (d = new Date()) => d.toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16);

export const somaDias = (dia: string, n: number) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** O que se digita num campo de data vira "31/12/2000". O preenchimento automático do navegador manda "2000-12-31". */
export const mascaraData = (s: string) => {
  const iso = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
  const n = iso ? iso[3] + iso[2] + iso[1] : s.replace(/(^|\/)(\d)(?=\/)/g, (_, antes, d) => `${antes}0${d}`).replace(/\D/g, "").slice(0, 8);
  return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join("/");
};
/** "31/12/2000" vira "2000-12-31"; pela metade, ou num dia que não existe, vira "". */
export const lerData = (s: string) => {
  const [, d, m, a] = /^(\d\d)\/(\d\d)\/([12]\d{3})$/.exec(s) ?? [];
  const data = new Date(Date.UTC(Number(a), Number(m) - 1, Number(d)));
  return a && data.getUTCMonth() === Number(m) - 1 && data.getUTCDate() === Number(d) ? `${a}-${m}-${d}` : "";
};
export const diaDaSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** A semana de segunda a domingo, juntando os dias seguidos com o mesmo horário: "Segunda a sexta", "09:00 às 18:30". */
export function semana(funcionamento: { dia_semana: number; abre: string; fecha: string }[]) {
  const grupos: { dias: number[]; horas: string }[] = [];
  for (const dia of [1, 2, 3, 4, 5, 6, 0]) {
    const f = funcionamento.find((x) => x.dia_semana === dia);
    const horas = f ? `${f.abre} às ${f.fecha}` : "Fechado";
    const ultimo = grupos.at(-1);
    if (ultimo?.horas === horas) ultimo.dias.push(dia);
    else grupos.push({ dias: [dia], horas });
  }
  return grupos.map(({ dias, horas }) => {
    const nome = [...new Set([dias[0], dias.at(-1)!])].map((d) => DIAS[d]).join(dias.length > 2 ? " a " : " e ");
    return { dias, horas, nome: nome[0].toUpperCase() + nome.slice(1) };
  });
}

const escapaIcs = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
const utc = (local: string) => new Date(`${local.replace(" ", "T")}:00-03:00`).toISOString().replace(/[-:]|\.\d{3}/g, "");

export const ics = (e: Faixa & { id: string; titulo: string; local: string; descricao: string }) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Barbearia//Agenda//PT-BR",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.id}@barbearia`,
    `DTSTAMP:${utc(agora())}`,
    `DTSTART:${utc(e.inicio)}`,
    `DTEND:${utc(e.fim)}`,
    `SUMMARY:${escapaIcs(e.titulo)}`,
    `LOCATION:${escapaIcs(e.local)}`,
    `DESCRIPTION:${escapaIcs(e.descricao)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapaIcs(e.titulo)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
