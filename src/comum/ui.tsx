import { Glass, Input, type InputProps } from "glisse";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { type CSSProperties, type ReactNode, type Ref, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { diaDaSemana, lerData, mascaraData, somaDias } from "../../compartilhado/regras.ts";
import { dataLonga, diaSemana, hoje, mesLongo } from "./api.ts";
import { trocarTema, useTema } from "./tema.ts";

const TRACOS = {
  inicio: "M3 9.5 10 3l7 6.5V17h-4.5v-4.5h-5V17H3z",
  agenda: "M3 5h14v12H3zM3 8.5h14M7 3v3.5M13 3v3.5",
  pote: "M5 7h10v10H5zM6 3.5h8V7H6zM5 11h10",
  imagem: "M3 4h14v12H3zM3 13l4-4 3.5 3.5L13 10l4 4M13 7.2v.1",
  capelo: "M2 8l8-4 8 4-8 4zM5.5 10v4c2.5 2 6.5 2 9 0v-4M18 8v5",
  pessoa: "M10 10a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM3.5 17c.6-3.5 3-5 6.5-5s5.9 1.5 6.5 5",
  caixa: "M3 8h14v9H3zM5 8V4h10v4M7 12.5h6",
  grafico: "M3 17h14M5 14V9M10 14V4M15 14V7",
  ajustes: "M3 6h8M15 6h2M13 4v4M3 14h2M9 14h8M7 12v4",
  pessoas: "M7.5 9.5a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4zM2.5 16c.5-3 2.4-4.2 5-4.2s4.5 1.2 5 4.2M13 4.5a2.5 2.5 0 0 1 0 4.8M15 12.2c1.5.6 2.3 1.8 2.5 3.8",
  mais: "M10 4v12M4 10h12",
  certo: "M4 10.5 8 14.5 16 5.5",
  antes: "M12.5 4 6.5 10l6 6",
  depois: "M7.5 4l6 6-6 6",
  olho: "M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10zM10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  sair: "M8 3H3v14h5M8 10h9M13.5 6.5 17 10l-3.5 3.5",
  baixar: "M10 3v9M6.5 8.5 10 12l3.5-3.5M4 16h12",
  estrela: "M10 2.8l2.2 4.6 5 .7-3.6 3.5.9 5L10 14.2l-4.5 2.4.9-5L2.8 8.1l5-.7z",
  sol: "M10 13.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM10 2.5v1.6M10 15.9v1.6M2.5 10h1.6M15.9 10h1.6M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M15.3 4.7l-1.1 1.1M5.8 14.2l-1.1 1.1",
  lua: "M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7z",
};
export const Icone = ({ nome, className }: { nome: keyof typeof TRACOS; className?: string }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
    <path d={TRACOS[nome]} />
  </svg>
);

export const WhatsApp = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

/** Entrada de um item: sobe um pouco e aparece. `i` é a posição na lista, e o atraso para no oitavo para ninguém esperar. */
export const sobe = (i = 0) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { delay: Math.min(i, 8) * 0.04 } });

/** Desenho sem fundo, com uma versão para cada tema. Para outra barbearia, troque os arquivos em public/marca/. */
export const Logo = ({ className }: { className?: string }) => (
  <img src={useTema() === "light" ? "/marca/logo-claro.svg" : "/marca/logo-escuro.svg"} alt="" width={341} height={388} className={className} />
);

/** Fundo com as faixas da barbearia, que o vidro do Glisse refrata. */
export const Fundo = ({ foto, className = "" }: { foto?: string; className?: string }) => {
  const faixas = useTema() === "light" ? "/marca/faixas-claro.svg" : "/marca/faixas-escuro.svg";
  return <img data-glisse-backdrop="" src={foto || faixas} alt="" className={`absolute inset-0 size-full object-cover ${className}`} />;
};

export function BotaoTema({ className = "" }: { className?: string }) {
  const claro = useTema() === "light";
  const nome = claro ? "Usar modo escuro" : "Usar modo claro";
  return (
    <button type="button" aria-label={nome} title={nome} onClick={trocarTema} className={`grid size-11 shrink-0 place-items-center rounded-full hover:bg-tinta/10 ${className}`}>
      <m.span key={nome} initial={{ rotate: -90, scale: 0.4 }} animate={{ rotate: 0, scale: 1 }}><Icone nome={claro ? "lua" : "sol"} className="size-5" /></m.span>
    </button>
  );
}

export const notaTexto = (nota: number) => nota.toLocaleString("pt-BR", { minimumFractionDigits: 1 });
export const Estrelas = ({ nota, className = "" }: { nota: number; className?: string }) => (
  <span role="img" aria-label={`Nota ${nota.toLocaleString("pt-BR")} de 5`} className={`estrelas ${className}`} style={{ "--nota": nota } as CSSProperties} />
);

export function Campo({ rotulo, dica, ...input }: InputProps & { rotulo: string; dica?: string; ref?: Ref<HTMLInputElement> }) {
  const id = useId();
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{rotulo}</label>
      <Input id={id} size="lg" aria-describedby={dica ? `${id}-dica` : undefined} {...input} />
      {dica && <p id={`${id}-dica`} className="text-xs text-cinza">{dica}</p>}
    </div>
  );
}

export function Texto({ rotulo, valor, aoMudar, linhas = 4, max }: { rotulo: string; valor: string; aoMudar: (v: string) => void; linhas?: number; max?: number }) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      {rotulo}
      <textarea rows={linhas} maxLength={max} value={valor} onChange={(e) => aoMudar(e.target.value)} className="rounded-2xl border border-linha bg-tinta/5 p-3 text-base font-normal" />
    </label>
  );
}

/** Um mês por vez, de `de` até `ate`. O título abre os anos e os meses, para ir longe sem passar mês a mês. O dia fora disso, ou que `pode` recusa, aparece apagado e não aceita toque. */
export function EscolheDia({ dia, aoMudar, de = "", ate = "9999", pode, rotulo, nascimento }: {
  dia: string; aoMudar: (dia: string) => void; de?: string; ate?: string; pode?: (dia: string) => boolean; rotulo: string; nascimento?: boolean;
}) {
  const nome = useId();
  // O dia pode vir do endereço da página, escrito por qualquer um.
  const [mes, setMes] = useState(() => (/^\d{4}-(0[1-9]|1[0-2])-/.test(dia) && dia >= de && dia <= ate ? dia : nascimento ? somaDias(hoje(), -30 * 365) : hoje()).slice(0, 7));
  const [vista, setVista] = useState<"dias" | "meses" | "anos">(nascimento && !dia ? "anos" : "dias");
  const titulo = useRef<HTMLButtonElement>(null);
  const [sentido, setSentido] = useState(0);
  const primeiro = `${mes}-01`;
  const seguinte = somaDias(primeiro, 31).slice(0, 7);
  const vazios = (diaDaSemana(primeiro) + 6) % 7; // a semana começa na segunda
  const seta = "grid size-11 place-items-center rounded-full hover:bg-tinta/10 disabled:opacity-30 disabled:hover:bg-transparent";
  const ano = Number(mes.slice(0, 4));
  const anos = ano - (ano % 20); // vinte por tela
  const [antes, depois] = { dias: [somaDias(primeiro, -1).slice(0, 7), seguinte], meses: [`${ano - 1}-12`, `${ano + 1}-01`], anos: [`${anos - 1}-12`, `${anos + 20}-01`] }[vista];
  const [min, max] = [de.slice(0, 7), ate.slice(0, 7)];
  const vai = (n: number, para: string) => (setSentido(n), setMes(para));
  // O botão tocado some com a troca de vista: o foco vai para o título, para o teclado não se perder.
  const abre = (v: typeof vista, para = mes) => (setSentido(0), setMes(para < min ? min : para > max ? max : para), setVista(v), titulo.current?.focus());
  const opcao = (chave: string, nome: string, texto: string | number, livre: boolean, escolhido: boolean, aoTocar: () => void) => (
    <button
      key={chave} type="button" aria-label={nome} aria-pressed={escolhido} disabled={!livre} onClick={aoTocar}
      className={`min-h-12 rounded-xl border font-titulo text-xl leading-none tracking-wide ${escolhido ? "border-tinta bg-tinta text-fundo" : "border-linha hover:border-tinta"} disabled:border-transparent disabled:text-tinta/35`}
    >{texto}</button>
  );
  return (
    <div>
      <div className="flex items-center justify-between">
        <button type="button" className={seta} aria-label={vista === "dias" ? "Mês anterior" : vista === "meses" ? "Ano anterior" : "Anos anteriores"} disabled={antes < min} onClick={() => vai(-1, antes)}><Icone nome="antes" className="size-5" /></button>
        <p aria-live="polite">
          <button ref={titulo} type="button" onClick={() => abre(vista === "anos" ? "dias" : "anos")} title={vista === "anos" ? "Voltar aos dias" : "Escolher o ano"} className="flex min-h-11 items-center gap-1.5 rounded-full px-1 font-titulo text-2xl whitespace-nowrap leading-none tracking-wide hover:bg-tinta/10">
            {vista === "dias" ? `${mesLongo(primeiro)} de ${ano}` : vista === "meses" ? ano : `${anos} a ${anos + 19}`}
            <Icone nome="depois" className={`size-4 ${vista === "anos" ? "-rotate-90" : "rotate-90"}`} />
          </button>
        </p>
        <button type="button" className={seta} aria-label={vista === "dias" ? "Próximo mês" : vista === "meses" ? "Próximo ano" : "Próximos anos"} disabled={depois > max} onClick={() => vai(1, depois)}><Icone nome="depois" className="size-5" /></button>
      </div>
      {vista !== "dias" ? (
        <m.div key={vista + (vista === "anos" ? anos : ano)} initial={{ opacity: 0, x: sentido * 16 }} animate={{ opacity: 1, x: 0 }} role="group" aria-label={vista === "anos" ? "Ano" : "Mês"} className={`mt-2 grid gap-2 ${vista === "anos" ? "grid-cols-4" : "grid-cols-3"}`}>
          {vista === "anos"
            ? Array.from({ length: 20 }, (_, i) => anos + i).map((a) => opcao(`${a}`, `${a}`, a, `${a}-12` >= min && `${a}-01` <= max, dia.startsWith(`${a}-`), () => abre("meses", `${a}${mes.slice(4)}`)))
            : Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`).map((k) => opcao(k, mesLongo(`${k}-01`), mesLongo(`${k}-01`).slice(0, 3), k >= min && k <= max, dia.startsWith(k), () => abre("dias", k)))}
        </m.div>
      ) : (
      <m.div key={mes} initial={{ opacity: 0, x: sentido * 16 }} animate={{ opacity: 1, x: 0 }} role="radiogroup" aria-label={rotulo} className="mt-2 grid grid-cols-7 gap-1.5 sm:gap-2">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} aria-hidden className="text-center text-sm text-cinza">{diaSemana(somaDias("2024-01-01", i))}</span>)}
        {Array.from({ length: Number(somaDias(`${seguinte}-01`, -1).slice(8)) }, (_, i) => {
          const d = somaDias(primeiro, i);
          const livre = d >= de && d <= ate && (pode?.(d) ?? true);
          return (
            <label
              key={d} style={i ? undefined : { gridColumnStart: vazios + 1 }}
              className={`relative grid min-h-12 content-center justify-items-center rounded-xl border has-checked:border-tinta has-checked:bg-tinta has-checked:text-fundo has-focus-visible:outline-2 has-focus-visible:outline-tinta ${livre ? "cursor-pointer border-linha hover:border-tinta" : "cursor-not-allowed border-transparent text-tinta/35 line-through"}`}
            >
              <input type="radio" name={nome} className="sr-only" disabled={!livre} checked={dia === d} onChange={() => aoMudar(d)} aria-label={dataLonga(d)} />
              <span className="font-titulo text-2xl leading-none" aria-hidden>{i + 1}</span>
              {d === hoje() && <span className="text-xs leading-none" aria-hidden>hoje</span>}
            </label>
          );
        })}
      </m.div>
      )}
    </div>
  );
}

/** Campo de data: aceita digitar, e o botão abre o nosso calendário. Fala "2000-12-31" com quem usa, e "" enquanto a data não está completa. */
export function CampoData({ rotulo, dica, name, value, defaultValue = "", onValueChange, min, max, nascimento, ...input }: Omit<InputProps, "min" | "max"> & { rotulo: string; dica?: string; min?: string; max?: string; nascimento?: boolean }) {
  const [texto, setTexto] = useState(() => mascaraData(value ?? defaultValue));
  const [lugar, setLugar] = useState<CSSProperties>(); // só existe com o calendário aberto
  const campo = useRef<HTMLInputElement>(null);
  const cartao = useRef<HTMLDivElement>(null);
  const id = useId();
  const dia = lerData(texto);
  if (value !== undefined && value !== dia) setTexto(mascaraData(value)); // mudou por fora, como nos atalhos do Financeiro
  const mudar = (t: string) => {
    setTexto(t);
    onValueChange?.(lerData(t));
  };
  useEffect(() => campo.current?.setCustomValidity(
    !texto ? "" : !dia ? "Digite dia, mês e ano, como 31/12/2000." : min && dia < min ? `Escolha ${mascaraData(min)} ou depois.` : max && dia > max ? `Escolha ${mascaraData(max)} ou antes.` : "",
  ));
  const posiciona = () => {
    const r = campo.current!.getBoundingClientRect();
    // A largura fica com o CSS, para o calendário aberto continuar dentro da tela quando o celular gira.
    const largura = "min(358px, 100vw - 24px)";
    setLugar({ width: largura, left: `clamp(12px, ${r.left - 16}px, 100vw - 12px - ${largura})`, top: scrollY + Math.max(8, Math.min(r.bottom + 10, innerHeight - 452)) });
  };
  return (
    <div>
      <Campo
        {...input} ref={campo} rotulo={rotulo} dica={dica} inputMode="numeric" placeholder="dd/mm/aaaa" value={texto} onValueChange={(t) => mudar(mascaraData(t))}
        trailing={<button type="button" popoverTarget={id} aria-label={`Abrir o calendário: ${rotulo}`} className="-mr-2 grid size-9 place-items-center rounded-full hover:bg-tinta/10"><Icone nome="agenda" className="size-5" /></button>}
      />
      {name && <input type="hidden" name={name} value={dia} />}
      <div
        ref={cartao} id={id} popover="auto" role="dialog" aria-label={`Calendário: ${rotulo}`} style={lugar}
        onBeforeToggle={(e) => e.newState === "open" && flushSync(posiciona)} onToggle={(e) => e.newState === "closed" && setLugar(undefined)}
        // A seta do teclado também muda o dia e dispara um clique, com detail 0: quem fecha é o toque ou o Enter, que aqui não pode enviar o formulário.
        onClick={(e) => e.detail > 0 && (e.target as Element).closest("label:has(:enabled)") && cartao.current!.hidePopover()}
        onKeyDown={(e) => e.key === "Enter" && (e.target as Element).closest("label") && (e.preventDefault(), cartao.current!.hidePopover())}
        className="absolute inset-auto m-0 rounded-3xl border border-linha bg-chapa p-3 text-tinta shadow-2xl transition-opacity starting:opacity-0"
      >
        {lugar && <EscolheDia rotulo={rotulo} dia={dia} aoMudar={(d) => mudar(mascaraData(d))} de={min} ate={max} nascimento={nascimento} />}
      </div>
    </div>
  );
}

export const Erro = ({ children }: { children?: ReactNode }) =>
  children ? <p role="alert" className="rounded-xl border border-vermelho/60 bg-vermelho/15 px-3 py-2 text-sm">{children}</p> : null;

/** As faixas da logo girando num losango, como o poste de barbeiro. */
export const Carregando = () => <div className="grid min-h-40 place-items-center"><span role="status" aria-label="Carregando" className="poste size-14 motion-safe:animate-[poste_0.9s_linear_infinite]" /></div>;

export const Vazio = ({ children }: { children: ReactNode }) => (
  <div className="flex items-center gap-4 rounded-2xl bg-tinta/5 p-5 text-cinza"><span aria-hidden className="poste size-9 shrink-0" /><p>{children}</p></div>
);

/** Executa uma ação do servidor guardando espera e erro. */
export function useAcao() {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const solta = useRef<ReturnType<typeof setTimeout>>(undefined);
  const executar = async (f: () => Promise<unknown>, sucesso?: string) => {
    clearTimeout(solta.current);
    setOcupado(true);
    setErro("");
    try {
      await f();
      if (sucesso) avisar(sucesso);
      solta.current = setTimeout(() => setOcupado(false), 400); // a janela ainda aceita toque enquanto some: o segundo gravaria de novo
      return true;
    } catch (e) {
      setErro((e as Error).message);
      setOcupado(false);
      return false;
    }
  };
  return { ocupado, erro, setErro, executar };
}

const canal = new EventTarget();
export const avisar = (texto: string) => canal.dispatchEvent(new CustomEvent("aviso", { detail: texto }));

export function Avisos() {
  const [texto, setTexto] = useState("");
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const ouvir = (e: Event) => {
      setTexto((e as CustomEvent<string>).detail);
      clearTimeout(t);
      t = setTimeout(() => setTexto(""), 4500);
    };
    canal.addEventListener("aviso", ouvir);
    return () => (canal.removeEventListener("aviso", ouvir), clearTimeout(t));
  }, []);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 top-4 z-50 flex justify-center">
      <AnimatePresence mode="wait">
        {texto && (
          <m.div key={texto} initial={{ opacity: 0, y: -40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -40 }}>
            <Glass variant="regular" style={{ borderRadius: 999, padding: "10px 18px" }}><span className="text-sm font-medium">{texto}</span></Glass>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export const STATUS: Record<string, { nome: string; cor: string }> = {
  pendente: { nome: "Aguardando a recepção", cor: "bg-[#fbb315]" },
  confirmado: { nome: "Confirmado", cor: "bg-[#338ced]" },
  concluido: { nome: "Compareceu", cor: "bg-[#0aac23]" },
  faltou: { nome: "Faltou", cor: "bg-[#dc3c3d]" },
  desistiu: { nome: "Desistiu", cor: "bg-[#f18a59]" },
  cancelado: { nome: "Cancelado", cor: "bg-tinta/40" },
  recusado: { nome: "Não aceito", cor: "bg-tinta/40" },
  confirmada: { nome: "Vaga confirmada", cor: "bg-[#0aac23]" },
  espera: { nome: "Lista de espera", cor: "bg-[#fbb315]" },
  recusada: { nome: "Não aceita", cor: "bg-tinta/40" },
};
export const Situacao = ({ status }: { status: string }) => (
  <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap">
    <span className={`size-2.5 rounded-full ${STATUS[status].cor}`} aria-hidden />
    {STATUS[status].nome}
  </span>
);
