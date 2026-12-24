// Desenhos genéricos dos produtos, usados até a loja enviar as fotos reais.
// Nada aqui copia embalagem, logo ou nome de marca, e não há texto: o SVG entra por <img>, sem fontes.

const PRETO = "#16171a", CREME = "#f3f1ec", AZUL = "#2f55a0", VERMELHO = "#e3262d", AMBAR = "#f0a92b";
const CINZA = "#3a3d45", CEU = "#9dbbea", GELO = "#d6e5f8", MARROM = "#7b4420", VERDE = "#40624a", METAL = "#c3c8d0", OURO = "#d9952a";
const CHAO = 500;

const FUNDOS = { cabelo: AZUL, barba: "#ecc071", barbear: "#c4312f", perfume: "#33373f", pele: "#d9d0be" };

// --- formas básicas ---

const forma = (d, cor, resto = "") => `<path d="${d}" fill="${cor}"${resto}/>`;
const traco = (d, cor, larg, resto = "") => `<path d="${d}" fill="none" stroke="${cor}" stroke-width="${larg}" stroke-linecap="round" stroke-linejoin="round"${resto}/>`;
const bola = (x, y, r, cor, resto = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${cor}"${resto}/>`;
const ret = (x, y, l, a, cor, resto = "") => `<rect x="${x}" y="${y}" width="${l}" height="${a}" fill="${cor}"${resto}/>`;
const grupo = (transform, dentro) => `<g transform="${transform}">${dentro}</g>`;
const caixa = (x, y, l, a, topo = 10, base = topo) =>
  `M${x} ${y + topo}a${topo} ${topo} 0 0 1 ${topo}-${topo}h${l - 2 * topo}a${topo} ${topo} 0 0 1 ${topo} ${topo}v${a - topo - base}a${base} ${base} 0 0 1-${base} ${base}h-${l - 2 * base}a${base} ${base} 0 0 1-${base}-${base}z`;

let recortes = 0;
const recorta = (d, dentro) => `<clipPath id="r${++recortes}"><path d="${d}"/></clipPath><g clip-path="url(#r${recortes})">${dentro}</g>`;

// Lado aceso, corpo e lado na sombra. Rótulo e emblema vão em "dentro" para receber a mesma luz do volume.
const volume = (d, cor, x, l, dentro = "") =>
  recorta(d, ret(x, 0, l, 600, cor) + dentro + ret(x, 0, Math.round(l * 0.26), 600, "#fff", ' opacity=".2"') + ret(Math.round(x + l * 0.76), 0, l, 600, "#000", ' opacity=".2"'));
const peca = (x, y, l, a, cor, topo, base, dentro) => volume(caixa(x, y, l, a, topo, base), cor, x, l, dentro);
const brilho = (x, y, a) => traco(`M${x} ${y}v${a}`, "#fff", 9, ' opacity=".6"');
const sombra = (x, meia) => `<ellipse cx="${x}" cy="${CHAO}" rx="${meia}" ry="15" opacity=".26"/>`;

const estrias = (x, y, l, a, passo = 16) => traco(`M${x + passo / 2} ${y + a / 2}h${l}`, "#000", a, ` stroke-dasharray="4 ${passo - 4}" opacity=".22"`).replaceAll("round", "butt");
const tampa = (x, y, l, a, cor, raio = 10) => peca(x, y, l, a, cor, raio, 4, estrias(x, y + 16, l, a - 26));
const tricolor = (x, y, larg = 16) => [AZUL, CREME, VERMELHO].map((c, i) => forma(`M${x + i * larg} ${y}l-600 600h${larg}l600-600z`, c)).join("");

// --- emblemas, centrados em 0,0 e com cerca de 100 de largura ---

const emblemas = {
  gota: (c) => forma("M0-50C20-22 34-4 34 16a34 34 0 0 1-68 0C-34-4-20-22 0-50z", c),
  gotas: (c) => emblemas.gota(c) + grupo("translate(-46 34)scale(.42)", emblemas.gota(c)) + grupo("translate(48-22)scale(.42)", emblemas.gota(c)),
  onda: (c) => [-24, 0, 24].map((y) => traco(`M-48 ${y}q12-18 24 0t24 0 24 0 24 0`, c, 10)).join(""),
  folha: (c, f) => forma("M0-52C40-28 40 14 0 40C-40 14-40-28 0-52z", c) + traco("M0-26V54M0-2l16-14M0 18l18-16M0-2l-16-14M0 18l-18-16", f, 5) + traco("M0 40v14", c, 6),
  montanha: (c, f) => forma("M-60 36L-16-38 8 2 22-16 60 36z", c) + forma("M-16-38l14 23-9-3-6 9-7-8-7 4z", f),
  navalha: (c, f) => traco("M-36 14Q10 0 46-34", c, 15) + forma("M-28 12h82v22h-70z", c) + bola(-36, 14, 4, f) + bola(46, -34, 4, f),
  pente: (c) => grupo("rotate(-16)", forma(caixa(-60, -26, 124, 18, 9), c) + forma("M-60-18h10v46q-10-2-10-12z", c) + `<path d="M-45 8h62" stroke="${c}" stroke-width="40" stroke-dasharray="6 5.2"/>`),
  topete: (c, f) => forma("M-35 20C-44 4-56-18-36-38C-16-60 30-60 48-40C58-28 48-14 42-8C42 4 40 12 35 20L29 8C28 0 24-6 14-6C-6-4-18-8-24-14C-28-6-29 0-29 8z", c) + traco("M-30-24C-14-44 14-46 34-34", f, 4) +
    forma("M0 28C-6 20-18 20-24 28-27 32-32 33-36 30-34 44-14 46 0 37 14 46 34 44 36 30 32 33 27 32 24 28 18 20 6 20 0 28z", c),
  estrada: (c, f) => bola(0, -14, 26, AMBAR) + forma("M-54 40L-9-14H9L54 40z", c) + traco("M0-4v6M0 12v8M0 32v10", f, 5),
  sol: (c) => bola(0, 0, 22, c) + [0, 45, 90, 135].map((g) => traco("M0-48v12M0 36v12", c, 9, ` transform="rotate(${g})"`)).join(""),
  pedra: (c, f) => forma("M-30-42L16-48 48-18 42 28-2 46-46 24-52-14z", c) + traco("M-18-14L20-20 12 18zM-30-42l12 28M16-48l4 28M48-18l-28-2M42 28L12 18M-2 46l14-28M-46 24l28-38M-52-14h34", f, 4),
  barba: (c, f) => forma("M-46-46C-44-20-38-14-26-16C-14-18-10-28 0-22C10-28 14-18 26-16C38-14 44-20 46-46C56 0 42 46 0 54C-42 46-56 0-46-46z", c) + forma("M-18 0Q0-7 18 0 0 9-18 0z", f),
  broto: (c) => traco("M0 48V-6", c, 9) + forma("M0 0C-6-30-30-38-50-36C-48-10-28 4 0 0zM0-14C4-42 26-54 48-52C48-26 28-10 0-14z", c),
  floco: (c) => [0, 60, 120].map((g) => traco("M0-48V48M-13-40L0-27 13-40M-13 40L0 27 13 40", c, 8, ` transform="rotate(${g})"`)).join(""),
  gravata: (c, f) => forma("M0-8L-52-30Q-60 0-52 30L0 8 52 30Q60 0 52-30z", c) + forma(caixa(-13, -15, 26, 30, 7), c, ` stroke="${f}" stroke-width="5"`),
  pinheiro: (c) => forma("M0-54L24-20H12L34 10H18L44 40H7V54H-7V40H-44L-18 10H-34L-12-20H-24z", c),
};
const emblema = (nome, x, y, escala, tinta, fundo) => grupo(`translate(${x} ${y})scale(${escala})`, emblemas[nome](tinta, fundo));

// --- recipientes que se repetem ---

const contaGotas = (vidro, rotulo, borracha, ombro, selo) =>
  peca(272, 94, 56, 110, borracha, 27, 6) + tampa(250, 186, 100, 56, PRETO, 6) +
  ret(268, 242, 64, 30, vidro) + peca(200, 262, 200, CHAO - 262, vidro, ombro, 18, ret(200, 330, 200, 130, rotulo) + selo) + brilho(218, 300 + ombro / 4, 16);

// Lata aberta na frente e a tampa em pé atrás, que é onde o emblema aparece grande.
const lata = (cor, face, creme, selo) =>
  sombra(310, 205) + bola(336, 308, 188, cor) + recorta("M336 136a172 172 0 1 0 1 0z", ret(150, 120, 380, 380, face) + forma("M530 78V500H108z", "#000", ' opacity=".12"') + selo) +
  traco("M192 254a154 154 0 0 1 90-90", "#fff", 8, ' opacity=".55"') +
  forma("M116 414q20-34 70-26 40-22 90-4 60-10 74 30z", creme) + peca(96, 408, 280, CHAO - 408, cor, 8, 16, ret(96, 424, 280, 5, "#000", ' opacity=".25"'));

const bisnaga = (x, l, cor, corTampa, dentro) =>
  tampa(x + 22, 436, l - 44, CHAO - 436, corTampa, 4) +
  volume(`M${x - 6} 124h${l + 12}L${x + l - 10} 424q-2 18-20 18H${x + 30}q-18 0-20-18z`, cor, x - 6, l + 12, dentro) +
  peca(x - 10, 100, l + 20, 30, cor, 5, 5, estrias(x - 10, 100, l + 20, 30, 12));

const pote = (y, cor, dentro) => peca(152, y, 296, CHAO - y, cor, 14, 34, dentro);

// --- um desenho por produto ---

// A primeira linha que casar com o nome vale: das mais específicas para as mais gerais.
const regras = [
  [/\bkit\b/, "barba", () => sombra(306, 222) +
    peca(182, 110, 280, CHAO - 110, AZUL, 6, 6, tricolor(420, 110, 22) + ret(182, 110, 280, 26, PRETO) + bola(322, 288, 92, CREME) + emblema("barba", 322, 290, 1.15, PRETO, CREME)) +
    grupo("translate(-28 175)scale(.65)", contaGotas(MARROM, CREME, PRETO, 40, emblema("gota", 300, 396, 0.8, VERMELHO))) +
    peca(372, 408, 150, 30, METAL, 6, 4) + peca(378, 438, 138, CHAO - 438, VERMELHO, 3, 12)],

  [/pomada em pó/, "cabelo", () => sombra(306, 140) +
    [[166, 150, 9], [140, 196, 6], [190, 118, 6], [436, 150, 9], [462, 198, 6], [412, 116, 6]].map(([x, y, r]) => bola(x, y, r, CREME, ' opacity=".8"')).join("") +
    peca(212, 112, 176, 112, PRETO, 60, 6, [[270, 150], [300, 140], [330, 150], [285, 170], [315, 170]].map(([x, y]) => bola(x, y, 6, CREME)).join("")) +
    peca(196, 216, 208, CHAO - 216, CREME, 14, 26, ret(196, 250, 208, 200, VERMELHO) + emblema("estrada", 300, 356, 1.5, PRETO, CREME))],
  [/cera.*san bernardino/, "cabelo", () => lata(METAL, CREME, "#e9d9b4", emblema("montanha", 338, 268, 2, AZUL, CEU))],
  [/cera/, "cabelo", () => sombra(306, 190) +
    [[150, 160], [130, 334]].map(([x, y], i) => peca(x, y + 56, 320, 110, PRETO, 4, 18, ret(x, y + 78, 320, 62, i ? VERMELHO : CREME) + emblema("pente", x + 160, y + 109, 0.62, i ? CREME : PRETO)) + peca(x - 8, y, 336, 60, CINZA, 14, 4, ret(x - 8, y + 44, 336, 5, "#000", ' opacity=".3"'))).join("")],
  [/pomada.*seco/, "cabelo", () => sombra(306, 175) +
    grupo("rotate(24 380 210)", peca(364, 96, 32, 180, "#d9a868", 16, 0)) +
    volume("M172 292C164 252 196 236 226 238C232 204 274 184 312 190C296 206 306 220 330 224C346 228 352 236 354 244C396 238 434 254 428 292z", CREME, 170, 260, traco("M202 268q90 26 190-6M238 238q44 16 88-4", "#000", 7, ' opacity=".14"')) +
    pote(284, VERMELHO, ret(152, 284, 296, 26, PRETO) + bola(300, 404, 74, CREME) + emblema("sol", 300, 404, 1.05, AMBAR))],
  [/pomada.*molhado/, "cabelo", () => sombra(306, 175) +
    pote(236, GELO, forma(caixa(176, 262, 248, 212, 10, 22), CEU) + forma("M176 300q31-26 62 0t62 0 62 0 62 0v200H176z", "#4f80d4") + emblema("gota", 300, 388, 1.35, CREME)) + brilho(192, 290, 120) + tampa(140, 130, 320, 112, AMBAR, 16)],
  [/pomada/, "cabelo", () => sombra(306, 180) +
    pote(246, AMBAR, ret(152, 292, 296, 156, CREME) + ret(152, 292, 296, 8, PRETO) + ret(152, 440, 296, 8, PRETO) + emblema("topete", 300, 372, 1.2, PRETO, CREME)) + tampa(136, 124, 328, 128, PRETO, 18)],
  [/grooming/, "cabelo", () => sombra(306, 140) + tampa(254, 96, 92, 92, PRETO, 10) + ret(268, 188, 64, 30, GELO) +
    peca(194, 208, 212, CHAO - 208, GELO, 64, 24, forma(caixa(212, 268, 176, 216, 8, 14), AMBAR) + ret(194, 316, 212, 122, PRETO) + emblema("pente", 300, 378, 1, CREME)) + brilho(212, 256, 36)],
  [/leave-in/, "cabelo", () => sombra(306, 120) +
    [[142, 118, 7], [112, 98, 5], [112, 138, 5], [84, 118, 6]].map(([x, y, r]) => bola(x, y, r, CREME)).join("") +
    forma("M222 146q-6 40-34 62l16 8q34-24 40-70z", PRETO) + forma("M164 104h22v30h-22z", CREME) + peca(182, 94, 176, 56, VERMELHO, 18, 6) + peca(262, 146, 76, 40, VERMELHO, 4) +
    peca(210, 180, 180, CHAO - 180, CREME, 54, 20, tricolor(530, 180, 26) + ret(210, 262, 180, 150, CREME) + emblema("montanha", 300, 340, 1.15, AZUL, CEU))],

  [/óleo.*\bmar\b/, "barba", () => sombra(306, 128) + contaGotas(AZUL, CREME, VERMELHO, 70, emblema("onda", 300, 395, 1.1, AZUL))],
  [/óleo/, "barba", () => sombra(306, 128) + contaGotas(MARROM, VERDE, PRETO, 16, emblema("folha", 300, 394, 0.95, CREME, VERDE))],
  [/balm.*carvão/, "barba", () => lata(PRETO, CINZA, METAL, emblema("pedra", 338, 272, 1.7, CREME, CINZA))],
  [/balm/, "barba", () => sombra(306, 130) + bisnaga(200, 200, VERDE, MARROM, ret(190, 210, 220, 158, CREME) + emblema("folha", 300, 288, 1.15, VERDE, CREME))],
  [/condicionador/, "barba", () => sombra(306, 120) + tampa(214, 430, 172, CHAO - 430, AZUL, 4) +
    peca(192, 98, 216, 340, CREME, 40, 30, forma("M192 250q27-34 54 0t54 0 54 0 54 0v200H192z", CEU) + forma("M192 300q27-34 54 0t54 0 54 0 54 0v200H192z", "#5e8bd8") + forma("M192 350q27-34 54 0t54 0 54 0 54 0v200H192z", AZUL) + emblema("gota", 300, 176, 0.8, AZUL))],
  [/fator|crescimento/, "barba", () => sombra(300, 180) +
    peca(200, 180, 84, 44, METAL, 6) + peca(138, 216, 208, CHAO - 216, "#e4eaf2", 44, 20, ret(138, 300, 208, 140, VERMELHO) + emblema("broto", 242, 372, 1, CREME)) +
    grupo("rotate(14 430 300)", peca(406, 96, 52, 104, VERMELHO, 25, 6) + tampa(392, 188, 80, 46, PRETO, 6) + forma("M418 234h28v210l-9 40h-10l-9-40z", GELO) + forma("M422 330h20v112l-8 36h-4l-8-36z", AMBAR))],

  [/creme de barbear/, "barbear", () => sombra(300, 205) +
    bisnaga(130, 180, CREME, AZUL, tricolor(420, 124, 30) + ret(110, 226, 220, 120, CREME) + emblema("navalha", 220, 288, 1.1, PRETO, CREME)) +
    volume("M372 262C330 190 356 112 424 104C492 112 518 190 476 262z", CREME, 344, 160, forma("M330 186q94 34 190 0v44q-96 30-190 0z", PRETO)) +
    peca(370, 258, 108, 34, OURO, 6) + volume("M378 292h92c4 30-22 34-22 62 0 40 46 50 46 104 0 30-14 42-34 42H388c-20 0-34-12-34-42 0-54 46-64 46-104 0-28-26-32-22-62z", PRETO, 352, 144)],
  [/freeze/, "barbear", () => sombra(300, 212) + peca(246, 104, 108, 92, AZUL, 8, 4) + peca(262, 190, 76, 40, METAL, 4) +
    volume("M176 276L222 224H378L424 276V456L388 500H212L176 456z", GELO, 176, 248, forma("M222 224L238 290H362L378 224zM238 290L176 276V456L238 440zM238 440H362L388 500H212z", CEU, ' opacity=".7"') + emblema("floco", 300, 365, 1.15, AZUL)) +
    grupo("translate(130 472)rotate(-12)", forma(caixa(-28, -28, 56, 56, 10), GELO) + forma("M-16-16h20l-20 20z", "#fff")) + grupo("translate(466 480)rotate(18)", forma(caixa(-20, -20, 40, 40, 8), CEU) + forma("M-11-11h14l-14 14z", "#fff"))],
  [/loção|pós-barba/, "barbear", () => sombra(306, 140) + peca(240, 94, 120, 124, CREME, 12, 4, [252, 352, 452].map((x) => tricolor(x, 94, 22)).join("")) + ret(262, 218, 76, 26, METAL) +
    peca(186, 236, 228, CHAO - 236, GELO, 28, 22, forma(caixa(204, 276, 192, 206, 8, 12), AZUL) + ret(186, 308, 228, 128, CREME) + emblema("navalha", 300, 374, 1.2, PRETO, CREME)) + brilho(204, 268, 20)],

  [/colônia/, "perfume", () => sombra(306, 100) + peca(222, 98, 156, 116, "#c98a4b", 12, 2, traco("M250 98q14 60 0 120M300 98q-12 50 4 120M346 98q10 60-4 120", MARROM, 5, ' opacity=".5"')) +
    peca(222, 212, 156, CHAO - 212, CREME, 2, 16, ret(222, 212, 156, 10, METAL) + ret(222, 430, 156, 70, CEU) + emblema("pinheiro", 300, 336, 1.15, AZUL))],
  [/splash/, "perfume", () => sombra(306, 120) + peca(250, 96, 100, 100, GELO, 14, 4, forma("M276 120h48v80h-48z", AZUL)) + peca(240, 190, 120, 26, AZUL, 4) +
    volume("M250 214H350C404 226 410 272 392 318C376 356 380 380 398 420C416 466 400 500 366 500H234C200 500 184 466 202 420C220 380 224 356 208 318C190 272 196 226 250 214z", GELO, 190, 220, forma("M180 276q30-26 60 0t60 0 60 0 60 0V520H180z", "#5e9be0") + emblema("gotas", 298, 372, 1.05, CREME)) + brilho(222, 246, 20)],
  [/uomo/, "perfume", () => sombra(306, 130) + bola(300, 134, 40, OURO) + traco("M276 128a26 26 0 0 1 20-20", "#fff", 7, ' opacity=".6"') + peca(254, 168, 92, 46, OURO, 6) +
    peca(222, 470, 156, CHAO - 470, "#7d1218", 4, 8) + volume("M300 204a144 144 0 1 0 1 0z", "#d8646a", 156, 288, bola(300, 348, 122, "#9c161d") + emblema("gravata", 300, 348, 1.15, CREME, "#9c161d")) + traco("M196 300a114 114 0 0 1 40-48", "#fff", 9, ' opacity=".55"')],
  [/perfume/, "perfume", () => sombra(306, 155) + peca(238, 100, 124, 96, CREME, 6, 4) + peca(262, 192, 76, 32, OURO, 4) +
    peca(166, 218, 268, CHAO - 218, "#fbe6bd", 18, 18, ret(190, 242, 220, 222, AMBAR) + forma("M190 464V392L252 306 300 372 326 340 410 440V464z", "#a85c14") + forma("M252 306l34 47-18-6-14 16-16-14-16 0z", CREME) + bola(356, 292, 20, CREME)) + brilho(180, 250, 90)],

  [/esfoliante/, "pele", () => sombra(334, 182) + bisnaga(200, 200, AMBAR, PRETO,
    [0, 1, 2, 3, 4, 5].map((i) => traco(`M${196 + (i % 2) * 17} ${398 - i * 24}h230`, i % 3 ? CREME : VERMELHO, 15 - i * 2, ` stroke-dasharray="0 34"`)).join("") + emblema("gota", 300, 200, 0.95, CREME)) +
    forma("M392 500q-4-26 30-24 14-22 42-6 36 0 30 30z", CREME) + [[418, 490], [440, 482], [462, 490], [478, 484]].map(([x, y]) => bola(x, y, 4, VERMELHO)).join("")],
  [/hidratante/, "pele", () => sombra(306, 150) +
    forma("M204 104q0-10 12-10H330q16 0 16 16v14H232q-10 0-12 14h-16z", PRETO) + ret(288, 124, 24, 50, METAL) + tampa(256, 166, 88, 42, PRETO, 6) +
    peca(178, 204, 244, CHAO - 204, AZUL, 56, 28, ret(178, 290, 244, 150, CREME) + emblema("montanha", 300, 368, 1.35, VERMELHO, "#f4a3a5")) + brilho(200, 252, 18)],

  [/./, "cabelo", () => sombra(306, 140) + tampa(250, 100, 100, 100, PRETO) + peca(194, 196, 212, CHAO - 196, CREME, 40, 24, emblema("navalha", 300, 360, 1.3, PRETO, CREME))],
];

export function desenhoDoProduto(nome) {
  recortes = 0;
  const [, familia, desenha] = regras.find(([palavras]) => palavras.test(nome.toLowerCase()));
  const listras = [[-110, 74], [0, 74], [110, 74], [250, 14], [280, 14], [-250, 14], [-280, 14]].map(([y, a]) => ret(-500, y - a / 2, 1000, a, "#fff")).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">${ret(0, 0, 600, 600, FUNDOS[familia])}<g transform="translate(300 300)rotate(-45)" opacity=".09">${listras}</g>${desenha()}</svg>`;
}
