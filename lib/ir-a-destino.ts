"use client";
import { avisarDestacar } from "@/lib/useDestacar";

type Router = { push: (href: string, opciones?: { scroll?: boolean }) => void };

/**
 * Lleva a lo que dice un aviso (campanita o notificación push) SIN sacudir la
 * pantalla. Lo comparten ActividadFeed y NotificacionRouter.
 *
 *  - Ya estás en esa pantalla: NO se navega. Navegar a la misma ruta hacía que
 *    Next volviera a pedir la página y, por default, subiera hasta arriba antes
 *    de bajar al elemento (el "sube y regresa"). Basta con avisar.
 *  - Misma pantalla con otros parámetros (?vista=…): se navega sin scroll y se
 *    avisa.
 *  - Otra pantalla: navegación normal; la pantalla nueva lee `?destacar=` al
 *    montarse y viaja sola al elemento.
 *
 * Devuelve false si la dirección es de otro sitio: no se toca (quien llama
 * decide qué hacer; el service worker, por ejemplo, navega por su cuenta).
 */
export function irADestino(router: Router, href: string): boolean {
  let u: URL;
  try { u = new URL(href, window.location.origin); } catch { return false; }
  if (u.origin !== window.location.origin) return false;

  const id = u.searchParams.get("destacar");
  if (id && u.pathname === window.location.pathname) {
    const pedidos = new URLSearchParams(u.search);
    pedidos.delete("destacar");
    const actuales = new URLSearchParams(window.location.search);
    actuales.delete("destacar");
    if (pedidos.toString() !== actuales.toString()) {
      const q = pedidos.toString();
      router.push(`${u.pathname}${q ? `?${q}` : ""}`, { scroll: false });
    }
    avisarDestacar(id);
    return true;
  }

  router.push(u.pathname + u.search + u.hash);
  return true;
}
