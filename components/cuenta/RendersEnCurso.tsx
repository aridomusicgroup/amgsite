"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Music4, Package, Layers, Loader2 } from "lucide-react";
import type { FaseRender, RenderEnCurso } from "@/lib/render-en-curso";

/**
 * El avance de lo que el estudio le está preparando al cliente: previo,
 * archivos finales, stems. Es el mismo "loading con su log" que ve el equipo en
 * el tablero, pero contado como lo entiende un cliente: sin REAPER, sin Drive,
 * sin opciones de render ni errores.
 *
 * Mientras hay algo corriendo la pantalla pregunta cada pocos segundos; cuando
 * algo termina refresca la página para que su tarjeta de "Tu material" aparezca
 * sola, sin que tenga que recargar ni escribirnos para preguntar.
 */

const CADA_ACTIVO_MS = 10_000;
/**
 * Sin nada corriendo se sigue preguntando, más despacio: así se entera si le
 * mandamos algo con la página abierta. Volver a la pestaña consulta al instante,
 * así que esto sólo cubre a quien la deja a la vista.
 */
const CADA_QUIETO_MS = 60_000;
/** Un render recién terminado puede tardar unos segundos en tener su archivo listo: se vuelve a refrescar. */
const RETOQUE_MS = 6_000;
const TICK_RELOJ_MS = 10_000;

const ICONO = { previo: Music4, entregables: Package, stems: Layers } as const;

const FRASE: Record<FaseRender, string> = {
  cola: "En cola",
  procesando: "Procesando tu audio…",
  subiendo: "Preparando tu archivo…",
  terminando: "Casi listo…",
};

function tituloDe(j: RenderEnCurso): string {
  const base =
    j.tipo === "previo" ? (j.previoNum && j.previoNum > 1 ? `Previo ${j.previoNum}` : "Previo")
    : j.tipo === "entregables" ? "Archivos finales"
    : "Stems";
  return j.tema ? `${base} · ${j.tema}` : base;
}

/** ¿Es la misma lista, tarjeta por tarjeta? Si sí, no se vuelve a pintar todo "Tu material" (audios incluidos). */
const mismas = (a: RenderEnCurso[], b: RenderEnCurso[]): boolean =>
  a.length === b.length && a.every((x, i) => x.jobId === b[i].jobId && x.fase === b[i].fase && x.tema === b[i].tema);

/** Mantiene al día la lista y refresca la página cuando algo termina. */
export function useRendersEnCurso(pedidoId: string, inicial: RenderEnCurso[]): RenderEnCurso[] {
  const router = useRouter();
  const [lista, setLista] = useState(inicial);
  const vistos = useRef(new Set(inicial.map((j) => j.jobId)));
  const hayActivos = useRef(inicial.length > 0);
  /** Algo acaba de "terminar": la siguiente consulta va pronto, por si fue un parpadeo y no un final de verdad. */
  const confirmar = useRef(false);

  useEffect(() => {
    let vivo = true;
    let sinSesion = false;
    let vuelta = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retoque: ReturnType<typeof setTimeout> | undefined;
    let pedido: AbortController | undefined;

    const aplicar = (nueva: RenderEnCurso[]) => {
      const ids = new Set(nueva.map((j) => j.jobId));
      const terminoAlgo = [...vistos.current].some((id) => !ids.has(id));
      vistos.current = ids;
      hayActivos.current = nueva.length > 0;
      setLista((previa) => (mismas(previa, nueva) ? previa : nueva));
      if (terminoAlgo) {
        confirmar.current = true;
        router.refresh();
        clearTimeout(retoque);
        retoque = setTimeout(() => router.refresh(), RETOQUE_MS);
      }
    };

    const ciclo = async () => {
      clearTimeout(timer);
      // `vuelta` evita dos ciclos a la vez (p. ej. al volver a la pestaña mientras uno espera respuesta).
      const mia = ++vuelta;
      if (!document.hidden) {
        pedido?.abort();
        pedido = new AbortController();
        try {
          const r = await fetch(`/api/cuenta/pedido/${pedidoId}/renders-en-curso`, { cache: "no-store", signal: pedido.signal });
          if (vivo && mia === vuelta) {
            // Sesión vencida o pedido que ya no es suyo: preguntar más no sirve de nada.
            if (r.status === 401 || r.status === 403 || r.status === 404) sinSesion = true;
            else if (r.ok) {
              const d = (await r.json()) as { jobs?: RenderEnCurso[] };
              if (Array.isArray(d.jobs)) aplicar(d.jobs);
            }
            // Cualquier otro fallo (503, 429…): las tarjetas se quedan como estaban y se reintenta.
          }
        } catch {
          // Sin red o cancelado: no se le muestra nada raro, se vuelve a intentar en el siguiente ciclo.
        }
      }
      if (vivo && mia === vuelta && !sinSesion) {
        const pronto = hayActivos.current || confirmar.current;
        confirmar.current = false;
        timer = setTimeout(ciclo, pronto ? CADA_ACTIVO_MS : CADA_QUIETO_MS);
      }
    };

    const alVolver = () => { if (!document.hidden && !sinSesion) void ciclo(); };
    document.addEventListener("visibilitychange", alVolver);
    timer = setTimeout(ciclo, hayActivos.current ? CADA_ACTIVO_MS : CADA_QUIETO_MS);

    return () => {
      vivo = false;
      clearTimeout(timer);
      clearTimeout(retoque);
      pedido?.abort();
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [pedidoId, router]);

  return lista;
}

/**
 * El reloj del "lleva N min". En el servidor vale null: contar desde ahí
 * descuadraría la hidratación (su "ahora" y el del navegador no coinciden), así
 * que el primer pintado sólo dice cuánto suele tardar.
 */
function suscribirReloj(avisar: () => void): () => void {
  const t = setInterval(avisar, TICK_RELOJ_MS);
  return () => clearInterval(t);
}
const leerReloj = (): number => Math.round(Date.now() / TICK_RELOJ_MS) * TICK_RELOJ_MS;
const relojDelServidor = (): null => null;

// Las tres funciones viven fuera del componente: con una flecha nueva en cada
// pintado, React volvería a suscribir el intervalo cada vez.
function useAhora(): number | null {
  return useSyncExternalStore(suscribirReloj, leerReloj, relojDelServidor);
}

function detalle(j: RenderEnCurso, ahora: number | null): string {
  const min = ahora === null ? 0 : Math.max(0, Math.floor((ahora - Date.parse(j.desde)) / 60_000));
  // Pasado el tiempo normal no se le habla de "atraso": sólo se le dice que sigue en marcha.
  if (min > j.esperadoMin + 5) return "Sigue en proceso. En cuanto esté listo aparece aquí.";
  const suele = `Suele tardar unos ${j.esperadoMin} min`;
  return min >= 1 ? `${suele} · lleva ${min} min` : suele;
}

function Tarjeta({ j, ahora }: { j: RenderEnCurso; ahora: number | null }) {
  const Icono = ICONO[j.tipo];
  return (
    <div className="border rounded-2xl p-4 bg-white/5 border-white/10">
      <div className="flex items-center gap-2 mb-2.5">
        <Icono size={15} className="text-lgb-red shrink-0" />
        <p className="text-sm font-medium min-w-0 truncate">{tituloDe(j)}</p>
        <Loader2 size={14} className="ml-auto shrink-0 text-lgb-red motion-safe:animate-spin" aria-hidden="true" />
      </div>
      {/* Sólo la fase se anuncia a quien usa lector de pantalla: el reloj cambia cada 10 s y no debe interrumpir. */}
      <p role="status" className="text-xs text-white/75 mb-2.5">{FRASE[j.fase]}</p>
      <div className="rp-bar" aria-hidden="true" />
      <p className="text-[11px] text-white/40 mt-2">{detalle(j, ahora)}</p>
    </div>
  );
}

export function RendersEnCursoLista({ jobs }: { jobs: RenderEnCurso[] }) {
  const ahora = useAhora();
  if (!jobs.length) return null;
  return (
    <>
      <style>{CSS}</style>
      {jobs.map((j) => <Tarjeta key={j.jobId} j={j} ahora={ahora} />)}
    </>
  );
}

/** Barra sin porcentaje inventado: una franja que corre, porque no sabemos en qué minuto va. */
const CSS = `
.rp-bar { position:relative; height:4px; border-radius:99px; background:rgba(255,255,255,.08); overflow:hidden; }
.rp-bar::after { content:""; position:absolute; top:0; bottom:0; left:0; width:40%; border-radius:99px;
  background:linear-gradient(90deg,transparent,#c42f42,#ff5a6e,#c42f42,transparent);
  animation:rp-corre 1.7s ease-in-out infinite; }
@keyframes rp-corre { 0% { transform:translateX(-100%); } 100% { transform:translateX(250%); } }
@media (prefers-reduced-motion: reduce) { .rp-bar::after { animation:none; width:30%; background:#c42f42; } }
`;
