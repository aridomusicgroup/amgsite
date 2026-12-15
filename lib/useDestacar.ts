"use client";
import { useEffect, useState } from "react";
import { diag } from "@/lib/diag";

/** Cuánto dura el resplandor una vez que llegas (casa con la animación de globals.css). */
const DURACION = 4200;
/** Cada cuánto se revisa la pantalla mientras se viaja al elemento. */
const PASO_MS = 50;
/** Lecturas seguidas sin moverse para dar algo por "quieto". */
const LECTURAS_QUIETO = 2;
/** Lo más que se espera a que aparezca el elemento (datos lentos, red mala). */
const ESPERA_MAX_MS = 10_000;
/** Lo más que se espera a que un desplazamiento suave termine. */
const VIAJE_MAX_MS = 1_500;

const EVENTO = "arido-destacar";
/** Mientras se viaja, el resplandor queda en pausa (ver globals.css). */
const ATRIBUTO_VIAJANDO = "data-destacar-viajando";

/**
 * Bandera global: ¿hay un destacado en curso (viajando o brillando)?
 *
 * La lee `useRealtimeRefresh` para NO refrescar la pantalla en esos segundos:
 * un `router.refresh()` a media llegada re-renderiza y mueve todo.
 */
let resplandorHasta = 0;
export const resplandorActivo = (): boolean => Date.now() < resplandorHasta;

/**
 * Prende el destacado sin navegar.
 *
 * Hace falta porque navegar a la MISMA ruta no vuelve a montar el componente,
 * así que el efecto que lee `?destacar=` de la URL no se dispararía.
 */
export function avisarDestacar(id: string): void {
  try { window.dispatchEvent(new CustomEvent(EVENTO, { detail: id })); } catch { /* */ }
}

/**
 * Marca "viajando" ANTES de que React pinte la clase del resplandor: si se
 * marcara en el efecto, la animación alcanzaría a correr un cuadro.
 */
const empezarViaje = () => {
  try { document.documentElement.setAttribute(ATRIBUTO_VIAJANDO, ""); } catch { /* */ }
};

const buscar = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-destacar-id="${CSS.escape(id)}"]`);

/** Contenedores con scroll horizontal por encima del elemento (el tablero). */
function scrollersHorizontales(el: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const ox = getComputedStyle(p).overflowX;
    if ((ox === "auto" || ox === "scroll") && p.scrollWidth > p.clientWidth + 1) out.push(p);
  }
  return out;
}

/**
 * Lleva la pantalla hasta el elemento, en orden y una sola vez:
 *
 *  1. ESPERA a que exista y deje de moverse. Al llegar de una notificación la
 *     pantalla se sigue acomodando (llegan los datos, se abren filtros, la
 *     tarjeta se despliega); moverse antes es lo que se veía como brincos.
 *  2. DE LADO: si está en otra columna del tablero (en el celular cada fase
 *     ocupa todo el ancho), se desliza hasta ella y se espera al imán.
 *  3. HACIA ABAJO: un solo desplazamiento suave que lo deja centrado, y sólo si
 *     no está ya cómodo a la vista.
 *  4. Llega: `alLlegar()` prende el resplandor. Antes brillaba desde el primer
 *     instante y, para cuando llegabas, ya se había gastado.
 *
 * Antes esto "clavaba" el elemento llamando `scrollTo` en CADA cuadro, creyendo
 * que era un salto instantáneo. Pero el sitio tiene `scroll-behavior: smooth`
 * en <html>: cada llamada arrancaba otra animación encima de la anterior, y eso
 * era el tartamudeo de "sube y regresa".
 *
 * Si la persona toca la rueda, la pantalla o el teclado a medio camino, se
 * suelta: ya decidió mirar otra cosa.
 */
function llevarAlElemento(id: string, alLlegar: () => void): () => void {
  let cancelado = false;
  let soltado = false;
  const soltar = () => { if (!soltado) { soltado = true; diag("destacar: la persona tomó el control"); } };
  const opts = { passive: true } as const;
  window.addEventListener("wheel", soltar, opts);
  window.addEventListener("touchstart", soltar, opts);
  window.addEventListener("keydown", soltar);

  const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

  /** Espera a que `leer()` dé lo mismo LECTURAS_QUIETO veces seguidas. */
  const esperarQuieto = async (leer: () => string, maxMs: number) => {
    const fin = Date.now() + maxMs;
    let previo = leer(), iguales = 0;
    while (!cancelado && Date.now() < fin && iguales < LECTURAS_QUIETO) {
      await pausa(PASO_MS);
      const ahora = leer();
      iguales = ahora === previo ? iguales + 1 : 0;
      previo = ahora;
    }
  };

  const posicion = () => {
    const el = buscar(id);
    if (!el) return "x";
    const r = el.getBoundingClientRect();
    return `${Math.round(r.top)},${Math.round(r.left)},${Math.round(r.height)}`;
  };

  void (async () => {
    // 1. Que exista…
    const limite = Date.now() + ESPERA_MAX_MS;
    while (!cancelado && !buscar(id) && Date.now() < limite) await pausa(PASO_MS);
    if (cancelado) return;
    if (!buscar(id)) { diag("destacar: el elemento nunca apareció"); alLlegar(); return; }
    // …y que la pantalla deje de acomodarse.
    await esperarQuieto(posicion, VIAJE_MAX_MS);
    if (cancelado) return;

    // 2. De lado, hasta su columna.
    const el = buscar(id);
    if (el && !soltado) {
      for (const sc of scrollersHorizontales(el)) {
        const rs = sc.getBoundingClientRect();
        const re = el.getBoundingClientRect();
        if (re.left >= rs.left - 1 && re.right <= rs.right + 1) continue; // ya se ve completo
        diag("destacar: deslizando a su columna");
        sc.scrollTo({ left: sc.scrollLeft + (re.left - rs.left), behavior: "smooth" });
        await esperarQuieto(() => String(Math.round(sc.scrollLeft)), VIAJE_MAX_MS);
      }
      // El tablero ajusta su alto al cambiar de columna: se deja acomodar.
      await esperarQuieto(posicion, VIAJE_MAX_MS);
    }
    if (cancelado) return;

    // 3. Hacia abajo, una vez y sólo si hace falta.
    const el2 = buscar(id);
    if (el2 && !soltado) {
      const r = el2.getBoundingClientRect();
      const vh = window.innerHeight;
      const comodo = r.top >= vh * 0.1 && r.bottom <= vh * 0.9;
      if (!comodo) {
        const centro = window.scrollY + r.top - Math.max(vh * 0.1, (vh - r.height) / 2);
        const max = document.documentElement.scrollHeight - vh;
        diag("destacar: bajando hasta el elemento");
        window.scrollTo({ top: Math.max(0, Math.min(centro, max)), behavior: "smooth" });
        await esperarQuieto(() => String(Math.round(window.scrollY)), VIAJE_MAX_MS);
      }
    }
    if (cancelado) return;
    diag("destacar: llegó");
    alLlegar();
  })();

  return () => {
    cancelado = true;
    window.removeEventListener("wheel", soltar);
    window.removeEventListener("touchstart", soltar);
    window.removeEventListener("keydown", soltar);
  };
}

/**
 * Lee `?destacar=<id>` de la URL (o el aviso en caliente de la campanita / el
 * service worker): es lo que hace que al llegar desde una notificación la
 * pantalla abra ESA cosa, la traiga a la vista y la resalte.
 *
 * Devuelve el id DESDE EL PRIMER INSTANTE, porque la pantalla lo necesita para
 * prepararse (abrir la tarjeta, abrir filtros si estaba escondido). El
 * resplandor queda en pausa mientras se viaja y arranca al llegar.
 *
 * La URL se limpia en cuanto se lee — si no, refrescar la página volvería a
 * prender el resplandor de algo que ya viste hace rato.
 *
 * El elemento destino solo necesita `data-destacar-id={id}` y la clase
 * `arido-destacado`; el viaje lo hace este hook.
 */
export function useDestacar(): string | null {
  // `vez` distingue dos avisos seguidos del MISMO elemento: sin ella, tocar dos
  // veces la misma notificación no volvía a llevarte ni a brillar.
  const [actual, setActual] = useState<{ id: string; vez: number } | null>(null);

  useEffect(() => {
    const d = new URLSearchParams(window.location.search).get("destacar");
    if (!d) return;
    const u = new URL(window.location.href);
    u.searchParams.delete("destacar");
    window.history.replaceState(window.history.state, "", u.toString());
    diag(`?destacar leido: ${d}`);
    empezarViaje();
    setActual({ id: d, vez: Date.now() });
  }, []);

  // Segunda entrada: la campanita o el service worker avisando en caliente.
  useEffect(() => {
    const alAvisar = (e: Event) => {
      const nuevo = (e as CustomEvent<string>).detail;
      if (!nuevo) return;
      empezarViaje();
      setActual({ id: nuevo, vez: Date.now() });
    };
    window.addEventListener(EVENTO, alAvisar);
    return () => window.removeEventListener(EVENTO, alAvisar);
  }, []);

  useEffect(() => {
    if (!actual) return;
    const raiz = document.documentElement;
    // Mientras se viaja: sin refrescos de tiempo real y con el brillo en pausa.
    resplandorHasta = Number.POSITIVE_INFINITY;
    empezarViaje();
    diag("destacar: ARRANCA");

    let apagar: ReturnType<typeof setTimeout> | undefined;
    const dejar = llevarAlElemento(actual.id, () => {
      raiz.removeAttribute(ATRIBUTO_VIAJANDO);
      // Reinicia la animación por si el elemento ya brillaba (mismo aviso dos veces).
      buscar(actual.id)?.getAnimations?.().forEach((a) => { a.cancel(); a.play(); });
      resplandorHasta = Date.now() + DURACION;
      apagar = setTimeout(() => setActual(null), DURACION);
    });

    return () => {
      dejar();
      clearTimeout(apagar);
      raiz.removeAttribute(ATRIBUTO_VIAJANDO);
      resplandorHasta = 0;
      diag("destacar: TERMINA");
    };
  }, [actual]);

  return actual?.id ?? null;
}
