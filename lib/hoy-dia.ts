// "Tu día": qué le toca hoy a cada quien. Módulo PURO (la lectura vive en
// `hoy-data.ts`), probado en hoy-dia.test.mjs.
//
// Una fecha por cosa: el PROYECTO tiene fecha de entrega; la TAREA tiene el día
// en que se hace (`proyecto_tareas.fecha`). Si ese día pasa sin hacerse, la tarea
// no se vuelve "atrasada": sigue apareciendo hoy con "viene de hace N días".
// Atrasado sólo puede estar un proyecto, contra su entrega.

/** Estados en los que el trabajo no corre: no aparecen en el día ni en "sin día". */
export const PROYECTO_SIN_TRABAJO = ["entregado", "cerrado", "cancelado", "pausado"];

export interface TareaDia {
  id: string;
  titulo: string;
  /** Día en que se hace (YYYY-MM-DD) o null si nadie la ha agendado. */
  fecha: string | null;
  hecho: boolean;
  /** Día (en México) en que se palomeó. */
  completadaEl: string | null;
  responsableId: string | null;
  proyectoId: string;
  proyecto: string;
  proyectoEstado: string;
  proyectoEntrega: string | null;
  /** Canción de un EP: es un contenedor (su trabajo son las subtareas), no un pendiente. */
  esCancion?: boolean;
  /**
   * Paso de un tema de EP/álbum (una subtarea): se palomea y se agenda por su
   * propia API y se enseña con el nombre de la canción.
   */
  tema?: { id: string; titulo: string };
}

export interface TareaDeHoy extends TareaDia {
  /** Días que lleva arrastrándose desde el día en que se agendó (0 = es de hoy). */
  arrastre: number;
}

export interface Dia {
  hoy: TareaDeHoy[];
  manana: TareaDia[];
  hechasHoy: TareaDia[];
  /** Abiertas, en proyectos que se están trabajando, sin día. */
  sinDia: TareaDia[];
}

const diasEntre = (desde: string, hasta: string): number =>
  Math.round((Date.parse(hasta + "T12:00:00Z") - Date.parse(desde + "T12:00:00Z")) / 86400000);

/** A esta distancia de la entrega la tarea se empieza a pintar de rojo. */
export const DIAS_CERCA = 7;
/** A esta distancia (o menos) además pide prioridad. */
export const DIAS_PRIORIDAD = 3;

/**
 * Qué tan encima está la entrega del proyecto de una tarea, de menos a más:
 * "cerca" (≤7 días, sólo se tiñe), "pronto" (≤3, pide prioridad), "hoy" y
 * "vencida". Sin fecha o más lejos: null, porque avisarlo siempre sería ruido.
 */
export type NivelUrgencia = "cerca" | "pronto" | "hoy" | "vencida";

export interface UrgenciaEntrega {
  nivel: NivelUrgencia;
  /** Días que faltan (negativo: días de atraso). */
  dias: number;
  texto: string;
}

export function urgenciaEntrega(entrega: string | null, hoy: string): UrgenciaEntrega | null {
  if (!entrega) return null;
  const dias = diasEntre(hoy, entrega);
  if (dias < 0) {
    const texto = dias === -1 ? "Entrega vencida desde ayer" : `Entrega vencida hace ${-dias} días`;
    return { nivel: "vencida", dias, texto };
  }
  if (dias === 0) return { nivel: "hoy", dias, texto: "Se entrega hoy · dale prioridad" };
  if (dias <= DIAS_PRIORIDAD) {
    const cuando = dias === 1 ? "mañana" : `en ${dias} días`;
    return { nivel: "pronto", dias, texto: `Se entrega ${cuando} · dale prioridad` };
  }
  if (dias <= DIAS_CERCA) return { nivel: "cerca", dias, texto: `Se entrega en ${dias} días` };
  return null;
}

/** Para ordenar: lo que pide prioridad (vencida, hoy, pronto) primero; "cerca" sólo se pinta. */
const RANGO_URGENCIA: Record<NivelUrgencia, number> = { vencida: 3, hoy: 2, pronto: 1, cerca: 0 };
const rangoDe = (t: TareaDia, hoy: string): number => {
  const u = urgenciaEntrega(t.proyectoEntrega, hoy);
  return u ? RANGO_URGENCIA[u.nivel] : 0;
};

/** El orden de "hoy": primero lo que su entrega pide prioridad; luego lo más arrastrado, que es lo atorado. */
export function ordenarDeHoy<T extends TareaDeHoy>(tareas: T[], hoy: string): T[] {
  return [...tareas].sort((a, b) =>
    rangoDe(b, hoy) - rangoDe(a, hoy) || b.arrastre - a.arrastre || a.proyecto.localeCompare(b.proyecto));
}

const activa = (t: TareaDia): boolean => !PROYECTO_SIN_TRABAJO.includes(t.proyectoEstado);

/** El día de UNA persona (o de todos, si `responsableId` es null). */
export function armarDia(tareas: TareaDia[], hoy: string, manana: string, responsableId: string | null): Dia {
  const mias = responsableId ? tareas.filter((t) => t.responsableId === responsableId) : tareas;

  const deHoy = ordenarDeHoy(
    mias
      .filter((t) => !t.hecho && activa(t) && t.fecha !== null && t.fecha <= hoy)
      .map((t) => ({ ...t, arrastre: diasEntre(t.fecha as string, hoy) })),
    hoy,
  );

  return {
    hoy: deHoy,
    manana: mias.filter((t) => !t.hecho && activa(t) && t.fecha === manana),
    hechasHoy: mias.filter((t) => t.hecho && t.completadaEl === hoy),
    sinDia: mias
      .filter((t) => !t.hecho && activa(t) && t.fecha === null && !t.esCancion)
      // Primero lo que tiene la entrega más cerca; sin fecha de entrega, al final.
      .sort((a, b) => (a.proyectoEntrega ?? "9999").localeCompare(b.proyectoEntrega ?? "9999") || a.proyecto.localeCompare(b.proyecto)),
  };
}

export interface GrupoProyecto {
  proyectoId: string;
  proyecto: string;
  entrega: string | null;
  tareas: TareaDia[];
}

/** Agrupa por proyecto conservando el orden en que vienen (para "Elegir para hoy"). */
export function agruparPorProyecto(tareas: TareaDia[]): GrupoProyecto[] {
  const grupos: GrupoProyecto[] = [];
  const idx = new Map<string, number>();
  for (const t of tareas) {
    const i = idx.get(t.proyectoId);
    if (i === undefined) {
      idx.set(t.proyectoId, grupos.length);
      grupos.push({ proyectoId: t.proyectoId, proyecto: t.proyecto, entrega: t.proyectoEntrega, tareas: [t] });
    } else {
      grupos[i] = { ...grupos[i], tareas: [...grupos[i].tareas, t] };
    }
  }
  return grupos;
}
