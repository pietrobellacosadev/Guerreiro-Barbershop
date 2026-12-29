// Fluxo completo contra o servidor local (npm run dev) com os dados de demonstração: node test/fluxo.mjs
import assert from "node:assert/strict";
import { agora, diaDaSemana, somaDias } from "../compartilhado/regras.ts";

const BASE = process.env.BASE ?? "http://localhost:5173";
const hoje = agora().slice(0, 10);

const pessoa = () => {
  let cookie = "";
  return async (rota, corpo, metodo = corpo === undefined ? "GET" : "POST") => {
    const r = await fetch(BASE + rota, { method: metodo, headers: { "content-type": "application/json", cookie, origin: BASE }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const novo = r.headers.get("set-cookie");
    if (novo) (cookie = novo.split(";")[0]), novo.includes("Max-Age=0") || assert.match(novo, /Max-Age=(86400|1296000)\b/, "o login vale 24 horas para a equipe e 15 dias para o cliente");
    const texto = await r.text();
    return { status: r.status, dados: texto.startsWith("{") || texto.startsWith("[") || texto === "null" ? JSON.parse(texto) : texto };
  };
};
const entra = async (email) => {
  const p = pessoa();
  const { dados } = await p("/api/codigo", { email });
  const r = await p("/api/entrar", { email, ...dados });
  assert.equal(r.status, 200, JSON.stringify(r.dados));
  return p;
};
const passo = async (nome, f) => { await f(); console.log("ok  ", nome); };

const anonimo = pessoa();
const [dono, recepcao, barbeiro] = await Promise.all(["dono@demo.test", "recepcao@demo.test", "barbeiro@demo.test"].map(entra));
const email = `novo${Date.now()}@demo.test`;
const cliente = pessoa();
let pedido, dia, livre;

await passo("código errado não entra e trava depois de 5 tentativas", async () => {
  const p = pessoa();
  const alvo = `trava${Date.now()}@demo.test`;
  const { dados: certo } = await p("/api/codigo", { email: alvo });
  assert.match(certo.codigo, /^\d{6}$/);
  const errado = certo.codigo === "000000" ? "111111" : "000000";
  for (let i = 0; i < 6; i++) assert.equal((await p("/api/entrar", { email: alvo, codigo: errado })).status, 401);
  assert.equal((await p("/api/entrar", { email: alvo, ...certo })).status, 200, "quem não tem o pedido não gasta as tentativas de ninguém");
  for (let i = 0; i < 5; i++) assert.equal((await p("/api/entrar", { email: alvo, ...certo, codigo: errado })).status, 401);
  assert.equal((await p("/api/entrar", { email: alvo, ...certo })).status, 401);
});

await passo("cadastro só com e-mail verificado e dados válidos", async () => {
  const { dados } = await cliente("/api/codigo", { email });
  const ficha = { email, ...dados, nome: "Teste", sobrenome: "Fluxo", nascimento: "1990-05-10", telefone: "(19) 99999-0000", senha: "a".repeat(64), aceite: true };
  assert.deepEqual((await cliente("/api/entrar", { email, ...dados })).dados, { cadastro: true });
  assert.equal((await cliente("/api/cadastro", { ...ficha, aceite: false })).status, 400);
  assert.equal((await cliente("/api/cadastro", { ...ficha, nascimento: "2990-01-01" })).status, 400);
  assert.equal((await cliente("/api/cadastro", { ...ficha, codigo: "x" })).status, 401);
  assert.equal((await cliente("/api/cadastro", ficha)).status, 201);
  assert.equal((await cliente("/api/eu")).dados.papel, "cliente");
});

await passo("cada perfil só acessa o que é seu", async () => {
  assert.equal((await anonimo("/api/painel/agenda?dia=" + hoje)).status, 401);
  assert.equal((await cliente("/api/painel/agenda?dia=" + hoje)).status, 403);
  assert.equal((await barbeiro("/api/painel/caixa")).status, 403);
  assert.equal((await recepcao(`/api/painel/financeiro?de=${hoje}&ate=${hoje}`)).status, 403);
  assert.equal((await recepcao("/api/painel/cadastros/despesas")).status, 403);
  assert.equal((await dono("/api/painel/cadastros/usuarios")).status, 404);
  const agenda = (await barbeiro("/api/painel/agenda?dia=" + hoje)).dados.agendamentos;
  assert.ok(agenda.every((a) => a.barbeiro === "Denis" && !a.cliente_telefone), "barbeiro só vê a própria agenda, sem telefone");
});

await passo("a recepção cadastra produtos e barbeiros, mas não vê nem muda a comissão", async () => {
  const comissoes = async () => (await dono("/api/painel/cadastros/barbeiros")).dados.find((b) => b.id === 2);
  const antes = await comissoes();
  assert.ok(antes.comissao_servico > 0);
  const { id, ...denis } = (await recepcao("/api/painel/cadastros/barbeiros")).dados.find((b) => b.id === 2);
  assert.deepEqual(Object.keys(denis).filter((k) => /comissao|nota/.test(k)), []);
  assert.equal((await recepcao("/api/painel/cadastros/barbeiros/2", { ...denis, nome: "Denis Teste", comissao_servico: 90, comissao_produto: 90 }, "PUT")).status, 200);
  assert.deepEqual(await comissoes(), { ...antes, nome: "Denis Teste" });
  assert.equal((await recepcao("/api/painel/cadastros/barbeiros/2", denis, "PUT")).status, 200);

  const jornada = (await recepcao("/api/painel/barbeiros/2/jornada")).dados;
  assert.equal((await recepcao("/api/painel/barbeiros/2/jornada", jornada, "PUT")).status, 200);
  assert.deepEqual((await dono("/api/painel/barbeiros/2/jornada")).dados, jornada);
  // Dono e recepção na mesma ficha: cada um grava só o que mudou.
  assert.equal((await recepcao("/api/painel/cadastros/barbeiros/2", { nome: "Denis da Silva" }, "PUT")).status, 200);
  assert.equal((await dono("/api/painel/cadastros/barbeiros/2", { comissao_servico: 33 }, "PUT")).status, 200);
  assert.deepEqual(await comissoes(), { ...antes, nome: "Denis da Silva", comissao_servico: 33 });
  assert.equal((await dono("/api/painel/cadastros/barbeiros/2", antes, "PUT")).status, 200);
  assert.equal((await dono("/api/painel/cadastros/barbeiros/999999", { nome: "x" }, "PUT")).status, 404);

  // Foto usada em outro cadastro não some quando a recepção a tira do produto.
  const p = (await recepcao("/api/painel/cadastros/produtos")).dados.find((x) => x.foto.startsWith("/fotos/"));
  const existe = async () => (await recepcao(`${p.foto}?${Math.random()}`)).status;
  const { dados: galeria } = await dono("/api/painel/cadastros/conteudos", { tipo: "foto", titulo: "Teste", url: p.foto, ativo: false });
  assert.equal((await recepcao(`/api/painel/cadastros/produtos/${p.id}`, { foto: "" }, "PUT")).status, 200);
  assert.equal(await existe(), 200);
  assert.equal((await recepcao(`/api/painel/cadastros/produtos/${p.id}`, { foto: p.foto }, "PUT")).status, 200);
  assert.equal((await dono(`/api/painel/cadastros/conteudos/${galeria.id}`, undefined, "DELETE")).status, 200);
  assert.equal(await existe(), 200);
  assert.equal((await recepcao("/api/painel/fotos", {})).status, 400, "pode enviar, mas isto não é foto");

  for (const nome of ["servicos", "workshops", "conteudos", "recompensas", "despesas"]) {
    assert.equal((await recepcao(`/api/painel/cadastros/${nome}`)).status, 403, nome);
    assert.equal((await recepcao(`/api/painel/cadastros/${nome}`, {})).status, 403, nome);
    assert.equal((await recepcao(`/api/painel/cadastros/${nome}/1`, {}, "PUT")).status, 403, nome);
  }
  for (const [rota, corpo, metodo] of [["cadastros/produtos/1", undefined, "DELETE"], ["equipe"], ["equipe", {}], ["loja", {}, "PUT"]]) {
    assert.equal((await recepcao(`/api/painel/${rota}`, corpo, metodo)).status, 403, rota);
  }
  for (const [rota, corpo, metodo] of [["cadastros/produtos"], ["cadastros/produtos", {}], ["cadastros/barbeiros/2", denis, "PUT"], ["barbeiros/2/jornada"], ["barbeiros/2/jornada", jornada, "PUT"], ["cadastros/workshops"], ["cadastros/despesas", {}], ["equipe"]]) {
    assert.equal((await barbeiro(`/api/painel/${rota}`, corpo, metodo)).status, 403, `barbeiro: ${rota}`);
  }
});

await passo("o barbeiro publica os próprios cortes e só mexe neles", async () => {
  const rota = "/api/painel/cadastros/conteudos";
  const corte = { tipo: "video", titulo: "Teste", url: "https://youtu.be/teste", ativo: true };
  const meu = await barbeiro(rota, { ...corte, barbeiro_id: 1 });
  assert.equal(meu.status, 201);
  assert.equal((await barbeiro(rota, { ...corte, url: "https://exemplo.com/video" })).status, 400, "vídeo só do YouTube ou do Instagram");
  const { dados: daCasa } = await dono(rota, corte);
  const lista = async (p, r = rota) => (await p(r)).dados.filter((x) => [meu.dados.id, daCasa.id].includes(x.id));
  assert.deepEqual((await lista(barbeiro)).map((x) => x.id), [meu.dados.id]);
  assert.deepEqual((await lista(dono)).map((x) => x.barbeiro), [null, "Denis"], "fica no nome de quem entrou, não no que veio do pedido");
  assert.equal((await lista(anonimo, "/api/conteudos")).length, 2);
  for (const [corpo, metodo] of [[{ titulo: "x" }, "PUT"], [undefined, "DELETE"]]) assert.equal((await barbeiro(`${rota}/${daCasa.id}`, corpo, metodo)).status, 404);
  assert.equal((await barbeiro(`${rota}/${meu.dados.id}`, { titulo: "Degradê" }, "PUT")).status, 200);
  assert.deepEqual((await lista(barbeiro))[0], { id: meu.dados.id, ...corte, titulo: "Degradê", ativo: 1, barbeiro: "Denis" });
  assert.equal((await barbeiro("/api/painel/fotos", {})).status, 400, "pode enviar, mas isto não é foto");
  assert.equal((await barbeiro(`${rota}/${meu.dados.id}`, undefined, "DELETE")).status, 200);
  assert.equal((await dono(`${rota}/${daCasa.id}`, undefined, "DELETE")).status, 200);
});

await passo("pedido fica pendente, trava o horário e só a recepção aceita", async () => {
  for (let d = 2; d < 20 && !livre; d++) {
    dia = somaDias(hoje, d);
    if (!diaDaSemana(dia)) continue;
    livre = (await cliente(`/api/horarios?dia=${dia}&servicos=1&barbeiro=2`)).dados[0]?.horarios.at(-1);
  }
  const corpo = { dia, hora: livre, barbeiro: 2, servicos: [1] };
  const dois = await Promise.all([cliente("/api/agendamentos", corpo), cliente("/api/agendamentos", corpo)]);
  assert.deepEqual(dois.map((r) => r.status).sort(), [201, 409], "dois pedidos ao mesmo tempo: só um passa");
  const repetido = { ...corpo, id: crypto.randomUUID(), barbeiro: 0 };
  const envios = [await cliente("/api/agendamentos", repetido), await cliente("/api/agendamentos", repetido)];
  assert.deepEqual(envios.map((r) => r.status), [201, 409], "repetir o envio não marca outro barbeiro");
  assert.equal((await cliente(`/api/agendamentos/${repetido.id}/cancelar`, {})).status, 200);
  pedido = dois.find((r) => r.status === 201).dados.id;
  assert.equal((await cliente(`/api/calendario/${pedido}`)).status, 404);
  assert.equal((await barbeiro(`/api/painel/agendamentos/${pedido}/responder`, { aceitar: true })).status, 403);
  assert.ok((await recepcao("/api/painel/pendencias")).dados.pedidos.some((p) => p.id === pedido));
  assert.equal((await recepcao(`/api/painel/agendamentos/${pedido}/responder`, { aceitar: true })).status, 200);
  assert.equal((await recepcao(`/api/painel/agendamentos/${pedido}/responder`, { aceitar: false })).status, 409);
  assert.match((await cliente(`/api/calendario/${pedido}`)).dados, /BEGIN:VEVENT[\s\S]*SUMMARY:Guerreiro Barbershop: Corte/);
  assert.equal((await dono(`/api/calendario/${pedido}`)).status, 403);
});

await passo("dá para marcar em qualquer mês até um ano; dia passado e dia longe demais, não", async () => {
  const horarios = async (d) => (await cliente(`/api/horarios?dia=${d}&servicos=1&barbeiro=2`)).dados.flatMap((b) => b.horarios);
  let longe = somaDias(hoje, 200);
  if (!diaDaSemana(longe)) longe = somaDias(longe, 1);
  const hora = (await horarios(longe))[0];
  const { status, dados } = await cliente("/api/agendamentos", { dia: longe, hora, barbeiro: 2, servicos: [1] });
  assert.equal(status, 201, JSON.stringify(dados));
  assert.equal((await cliente(`/api/agendamentos/${dados.id}/cancelar`, {})).status, 200);
  for (const d of [somaDias(hoje, -1), somaDias(hoje, 366)]) {
    assert.deepEqual(await horarios(d), []);
    assert.equal((await cliente("/api/agendamentos", { dia: d, hora: "10:00", barbeiro: 2, servicos: [1] })).status, 409);
  }
});

await passo("o cliente corrige os próprios dados e a recepção vê o telefone novo no horário marcado", async () => {
  const { id } = (await cliente("/api/eu")).dados;
  const ficha = { id, nome: "Teste", sobrenome: "Fluxo", nascimento: "1990-05-10", telefone: "(19) 98888-1234" };
  assert.equal((await cliente("/api/eu", { ...ficha, id: id - 1 }, "PUT")).status, 409, "aba aberta em nome de outra conta");
  assert.equal((await cliente("/api/eu", { ...ficha, telefone: "123" }, "PUT")).status, 400);
  assert.equal((await recepcao("/api/eu", ficha, "PUT")).status, 403);
  assert.equal((await anonimo("/api/eu", ficha, "PUT")).status, 401);
  assert.equal((await cliente("/api/eu", ficha, "PUT")).status, 200);
  assert.equal((await cliente("/api/eu")).dados.telefone, "19988881234");
  assert.equal((await recepcao("/api/painel/agenda?dia=" + dia)).dados.agendamentos.find((a) => a.id === pedido).cliente_telefone, "19988881234");
});

await passo("presença: futuro não conta, desistência libera o horário", async () => {
  assert.equal((await barbeiro(`/api/painel/agendamentos/${pedido}/presenca`, { status: "concluido" })).status, 409);
  assert.equal((await barbeiro(`/api/painel/agendamentos/${pedido}/presenca`, { status: "faltou" })).status, 409);
  assert.equal((await barbeiro(`/api/painel/agendamentos/${pedido}/presenca`, { status: "desistiu" })).status, 200);
  assert.ok((await cliente(`/api/horarios?dia=${dia}&servicos=1&barbeiro=2`)).dados[0].horarios.includes(livre));
});

await passo("a barbearia desmarca sem contar desistência do cliente", async () => {
  const { id } = (await cliente("/api/agendamentos", { dia, hora: livre, barbeiro: 2, servicos: [1] })).dados;
  const desmarcar = (quem) => quem(`/api/painel/agendamentos/${id}/presenca`, { status: "cancelado" });
  assert.equal((await desmarcar(recepcao)).status, 409, "pedido se recusa, não se desmarca");
  await recepcao(`/api/painel/agendamentos/${id}/responder`, { aceitar: true });
  assert.equal((await desmarcar(barbeiro)).status, 409);
  assert.equal((await desmarcar(recepcao)).status, 200);
  assert.equal((await cliente("/api/meus")).dados.agendamentos.find((a) => a.id === id).status, "cancelado");
  assert.ok((await cliente(`/api/horarios?dia=${dia}&servicos=1&barbeiro=2`)).dados[0].horarios.includes(livre));
});

const resumo30 = async () => (await dono(`/api/painel/financeiro?de=${somaDias(hoje, -29)}&ate=${hoje}`)).dados;
const resumo = async () => (await dono(`/api/painel/financeiro?de=${hoje}&ate=${hoje}`)).dados;
const ligar = async (sim) => dono("/api/painel/loja", { ...(await anonimo("/api/loja")).dados, pontos_visita: sim ? 10 : 0, caixa: sim, comissao: sim }, "PUT");
await passo("com fidelidade, caixa e comissão ligados: compareceu dá pontos, faltou tira; caixa, comissão e estorno fecham", async () => {
  const { pontos_visita, caixa, comissao, demo, barbeiros, servicos, funcionamento, ...ficha } = (await anonimo("/api/loja")).dados;
  assert.deepEqual([pontos_visita, caixa, comissao], [0, 0, 0], "a demonstração vem com os pontos, o caixa e a comissão desligados");
  const semCaixa = await resumo30();
  assert.equal(semCaixa.resumo.faturamento, semCaixa.barbeiros.reduce((t, b) => t + b.servicos, 0), "o total é a soma dos barbeiros");
  assert.equal(semCaixa.resumo.vendas, semCaixa.resumo.presencas);
  assert.equal((await ligar(true)).status, 200);
  const semRegistro = (await recepcao("/api/painel/pendencias")).dados.semRegistro;
  const doDia = (await recepcao("/api/painel/agenda?dia=" + hoje)).dados.agendamentos;
  let a; // quem já foi avaliado não muda de presença
  for (const x of doDia) if (!a && x.cliente_id && !x.pago && x.barbeiro_id !== 1 && (await recepcao(`/api/painel/agendamentos/${x.id}/presenca`, { status: "faltou" })).status === 200) a = x;
  assert.ok(Array.isArray(semRegistro));
  if (!a) return void (await ligar(false), console.log("      (sem atendimento de hoje para testar presença; rode em dia útil, à tarde)"));
  const pontos = async () => (await recepcao(`/api/painel/clientes?busca=${encodeURIComponent(a.cliente_nome)}`)).dados.clientes.find((c) => c.id === a.cliente_id).pontos;
  await recepcao(`/api/painel/agendamentos/${a.id}/presenca`, { status: "concluido" });
  const p0 = await pontos(), antes = await resumo();
  await recepcao(`/api/painel/agendamentos/${a.id}/presenca`, { status: "faltou" });
  assert.equal(await pontos(), p0 - 10);
  const falta = await resumo();
  assert.equal(falta.resumo.faltas, antes.resumo.faltas + 1);
  assert.equal(falta.resumo.presencas, antes.resumo.presencas - 1);
  await recepcao(`/api/painel/agendamentos/${a.id}/presenca`, { status: "concluido" });
  assert.equal(await pontos(), p0);

  const venda = { agendamento: a.id, forma: "dinheiro", itens: [{ tipo: "servico", id: 1, qtd: 1, valor: 6500, barbeiro: a.barbeiro_id }, { tipo: "produto", id: 1, qtd: 2, valor: 6990, barbeiro: a.barbeiro_id }] };
  assert.equal((await recepcao("/api/painel/vendas", venda)).status, 409, "sem caixa aberto não vende");
  assert.equal((await recepcao("/api/painel/caixa/abrir", { troco: 10000 })).status, 201);
  assert.equal((await dono("/api/painel/caixa/abrir", { troco: 0 })).status, 409);
  const v = await recepcao("/api/painel/vendas", venda);
  assert.equal(v.status, 201, JSON.stringify(v.dados));
  assert.equal((await recepcao("/api/painel/vendas", venda)).status, 409, "não recebe duas vezes");
  assert.equal(await pontos(), p0, "pagar não duplica pontos");
  assert.equal((await recepcao(`/api/painel/agendamentos/${a.id}/presenca`, { status: "faltou" })).status, 409);
  const vendido = await resumo();
  assert.equal(vendido.resumo.faturamento - antes.resumo.faturamento, 6500 + 13980);
  assert.equal(vendido.resumo.comissoes - antes.resumo.comissoes, 2925 + 1398);

  assert.equal((await recepcao("/api/painel/caixa/movimento", { tipo: "sangria", valor: 9999999, descricao: "x" })).status, 409);
  const avulsa = { id: crypto.randomUUID(), forma: "pix", itens: [{ tipo: "produto", id: 1, qtd: 1, valor: 6990 }] };
  assert.deepEqual([(await recepcao("/api/painel/vendas", avulsa)).status, (await recepcao("/api/painel/vendas", avulsa)).status], [201, 409], "repetir o envio não vende duas vezes");
  assert.equal((await dono(`/api/painel/vendas/${avulsa.id}/estornar`, {})).status, 200);
  const sangria = { id: Date.now(), tipo: "sangria", valor: 5000, descricao: "Depósito" };
  assert.deepEqual([(await recepcao("/api/painel/caixa/movimento", sangria)).status, (await recepcao("/api/painel/caixa/movimento", sangria)).status], [201, 409], "repetir o envio não tira duas vezes");
  assert.equal((await recepcao("/api/painel/caixa")).dados.caixa.esperado, 10000 + 20480 - 5000);
  assert.equal((await recepcao(`/api/painel/vendas/${v.dados.id}/estornar`, {})).status, 403);
  assert.equal((await dono(`/api/painel/vendas/${v.dados.id}/estornar`, {})).status, 200);
  assert.equal((await dono("/api/painel/loja", { ...ficha, whatsapp: "99206" }, "PUT")).status, 400);
  assert.equal((await resumo()).resumo.faturamento, antes.resumo.faturamento);
  assert.deepEqual((await recepcao("/api/painel/caixa/fechar", { contado: 4900 })).dados, { esperado: 5000, contado: 4900, diferenca: -100 });
  assert.equal((await recepcao("/api/painel/caixa/fechar", { contado: 0 })).status, 409);
  await dono("/api/painel/loja", ficha, "PUT");
  const depois = (await anonimo("/api/loja")).dados;
  assert.deepEqual([depois.pontos_visita, depois.caixa, depois.comissao], [10, 1, 1], "salvar a ficha da barbearia não mexe nos pontos, no caixa nem na comissão");
  await ligar(false);
});

await passo("avaliação: só quem compareceu, uma vez; nota conta na hora e comentário espera o dono", async () => {
  const nota = async () => (await anonimo("/api/loja")).dados.barbeiros.find((b) => b.id === alvo.barbeiro_id);
  const feitos = (await dono("/api/painel/avaliacoes")).dados.avaliacoes;
  const cli = await entra("cliente@demo.test");
  const alvo = (await cli("/api/meus")).dados.agendamentos.find((a) => a.status === "concluido" && !a.nota);
  assert.ok(alvo, "a conta de teste precisa de um atendimento concluído");
  const antes = await nota();
  const envio = { agendamento: alvo.id, nota: 1, texto: "Comentário do teste" };
  assert.equal((await cliente("/api/depoimentos", envio)).status, 409, "atendimento de outra pessoa");
  assert.equal((await cli("/api/depoimentos", { ...envio, nota: 6 })).status, 400);
  assert.equal((await cli("/api/depoimentos", envio)).status, 201);
  assert.equal((await cli("/api/depoimentos", envio)).status, 409);
  assert.equal((await recepcao(`/api/painel/agendamentos/${alvo.id}/presenca`, { status: "faltou" })).status, 409, "quem avaliou compareceu");
  assert.equal((await nota()).avaliacoes, antes.avaliacoes + 1);
  assert.ok((await nota()).nota < antes.nota);
  const publicos = async () => (await anonimo(`/api/depoimentos?barbeiro=${alvo.barbeiro_id}`)).dados.map((d) => d.texto);
  assert.ok(!(await publicos()).includes(envio.texto));
  const nova = (await dono("/api/painel/avaliacoes")).dados.avaliacoes[0];
  assert.equal(nova.texto, envio.texto);
  assert.equal(feitos.some((f) => f.id === nova.id), false);
  assert.equal((await barbeiro(`/api/painel/avaliacoes/${nova.id}`, { ativo: true }, "PUT")).status, 403, "barbeiro não publica");
  assert.equal((await recepcao("/api/painel/avaliacoes")).status, 403);
  assert.ok((await barbeiro("/api/painel/avaliacoes")).dados.avaliacoes.every((x) => x.barbeiro === "Denis"));
  await dono(`/api/painel/avaliacoes/${nova.id}`, { ativo: true }, "PUT");
  assert.ok((await publicos()).includes(envio.texto));
  await dono(`/api/painel/avaliacoes/${nova.id}`, undefined, "DELETE");
  assert.deepEqual(await nota(), antes, "apagar devolve a média");
});

await passo("comissão ajustada vale para frente e é validada", async () => {
  const mudar = (comissao_servico, comissao_produto) => dono("/api/painel/cadastros/barbeiros/2", { comissao_servico, comissao_produto }, "PUT");
  assert.equal((await mudar(101, 0)).status, 400);
  assert.equal((await mudar(50, 12.5)).status, 200);
  assert.equal((await mudar(45, 10)).status, 200);
});

await passo("comissão paga só o valor que o dono viu", async () => {
  await ligar(true);
  const b = (await resumo30()).barbeiros.find((x) => x.a_pagar > 0);
  const pagar = (valor) => dono(`/api/painel/comissoes/${b.id}/pagar`, { ate: hoje, valor });
  assert.equal((await resumo()).barbeiros.find((x) => x.id === b.id).a_pagar, b.a_pagar, "o período não esconde o que ficou de antes");
  assert.equal((await pagar(b.a_pagar + 1)).status, 409);
  assert.equal((await pagar(b.a_pagar)).status, 200);
  assert.equal((await resumo30()).barbeiros.find((x) => x.id === b.id).a_pagar, 0);
  await ligar(false);
});

await passo("bloqueio avisa quem já estava marcado e segura o aceite", async () => {
  const novo = await cliente("/api/agendamentos", { dia, hora: livre, barbeiro: 2, servicos: [1] });
  assert.equal(novo.status, 201, JSON.stringify(novo.dados));
  assert.equal((await recepcao("/api/painel/bloqueios", { barbeiro: 2, dia, de: "00:00", ate: "23:59", motivo: "teste" })).dados.marcados >= 1, true);
  const responder = (aceitar) => recepcao(`/api/painel/agendamentos/${novo.dados.id}/responder`, { aceitar });
  assert.equal((await responder(true)).status, 409);
  assert.equal((await responder(false)).status, 200);
  for (const x of (await recepcao("/api/painel/agenda?dia=" + dia)).dados.bloqueios) await recepcao(`/api/painel/bloqueios/${x.id}`, undefined, "DELETE");
});

await passo("no máximo 3 pedidos pendentes, mesmo simultâneos", async () => {
  const horas = (await cliente(`/api/horarios?dia=${dia}&servicos=11&barbeiro=0`)).dados.flatMap((b) => b.horarios.slice(-2).map((hora) => ({ dia, hora, barbeiro: b.id, servicos: [11] })));
  assert.ok(horas.length >= 6);
  const r = await Promise.all(horas.slice(0, 6).map((h) => cliente("/api/agendamentos", h)));
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 201, 201, 409, 409, 409]);
  for (const x of r) if (x.status === 201) assert.equal((await cliente(`/api/agendamentos/${x.dados.id}/cancelar`, {})).status, 200);
});

await passo("workshop: última vaga e lista de espera", async () => {
  const w = { slug: `Teste Ação ${Date.now()}`, titulo: `Teste ${Date.now()}`, inicio: `${somaDias(hoje, 9)}T09:00`, fim: `${somaDias(hoje, 9)}T12:00`, vagas: 1, preco: 0, ativo: true };
  const { status, dados } = await dono("/api/painel/cadastros/workshops", w);
  assert.equal(status, 201, JSON.stringify(dados));
  const outro = await entra("cliente@demo.test");
  assert.equal((await cliente(`/api/workshops/${dados.id}/inscrever`, {})).dados.status, "pendente");
  assert.equal((await outro(`/api/workshops/${dados.id}/inscrever`, {})).dados.status, "espera");
  assert.equal((await cliente(`/api/workshops/${dados.id}/inscrever`, {})).status, 409);
  const fila = (await recepcao("/api/painel/pendencias")).dados.inscricoes.filter((i) => i.titulo === w.titulo);
  const confirmar = (i) => recepcao(`/api/painel/inscricoes/${i.id}`, { status: "confirmada" });
  assert.equal((await confirmar(fila.find((i) => i.status === "pendente"))).status, 200);
  assert.equal((await confirmar(fila.find((i) => i.status === "espera"))).status, 409, "vaga única já ocupada");
  assert.equal((await dono(`/api/painel/cadastros/workshops/${dados.id}`, { ...w, slug: "barba-na-navalha" }, "PUT")).status, 409, "endereço repetido");
  assert.equal((await dono(`/api/painel/cadastros/workshops/${dados.id}`, { ...w, ativo: false }, "PUT")).status, 200); // some do site depois do teste
});

await passo("endereços perigosos são recusados e a conta pode ser excluída", async () => {
  assert.equal((await dono("/api/painel/cadastros/conteudos", { tipo: "video", titulo: "x", url: "javascript:alert(1)", ativo: true })).status, 400);
  const { id } = (await cliente("/api/eu")).dados;
  assert.equal((await cliente("/api/eu/excluir", { id: id - 1 })).status, 409, "aba aberta em nome de outra conta");
  assert.equal((await cliente("/api/eu/excluir", { id })).status, 200);
  assert.equal((await cliente("/api/eu")).dados, null);
  assert.equal((await recepcao("/api/painel/clientes?busca=Fluxo")).dados.total, 0);
});
console.log("tudo certo");
