import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { agora, somaDias } from "../../compartilhado/regras.ts";
import { desligaLembrete } from "./aplicativo.ts";

export { semAcento } from "../../compartilhado/regras.ts";

export async function api<T = unknown>(rota: string, corpo?: unknown, metodo = corpo === undefined ? "GET" : "POST"): Promise<T> {
  const arquivo = corpo instanceof Blob;
  const r = await fetch(`/api${rota}`, {
    method: metodo,
    headers: corpo === undefined ? undefined : { "content-type": arquivo ? corpo.type : "application/json" },
    body: corpo === undefined ? undefined : arquivo ? corpo : JSON.stringify(corpo),
  }).catch(() => {
    throw new Error("Sem conexão. Confira a internet e tente de novo.");
  });
  const dados = await r.json().catch(() => {
    if (r.ok && metodo === "GET") throw new Error("Sem conexão. Confira a internet e tente de novo."); // caiu no meio da resposta; numa gravação, ela já foi feita
    return null;
  });
  if (r.status === 401) dispatchEvent(new Event("sem-sessao")); // a sessão venceu ou acabou em outra aba: App leva para Entrar
  if (!r.ok) throw new Error(dados?.erro ?? "Algo deu errado. Tente de novo.");
  return dados;
}

/** Sai da conta, ou a exclui. O recado para o barbeiro, o e-mail digitado e o lembrete somem junto: não podem aparecer para a próxima pessoa. */
export async function sair(rota = "/sair", corpo = {}) {
  await api(rota, corpo);
  sessionStorage.clear();
  await desligaLembrete().catch(() => {}); // sem conexão, sai assim mesmo
  location.href = "/"; // recarrega: uma atualização em andamento não acusa "acesso terminou"
}

/** Última resposta das listas públicas: ao voltar a uma página elas aparecem na hora, e a busca nova só troca o que mudou. Nada de conta nem de horário livre. */
const guardadas = new Map<string, unknown>();
const publica = (rota: string) => /^\/(produtos|workshops|conteudos|depoimentos)\b/.test(rota);

/** Busca e guarda uma rota. Com `intervalo`, atualiza sozinha enquanto a aba está visível. */
export function useApi<T>(rota: string | null, intervalo = 0, mesmoOculta = false) {
  const [estado, setEstado] = useState<{ rota: string | null; dados?: T; erro?: string }>({ rota: null });
  const atual = useRef(rota);
  atual.current = rota;
  const recarregar = useCallback(async () => {
    if (!rota) return;
    try {
      const dados = await api<T>(rota);
      if (publica(rota)) guardadas.set(rota, dados);
      if (atual.current === rota) setEstado({ rota, dados });
    } catch (e) {
      if (atual.current === rota) setEstado((a) => ({ dados: a.rota === rota ? a.dados : (guardadas.get(rota) as T | undefined), rota, erro: (e as Error).message }));
    }
  }, [rota]);
  useEffect(() => {
    recarregar();
    if (!intervalo) return;
    const t = setInterval(() => (mesmoOculta || document.visibilityState === "visible") && recarregar(), intervalo);
    return () => clearInterval(t);
  }, [recarregar, intervalo, mesmoOculta]);
  const guardada = rota && estado.rota !== rota ? (guardadas.get(rota) as T | undefined) : undefined;
  return { dados: guardada ?? estado.dados, erro: estado.erro, carregando: !!rota && estado.rota !== rota && !guardada, recarregar };
}

export type Barbeiro = { id: number; nome: string; foto: string; servicos: number[]; jornada: { dia_semana: number; inicio: string; fim: string }[]; avaliacoes: number; nota: number | null };
export type Servico = { id: number; nome: string; descricao: string; categoria: string; preco: number; a_partir: number; duracao: number };
export type Loja = {
  nome: string; slogan: string; sobre: string; endereco: string; whatsapp: string; instagram: string; google_url: string; pontos_visita: number; caixa: number; comissao: number; demo: number;
  razao_social: string; cnpj: string; email: string;
  /** Chaves públicas dos serviços. Vazias, o recurso fica desligado. */
  antirrobo: string; avisos: string; google: string;
  barbeiros: Barbeiro[]; servicos: Servico[]; funcionamento: { dia_semana: number; abre: string; fecha: string }[];
};
export type Conta = { id: number; papel: "cliente" | "barbeiro" | "recepcao" | "dono"; nome: string; sobrenome: string; nascimento: string; telefone: string; email: string; barbeiro_id: number | null };
export type Produto = { id: number; nome: string; marca: string; categoria: string; descricao: string; preco: number; foto: string; destaque: number };
export type Workshop = {
  id: number; slug: string; titulo: string; resumo: string; descricao: string; instrutor: string; local: string; inicio: string; fim: string;
  vagas: number; preco: number; foto: string; video: string; ocupadas: number;
};
export type Avaliacao = { id: number; nome: string; nota: number; texto: string; dia: string; barbeiro_id: number; barbeiro: string };
export type Livres = { id: number; nome: string; horarios: string[] }[];

export const Global = createContext<{ loja: Loja; conta: Conta | null; recarregarConta: () => Promise<void>; recarregarLoja: () => Promise<void> }>(null!);
export const useGlobal = () => useContext(Global);

export const hoje = () => agora().slice(0, 10);
/** Cópia em ordem alfabética, com acento no lugar certo. */
export const porNome = <T extends { nome: string }>(lista: T[]) => lista.toSorted((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
export const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** "1.234,50" vira 123450; devolve NaN se não for um valor. */
export const centavos = (s: string) => {
  const limpo = s.replace(/[R$\s]/g, "");
  // Ponto só separa milhar: "45.50" é recusado em vez de virar R$ 4.550,00.
  return /^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(limpo) ? Math.round(Number(limpo.replaceAll(".", "").replace(",", ".")) * 100) : NaN;
};
export const emReais = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const formata = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...o });
  return (d: string) => f.format(new Date(`${d.slice(0, 10)}T12:00:00Z`));
};
export const dataLonga = formata({ weekday: "long", day: "numeric", month: "long" });
export const dataCurta = formata({ day: "2-digit", month: "2-digit" });
export const diaSemana = (d: string) => formata({ weekday: "short" })(d).replace(".", "");
export const mesLongo = formata({ month: "long" });
export const quando = (m: string) => {
  const d = m.slice(0, 10);
  const nome = d === hoje() ? "hoje" : d === somaDias(hoje(), 1) ? "amanhã" : dataLonga(d);
  return `${nome}, ${m.slice(11, 16)}`;
};
export const telefone = (t: string) => t.replace(/^55(?=\d{10,11}$)/, "").replace(/^(\d\d)(\d{4,5})(\d{4})$/, "($1) $2-$3");
export const cnpj = (c: string) => c.replace(/^(..)(...)(...)(....)(..)$/, "$1.$2.$3/$4-$5");
export const zap = (t: string, texto = "") => `https://wa.me/${t.length > 11 ? t : `55${t}`}?text=${encodeURIComponent(texto)}`;
