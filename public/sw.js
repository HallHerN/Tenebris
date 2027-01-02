// Só cuida das notificações; não guarda o site no aparelho.
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(data.title || "Tenebris", {
    body: data.body || "Olhe sua tela",
    icon: "/icons/icon-192.png",
    tag: "tenebris",
    renotify: true,
    vibrate: [600, 150, 600, 150, 900],
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window" }).then((windows) => windows[0] ? windows[0].focus() : self.clients.openWindow("/")));
});
