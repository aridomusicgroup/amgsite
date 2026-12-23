import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  archivoDeReferencia, elegirReferencia, proyectoReaperDe, type ArchivoDeRender, type FilaReferencia,
} from "@/lib/musico-referencia";
import { grabacionHecha } from "@/lib/instrumento-grabar";
import { quedaEnPortal } from "@/lib/musico-visible";
import { avanceDeCorreccion } from "@/lib/musico-correccion";
import { correccionesAbiertas, mezclaActual } from "@/lib/musico-correccion-server";

/**
 * Lo que ve un músico externo en /musico.
 *
 * La regla de este archivo: **se piden solo las columnas que el músico puede
 * ver**, no se traen de más para filtrar en el componente. El músico es un
 * proveedor externo — el nombre del cliente, el folio, los montos y las demás
 * tareas del proyecto no salen de aquí, así que un descuido en el JSX no los
 * puede pintar. Por eso no se reusa `getProyectoDetalle()`.
 */

export interface MusicoSesion {
  id: string;
  nombre: string;
  email: string | null;
  instrumentos: string[];
  /**
   * Quién lo graba y sube sus pistas (a Charly, Diego guerra), o null.
   * Con alguien aquí su portal es de consulta: ve qué le toca, no sube.
   */
  grabadoPor: { id: string; nombre: string } | null;
}

export interface ArchivoMusico {
  id: string;
  clase: "previo" | "stem";
  /** A qué canal corresponde, cuando el instrumento lleva más de uno. */
  slot: number;
  nombre: string;
  subido_at: string;
  /** Solo para previos: si ya se le compartió al cliente. */
  aprobado_at: string | null;
  /** Solo para stems: si ya aterrizó en la computadora del estudio. */
  bajado_at: string | null;
  importado_at: string | null;
}

export interface AsignacionMusico {
  id: string;
  instrumento: string;
  nota: string | null;
  estado: string;
  /** Lo que se graba: el tema en un EP, el proyecto en lo demás. NUNCA el cliente ni el folio. */
  cancion: string;
  /** Título del proyecto (en un EP, el disco). */
  proyecto: string;
  /** El tema, cuando la asignación cuelga de un tema de EP/álbum. */
  tema: string | null;
  /** Título de la tarea, ej. "Grabar Charchetas". */
  tarea: string | null;
  fechaLimite: string | null;
  /** Si SU instrumento ya quedó grabado: la tarea "Grabar X" o, en un EP, la subtarea del tema. */
  hecha: boolean;
  /** Enlace del previo de referencia que ya se le mandó, si hay. */
  referencia: string | null;
  /**
   * Si el portal puede reproducir esa referencia (hay archivo en Drive detrás).
   * Con `false` la tarjeta cae al enlace de Drive de siempre.
   */
  referenciaReproducible: boolean;
  /**
   * Enlace de Drive al proyecto de REAPER listo para grabar, si el estudio se lo
   * mandó con el previo. Sólo existe si el archivo ya es público (ver
   * `proyectoReaperDe`), y ya es el de SU instrumento.
   */
  proyectoReaper: string | null;
  /**
   * Cuántas pistas se le piden y cómo se llama cada una.
   *
   * Martín manda DOS charchetas —primera y segunda voz— y cada una va a un
   * canal distinto del proyecto. El portal le muestra un botón por canal, en
   * vez de adivinar por el orden en que suba: si se equivocara de orden, las
   * dos voces quedarían cruzadas y nadie se enteraría hasta abrir el proyecto.
   */
  canales: string[];
  /**
   * Cuánto dura el proyecto de REAPER de esto (lo mide reaper-sync). Sirve para
   * avisarle antes de subir un archivo que no cuadra — Jorge subió a otro
   * proyecto una pista que duraba otra cosa y nada se lo dijo.
   */
  duracionRef: number | null;
  /** Tempo, tonalidad y compás de lo que graba: los del tema en un EP, los del
   *  proyecto si no. Los mismos que lleva el correo del previo. */
  bpm: number | null;
  tonalidad: string | null;
  compas: string | null;
  archivos: ArchivoMusico[];
  /** A quién graba en esta canción (Diego graba a Charly). Vacío si graba lo suyo. */
  grabasA: string[];
  /** Cambio que se le pidió y todavía no responde; null si no debe nada. */
  correccion?: {
    ronda: number;
    texto: string;
    huecos: number[];
    fechaLimite: string | null;
    /** Si hay una mezcla actual que pueda escuchar. */
    hayMezcla: boolean;
  } | null;
}

const ESTADOS_CERRADOS = ["cerrado", "cancelado"];

type Fila = Record<string, unknown>;

/**
 * El músico de la sesión, o null.
 *
 * Comprueba `portal_activo` en cada lectura a propósito: apagarle el
 * interruptor en Ajustes lo saca en su siguiente clic, sin tener que invalidar
 * su cookie (que es autocontenida y dura 30 días).
 */
export const getMusico = cache(async (musicoId: string): Promise<MusicoSesion | null> => {
  try {
    const sb = supabaseAdmin();
    // `grabado_por` es columna nueva: sin ella, el portal sigue como antes.
    const COLS = "id, nombre, email, instrumentos, activo, portal_activo";
    const completo = await sb.from("musicos").select(`${COLS}, grabado_por`).eq("id", musicoId).maybeSingle();
    const data = (completo.error
      ? (await sb.from("musicos").select(COLS).eq("id", musicoId).maybeSingle()).data
      : completo.data) as Fila | null;
    if (!data || !data.activo || !data.portal_activo) return null;

    let grabadoPor: MusicoSesion["grabadoPor"] = null;
    if (data.grabado_por && data.grabado_por !== data.id) {
      const { data: g } = await sb.from("musicos").select("id, nombre, activo").eq("id", data.grabado_por as string).maybeSingle();
      if (g?.activo) grabadoPor = { id: g.id as string, nombre: String(g.nombre ?? "") };
    }
    return {
      id: data.id as string,
      nombre: (data.nombre as string) ?? "",
      email: (data.email as string | null) ?? null,
      instrumentos: (data.instrumentos as string[] | null) ?? [],
      grabadoPor,
    };
  } catch {
    return null;
  }
});

/**
 * Sus archivos, sin los que se están quitando.
 *
 * Por escalones porque `slot` y `retirar_at` son columnas nuevas: sin el
 * reintento, antes de la migración el músico vería su tarjeta sin ninguno de
 * los archivos que ya subió.
 */
async function leerArchivos(sb: ReturnType<typeof supabaseAdmin>, ids: string[]): Promise<Fila[]> {
  const BASE = "id, asignacion_id, clase, nombre, subido_at, aprobado_at, bajado_at, importado_at";
  for (const cols of [`${BASE}, slot, retirar_at`, `${BASE}, slot`, BASE]) {
    const { data, error } = await sb.from("musico_archivos").select(cols)
      .in("asignacion_id", ids).order("subido_at", { ascending: false });
    if (!error) return ((data ?? []) as unknown as Fila[]).filter((a) => !a.retirar_at);
  }
  return [];
}

interface Musica { bpm: number | null; tonalidad: string | null; compas: string | null }

/** Tempo, tonalidad y compás de una fila de proyecto o de tema; null lo que no tenga. */
function musicaDe(f: Fila): Musica {
  const bpm = Number(f.bpm);
  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return { bpm: bpm > 0 ? bpm : null, tonalidad: texto(f.tonalidad), compas: texto(f.compas) };
}

/** `id → duracion_seg` de una tabla, o vacío si la columna aún no existe. */
async function duraciones(sb: ReturnType<typeof supabaseAdmin>, tabla: string, ids: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (!ids.length) return m;
  const { data, error } = await sb.from(tabla).select("id, duracion_seg").in("id", ids);
  if (error) return m;
  for (const r of (data ?? []) as unknown as Fila[]) {
    const d = Number(r.duracion_seg);
    if (d > 0) m.set(r.id as string, d);
  }
  return m;
}

/**
 * Los previos terminados que se le mandaron a este músico, del más nuevo al más
 * viejo. Una sola consulta para la tarjeta y para el reproductor: si cada uno
 * pidiera lo suyo, podrían dejar de coincidir.
 */
function previosDeMusico(sb: ReturnType<typeof supabaseAdmin>, musicoId: string, proyIds: string[]) {
  return sb.from("render_jobs")
    .select("id, proyecto_id, tarea_id, enlace_publico, drive_urls, opciones, created_at")
    .eq("musico_id", musicoId)
    .in("proyecto_id", proyIds)
    .eq("estado", "listo")
    .not("enlace_publico", "is", null)
    .order("created_at", { ascending: false });
}

/**
 * El archivo de Drive que se reproduce como "pista de referencia" de una
 * asignación, o null. Lo usa la ruta del reproductor: aplica la misma regla que
 * la tarjeta, así que lo que suena es lo que la tarjeta anuncia.
 */
export async function referenciaDeAsignacion(
  musicoId: string,
  asig: { proyectoId: string; tareaId: string | null },
): Promise<ArchivoDeRender | null> {
  try {
    const sb = supabaseAdmin();
    let esTema = false;
    if (asig.tareaId) {
      const { data: t } = await sb.from("proyecto_tareas").select("es_cancion").eq("id", asig.tareaId).maybeSingle();
      esTema = Boolean(t?.es_cancion);
    }
    const { data } = await previosDeMusico(sb, musicoId, [asig.proyectoId]);
    return archivoDeReferencia(
      elegirReferencia((data ?? []) as unknown as FilaReferencia[], {
        tareaId: asig.tareaId,
        proyectoId: asig.proyectoId,
        esTema,
      }),
    );
  } catch {
    return null;
  }
}

const claveTarea = (proyectoId: unknown, tareaId: unknown) => `${proyectoId}|${tareaId ?? ""}`;

/**
 * En qué canciones graba este músico a otro: `proyecto|tarea → [nombres]`.
 *
 * Diego guerra graba a Charly: en cada tarea donde están los dos, su tarjeta
 * dice "grabas a Charly". Sale de `musicos.grabado_por`; sin la columna, vacío.
 */
async function aQuienGraba(
  sb: ReturnType<typeof supabaseAdmin>, musicoId: string, proyIds: string[],
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  try {
    const { data: suyos, error } = await sb.from("musicos").select("id, nombre").eq("grabado_por", musicoId);
    if (error || !suyos?.length) return out;
    const nombre = new Map(suyos.map((m) => [m.id as string, String(m.nombre ?? "")]));
    const { data: asigs } = await sb.from("musico_asignaciones")
      .select("musico_id, proyecto_id, tarea_id").in("musico_id", [...nombre.keys()]).in("proyecto_id", proyIds);
    for (const a of (asigs ?? []) as Fila[]) {
      const k = claveTarea(a.proyecto_id, a.tarea_id);
      const n = nombre.get(a.musico_id as string);
      if (n && !(out.get(k) ?? []).includes(n)) out.set(k, [...(out.get(k) ?? []), n]);
    }
  } catch {
    /* es una etiqueta: sin ella la tarjeta sirve igual */
  }
  return out;
}

/**
 * Sus asignaciones abiertas, con lo que ya subió en cada una.
 *
 * Abierta = el proyecto sigue vivo Y su instrumento todavía no queda grabado
 * (regla completa en `musico-visible.ts`). Lo ya grabado se va del portal
 * aunque lo haya subido otro: a Charly lo graba y lo sube Diego guerra.
 */
export async function asignacionesDeMusico(musicoId: string): Promise<AsignacionMusico[]> {
  const sb = supabaseAdmin();

  // Por escalones: `compas` (y antes `bpm`/`tonalidad`) llegaron con SQL que
  // se corre a mano. Sin el reintento, una columna ausente vaciaría el portal.
  const completo = await sb
    .from("musico_asignaciones")
    .select("id, instrumento, nota, estado, proyecto_id, tarea_id, proyectos(titulo, estado, bpm, tonalidad, compas, acuerdo_pendiente)")
    .eq("musico_id", musicoId)
    .order("creado_at", { ascending: false });
  const asigs = (completo.error
    ? (await sb
      .from("musico_asignaciones")
      .select("id, instrumento, nota, estado, proyecto_id, tarea_id, proyectos(titulo, estado)")
      .eq("musico_id", musicoId)
      .order("creado_at", { ascending: false })).data
    : completo.data) as unknown as Fila[] | null;
  if (!asigs?.length) return [];

  // Un proyecto cerrado o cancelado ya no es trabajo pendiente de nadie. Y uno
  // que espera la firma del acuerdo del cliente todavía no es trabajo: el
  // anticipo puede estar cobrado, pero la producción no arranca hasta que firme.
  // (Si la columna aún no existe, la consulta cae al respaldo y nada se oculta.)
  const vivas = asigs.filter((a) => {
    const p = a.proyectos as unknown as { titulo: string; estado: string; acuerdo_pendiente?: boolean | null } | null;
    return p && !ESTADOS_CERRADOS.includes(p.estado) && !p.acuerdo_pendiente;
  });
  if (!vivas.length) return [];

  const ids = vivas.map((a) => a.id as string);
  const tareaIds = vivas.map((a) => a.tarea_id as string | null).filter(Boolean) as string[];
  const proyIds = [...new Set(vivas.map((a) => a.proyecto_id as string))];

  const [archivos, tareasRes, subtareasRes, refRes, canalesRes, durTema, durProy, grabados, correcciones] = await Promise.all([
    leerArchivos(sb, ids),
    tareaIds.length
      ? sb.from("proyecto_tareas").select("id, titulo, fecha, hecho, es_cancion, bpm, tonalidad, compas").in("id", tareaIds)
        .then((r) => (r.error ? sb.from("proyecto_tareas").select("id, titulo, fecha, hecho, es_cancion").in("id", tareaIds) : r))
      : Promise.resolve({ data: [] as Fila[] }),
    // En un EP la asignación cuelga del tema, y lo grabado lo dice su
    // subtarea "Grabar X" (el tema sigue abierto hasta que se mezcla).
    tareaIds.length
      ? sb.from("proyecto_subtareas").select("tarea_id, titulo, hecho").in("tarea_id", tareaIds)
      : Promise.resolve({ data: [] as Fila[] }),
    // El previo de referencia que ya se le mandó por correo desde REAPER.
    previosDeMusico(sb, musicoId, proyIds),
    sb.from("instrumento_pistas").select("instrumento, canales"),
    duraciones(sb, "proyecto_tareas", tareaIds),
    duraciones(sb, "proyectos", proyIds),
    aQuienGraba(sb, musicoId, proyIds),
    correccionesAbiertas(sb, ids),
  ]);

  // Sin acentos: el instrumento de la asignación lo escribe una persona y el
  // del mapa otra, y "Batería" contra "Bateria" no debe perder los canales.
  const norm = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
  const canalesDe = (inst: string): string[] => {
    const fila = (canalesRes.data ?? []).find((m) => norm(String(m.instrumento)) === norm(inst));
    return String(fila?.canales ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  };

  const porAsig = new Map<string, ArchivoMusico[]>();
  for (const a of archivos) {
    const k = a.asignacion_id as string;
    const arr = porAsig.get(k) ?? [];
    arr.push({
      id: a.id as string,
      clase: (a.clase as "previo" | "stem") ?? "stem",
      slot: Number(a.slot ?? 0) || 0,
      nombre: a.nombre as string,
      subido_at: a.subido_at as string,
      aprobado_at: (a.aprobado_at as string | null) ?? null,
      bajado_at: (a.bajado_at as string | null) ?? null,
      importado_at: (a.importado_at as string | null) ?? null,
    });
    porAsig.set(k, arr);
  }

  const tareas = new Map<string, { titulo: string; fecha: string | null; hecho: boolean; esCancion: boolean } & Musica>();
  for (const t of (tareasRes.data ?? []) as Fila[]) {
    tareas.set(t.id as string, {
      titulo: t.titulo as string,
      fecha: (t.fecha as string | null) ?? null,
      hecho: Boolean(t.hecho),
      esCancion: Boolean(t.es_cancion),
      ...musicaDe(t),
    });
  }

  const subtareasDe = new Map<string, { titulo: string; hecho: boolean }[]>();
  for (const s of (subtareasRes.data ?? []) as Fila[]) {
    const k = s.tarea_id as string;
    subtareasDe.set(k, [...(subtareasDe.get(k) ?? []), { titulo: String(s.titulo ?? ""), hecho: Boolean(s.hecho) }]);
  }

  // Vienen ordenados de nuevo a viejo. La regla de cuál le toca a cada
  // asignación (un tema de EP sólo toma el SUYO) vive en `musico-referencia.ts`,
  // la misma que usa el reproductor.
  const previos = (refRes.data ?? []) as unknown as FilaReferencia[];

  const todas: AsignacionMusico[] = vivas.map((a) => {
    const p = a.proyectos as unknown as Fila | null;
    const t = a.tarea_id ? tareas.get(a.tarea_id as string) : undefined;
    const grabada = grabacionHecha(
      t ? { hecho: t.hecho, es_cancion: t.esCancion } : null,
      subtareasDe.get(a.tarea_id as string) ?? [],
      a.instrumento as string,
    );
    const proyecto = (p?.titulo as string | undefined) ?? "Producción";
    const tema = t?.esCancion ? t.titulo : null;
    // Cada dato por separado: un tema con BPM pero sin compás toma el compás
    // del disco (casi siempre el mismo en todo el EP).
    const delProy = musicaDe(p ?? {});
    const musica = {
      bpm: (tema ? t?.bpm : null) ?? delProy.bpm,
      tonalidad: (tema ? t?.tonalidad : null) ?? delProy.tonalidad,
      compas: (tema ? t?.compas : null) ?? delProy.compas,
    };
    const previo = elegirReferencia(previos, {
      tareaId: (a.tarea_id as string | null) ?? null,
      proyectoId: a.proyecto_id as string,
      esTema: Boolean(t?.esCancion),
    });
    return {
      id: a.id as string,
      instrumento: a.instrumento as string,
      nota: (a.nota as string | null) ?? null,
      estado: (a.estado as string) ?? "pendiente",
      cancion: tema ?? proyecto,
      proyecto,
      tema,
      tarea: t?.titulo ?? null,
      fechaLimite: t?.fecha ?? null,
      hecha: grabada,
      referencia: previo?.enlace_publico ?? null,
      referenciaReproducible: archivoDeReferencia(previo) !== null,
      proyectoReaper: proyectoReaperDe(previo),
      canales: canalesDe(a.instrumento as string),
      // En un EP la referencia es la del tema; si el tema no tiene, no se
      // compara contra el disco entero (no dice nada del tema).
      duracionRef: tema ? durTema.get(a.tarea_id as string) ?? null : durProy.get(a.proyecto_id as string) ?? null,
      ...musica,
      archivos: porAsig.get(a.id as string) ?? [],
      grabasA: grabados.get(claveTarea(a.proyecto_id, a.tarea_id)) ?? [],
    };
  });

  // Las correcciones sin responder: la tarjeta vuelve aunque ya esté grabada.
  const conCorreccion = await Promise.all(todas.map(async (a) => {
    const c = correcciones.get(a.id);
    if (!c || avanceDeCorreccion(c, a.archivos) !== "pedida") return a;
    const fila = vivas.find((v) => v.id === a.id)!;
    const mezcla = await mezclaActual(sb, fila.proyecto_id as string, a.tema ? (fila.tarea_id as string) : null);
    return {
      ...a,
      correccion: {
        ronda: c.ronda, texto: c.texto, huecos: c.huecos, fechaLimite: c.fechaLimite, hayMezcla: Boolean(mezcla),
      },
    };
  }));

  return conCorreccion.filter((a) => quedaEnPortal(a.hecha, a.archivos, Boolean(a.correccion)));
}

/**
 * Una asignación que de verdad es de este músico, con lo que hace falta para
 * subirle un archivo. El equivalente barato de `proyectoDelPedido()`: mismo
 * candado de propiedad, sin traerse todo lo demás.
 */
export async function asignacionDeMusico(
  musicoId: string,
  asignacionId: string,
): Promise<{ id: string; proyectoId: string; tareaId: string | null; instrumento: string } | null> {
  try {
    const sb = supabaseAdmin();
    const { data } = await sb
      .from("musico_asignaciones")
      .select("id, musico_id, proyecto_id, tarea_id, instrumento")
      .eq("id", asignacionId)
      .maybeSingle();
    if (!data || data.musico_id !== musicoId) return null;
    return {
      id: data.id as string,
      proyectoId: data.proyecto_id as string,
      tareaId: (data.tarea_id as string | null) ?? null,
      instrumento: data.instrumento as string,
    };
  } catch {
    return null;
  }
}

/**
 * ¿Esa asignación sigue abierta? Mismo criterio que decide qué se le muestra en el
 * portal: el proyecto no está cerrado ni cancelado y no espera la firma del acuerdo.
 *
 * Lo usa el envío desde REAPER, cuyo código vive 48 h: si el proyecto se cierra en
 * ese tiempo, el código ya no debe seguir recibiendo pistas. Sin la columna nueva
 * (`acuerdo_pendiente`) cae al respaldo, igual que `asignacionesDeMusico`.
 */
export async function asignacionAbierta(asignacionId: string): Promise<boolean> {
  try {
    const sb = supabaseAdmin();
    const completo = await sb.from("musico_asignaciones")
      .select("id, proyectos(estado, acuerdo_pendiente)").eq("id", asignacionId).maybeSingle();
    const fila = completo.error
      ? (await sb.from("musico_asignaciones").select("id, proyectos(estado)").eq("id", asignacionId).maybeSingle()).data
      : completo.data;
    const p = (fila as unknown as { proyectos: { estado: string; acuerdo_pendiente?: boolean | null } | null } | null)?.proyectos;
    return Boolean(p) && !ESTADOS_CERRADOS.includes(String(p?.estado)) && !p?.acuerdo_pendiente;
  } catch {
    return false;
  }
}

/**
 * Los músicos a los que SÍ se les puede asignar trabajo hoy.
 *
 * Filtra por `portal_activo` porque asignarle a alguien sin portal es escribir
 * una fila que nadie va a ver nunca.
 *
 * Si la consulta falla —lo más probable, antes de correr la migración, es que
 * `portal_activo` no exista— devuelve lista vacía en vez de lanzar: el bloque
 * de "Músico externo" se queda sin opciones, pero la ventana de la tarea abre
 * igual y nadie pierde acceso a lo demás.
 */
export async function musicosConPortal(): Promise<{ id: string; nombre: string; instrumentos: string[] }[]> {
  try {
    const sb = supabaseAdmin();
    const { data, error } = await sb
      .from("musicos")
      .select("id, nombre, instrumentos, portal_activo")
      .eq("activo", true)
      .eq("portal_activo", true)
      .order("nombre");
    if (error) return [];
    return (data ?? []).map((m) => ({
      id: m.id as string,
      nombre: (m.nombre as string) ?? "",
      instrumentos: (m.instrumentos as string[] | null) ?? [],
    }));
  } catch {
    return [];
  }
}
