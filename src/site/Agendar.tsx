import { Button, Glass, Input } from "glisse";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { diaDaSemana, LIMITE_DIAS, somaDias } from "../../compartilhado/regras.ts";
import { api, type Barbeiro, dataLonga, diaSemana, hoje, type Livres, reais, useApi, useGlobal } from "../comum/api.ts";
import { avisar, Erro, EscolheDia, notaTexto, sobe, useAcao, Vazio } from "../comum/ui.tsx";

const TURNOS = [{ nome: "Manhã", ate: "12:00" }, { nome: "Tarde", ate: "18:00" }, { nome: "Noite", ate: "24:00" }];

/** As escolhas ficam no endereço: sobrevivem ao login e podem ser enviadas por link. A observação não, porque pode ter dado de saúde. */
export function Agendar() {
  const { loja, conta } = useGlobal();
  const [params, setParams] = useSearchParams();
  const ir = useNavigate();
  const acao = useAcao();
  const [id] = useState(() => crypto.randomUUID()); // sem resposta do servidor, enviar de novo não pode pedir duas vezes
  const [observacao, setObservacao] = useState(() => sessionStorage.observacao ?? "");
  const anotar = (v: string) => setObservacao((sessionStorage.observacao = v));

  const servicos = (params.get("s") ?? "").split(",").map(Number).filter((id) => loja.servicos.some((s) => s.id === id));
  const barbeiro = Number(params.get("b")) || 0;
  const dia = params.get("d") ?? "";
  const hora = params.get("h") ?? "";
  const mudar = (novo: Record<string, string>) => {
    acao.setErro(""); // o aviso era sobre a escolha anterior
    setParams((p) => {
      for (const [k, v] of Object.entries(novo)) v ? p.set(k, v) : p.delete(k);
      return p;
    }, { replace: true, preventScrollReset: true });
  };

  const escolhidos = loja.servicos.filter((s) => servicos.includes(s.id));
  const total = escolhidos.reduce((t, s) => t + s.preco, 0);
  const duracao = escolhidos.reduce((t, s) => t + s.duracao, 0);
  const desde = escolhidos.some((s) => s.a_partir);
  const faz = (b: Barbeiro) => servicos.every((id) => b.servicos.includes(id));

  const { dados, erro, carregando, recarregar } = useApi<Livres>(servicos.length && dia ? `/horarios?dia=${dia}&servicos=${servicos}&barbeiro=${barbeiro}` : null, 60_000);
  const livres = useMemo(() => [...new Set((dados ?? []).flatMap((b) => b.horarios))].sort(), [dados]);
  const horaValida = !!hora && !carregando && livres.includes(hora);

  // Trocar o serviço pode tirar o barbeiro escolhido da lista de quem faz.
  useEffect(() => {
    const b = loja.barbeiros.find((x) => x.id === barbeiro);
    if (barbeiro && (!b || !faz(b))) mudar({ b: "", h: "" });
  });

  const pedir = async () => {
    if (conta!.papel !== "cliente") return acao.setErro("Só contas de cliente pedem horário por aqui. Para marcar para alguém, a recepção usa o Painel.");
    const ok = await acao.executar(() => api("/agendamentos", { id, dia, hora, barbeiro, servicos, observacao }));
    if (!ok) return recarregar();
    sessionStorage.removeItem("observacao");
    avisar("Pedido enviado. A recepção vai confirmar.");
    ir("/conta");
  };

  const categorias = [...new Set(loja.servicos.map((s) => s.categoria))];
  const trabalha = (d: string) => loja.barbeiros.some((b) => (!barbeiro || b.id === barbeiro) && faz(b) && b.jornada.some((j) => j.dia_semana === diaDaSemana(d)));
  return (
    <div className="mx-auto max-w-3xl px-4 pt-6 pb-44 md:pt-10">
      <h1 className="text-6xl leading-none sm:text-7xl">Agendar</h1>

      <section className="mt-10" aria-labelledby="t-servico">
        <h2 id="t-servico" className="text-3xl! sm:text-4xl!">O que vamos fazer?</h2>
        <p className="mt-1 text-cinza">Pode marcar mais de um serviço.</p>
        {categorias.map((c) => (
          <fieldset key={c} className="mt-5">
            <legend className="font-titulo text-xl text-cinza">{c}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {loja.servicos.filter((s) => s.categoria === c).map((s) => (
                <m.label key={s.id} whileTap={{ scale: 0.97 }} className="relative flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-linha px-4 py-2.5 transition-colors has-checked:border-tinta has-checked:bg-tinta has-checked:text-fundo has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-tinta">
                  <input
                    type="checkbox" className="sr-only" checked={servicos.includes(s.id)}
                    onChange={(e) => mudar({ s: (e.target.checked ? [...servicos, s.id] : servicos.filter((x) => x !== s.id)).join(","), h: "" })}
                  />
                  <span className="flex-1 font-medium">{s.nome}<span className="block text-sm font-normal opacity-70">{s.duracao} min{s.descricao && `. ${s.descricao}`}</span></span>
                  <span className="text-right tabular-nums">{!!s.a_partir && <span className="block text-xs opacity-70">desde</span>}{reais(s.preco)}</span>
                </m.label>
              ))}
            </div>
          </fieldset>
        ))}
      </section>

      <section className="mt-12" aria-labelledby="t-barbeiro">
        <h2 id="t-barbeiro" className="text-3xl! sm:text-4xl!">Com quem?</h2>
        <div role="radiogroup" aria-labelledby="t-barbeiro" className="mt-4 flex flex-wrap gap-2">
          {[{ id: 0, nome: "Qualquer um" }, ...loja.barbeiros].map((b) => {
            const pode = !("servicos" in b) || faz(b as Barbeiro);
            return (
              <label key={b.id} className={`relative grid min-h-12 cursor-pointer place-items-center rounded-full border border-linha px-5 font-medium has-checked:border-tinta has-checked:bg-tinta has-checked:text-fundo has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-tinta ${pode ? "" : "opacity-40"}`}>
                <input type="radio" name="barbeiro" className="sr-only" disabled={!pode} checked={barbeiro === b.id} onChange={() => mudar({ b: b.id ? String(b.id) : "", h: "" })} />
                <span>{b.nome}{"nota" in b && !!b.nota && <span className="ml-2 text-sm font-normal opacity-70" aria-label={`nota ${notaTexto(b.nota as number)}`}>★ {notaTexto(b.nota as number)}</span>}</span>
              </label>
            );
          })}
        </div>
        {loja.barbeiros.some((b) => !faz(b)) && <p className="mt-2 text-sm text-cinza">Quem está apagado não faz os serviços escolhidos.</p>}
      </section>

      <section className="mt-12" aria-labelledby="t-dia">
        <h2 id="t-dia" className="text-3xl! sm:text-4xl!">Que dia?</h2>
        <div className="mt-4"><EscolheDia rotulo="Que dia?" dia={dia} aoMudar={(d) => mudar({ d, h: "" })} de={hoje()} ate={somaDias(hoje(), LIMITE_DIAS)} pode={trabalha} /></div>
      </section>

      <section className="mt-10" aria-labelledby="t-hora">
        <h2 id="t-hora" className="text-3xl! sm:text-4xl!">Que horas?</h2>
        <div className={`mt-4 transition-opacity ${carregando ? "opacity-50" : ""}`} aria-busy={carregando}>
          {!servicos.length ? (
            <p className="text-cinza">Escolha um serviço para ver os horários.</p>
          ) : !loja.barbeiros.some(faz) ? (
            <Vazio>Nenhum barbeiro faz todos esses serviços juntos. Tire um deles ou marque separado.</Vazio>
          ) : !loja.barbeiros.some((b) => (!barbeiro || b.id === barbeiro) && faz(b) && b.jornada.length) ? (
            <Vazio>{barbeiro ? "Esse barbeiro está sem dias de atendimento. Escolha outro ou \"Qualquer um\"." : "Sem dias de atendimento no momento."}</Vazio>
          ) : !dia ? (
            <p className="text-cinza">Escolha o dia para ver os horários.</p>
          ) : erro && !dados ? (
            <Erro>{erro}</Erro>
          ) : !livres.length && !carregando ? (
            <Vazio>Sem horário livre em {dataLonga(dia)}{barbeiro ? " com esse barbeiro. Tente outro dia ou \"Qualquer um\"." : ". Tente outro dia."}</Vazio>
          ) : (
            TURNOS.map((t, i) => {
              const doTurno = livres.filter((h) => h < t.ate && (!i || h >= TURNOS[i - 1].ate));
              return doTurno.length ? (
                <m.fieldset key={`${t.nome}${dia}${barbeiro}`} {...sobe(i)} className="mb-5">
                  <legend className="text-sm text-cinza">{t.nome}</legend>
                  <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
                    {doTurno.map((h) => (
                      <label key={h} className="relative grid min-h-11 cursor-pointer place-items-center rounded-xl border border-linha tabular-nums has-checked:border-tinta has-checked:bg-tinta has-checked:font-semibold has-checked:text-fundo has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-tinta">
                        <input type="radio" name="hora" className="sr-only" checked={hora === h} onChange={() => mudar({ h })} />
                        {h}
                      </label>
                    ))}
                  </div>
                </m.fieldset>
              ) : null;
            })
          )}
        </div>
        {horaValida && <m.div {...sobe()} className="mt-6 grid gap-1.5"><label htmlFor="obs" className="text-sm font-medium">Quer avisar algo? (opcional)</label><Input id="obs" size="lg" maxLength={300} value={observacao} onValueChange={anotar} /></m.div>}
      </section>

      <AnimatePresence>
      {!!servicos.length && (
        <m.div initial={{ opacity: 0, y: 90 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 90 }} className="barra-pedido pointer-events-none fixed inset-x-0 bottom-22 z-30 flex justify-center px-3 *:pointer-events-auto md:bottom-5">
          <Glass variant="regular" style={{ borderRadius: 28, padding: "12px 12px 12px 20px", width: "min(100%, 46rem)" }}>
            {acao.erro && <div className="mb-2"><Erro>{acao.erro}</Erro></div>}
            <div className="flex items-center justify-between gap-4">
              <p aria-live="polite" className="min-w-0 text-sm">
                <m.span key={total} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="block text-base font-semibold tabular-nums">{desde ? "A partir de " : ""}{reais(total)}, {duracao} min</m.span>
                <span className="block truncate">{horaValida ? `${diaSemana(dia)} ${Number(dia.slice(8))}/${dia.slice(5, 7)}, ${hora}${barbeiro ? ` com ${loja.barbeiros.find((b) => b.id === barbeiro)?.nome}` : ""}` : "Falta escolher o horário"}</span>
              </p>
              <Button variant="filled" size="lg" className="shrink-0 whitespace-nowrap" disabled={!horaValida} loading={acao.ocupado} onClick={pedir}>Pedir horário</Button>
            </div>
          </Glass>
        </m.div>
      )}
      </AnimatePresence>
    </div>
  );
}
