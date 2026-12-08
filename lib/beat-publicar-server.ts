import "server-only";
import { carpetaDelProyecto } from "@/lib/proyecto-carpeta";
import { compartirConCorreo, hacerPublico } from "@/lib/drive-oauth";
import { cuentaServicioEmail } from "@/lib/drive-api";
import { archivosDeEntrega, carpetasDeEntrega } from "@/lib/beat-proyecto-drive";
import { fetchBeatFromBeatStars, type FetchedBeat } from "@/lib/beats-fetch";
import { getBeatMeta } from "@/lib/beat-drive";
import { urlCarpeta } from "@/lib/beat-carpetas";
import { esOriginal } from "@/lib/catalog";
import { registrarActividad, nombreDeActor } from "@/lib/actividad";
import { efectosDeTareaCompletada } from "@/lib/tarea-completar";
import rawBeats from "@/data/beats-beatstars.json";
import {
  carpetaPaquete, esBeatDeCanal, formatosFaltantes, siguePorPublicar, validarFicha,
  FORMATOS_BEAT, type FormatoEntrega,
} from "@/lib/beat-proyecto";

/**
 * "Por publicar": los beats para canal que todavía no están en la tienda.
 *
 * El borrador ES el proyecto: no hay tabla aparte. Al pegar el link de
 * BeatStars se crea el beat con la carpeta y los datos del proyecto, y el
 * proyecto queda ligado en `proyectos.beat_id` (supabase-beat-id.sql).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

const ETIQUETAS_SUGERIDAS = 5;
const MAX_SIN_AUDIO = 10;
const MAX_OCULTOS = 100;

export interface RenderDeBeat {
  estado: string;
  error: string | null;
}

export interface BeatPorPublicar {
  proyectoId: string;
  folio: string | null;
  titulo: string;
  bpm: number | null;
  tonalidad: string | null;
  reaperListo: boolean;
  carpetaUrl: string | null;
  archivos: Partial<Record<FormatoEntrega, number>> | null;
  renders: { entregables: RenderDeBeat | null; stems: RenderDeBeat | null };
  /** Carpeta BEATSTARS en la compu del estudio, si ya hubo un render. */
  paquete: string | null;
  /** Publicado pero oculto: BeatStars todavía convierte el audio. */
  esperandoAudio: boolean;
}

export interface ListaPorPublicar {
  beats: BeatPorPublicar[];
  /** Las etiquetas que más se repiten en el catálogo. */
  etiquetas: string[];
  faltaSql: boolean;
}

const COLUMNAS = "id, folio, titulo, estado, bpm, tonalidad, drive_folder_id, reaper_creado";

interface FilaProyecto {
  id: string;
  folio: string | null;
  titulo: string;
  estado: string;
  bpm: number | null;
  tonalidad: string | null;
  drive_folder_id: string | null;
  reaper_creado: boolean | null;
  beat_id?: string | null;
}

function etiquetasFrecuentes(): string[] {
  const cuenta = new Map<string, number>();
  for (const b of rawBeats as Array<{ tags?: string[] }>) {
    for (const t of b.tags ?? []) cuenta.set(t.toLowerCase(), (cuenta.get(t.toLowerCase()) ?? 0) + 1);
  }
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, ETIQUETAS_SUGERIDAS).map(([t]) => t);
}

export async function listarPorPublicar(sb: SB): Promise<ListaPorPublicar> {
  const consulta = (cols: string) =>
    sb.from("proyectos").select(cols).eq("clase", "produccion").eq("tipo", "beat").neq("estado", "cancelado")
      .order("created_at", { ascending: false });

  // Sin supabase-beat-id.sql la columna no existe: se lista igual y se avisa.
  let r = await consulta(`${COLUMNAS}, beat_id`);
  const faltaSql = Boolean(r.error && /beat_id/i.test(r.error.message));
  if (faltaSql) r = await consulta(COLUMNAS);
  if (r.error) throw new Error(r.error.message);
  const proyectos = (r.data ?? []) as FilaProyecto[];

  const ligados = proyectos.map((p) => p.beat_id).filter((x): x is string => Boolean(x));
  const { data: filas } = ligados.length
    ? await sb.from("beats").select("id, active, hls_url").in("id", ligados)
    : { data: [] };
  const porBeat = new Map(
    ((filas ?? []) as { id: string; active: boolean; hls_url: string | null }[]).map((f) => [f.id, f]),
  );

  const pendientes = proyectos.flatMap((p) => {
    const beatId = p.beat_id ?? null;
    const fila = beatId ? porBeat.get(beatId) : undefined;
    const existe = Boolean(beatId && (fila || esOriginal(beatId)));
    const esperandoAudio = Boolean(beatId && fila && fila.active === false && !fila.hls_url && !esOriginal(beatId));
    const pendiente = siguePorPublicar({ estado: p.estado, beatId, driveFolderId: p.drive_folder_id }, existe);
    return pendiente || esperandoAudio ? [{ p, esperandoAudio }] : [];
  });

  const ids = pendientes.map(({ p }) => p.id);
  const { data: jobs } = ids.length
    ? await sb.from("render_jobs").select("proyecto_id, tipo, estado, error, archivos")
        .in("proyecto_id", ids).in("tipo", ["entregables", "stems"]).order("created_at", { ascending: false })
    : { data: [] };
  const lista = (jobs ?? []) as { proyecto_id: string; tipo: string; estado: string; error: string | null; archivos: unknown }[];

  const beats = await Promise.all(
    pendientes.map(async ({ p, esperandoAudio }): Promise<BeatPorPublicar> => {
      const suyos = lista.filter((j) => j.proyecto_id === p.id);
      const ultimo = (tipo: string): RenderDeBeat | null => {
        const j = suyos.find((x) => x.tipo === tipo);
        return j ? { estado: j.estado, error: j.error } : null;
      };
      return {
        proyectoId: p.id,
        folio: p.folio,
        titulo: p.titulo,
        bpm: p.bpm,
        tonalidad: p.tonalidad,
        reaperListo: p.reaper_creado === true,
        carpetaUrl: p.drive_folder_id ? urlCarpeta(p.drive_folder_id) : null,
        archivos: p.drive_folder_id ? await archivosDeEntrega(p.drive_folder_id).catch(() => null) : null,
        renders: { entregables: ultimo("entregables"), stems: ultimo("stems") },
        paquete: suyos.map((j) => carpetaPaquete(j.archivos)).find(Boolean) ?? null,
        esperandoAudio,
      };
    }),
  );

  return { beats, etiquetas: etiquetasFrecuentes(), faltaSql };
}

export interface PedidoPublicar {
  proyectoId: string;
  link: string;
  bpm: unknown;
  key: unknown;
  genre: unknown;
  /** "Publicar aunque falten archivos". */
  sinArchivos: boolean;
  /** "Sí, ese beat que ya está en la tienda es el de este proyecto". */
  confirmarLigar: boolean;
  actor: string;
}

export type ResultadoPublicar =
  | { ok: true; titulo: string; ligado: boolean; oculto: boolean; aviso: string | null }
  | { ok: false; status: number; error: string; faltan?: FormatoEntrega[]; yaEnTienda?: boolean };

const fallo = (status: number, error: string, faltan?: FormatoEntrega[]): ResultadoPublicar =>
  ({ ok: false, status, error, faltan });

/** Carpeta de entrega con enlace, y visible para la cuenta que arma las descargas. */
async function abrirEntrega(carpetaBeat: string) {
  const carpetas = await carpetasDeEntrega(carpetaBeat);
  if (!carpetas || !(await hacerPublico(carpetas.entrega))) return null;
  const sa = cuentaServicioEmail();
  if (sa && !(await compartirConCorreo(carpetas.entrega, sa))) return null;
  return carpetas;
}

export async function publicarBeatDeProyecto(sb: SB, pedido: PedidoPublicar): Promise<ResultadoPublicar> {
  const { data: proy } = await sb.from("proyectos").select("id, titulo, clase, tipo").eq("id", pedido.proyectoId).maybeSingle();
  if (!proy || !esBeatDeCanal(proy)) return fallo(404, "Ese proyecto no es un beat para canal.");

  let beat: FetchedBeat;
  try {
    beat = await fetchBeatFromBeatStars(pedido.link);
  } catch (e) {
    return fallo(400, e instanceof Error ? e.message : "No se pudo leer el link de BeatStars.");
  }

  const carpetaBeat = await carpetaDelProyecto(sb, proy.id);
  if (!carpetaBeat) return fallo(503, "No se pudo usar Google Drive. Revisa que siga conectado.");
  const faltan = formatosFaltantes(await archivosDeEntrega(carpetaBeat));

  const { data: fila } = await sb.from("beats").select("id, active, hls_url").eq("id", beat.id).maybeSingle();
  const yaEnTienda = Boolean(fila) || esOriginal(beat.id);
  // Pegar por error el link de un beat viejo le colgaría los archivos de este proyecto.
  if (yaEnTienda && !pedido.confirmarLigar) {
    return { ok: false, status: 409, error: `Ese link es de «${beat.title}», que ya está en la tienda.`, yaEnTienda: true };
  }

  const resultado = yaEnTienda
    ? await ligarExistente(sb, { beat, carpetaBeat, faltan, actor: pedido.actor })
    : await crearBeat(sb, { beat, carpetaBeat, faltan, pedido });
  if (!resultado.ok) return resultado;

  const { error: eLiga } = await sb.from("proyectos").update({ beat_id: beat.id }).eq("id", proy.id);
  await palomearSubida(sb, proy.id, pedido.actor);

  try {
    await registrarActividad(sb, {
      tipo: "beat_visibilidad",
      titulo: `${await nombreDeActor(sb, pedido.actor)} publicó el beat "${beat.title}"`,
      actor: pedido.actor, proyecto_id: proy.id, entidad: "beat", entidad_id: beat.id, entidad_nombre: beat.title,
    });
  } catch { /* bitácora best-effort */ }

  if (!eLiga) return resultado;
  return { ...resultado, aviso: "El beat quedó en la tienda, pero falta correr supabase-beat-id.sql para sacar el proyecto de esta lista." };
}

/** El beat ya estaba en el catálogo: sólo se liga, sin pisar una carpeta que ya entrega. */
async function ligarExistente(
  sb: SB,
  d: { beat: FetchedBeat; carpetaBeat: string; faltan: FormatoEntrega[]; actor: string },
): Promise<ResultadoPublicar> {
  const meta = await getBeatMeta(d.beat.id);
  let aviso: string | null = null;

  if (!meta?.driveFolderId && d.faltan.length < FORMATOS_BEAT.length) {
    const carpetas = await abrirEntrega(d.carpetaBeat);
    if (!carpetas) return fallo(502, "No se pudo compartir la carpeta de entrega en Drive.");
    const { error } = await sb.from("beat_carpetas").upsert(
      {
        beat_id: d.beat.id, drive_folder_id: carpetas.entrega, drive_subfolders: carpetas.subfolders,
        asignado_por: d.actor, updated_at: new Date().toISOString(),
      },
      { onConflict: "beat_id" },
    );
    if (error) aviso = `Quedó ligado, pero no se pudo asignar la carpeta de entrega: ${error.message}`;
  }
  return { ok: true, titulo: d.beat.title, ligado: true, oculto: false, aviso };
}

async function crearBeat(
  sb: SB,
  d: { beat: FetchedBeat; carpetaBeat: string; faltan: FormatoEntrega[]; pedido: PedidoPublicar },
): Promise<ResultadoPublicar> {
  const { beat, pedido } = d;
  const ficha = validarFicha(pedido.bpm, pedido.key);
  if (!ficha.ok) return fallo(400, ficha.error);
  if (d.faltan.length && !pedido.sinArchivos) {
    return fallo(409, `En Drive todavía no hay ${d.faltan.join(", ")}.`, d.faltan);
  }

  const carpetas = await abrirEntrega(d.carpetaBeat);
  if (!carpetas) return fallo(502, "No se pudo compartir la carpeta de entrega en Drive. El beat no se publicó.");

  const oculto = !beat.hlsUrl;
  const { error } = await sb.from("beats").upsert(
    {
      id: beat.id, title: beat.title, bpm: ficha.bpm, key: ficha.key,
      genres: [String(pedido.genre || "").trim() || "LATIN"],
      price: beat.price, plays: 0, likes: 0, tags: beat.tags,
      artwork_url: beat.artworkUrl, artwork_large: beat.artworkLarge, preview_url: null,
      hls_url: beat.hlsUrl, waveform_url: beat.waveformUrl, beatstars_url: beat.beatstarsUrl,
      drive_folder_id: carpetas.entrega, drive_subfolders: carpetas.subfolders,
      // Sin audio, el play de la tienda mandaría a BeatStars: se espera a que suene.
      active: !oculto,
    },
    { onConflict: "id" },
  );
  if (error) return fallo(500, error.message);

  await sb.from("proyectos").update({ bpm: ficha.bpm, tonalidad: ficha.key }).eq("id", pedido.proyectoId);
  return { ok: true, titulo: beat.title, ligado: false, oculto, aviso: null };
}

/**
 * Pegar el link cumple "Beatstars" y "Links al admin" de la tarea "Subir beat".
 * La tarea completa sólo se palomea si no le queda nada (YouTube suele faltar).
 */
async function palomearSubida(sb: SB, proyectoId: string, actor: string) {
  const { data: tarea } = await sb.from("proyecto_tareas")
    .select("id, titulo, hecho, visible_cliente").eq("proyecto_id", proyectoId).ilike("titulo", "subir beat").limit(1).maybeSingle();
  if (!tarea) return;

  const { data: subs } = await sb.from("proyecto_subtareas").select("id, titulo, hecho").eq("tarea_id", tarea.id);
  const todas = (subs ?? []) as { id: string; titulo: string; hecho: boolean }[];
  const cumplidas = todas.filter((s) => ["beatstars", "links al admin"].includes(s.titulo.trim().toLowerCase()));
  if (cumplidas.length) {
    await sb.from("proyecto_subtareas").update({ hecho: true }).in("id", cumplidas.map((s) => s.id));
  }

  const quedan = todas.filter((s) => !s.hecho && !cumplidas.some((c) => c.id === s.id));
  if (quedan.length || tarea.hecho) return;
  await sb.from("proyecto_tareas").update({ hecho: true, completado_at: new Date().toISOString() }).eq("id", tarea.id);
  await efectosDeTareaCompletada(sb, {
    tareaId: tarea.id, proyectoId, titulo: tarea.titulo, visibleCliente: tarea.visible_cliente, actor,
  });
}

/**
 * Muestra en la tienda los beats que se publicaron antes de que BeatStars
 * terminara de convertir el audio. Devuelve cuántos activó.
 *
 * Sólo toca los ligados a un proyecto (los que este flujo dejó ocultos): un beat
 * escondido a mano o el de una exclusiva vendida se queda como está.
 */
export async function activarBeatsConAudio(sb: SB): Promise<number> {
  const { data } = await sb.from("beats").select("id").eq("active", false).is("hls_url", null).limit(MAX_OCULTOS);
  const sinAudio = ((data ?? []) as { id: string }[]).map((b) => b.id).filter((id) => !esOriginal(id));
  if (!sinAudio.length) return 0;

  const { data: ligados } = await sb.from("proyectos").select("beat_id").in("beat_id", sinAudio);
  const esperando = [...new Set(((ligados ?? []) as { beat_id: string }[]).map((p) => p.beat_id))].slice(0, MAX_SIN_AUDIO);

  let activados = 0;
  for (const id of esperando) {
    const fresco = await fetchBeatFromBeatStars(id).catch(() => null);
    if (!fresco?.hlsUrl) continue;
    const { error } = await sb.from("beats").update({
      hls_url: fresco.hlsUrl, waveform_url: fresco.waveformUrl,
      artwork_url: fresco.artworkUrl, artwork_large: fresco.artworkLarge, price: fresco.price, active: true,
    }).eq("id", id);
    if (!error) activados++;
  }
  return activados;
}
