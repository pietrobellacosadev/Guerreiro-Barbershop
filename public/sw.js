// Só o lembrete. Nada do site fica guardado aqui: a página aberta é sempre a publicada.
// O aviso chega vazio, e o texto vem da barbearia: Google e Apple não veem o horário de ninguém.
self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    const inscricao = await self.registration.pushManager.getSubscription();
    const aviso = await fetch("/api/avisos/texto", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endereco: inscricao?.endpoint }),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    // Sem texto (sem internet, desmarcado ou já passou), avisa assim mesmo: o navegador cancela a inscrição de quem recebe e não mostra nada.
    await self.registration.showNotification(aviso?.titulo ?? "Confira seus horários", {
      body: aviso?.texto ?? "Toque para ver em Minha conta.", icon: "/icones/icone-192.png", badge: "/icones/aviso.png", tag: "lembrete", renotify: true, lang: "pt-BR",
    });
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [aberta] = await self.clients.matchAll({ type: "window" });
    if (!aberta) return self.clients.openWindow("/conta");
    await aberta.focus();
    await aberta.navigate("/conta").catch(() => {});
  })());
});
