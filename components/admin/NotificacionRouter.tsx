"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { irADestino } from "@/lib/ir-a-destino";

/**
 * Recibe del service worker la notificación que tocaste y lleva ahí DENTRO de
 * la app, sin recargar.
 *
 * El service worker primero pregunta aquí (mensaje "arido-navegar" con un
 * puerto para responder). Si la página contesta "hecho", no hace nada más. Si
 * no contesta —pestaña vieja, de otro sitio, o colgada—, recarga la pestaña en
 * esa dirección como último recurso.
 *
 * Antes el orden era al revés: el SW recargaba la página completa y esto era
 * sólo el respaldo. Recargar es lo que se sentía "raro": pantalla en blanco,
 * esqueleto, y el brinco al elemento.
 */
export function NotificacionRouter() {
  const router = useRouter();

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker) return;

    const alMensaje = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null;
      if (!d || d.type !== "arido-navegar" || !d.url) return;
      // Sólo se navega dentro del propio panel: irADestino rechaza otro origen
      // y entonces NO se contesta, para que el SW se encargue.
      const hecho = irADestino(router, d.url);
      if (hecho) e.ports?.[0]?.postMessage({ type: "arido-navegar-ok" });
    };

    navigator.serviceWorker.addEventListener("message", alMensaje);
    return () => navigator.serviceWorker.removeEventListener("message", alMensaje);
  }, [router]);

  return null;
}
