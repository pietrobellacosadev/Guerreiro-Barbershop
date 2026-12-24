import { Button, Dialog } from "glisse";
import { useState } from "react";
import { api, type Avaliacao, dataCurta, type Barbeiro, useApi, useGlobal } from "../comum/api.ts";
import { Carregando, Erro, Estrelas, notaTexto, useAcao, Vazio } from "../comum/ui.tsx";

type Linha = Avaliacao & { ativo: number };
type Resposta = { barbeiros: Pick<Barbeiro, "id" | "nome" | "avaliacoes" | "nota">[]; avaliacoes: Linha[] };

/** O barbeiro lê as próprias. O dono lê todas e decide quais comentários aparecem no site; a nota conta sempre. */
export function Avaliacoes() {
  const { conta, recarregarLoja } = useGlobal();
  const dono = conta!.papel === "dono";
  const { dados, erro, recarregar } = useApi<Resposta>("/painel/avaliacoes");
  const [filtro, setFiltro] = useState(0);
  const [todas, setTodas] = useState(false);
  const [alvo, setAlvo] = useState<Linha>();
  const [confirmando, setConfirmando] = useState(false);
  const acao = useAcao();
  const apagar = useAcao();
  if (!dados) return erro ? <Erro>{erro}</Erro> : <Carregando />;
  const lista = dados.avaliacoes.filter((a) => !filtro || a.barbeiro_id === filtro);
  const ler = dados.avaliacoes.filter((a) => a.texto && !a.ativo).length;
  return (
    <div className="grid gap-5">
      <div>
        <h1 className="font-titulo text-4xl">{dono ? "Avaliações" : "Minhas avaliações"}</h1>
        <p className="mt-1 text-sm text-cinza">
          Só avalia quem compareceu, uma vez por atendimento. A nota entra na média na hora.{" "}
          {dono ? `O comentário aparece no site depois que você publica.${ler ? ` ${ler === 1 ? "1 comentário espera" : `${ler} comentários esperam`} sua leitura.` : ""}` : "O comentário aparece no site depois que o dono publica."}
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {dados.barbeiros.map((b) => {
          const conteudo = (
            <>
              <span className="block font-medium">{b.nome}</span>
              <span className="mt-1 block font-titulo text-4xl leading-none tabular-nums">{b.nota ? notaTexto(b.nota) : "Sem nota"}</span>
              <span className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-cinza">{!!b.nota && <Estrelas nota={b.nota} />}{b.avaliacoes === 1 ? "1 avaliação" : `${b.avaliacoes} avaliações`}</span>
            </>
          );
          return (
            <li key={b.id}>
              {dono ? (
                <button type="button" aria-pressed={filtro === b.id} onClick={() => setFiltro(filtro === b.id ? 0 : b.id)} className="cartao size-full text-left hover:border-tinta/40 aria-pressed:border-tinta">{conteudo}</button>
              ) : <div className="cartao">{conteudo}</div>}
            </li>
          );
        })}
      </ul>
      {!!filtro && <button type="button" className="acao justify-self-start" onClick={() => setFiltro(0)}>Ver de todos os barbeiros</button>}
      <Erro>{erro ?? acao.erro}</Erro>
      {lista.length ? (
        <ul className="cartao divide-y divide-linha py-1 sm:py-1">
          {(todas ? lista : lista.slice(0, 20)).map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4">
              <div className="min-w-0 flex-1 basis-72">
                <p className="flex flex-wrap items-center gap-x-3 text-sm"><Estrelas nota={a.nota} className="text-base" /><span>{a.nome}{dono && `, sobre ${a.barbeiro}`}</span><span className="text-cinza">{dataCurta(a.dia)}</span></p>
                <p className={`mt-1.5 max-w-prose wrap-anywhere ${a.texto ? "" : "text-cinza"}`}>{a.texto || "Só a nota, sem comentário."}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!!a.texto && <span className="mr-1 flex items-center gap-1.5 text-sm"><span aria-hidden className={`size-2.5 rounded-full ${a.ativo ? "bg-[#0aac23]" : "bg-tinta/40"}`} />{a.ativo ? "No site" : "Não publicado"}</span>}
                {dono && !!a.texto && (
                  <button
                    type="button" className="acao" disabled={acao.ocupado} aria-label={`${a.ativo ? "Ocultar" : "Publicar"} o comentário de ${a.nome}`}
                    onClick={() => acao.executar(async () => (await api(`/painel/avaliacoes/${a.id}`, { ativo: !a.ativo }, "PUT"), await recarregar()), a.ativo ? "Comentário oculto." : "Comentário publicado.")}
                  >
                    {a.ativo ? "Ocultar" : "Publicar"}
                  </button>
                )}
                {dono && <button type="button" className="acao" aria-label={`Apagar a avaliação de ${a.nome}`} onClick={() => (setAlvo(a), apagar.setErro(""), setConfirmando(true))}>Apagar</button>}
              </div>
            </li>
          ))}
        </ul>
      ) : <Vazio>Nenhuma avaliação ainda. O cliente avalia em Minha conta, depois que a presença é registrada.</Vazio>}
      {!todas && lista.length > 20 && <button type="button" className="acao justify-self-start" onClick={() => setTodas(true)}>Ver mais {lista.length - 20}</button>}
      {todas && dados.barbeiros.some((b) => b.avaliacoes > 100) && <p className="text-sm text-cinza">Mostrando as 100 mais recentes de cada barbeiro e todos os comentários.</p>}
      <Dialog
        open={confirmando} onOpenChange={setConfirmando} title={`Apagar a avaliação de ${alvo?.nome}?`}
        description="A nota também sai da média, e não dá para desfazer. Para tirar só o comentário do site, use Ocultar."
        actions={<>
          <Button size="lg" onClick={() => setConfirmando(false)}>Cancelar</Button>
          <Button size="lg" destructive loading={apagar.ocupado} onClick={async () => {
            if (await apagar.executar(async () => (await api(`/painel/avaliacoes/${alvo!.id}`, undefined, "DELETE"), await Promise.all([recarregar(), recarregarLoja()])), "Avaliação apagada.")) setConfirmando(false);
          }}>Apagar</Button>
        </>}
      >
        <Erro>{apagar.erro}</Erro>
      </Dialog>
    </div>
  );
}
