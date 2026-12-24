import { createContext, useContext } from "react";

export type Atendimento = {
  id: string; cliente_id: number | null; cliente_nome: string; cliente_telefone: string; barbeiro_id: number; barbeiro: string; inicio: string; fim: string;
  status: string; observacao: string; servicos: string; total: number; pago: number;
};
export type Pendencias = {
  pedidos: Atendimento[];
  inscricoes: { id: string; status: "pendente" | "espera"; titulo: string; vagas: number; confirmadas: number; cliente_nome: string; cliente_telefone: string }[];
  semRegistro: Atendimento[];
};
export const Pendente = createContext<{ dados?: Pendencias; erro?: string; recarregar: () => Promise<void> }>(null!);
export const usePendencias = () => useContext(Pendente);
