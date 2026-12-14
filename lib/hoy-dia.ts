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

const activa = (t: TareaDia): boolean => !PROYECTO_SIN_TRABAJO.includes(t.proyectoEstado);

/** El día de UNA persona (o de todos, si `responsableId` es null). */
export function armarDia(tareas: TareaDia[], hoy: string, manana: string, responsableId: string | null): Dia {
  const mias = responsableId ? tareas.filter((t) => t.responsableId === responsableId) : tareas;

  const deHoy = mias
    .filter((t) => !t.hecho && activa(t) && t.fecha !== null && t.fecha <= hoy)
    .map((t) => ({ ...t, arrastre: diasEntre(t.fecha as string, hoy) }))
    // Lo que más se ha arrastrado arriba: es lo que está atorado.
    .sort((a, b) => b.arrastre - a.arrastre || a.proyecto.localeCompare(b.proyecto));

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
