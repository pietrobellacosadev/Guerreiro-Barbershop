// Deixa a cópia do banco pronta para restaurar: node ferramentas/prepara-copia.mjs copia.sql cria copia-pronta.sql.
// O D1 recusa comando com mais de 100 mil bytes, e uma foto passa disso: ela entra vazia e é completada em pedaços.
import { readFileSync, writeFileSync } from "node:fs";

const [arquivo] = process.argv.slice(2);
if (!arquivo) throw new Error("Diga qual é a cópia: node ferramentas/prepara-copia.mjs copia.sql");
const PEDACO = 90_000;
let fotos = 0;
const linhas = readFileSync(arquivo, "utf8").split("\n").flatMap((linha) => {
  if (Buffer.byteLength(linha) <= PEDACO) return linha;
  // Os dados da foto são o único texto comprido só com letras, números, + / e =.
  const dados = linha.match(/'([A-Za-z0-9+/=]{1000,})'/)?.[1];
  const id = linha.match(/^INSERT INTO "?fotos"? .*?VALUES\s?\('([\w-]+)'/)?.[1];
  if (!dados || !id) throw new Error(`Comando grande que não é foto: ${linha.slice(0, 120)}`);
  fotos++;
  return [linha.replace(dados, ""), ...dados.match(new RegExp(`.{1,${PEDACO}}`, "g")).map((p) => `UPDATE fotos SET dados = dados || '${p}' WHERE id = '${id}';`)];
});
const pronta = arquivo.replace(/(\.sql)?$/, "-pronta.sql");
writeFileSync(pronta, linhas.join("\n"));
console.log(`${pronta}: ${fotos} fotos divididas. Restaure em um banco novo e vazio.`);
