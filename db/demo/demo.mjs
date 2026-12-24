// Gera db/demo/demo.sql: catálogo público da Guerreiro + movimento e avaliações FICTÍCIOS dos últimos 60 dias, para a demonstração.
// Recria o banco deste computador do zero (npm run db). Nunca toca no banco publicado.
import { createHash } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { desenhoDoProduto } from "./desenhos-produtos.mjs";
import { agora, comissao, diaDaSemana, hora, minutos, somaDias } from "../../compartilhado/regras.ts";

let semente = 7;
const sorte = () => ((semente = (semente * 48271) % 2147483647) / 2147483647);
const escolhe = (l) => l[Math.floor(sorte() * l.length)];
const q = (v) => (v === null ? "NULL" : typeof v === "number" ? v : `'${String(v).replaceAll("'", "''")}'`);
const sql = [];
const insere = (tabela, linhas) => {
  for (let i = 0; i < linhas.length; i += 60) {
    const parte = linhas.slice(i, i + 60);
    sql.push(`INSERT INTO ${tabela} (${Object.keys(parte[0])}) VALUES\n${parte.map((l) => `(${Object.values(l).map(q)})`).join(",\n")};`);
  }
};
try {
  rmSync(new URL("../../.wrangler/state/v3/d1", import.meta.url), { recursive: true, force: true });
} catch {
  console.error("O banco está em uso. Feche o servidor (npm run dev) e rode de novo.");
  process.exit(1);
}
const hoje = agora().slice(0, 10);
const horaAgora = agora().slice(11);

insere("loja", [{
  id: 1, nome: "Guerreiro Barbershop", slogan: "Por acaso cortamos cabelo.",
  sobre: "Cada visita é mais que um simples corte: atendimento de excelência, ambiente temático e profissionais que dominam a arte da barbearia.",
  endereco: "Av. Tiradentes, 804, Santa Bárbara d'Oeste - SP", whatsapp: "5519992066753", instagram: "",
  google_url: "https://www.google.com/maps/search/?api=1&query=Guerreiro+Barbershop+Santa+B%C3%A1rbara+d%27Oeste", demo: 1,
}]);

/** Desenhos no lugar das fotos: guarda como o painel guardaria e devolve o endereço. */
const foto = (svg) => {
  const id = `demo-${createHash("sha256").update(svg).digest("hex").slice(0, 12)}`;
  insere("fotos", [{ id, tipo: "image/svg+xml", dados: Buffer.from(svg).toString("base64") }]);
  return `/fotos/${id}`;
};

const barbeiros = ["Guerreiro", "Denis", "Eder", "Kayke", "Marina", "Matheus", "Pedro"].map((nome, i) => ({
  id: i + 1, nome, comissao_servico: i ? 45 : 0, comissao_produto: i ? 10 : 0, ativo: 1,
}));
insere("barbeiros", barbeiros);

const servicos = [
  ["Corte", "Cabelo", 6000, 1, 40], ["Corte e barba", "Combos", 12000, 0, 60], ["Barba", "Barba", 6000, 1, 30], ["Pezinho", "Cabelo", 3000, 0, 20],
  ["Camuflagem", "Cabelo", 3500, 0, 15], ["Selagem", "Cabelo", 9500, 1, 40], ["Relaxamento", "Cabelo", 5500, 0, 20], ["Hidratação de cabelo", "Cabelo", 3700, 1, 10],
  ["Manutenção de barba", "Barba", 3000, 0, 20], ["Hidratação de barba", "Barba", 3700, 1, 10], ["Sobrancelha na navalha", "Rosto", 1500, 0, 10], ["Sobrancelha na cera", "Rosto", 3200, 0, 20],
  ["Limpeza de pele", "Rosto", 7000, 0, 20], ["Terapia facial com argila branca", "Rosto", 5000, 0, 30], ["Terapia facial express", "Rosto", 1500, 0, 10],
  ["Higienização de nariz", "Rosto", 2000, 0, 10], ["Higienização de orelha", "Rosto", 2000, 0, 10], ["Massagem", "Bem-estar", 6000, 0, 40], ["Terapia cone hindu", "Bem-estar", 5500, 0, 15],
  ["Prótese capilar", "Prótese", 100000, 0, 120], ["Manutenção de prótese", "Prótese", 12000, 0, 80],
].map(([nome, categoria, preco, a_partir, duracao], i) => ({ id: i + 1, nome, descricao: "", categoria, preco, a_partir, duracao, ativo: 1 }));
insere("servicos", servicos);
insere("barbeiro_servicos", barbeiros.flatMap((b) => servicos.filter((s) => !["Bem-estar", "Prótese"].includes(s.categoria) || b.id === 5 || b.id === 1).map((s) => ({ barbeiro_id: b.id, servico_id: s.id }))));
// Horários supostos: confirmar com a barbearia.
insere("jornadas", barbeiros.flatMap((b) => [1, 2, 3, 4, 5, 6].flatMap((d) => [
  { barbeiro_id: b.id, dia_semana: d, inicio: "09:00", fim: b.id % 2 ? "12:00" : "13:00" },
  { barbeiro_id: b.id, dia_semana: d, inicio: b.id % 2 ? "13:00" : "14:00", fim: d === 6 ? "17:00" : "18:30" },
])));

const pessoas = ["Rafael Nunes", "Bruno Azevedo", "Caio Mendes", "Thiago Prado", "Lucas Moraes", "André Faria", "Vinícius Rocha", "Gustavo Leite", "Felipe Barros", "Igor Santana", "Danilo Reis", "Murilo Campos"];
// 400 clientes, para cada um ter um número realista de visitas em 60 dias.
const nomes = ["Alan", "Breno", "César", "Davi", "Eduardo", "Fábio", "Henrique", "Jonas", "Leonardo", "Marcelo", "Nicolas", "Otávio", "Rodrigo", "Sérgio", "Tiago", "Wagner", "Yuri", "Hugo", "Ivan", "Júlio"];
const sobrenomes = ["Alves", "Batista", "Cardoso", "Dias", "Esteves", "Ferraz", "Gomes", "Lima", "Martins", "Neves", "Oliveira", "Pires", "Queiroz", "Ramos", "Silveira", "Teixeira", "Vieira", "Xavier", "Moura", "Freitas"];
for (let i = 0; i < 388; i++) pessoas.push(`${nomes[i % 20]} ${sobrenomes[(i + Math.floor(i / 20)) % 20]}`);
insere("usuarios", [
  { id: 1, papel: "dono", nome: "Dono", sobrenome: "(demonstração)", nascimento: "", telefone: "", email: "dono@demo.test", barbeiro_id: null, criado_em: agora() },
  { id: 2, papel: "recepcao", nome: "Recepção", sobrenome: "(demonstração)", nascimento: "", telefone: "", email: "recepcao@demo.test", barbeiro_id: null, criado_em: agora() },
  { id: 3, papel: "barbeiro", nome: "Denis", sobrenome: "(demonstração)", nascimento: "", telefone: "", email: "barbeiro@demo.test", barbeiro_id: 2, criado_em: agora() },
  ...pessoas.map((p, i) => ({
    id: i + 10, papel: "cliente", nome: p.split(" ")[0], sobrenome: p.split(" ")[1], nascimento: `${1968 + (i * 7) % 38}-${String((i * 5 + 11) % 12 + 1).padStart(2, "0")}-${String((i * 11) % 28 + 1).padStart(2, "0")}`,
    telefone: `1990000${String(1000 + i)}`, email: i ? `cliente${i + 1}@demo.test` : "cliente@demo.test", barbeiro_id: null, criado_em: agora(),
  })),
]);

const P = (nome, marca, categoria, preco, descricao, destaque = 0) => ({ nome, marca, categoria, descricao, preco, foto: foto(desenhoDoProduto(nome)), destaque, ativo: 1 });
const produtos = [
  P("Pomada modeladora 150 g", "Viking", "Cabelo", 6990, "Para modelar e manter o penteado no lugar. Espalhe um pouco nas mãos e passe no cabelo seco ou úmido.", 1),
  P("Cera capilar efeito seco San Bernardino 60 g", "Viking", "Cabelo", 5990, "Define os fios sem brilho, com acabamento natural. Vai bem em cabelo curto e médio."),
  P("Cera matte Legacy 80 g", "Viking", "Cabelo", 3990, "Acabamento fosco e fios separados. Use no cabelo seco e ajuste com os dedos."),
  P("Pomada em pó Route 66 5 g", "Viking", "Cabelo", 6990, "Dá volume na raiz sem pesar. Polvilhe pouco e bagunce com os dedos."),
  P("Grooming líquido Legacy 120 ml", "Viking", "Cabelo", 4990, "Prepara o cabelo antes do secador e ajuda a dar forma ao penteado. Passe nos fios úmidos."),
  P("Leave-in capilar San Bernardino 120 ml", "Viking", "Cabelo", 7990, "Sem enxágue, ajuda a desembaraçar e pentear. Passe nos fios úmidos, das pontas para a raiz."),
  P("Pomada efeito seco 80 g", "Holder's", "Cabelo", 1799, "Modela sem brilho, para o penteado do dia a dia."),
  P("Pomada modeladora efeito molhado 50 g", "Human", "Cabelo", 3490, "Brilho e aparência de cabelo molhado, para penteados alinhados."),
  P("Óleo de barba Mar 30 ml", "Viking", "Barba", 6990, "Amacia os fios e dá brilho à barba. Algumas gotas nas mãos, depois de lavar. Fragrância da linha Mar.", 1),
  P("Óleo de barba Terra 30 ml", "Viking", "Barba", 6990, "Para a barba ressecada. Use poucas gotas e espalhe da raiz às pontas. Fragrância da linha Terra."),
  P("Balm de barba Terra 140 ml", "Viking", "Barba", 5990, "Hidrata a barba e ajuda a manter os fios no lugar. Fragrância da linha Terra."),
  P("Balm de barba Carvão Ativado 80 ml", "Viking", "Barba", 5990, "Hidrata e modela a barba de leve, com carvão ativado."),
  P("Condicionador de barba Mar 120 ml", "Viking", "Barba", 5990, "Desembaraça e amacia a barba no banho. Espalhe, deixe agir e enxágue."),
  P("Kit para barba", "Human", "Barba", 10970, "O básico para cuidar da barba em casa, bom para presente. Veja na barbearia o que vem no kit.", 1),
  P("Fator de crescimento para barba 30 ml", "Viking", "Barba", 14990, "Para a rotina de cuidado da barba. Tire suas dúvidas com quem corta antes de usar."),
  P("Creme de barbear Tradition 90 g", "Viking", "Barbear", 5990, "Faz espuma cremosa e ajuda a lâmina a deslizar. Fica melhor com pincel e água morna."),
  P("Loção pós-barba Tradition 100 ml", "Viking", "Barbear", 4990, "Refresca a pele depois da lâmina."),
  P("Freeze pós-barba 50 ml", "Viking", "Barbear", 7990, "Sensação gelada depois do barbear. Passe na pele limpa e seca."),
  P("Perfume San Bernardino 100 ml", "Viking", "Perfumes", 39800, "O perfume da linha San Bernardino. Sinta na barbearia antes de levar.", 1),
  P("Perfume Uomo D'Onore 100 ml", "Viking", "Perfumes", 48000, "Frasco de 100 ml, bom para presente. Sinta na barbearia antes de levar."),
  P("Deo colônia Öslo 50 ml", "Viking", "Perfumes", 12000, "Colônia para usar todo dia, em um frasco que cabe na mochila."),
  P("Body splash San Bernardino 200 ml", "Viking", "Perfumes", 6990, "Perfume leve para o corpo, depois do banho."),
  P("Esfoliante facial 60 ml", "Viking", "Pele e corpo", 4990, "Massageie com o rosto molhado e enxágue. Bom antes de fazer a barba."),
  P("Hidratante corporal San Bernardino 250 ml", "Viking", "Pele e corpo", 8990, "Hidrata a pele do corpo, com a fragrância da linha San Bernardino."),
].map((p, i) => ({ id: i + 1, ...p }));
insere("produtos", produtos);

const wDia = somaDias(hoje, 33 - diaDaSemana(hoje)); // um sábado, dentro de 4 a 5 semanas
insere("workshops", [
  { id: 1, slug: "inicializacao-na-barbearia", titulo: "Inicialização na Barbearia", resumo: "Um dia de prática para quem quer começar na profissão.", descricao: "Exemplo de programação para a demonstração:\n\nPostura, higiene e preparo da bancada.\nMáquina, tesoura e navalha na prática.\nAtendimento: da conversa inicial ao acabamento.\n\nTraga suas ferramentas, se já tiver.", instrutor: "Guerreiro", local: "Av. Tiradentes, 804", inicio: `${wDia} 09:00`, fim: `${wDia} 17:00`, vagas: 12, preco: 35000 },
  { id: 2, slug: "barba-na-navalha", titulo: "Barba na Navalha", resumo: "Encontro que já aconteceu, com vagas esgotadas.", descricao: "Exemplo de workshop encerrado. As fotos do dia entram aqui.", instrutor: "Denis", local: "Av. Tiradentes, 804", inicio: `${somaDias(wDia, -70)} 14:00`, fim: `${somaDias(wDia, -70)} 18:00`, vagas: 8, preco: 18000 },
]);
insere("inscricoes", [12, 13, 14, 15].map((c, i) => ({ id: `demo-insc-${i}`, workshop_id: 1, cliente_id: c, status: i ? "confirmada" : "pendente", criado_em: `${somaDias(hoje, -2)} 10:0${i}` })));

// ---------- Movimento fictício ----------
const COMENTARIOS = [
  "Pedi para manter o comprimento em cima e só limpar a lateral. Saiu do jeito que expliquei.",
  "Primeira vez na casa. Fui bem recebido e o horário foi respeitado.",
  "Levei meu filho de seis anos e a paciência com ele fez a diferença.",
  "Degradê bem feito, sem marca. Duas semanas depois ainda está bonito.",
  "Barba na navalha com toalha quente. Quase dormi na cadeira.",
  "Marquei pelo celular às onze da noite e no outro dia já estava confirmado.",
  "Perguntou como eu penteio em casa antes de cortar. Ninguém tinha feito isso.",
  "Atendimento tranquilo e conversa boa. Volto mês que vem.",
  "Acertou a barba que eu vinha estragando em casa havia meses.",
  "Cortou sem pressa, mesmo com a casa cheia.",
  "Mostrei uma foto e a pessoa explicou o que dava e o que não dava no meu cabelo.",
  "O acabamento na nuca ficou impecável.",
  "Bom corte e preço justo pelo cuidado.",
  "Cheguei com o cabelo de três meses e saí pronto para o casamento.",
  "Sobrancelha discreta, do jeito que eu queria.",
  "Lugar limpo e ferramenta trocada na minha frente.",
  "Já é o terceiro corte aqui e o resultado é sempre igual ao primeiro.",
  "Indicaram uma pomada que funciona no meu cabelo fino.",
  "Rápido e bem feito. Coube no horário de almoço.",
  "A hidratação de barba tirou a coceira que me incomodava.",
  "Corte clássico, sem inventar moda.",
  "Remarquei em cima da hora e resolveram pelo WhatsApp.",
  "Ambiente bom para esperar, com café passado na hora.",
  "Ficou melhor do que na foto que eu levei.",
];
const avalia = (d) => (d * 7919 + avaliacoes.length * 31 + agendamentos.length) % 9 === 0; // sem gastar `sorte`, para não mudar o resto do movimento
const agendamentos = [], aServicos = [], caixas = [], vendas = [], itens = [], avaliacoes = [], movimentos = [];
const pesos = [1, 1, 1, 1, 2, 2, 2, 3, 3, 4, 6, 9, 11, 13];
const vieram = new Set(); // cada cliente aparece no máximo uma vez por dia
let nVenda = 0;
for (let d = 60; d >= -3; d--) {
  const dia = somaDias(hoje, -d);
  const semana = diaDaSemana(dia);
  if (!semana) continue;
  const caixa = d > 0 ? caixas.length + 1 : 0;
  let dinheiro = 0;
  for (const b of barbeiros) {
    const cheio = (d >= 0 ? [0, 0.5, 0.55, 0.6, 0.7, 0.88, 0.92][semana] : 0.25) * (b.id === 7 ? 0.7 : 1);
    for (let t = 540; t < (semana === 6 ? 1000 : 1080); ) {
      const almoco = b.id % 2 ? 720 : 780;
      const s = servicos[escolhe(pesos) - 1];
      if (t >= almoco && t < almoco + 60) t = almoco + 60;
      if (t < almoco && t + s.duracao > almoco) { t = almoco + 60; continue; }
      if (t + s.duracao > (semana === 6 ? 1020 : 1110)) break;
      if (sorte() < cheio) {
        const id = `demo-${dia}-${b.id}-${t}`;
        const c = Math.floor(sorte() ** 1.25 * pessoas.length); // os primeiros da lista são mais assíduos
        const conta = sorte() < 0.55 && !vieram.has(`${dia} ${c}`) ? c : -1;
        vieram.add(`${dia} ${c}`);
        const passou = d > 0 || (d === 0 && hora(t + s.duracao) < horaAgora);
        const r = sorte();
        const status = !passou ? "confirmado" : d === 0 && r > 0.75 ? "confirmado" : r < 0.05 ? "faltou" : r < 0.11 ? "desistiu" : "concluido";
        const nome = conta >= 0 ? pessoas[conta] : escolhe(["João", "Marcos", "Renato", "Paulo", "Diego", "Leandro", "Samuel"]);
        agendamentos.push({ id, cliente_id: conta >= 0 ? conta + 10 : null, cliente_nome: nome, cliente_telefone: conta >= 0 ? `1990000${1000 + conta}` : "", barbeiro_id: b.id, inicio: `${dia} ${hora(t)}`, fim: `${dia} ${hora(t + s.duracao)}`, status, criado_em: `${somaDias(dia, -2)} 12:00` });
        aServicos.push({ agendamento_id: id, servico_id: s.id, nome: s.nome, preco: s.preco });
        if (status === "concluido" && conta >= 0 && avalia(d)) {
          const [n, s] = pessoas[conta].split(" ");
          avaliacoes.push({ agendamento_id: id, barbeiro_id: b.id, nome: `${n} ${s[0]}.`, nota: escolhe(b.id % 3 ? [5, 5, 5, 5, 4] : [5, 5, 5, 5, 5, 5, 5, 4, 3]), texto: "", ativo: 0, criado_em: `${dia} 20:00` });
        }
        if (status === "concluido" && caixa) {
          const venda = `demo-v${++nVenda}`;
          const linhas = [{ tipo: "servico", nome: s.nome, qtd: 1, valor: s.preco, comissao: comissao(s.preco, b.comissao_servico) }];
          if (sorte() < 0.12) { const p = escolhe(produtos.slice(0, 18)); linhas.push({ tipo: "produto", nome: p.nome, qtd: 1, valor: p.preco, comissao: comissao(p.preco, b.comissao_produto) }); }
          const total = linhas.reduce((x, l) => x + l.valor, 0);
          const forma = escolhe(["pix", "pix", "pix", "pix", "credito", "credito", "credito", "debito", "debito", "dinheiro"]);
          if (forma === "dinheiro") dinheiro += total;
          vendas.push({ id: venda, caixa_id: caixa, agendamento_id: id, cliente_nome: nome, forma, total, criado_em: `${dia} ${hora(t + s.duracao)}`, criado_por: 2 });
          for (const l of linhas) itens.push({ venda_id: venda, ...l, barbeiro_id: b.id, comissao_paga_em: d > 30 ? `${somaDias(hoje, -30)} 18:00` : "" });
        }
      }
      t += Math.ceil(s.duracao / 20) * 20;
    }
  }
  if (caixa) {
    const sangria = dinheiro > 30000 ? 20000 : 0;
    if (sangria) movimentos.push({ caixa_id: caixa, tipo: "sangria", valor: sangria, descricao: "Depósito", criado_em: `${dia} 17:00` });
    const esperado = 10000 + dinheiro - sangria;
    caixas.push({ id: caixa, aberto_em: `${dia} 08:50`, aberto_por: 2, troco: 10000, fechado_em: `${dia} 18:40`, fechado_por: 2, esperado, contado: esperado - (sorte() < 0.12 ? 500 : 0) });
  }
}
// Pedidos aguardando a recepção, em horários livres dos próximos dias.
const ocupa = (b, i, f) => agendamentos.some((a) => a.barbeiro_id === b && !["faltou", "desistiu"].includes(a.status) && a.inicio < f && a.fim > i);
let pedidos = 0;
for (let d = 1; d < 6 && pedidos < 3; d++) for (const [b, h] of [[2, "10:00"], [4, "15:20"], [6, "16:00"]]) {
  const dia = somaDias(hoje, d), i = `${dia} ${h}`, f = `${dia} ${hora(minutos(h) + 40)}`;
  if (pedidos >= 3 || !diaDaSemana(dia) || ocupa(b, i, f)) continue;
  agendamentos.push({ id: `demo-pedido-${++pedidos}`, cliente_id: 11 + pedidos, cliente_nome: pessoas[pedidos + 1], cliente_telefone: `1990000${1001 + pedidos}`, barbeiro_id: b, inicio: i, fim: f, status: "pendente", criado_em: agora() });
  aServicos.push({ agendamento_id: `demo-pedido-${pedidos}`, servico_id: 1, nome: "Corte", preco: 6000 });
}
insere("agendamentos", agendamentos);
insere("agendamento_servicos", aServicos);
// Comentários nas mais recentes: três aguardam a leitura do dono, o resto já está publicado.
avaliacoes.reverse().filter((_, i) => i % 2 === 0).slice(0, COMENTARIOS.length).forEach((a, i) => {
  a.texto = a.nota > 3 ? COMENTARIOS[i] : "O corte ficou bom, mas esperei uns vinte minutos além do horário.";
  a.ativo = i < 3 ? 0 : 1;
});
insere("depoimentos", avaliacoes.reverse());
insere("caixas", caixas);
insere("vendas", vendas);
insere("venda_itens", itens);
if (movimentos.length) insere("movimentos", movimentos);
insere("despesas", [0, 1].flatMap((m) => [["Aluguel", "Aluguel do salão", 450000, 5], ["Energia e água", "Contas do mês", 98000, 10], ["Produtos", "Reposição de estoque", 210000, 12], ["Marketing", "Impulsionamento de posts", 40000, 18]].map(([categoria, descricao, valor, dd]) => ({ data: somaDias(hoje, -(m * 30 + dd)), categoria, descricao, valor }))));

writeFileSync(new URL("./demo.sql", import.meta.url), sql.join("\n"));
console.log(`demo.sql: ${agendamentos.length} atendimentos, ${vendas.length} vendas`);
