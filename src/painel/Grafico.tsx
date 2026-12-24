import { BarChart, HeatmapChart } from "echarts/charts";
import { AriaComponent, GridComponent, LegendComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { type Tema, useTema } from "../comum/tema.ts";
import { Icone, Vazio } from "../comum/ui.tsx";

echarts.use([BarChart, HeatmapChart, GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, AriaComponent, SVGRenderer]);

// Cada tema tem os próprios tons, conferidos para daltonismo e contraste sobre a cor do cartão (`chapa`).
const CORES = {
  dark: { fundo: "#191a1d", eixo: "#9c9c9c", forte: "#efefef", grade: "#303030", base: "#474747", dica: "#242424", sombra: "rgb(255 255 255 / 0.06)", series: ["#338ced", "#e76624", "#00a888"], calor: ["#1b2430", "#0f4a96", "#338ced", "#9dc8f7"] },
  light: { fundo: "#ffffff", eixo: "#666666", forte: "#191919", grade: "#e4e5e8", base: "#b9bbc0", dica: "#ffffff", sombra: "rgb(0 0 0 / 0.05)", series: ["#257de0", "#f47230", "#00b894"], calor: ["#eef3fa", "#9dc8f7", "#257de0", "#0c3d7e"] },
};
type Cores = (typeof CORES)[Tema];
type Formato = (n: number) => string;
type Opcao = (c: Cores) => echarts.EChartsCoreOption;

const dica = (c: Cores) => ({ confine: true, backgroundColor: c.dica, borderColor: c.grade, textStyle: { color: c.forte } });
const sombra = (c: Cores) => ({ axisPointer: { type: "shadow", shadowStyle: { color: c.sombra } } });
const categorias = (c: Cores) => ({ type: "category", z: 3, axisTick: { show: false }, axisLine: { lineStyle: { color: c.base } } }); // z: a linha de base fica por cima das barras

/** Colunas empilhadas. `curtos` vai no eixo e `nomes` na dica. */
export const colunas = (nomes: string[], curtos: string[], series: { nome: string; valores: number[] }[], formato: Formato, eixo: Formato): Opcao => (c) => ({
  grid: { left: 0, right: 4, top: series.length > 1 ? 36 : 8, bottom: 4, outerBoundsMode: "same" },
  legend: { show: series.length > 1, left: 0, top: 0, icon: "roundRect", itemWidth: 10, itemHeight: 10, itemGap: 16, selectedMode: false, textStyle: { color: c.eixo } },
  tooltip: { ...dica(c), ...sombra(c), trigger: "axis", valueFormatter: formato },
  xAxis: { ...categorias(c), data: nomes, axisLabel: { color: c.eixo, hideOverlap: true, formatter: (_: string, i: number) => curtos[i] } },
  yAxis: { type: "value", minInterval: 1, splitNumber: 4, axisLabel: { color: c.eixo, formatter: eixo }, splitLine: { lineStyle: { color: c.grade, width: 1 } } },
  series: series.map((s, n) => ({
    type: "bar", stack: "total", name: s.nome, color: c.series[n], barMaxWidth: 24,
    itemStyle: n ? { shadowColor: c.fundo, shadowOffsetY: 2 } : undefined, // vão de 2px entre segmentos; uma borda apagaria as colunas finas de 90 dias no celular
    data: s.valores.map((value, i) => ({ value, itemStyle: { borderRadius: series.slice(n + 1).some((acima) => acima.valores[i]) ? 0 : [4, 4, 0, 0] } })),
  })),
});

/** Barras horizontais de uma série, com o valor na ponta. */
export const barras = (serie: string, itens: { nome: string; valor: number }[], formato: Formato): Opcao => (c) => ({
  grid: { left: 0, right: 92, top: 0, bottom: 0, outerBoundsMode: "same" },
  tooltip: { ...dica(c), ...sombra(c), trigger: "axis", valueFormatter: formato },
  xAxis: { type: "value", show: false },
  yAxis: { ...categorias(c), inverse: true, data: itens.map((i) => i.nome), axisLabel: { color: c.eixo, width: 110, overflow: "break", lineHeight: 14 } },
  series: [{
    type: "bar", name: serie, color: c.series[0], barMaxWidth: 24, itemStyle: { borderRadius: [0, 4, 4, 0] },
    label: { show: true, position: "right", color: c.forte, formatter: (p: { value: number }) => formato(p.value) },
    data: itens.map((i) => i.valor),
  }],
});

/** Mapa de calor. `valores[linha][coluna]`. */
export const calor = (linhas: string[], cols: string[], valores: number[][], unidade: string): Opcao => (c) => ({
  grid: { left: 0, right: 0, top: 0, bottom: 40, outerBoundsMode: "same" },
  tooltip: { ...dica(c), formatter: ({ value: [x, y, n] }: { value: number[] }) => `${linhas[y]}, ${cols[x]}: ${n} ${unidade}` },
  visualMap: {
    min: 0, max: Math.max(1, ...valores.flat()), left: "center", bottom: 0, orient: "horizontal", itemWidth: 10, itemHeight: 120,
    text: ["Mais cheio", "Vazio"], textStyle: { color: c.eixo }, inRange: { color: c.calor },
  },
  xAxis: { ...categorias(c), data: cols, axisLabel: { color: c.eixo, hideOverlap: true } },
  yAxis: { ...categorias(c), inverse: true, data: linhas, axisLabel: { color: c.eixo } },
  series: [{ type: "heatmap", itemStyle: { borderColor: c.fundo, borderWidth: 2, borderRadius: 3 }, data: valores.flatMap((l, y) => l.map((n, x) => [x, y, n])) }],
});

type Props = { titulo: string; resumo: string; opcao: Opcao; altura?: number; cabecalho: string[]; linhas: string[][] };

function Desenho({ titulo, resumo, opcao, altura = 280 }: Pick<Props, "titulo" | "resumo" | "opcao" | "altura">) {
  const caixa = useRef<HTMLDivElement>(null);
  const grafico = useRef<echarts.ECharts>(null);
  const tema = useTema();
  useEffect(() => {
    const g = echarts.init(caixa.current, null, { renderer: "svg" });
    grafico.current = g;
    const tamanho = new ResizeObserver(() => g.resize());
    tamanho.observe(caixa.current!);
    return () => {
      tamanho.disconnect();
      g.dispose();
    };
  }, []);
  useEffect(() => {
    grafico.current!.setOption({
      animation: !matchMedia("(prefers-reduced-motion: reduce)").matches,
      textStyle: { fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
      aria: { enabled: true, label: { description: `${titulo}. ${resumo}` } },
      ...opcao(CORES[tema]),
    });
  }, [titulo, resumo, opcao, tema]);
  return <div ref={caixa} style={{ height: altura }} />;
}

export function Grafico({ cabecalho, linhas, ...desenho }: Props) {
  return (
    <section className="cartao min-w-0 lg:last:odd:col-span-2">
      <h3 className="mb-4 font-sans text-base font-semibold tracking-normal">{desenho.titulo}</h3>
      {linhas.length ? (
        <>
          <Desenho {...desenho} />
          <details className="group mt-3 text-sm">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 py-2 text-cinza hover:text-tinta [&::-webkit-details-marker]:hidden">Ver em tabela <Icone nome="depois" className="size-4 rotate-90 transition-transform group-open:-rotate-90" /></summary>
            <div className="max-h-80 overflow-auto">
              <table className="tabela">
                <thead><tr>{cabecalho.map((c, n) => <th key={c} scope="col" className={n ? "num" : undefined}>{c}</th>)}</tr></thead>
                <tbody>
                  {linhas.map(([nome, ...valores], n) => (
                    <tr key={n}><th scope="row" className="border-linha/60 font-normal">{nome}</th>{valores.map((v, k) => <td key={k} className="num">{v}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : <Vazio>Nada registrado neste período.</Vazio>}
    </section>
  );
}
