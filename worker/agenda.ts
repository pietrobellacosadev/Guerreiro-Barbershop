import type { D1Database } from "@cloudflare/workers-types";
import { chave, falha } from "./comum.ts";
import { agora, diaDaSemana, type Faixa, hora, horariosLivres, LIMITE_DIAS, minutos, noDia, somaDias } from "../compartilhado/regras.ts";

type Servico = { id: number; nome: string; preco: number; duracao: number };
type Pedido = {
  id: unknown;
  dia: string;
  hora: string;
  barbeiro: number; // 0 = qualquer um
  servicos: number[];
  cliente: { id: number | null; nome: string; telefone: string };
  observacao: string;
  status: "pendente" | "confirmado";
};

export async function disponibilidade(db: D1Database, dia: string, servicos: number[], barbeiro: number, antecedencia: number) {
  const lista = JSON.stringify(servicos);
  const [s, b, j, a, x] = await db.batch<any>([
    db.prepare("SELECT id, nome, preco, duracao FROM servicos WHERE ativo = 1 AND id IN (SELECT value FROM json_each(?))").bind(lista),
    db.prepare(
      `SELECT id, nome FROM barbeiros b WHERE ativo = 1 AND (?1 = 0 OR id = ?1) AND
       (SELECT count(*) FROM barbeiro_servicos WHERE barbeiro_id = b.id AND servico_id IN (SELECT value FROM json_each(?2))) = ?3`,
    ).bind(barbeiro, lista, servicos.length),
    db.prepare("SELECT barbeiro_id, inicio, fim FROM jornadas WHERE dia_semana = ? ORDER BY inicio").bind(diaDaSemana(dia)),
    db.prepare(
      `SELECT barbeiro_id, inicio, fim FROM agendamentos WHERE inicio >= ? AND inicio < ? AND status IN ('pendente', 'confirmado', 'concluido')`,
    ).bind(dia, somaDias(dia, 1)),
    db.prepare("SELECT barbeiro_id, inicio, fim FROM bloqueios WHERE inicio < ? AND fim > ?").bind(somaDias(dia, 1), dia),
  ]);
  const escolhidos = s.results as Servico[];
  if (escolhidos.length !== servicos.length) falha(400, "Um dos serviços não está mais disponível.");
  const duracao = escolhidos.reduce((t, i) => t + i.duracao, 0);
  const [hoje, horaAtual] = agora().split(" ");
  const aPartirDe = dia === hoje ? minutos(horaAtual) + antecedencia : 0;
  const de = (r: { results: any[] }, id: number): Faixa[] => r.results.filter((l) => l.barbeiro_id === id);

  const barbeiros = (b.results as { id: number; nome: string }[]).map((p) => ({
    ...p,
    carga: de(a, p.id).length,
    horarios:
      dia < hoje || dia > somaDias(hoje, LIMITE_DIAS)
        ? []
        : horariosLivres(de(j, p.id), [...de(a, p.id), ...de(x, p.id)].map((f) => noDia(f, dia)), duracao, aPartirDe),
  }));
  return { servicos: escolhidos, duracao, barbeiros };
}

export async function agendar(db: D1Database, p: Pedido, antecedencia: number) {
  const id = chave(p.id);
  if (await db.prepare("SELECT 1 FROM agendamentos WHERE id = ?").bind(id).first()) falha(409, "Esse pedido já foi registrado. Confira antes de enviar de novo.");
  const { servicos, duracao, barbeiros } = await disponibilidade(db, p.dia, p.servicos, p.barbeiro, antecedencia);
  // "Qualquer um" vai para quem tem menos clientes no dia.
  const candidatos = barbeiros.filter((b) => b.horarios.includes(p.hora)).sort((a, b) => a.carga - b.carga);
  for (const b of candidatos) {
    try {
      await db.batch([
        db.prepare(
          `INSERT INTO agendamentos (id, cliente_id, cliente_nome, cliente_telefone, barbeiro_id, inicio, fim, status, observacao, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(id, p.cliente.id, p.cliente.nome, p.cliente.telefone, b.id, `${p.dia} ${p.hora}`, `${p.dia} ${hora(minutos(p.hora) + duracao)}`, p.status, p.observacao, agora()),
        ...servicos.map((s) =>
          db.prepare("INSERT INTO agendamento_servicos (agendamento_id, servico_id, nome, preco) VALUES (?, ?, ?, ?)").bind(id, s.id, s.nome, s.preco),
        ),
      ]);
      return { id, barbeiro: b.nome };
    } catch (e) {
      if (!String(e).includes("horario_ocupado")) throw e; // alguém reservou antes: tenta o próximo barbeiro
    }
  }
  falha(409, "Esse horário acabou de ser ocupado. Escolha outro.");
}
