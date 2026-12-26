/* Service Worker del panel ARIDO — Web Push para notificaciones de asignación. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: "ARIDO", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "ARIDO";
  const options = {
    body: data.body || "",
    icon: "/icon-panel.png",
    // Android pinta el badge de un solo color: tiene que ser silueta transparente.
    badge: "/badge-panel.png",
    tag: data.tag,
    data: { url: data.url || "/admin/produccion" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

/**
 * Tocar la notificación tiene que llevarte a LO QUE TE AVISÓ.
 *
 * Antes esto hacía `return c.focus()` en cuanto encontraba una ventana abierta
 * y la `url` se tiraba a la basura: como el panel casi siempre está abierto,
 * tocar cualquier notificación solo traía al frente lo que ya tenías en
 * pantalla. Parecía que el enlace no servía; en realidad nunca se navegaba.
 *
 * Ahora: enfocar la ventana del panel y pedirle a la APP que lleve ahí sin
 * recargar (NotificacionRouter). Sólo si no contesta se recarga la pestaña con
 * `navigate()`. Antes se recargaba siempre: pantalla en blanco, esqueleto y
 * brinco al elemento — eso era lo que se sentía raro.
 */

/** Cuánto se espera a que la app conteste "hecho" antes de recargar. */
const ESPERA_APP_MS = 1500;

/** Le pide a la página que navegue ella; true si contestó que lo hizo. */
function pedirALaApp(cliente, url) {
  return new Promise((resolve) => {
    try {
      const canal = new MessageChannel();
      const tiempo = setTimeout(() => resolve(false), ESPERA_APP_MS);
      canal.port1.onmessage = (e) => {
        clearTimeout(tiempo);
        resolve(!!(e.data && e.data.type === "arido-navegar-ok"));
      };
      cliente.postMessage({ type: "arido-navegar", url: url }, [canal.port2]);
    } catch (e) {
      resolve(false);
    }
  });
}
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/admin/produccion";

  event.waitUntil(
    (async () => {
      const destino = new URL(url, self.location.origin);
      const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Una ventana del PANEL de este mismo sitio; la que estás viendo primero.
      const delPanel = list.filter((c) => {
        try { return new URL(c.url).origin === destino.origin; } catch (e) { return false; }
      });
      const c =
        delPanel.find((x) => x.focused) ||
        delPanel.find((x) => x.visibilityState === "visible") ||
        delPanel[0];

      if (!c) {
        if (self.clients.openWindow) await self.clients.openWindow(destino.href);
        return;
      }

      try { if ("focus" in c) await c.focus(); } catch (e) { /* la ventana pudo cerrarse */ }

      // 1º: que la app navegue sola, sin recargar (NotificacionRouter).
      if (await pedirALaApp(c, destino.href)) return;

      // 2º, sólo si la app no contestó: recargar la pestaña en el destino.
      if ("navigate" in c) {
        try { await c.navigate(destino.href); return; } catch (e) { /* bloqueado */ }
      }
      if (self.clients.openWindow) await self.clients.openWindow(destino.href);
    })()
  );
});
