/**
 * Qué renders en vuelo se le enseñan al CLIENTE en su cuenta, y con qué datos.
 *
 * Es lógica pura (sin base de datos ni `server-only`) para poder probarla con
 * `npm test` y para que el tablero del estudio y la cuenta del cliente usen los
 * mismos tiempos esperados.
 *
 * Regla de oro: lo que sale de aquí viaja al navegador del cliente. Por eso el
 * resultado NO lleva opciones del render (doble, sin FX, cadena, pistas
 * silenciadas), ni errores, ni nada de REAPER o Drive: sólo en qué fase va y
 * cuánto suele tardar (ese tiempo ya refleja si fue doble, y es lo único que
 * se alcanza a deducir de las opciones).
 */

/** Cuánto tarda cada render, medido sobre canciones reales de ~3 min. */
export const MINUTOS_RENDER = { previo: 4, entregables: 10, stems: 6, musico: 4, cuantizar: 2 } as const;

/**
 * Minutos que suele tardar. Los stems ya cuentan como dobles salvo que se
 * haya apagado; en lo demás, "doble" son dos pasadas. Los entregables son un
 * render por archivo: pedir sólo el MP3 o sólo el WAV es la mitad.
 */
export function minutosEsperados(
  tipo: string, opciones: { doble?: boolean; formato?: string } | null | undefined,
): number {
  const base = (MINUTOS_RENDER as Record<string, number>)[tipo] ?? 8;
  const doble = opciones?.doble ?? tipo === "stems";
  const unSoloArchivo = tipo === "entregables" && Boolean(opciones?.formato);
  return Math.round(base * (doble && tipo !== "stems" ? 2 : 1) * (unSoloArchivo ? 0.5 : 1));
}

/** El mismo plazo con que la barredora de reaper-sync suelta un render atorado. */
export const ATASCO_MIN = 45;
/**
 * Un render que sigue "en cola" después de esto ya no se le enseña al cliente:
 * REAPER los toma en menos de 2 min, así que más de 6 h es que la PC del estudio
 * está apagada, y decirle "ya empezamos" sería falso.
 */
export const CADUCA_HORAS = 6;
/** Cuánto se sigue enseñando "casi listo" a un render ya terminado mientras su entrega se cierra. */
export const ESPERA_CIERRE_MIN = 5;

export type FaseRender = "cola" | "procesando" | "subiendo" | "terminando";

/** Las columnas de `render_jobs` que hacen falta para decidirlo. */
export interface FilaRender {
  id: string;
  tipo: string;
  estado: string;
  previo_num: number | null;
  tarea_id: string | null;
  created_at: string;
  updated_at: string | null;
  compartir: boolean | null;
  opciones: unknown;
}

/** Con `tareaId` para que el servidor ponga el nombre del tema; no viaja al cliente. */
export interface RenderEnCursoBase {
  jobId: string;
  tipo: "previo" | "entregables" | "stems";
  previoNum: number | null;
  fase: FaseRender;
  /** Cuándo se pidió (ISO). */
  desde: string;
  esperadoMin: number;
  tareaId: string | null;
}

/** Lo que recibe el navegador del cliente. */
export type RenderEnCurso = Omit<RenderEnCursoBase, "tareaId"> & {
  /** El tema, en un EP/álbum. */
  tema: string | null;
};

const TIPOS_CLIENTE = ["previo", "entregables", "stems"];
const EN_VUELO = ["pendiente", "renderizando", "subiendo"];
const FASE: Record<string, FaseRender> = { pendiente: "cola", renderizando: "procesando", subiendo: "subiendo" };

interface OpcionesLeidas {
  avisar?: unknown;
  doble?: unknown;
  formato?: unknown;
  trabajo?: unknown;
  entrega?: { lote?: unknown; avisar?: unknown; cerrado?: unknown } | null;
}

const opcionesDe = (j: FilaRender): OpcionesLeidas => (j.opciones ?? {}) as OpcionesLeidas;

/** La entrega a la que pertenece (Entregables + Stems de un golpe), si es de una. */
const loteDe = (j: FilaRender): string | null => {
  const l = opcionesDe(j).entrega?.lote;
  return typeof l === "string" ? l : null;
};

/**
 * ¿Es PARA el cliente? Es la misma puerta que `compartir`, pero adelantada:
 * el previo ya nace con `compartir` prendido, mientras que una entrega lo
 * prende hasta que se cierra el lote, y entonces ya es tarde para mostrar el
 * avance. Por eso también cuenta que se haya pedido avisarle.
 */
const esParaElCliente = (j: FilaRender): boolean => {
  if (!TIPOS_CLIENTE.includes(j.tipo)) return false;
  const o = opcionesDe(j);
  return j.compartir === true || o.avisar === true || o.entrega?.avisar === true;
};

/**
 * Entregables o stems FINALES que no van en una entrega: el candado del saldo
 * los esconde sin avisarle nada (a diferencia de una entrega, que sí deja su
 * aviso de "se desbloquean al liquidar"). Si debe, enseñarle la barra sólo
 * lo dejaría mirando una tarjeta que se esfuma. Los stems DE TRABAJO no cuentan:
 * son para que grabe encima y los ve aunque deba.
 */
export const esSueltoRetenible = (j: FilaRender): boolean =>
  (j.tipo === "entregables" || (j.tipo === "stems" && opcionesDe(j).trabajo !== true)) && loteDe(j) === null;

/**
 * Como la onda del menú del admin: sin latido en 45 min no se cuenta. A
 * diferencia de ella, un pendiente aquí también caduca (ver CADUCA_HORAS).
 */
function sigueVivo(j: FilaRender, ahora: number): boolean {
  if (j.estado === "pendiente") return ahora - Date.parse(j.created_at) < CADUCA_HORAS * 3_600_000;
  return !j.updated_at || Date.parse(j.updated_at) > ahora - ATASCO_MIN * 60_000;
}

/**
 * De las filas de `render_jobs` de un proyecto, los que el cliente puede ver
 * avanzar, del más viejo al más nuevo.
 *
 * Un render de entrega que ya terminó pero cuyo lote todavía no se cierra
 * (los entregables listos mientras los stems se renderizan, o los dos listos
 * esperando el aviso del script) sigue saliendo como "casi listo": si no,
 * desaparecería de la pantalla antes de que el material aparezca y se vería
 * como si se hubiera perdido. Si un hermano falló, no: ese lote no va a cerrar.
 *
 * `finiquitado` = ya no debe saldo. Sólo hace falta saberlo si hay algo que
 * `esSueltoRetenible` (por eso el servidor lo consulta únicamente entonces);
 * sin ese caso, el valor da igual.
 */
export function rendersEnCursoParaCliente(filas: FilaRender[], ahora: number, finiquitado = true): RenderEnCursoBase[] {
  const candidatos = filas.filter((j) => esParaElCliente(j) && (finiquitado || !esSueltoRetenible(j)));

  const activos = candidatos.filter((j) => EN_VUELO.includes(j.estado) && sigueVivo(j, ahora));
  const lotesVivos = new Set(activos.map(loteDe).filter((l): l is string => l !== null));
  const lotesConError = new Set(candidatos.filter((j) => j.estado === "error").map(loteDe).filter((l): l is string => l !== null));
  const cierreVigente = (j: FilaRender) => Date.parse(j.updated_at ?? j.created_at) > ahora - ESPERA_CIERRE_MIN * 60_000;

  const terminando = candidatos.filter((j) => {
    const lote = loteDe(j);
    return (
      j.estado === "listo" &&
      j.compartir !== true &&
      lote !== null &&
      !opcionesDe(j).entrega?.cerrado &&
      !lotesConError.has(lote) &&
      (lotesVivos.has(lote) || cierreVigente(j))
    );
  });

  return [...activos, ...terminando]
    .map((j): RenderEnCursoBase => ({
      jobId: j.id,
      tipo: j.tipo as RenderEnCursoBase["tipo"],
      previoNum: j.previo_num === null || j.previo_num === undefined ? null : Number(j.previo_num),
      fase: FASE[j.estado] ?? "terminando",
      desde: j.created_at,
      esperadoMin: minutosEsperados(j.tipo, opcionesDe(j) as { doble?: boolean; formato?: string }),
      tareaId: j.tarea_id ?? null,
    }))
    .sort((a, b) => Date.parse(a.desde) - Date.parse(b.desde));
}
