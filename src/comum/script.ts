const cargas = new Map<string, Promise<unknown>>();

/** Um serviço de fora só é baixado quando a tela precisa, e uma vez só. Se falhar, a próxima chamada tenta de novo. */
export function carregaScript(src: string, aviso: string) {
  const carga = cargas.get(src) ?? new Promise((pronto, falhou) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = pronto;
    s.onerror = () => (cargas.delete(src), s.remove(), falhou(new Error(aviso)));
    document.head.append(s);
  });
  cargas.set(src, carga);
  return carga;
}
