import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { adminEmails } from "@/lib/supabase/auth-server";
import { registrarActividad } from "@/lib/actividad";
import { pushAEmails, destinoProyecto, conProyecto } from "@/lib/push";
import { proyectoDelPedido } from "@/lib/cuenta-cliente";
import {
  armarVista, aplicarEdicionCliente, resumirCambios, tocoTempo,
  MAX_NOTAS_PROYECTO, MAX_NOTAS_TEMA,
  type DetallesVista, type FilaProyectoDetalles, type FilaTemaDetalles, type CambiosDeUnidad, type Rechazo,
} from "@/lib/detalles-cliente";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

/** Dos guardados seguidos del cliente son uno solo para el equipo: un push cada tanto, no uno por tecla. */
const PUSH_CADA_MS = 10 * 60_000;
/** Un EP/álbum real no pasa de unas decenas de canciones; el resto del cuerpo no se procesa. */
const MAX_TEMAS_POR_GUARDADO = 60;

const COLS_PROYECTO = "titulo, tipo, estado, tonalidad, bpm, compas, fecha_entrega, responsables";
const COLS_PROYECTO_NUEVAS = "brief_cliente, campos_cliente, detalles_cliente_at, entrega_visible_cliente";
const COLS_TEMA = "id, titulo, tonalidad, bpm, compas";
const COLS_TEMA_NUEVAS = "notas_cliente, campos_cliente";

type FilaProyecto = FilaProyectoDetalles & { responsables: string[] | null };

/**
 * El proyecto con sus columnas de detalles. Si todavía no existen
 * (supabase-detalles-cliente.sql sin correr), se lee lo demás y `disponible` es
 * false: la pantalla del cliente se ve igual, solo que sin poder escribir.
 */
async function leerProyecto(sb: SB, proyectoId: string): Promise<{ fila: FilaProyecto | null; disponible: boolean }> {
  const completo = await sb.from("proyectos").select(`${COLS_PROYECTO}, ${COLS_PROYECTO_NUEVAS}`).eq("id", proyectoId).maybeSingle();
  if (!completo.error && completo.data) return { fila: completo.data as FilaProyecto, disponible: true };

  const base = await sb.from("proyectos").select("titulo, tipo, estado, tonalidad, bpm, fecha_entrega, responsables").eq("id", proyectoId).maybeSingle();
  if (!base.data) return { fila: null, disponible: false };
  return {
    fila: { compas: null, brief_cliente: null, campos_cliente: null, detalles_cliente_at: null, ...base.data } as FilaProyecto,
    disponible: false,
  };
}

/** Las canciones de un EP/álbum que el cliente ve en su avance (las mismas que `getPedidoDetalle`). */
async function leerTemas(sb: SB, proyectoId: string, disponible: boolean): Promise<FilaTemaDetalles[]> {
  const r = await sb
    .from("proyecto_tareas")
    .select(disponible ? `${COLS_TEMA}, ${COLS_TEMA_NUEVAS}` : COLS_TEMA)
    .eq("proyecto_id", proyectoId).eq("es_cancion", true).eq("visible_cliente", true)
    .order("orden", { ascending: true });
  if (r.error) return [];
  return ((r.data ?? []) as Partial<FilaTemaDetalles>[]).map((t) => ({
    id: t.id as string, titulo: (t.titulo as string) ?? "",
    tonalidad: t.tonalidad ?? null, bpm: t.bpm ?? null, compas: t.compas ?? null,
    notas_cliente: t.notas_cliente ?? null, campos_cliente: t.campos_cliente ?? null,
  }));
}

/**
 * Lo que ve el cliente de su proyecto. null si el pedido no es suyo (la misma
 * verificación de dueño que el resto del panel, con correos ligados incluidos).
 */
export async function detallesDelPedido(email: string, orderId: string): Promise<DetallesVista | null> {
  const ped = await proyectoDelPedido(email, orderId);
  if (!ped) return null;
  const sb = supabaseAdmin();
  const { fila, disponible } = await leerProyecto(sb, ped.proyectoId);
  if (!fila) return null;
  return armarVista({ proyecto: fila, temas: await leerTemas(sb, ped.proyectoId, disponible), disponible });
}

export type ResultadoGuardado =
  | { ok: true; vista: DetallesVista; rechazados: (Rechazo & { tema: string | null })[]; guardados: number }
  | { ok: false; status: number; error: string };

const numero = (v: number | string | null): number | null => {
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Solo los campos que se conocen: el cuerpo viene del navegador y no se confía en él. */
function soloCampos(crudo: unknown, permitidos: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!crudo || typeof crudo !== "object") return out;
  for (const k of permitidos) if (k in (crudo as Record<string, unknown>)) out[k] = (crudo as Record<string, unknown>)[k];
  return out;
}

/**
 * Guarda lo que el cliente llenó. Cada campo pasa por las reglas de
 * `aplicarEdicionCliente`: el que ya puso el estudio, o ya no se puede cambiar,
 * se rechaza sin tumbar el resto.
 */
export async function guardarDetallesDelCliente(d: {
  email: string;
  orderId: string;
  proyecto?: unknown;
  temas?: unknown;
}): Promise<ResultadoGuardado> {
  const ped = await proyectoDelPedido(d.email, d.orderId);
  if (!ped) return { ok: false, status: 404, error: "Pedido no encontrado." };

  const sb = supabaseAdmin();
  const { fila, disponible } = await leerProyecto(sb, ped.proyectoId);
  if (!fila) return { ok: false, status: 404, error: "Pedido no encontrado." };
  if (!disponible) return { ok: false, status: 503, error: "Esta sección todavía no está disponible. Escríbenos por WhatsApp." };

  const temas = await leerTemas(sb, ped.proyectoId, disponible);
  const antes = armarVista({ proyecto: fila, temas, disponible });
  const ahora = new Date().toISOString();
  const unidades: CambiosDeUnidad[] = [];
  const rechazados: (Rechazo & { tema: string | null })[] = [];

  // ── El proyecto ──────────────────────────────────────────────────────────
  if (d.proyecto) {
    // En un EP/álbum (o un tipo sin tempo) el proyecto solo lleva comentarios.
    const campos = antes.proyecto.campos.length ? ["tonalidad", "bpm", "compas", "notas"] : ["notas"];
    const r = aplicarEdicionCliente({
      actual: {
        tonalidad: fila.tonalidad, bpm: numero(fila.bpm), compas: fila.compas,
        notas: fila.brief_cliente, camposCliente: fila.campos_cliente ?? [],
      },
      estado: fila.estado, cambios: soloCampos(d.proyecto, campos), maxNotas: MAX_NOTAS_PROYECTO,
    });
    rechazados.push(...r.rechazados.map((x) => ({ ...x, tema: null })));
    if (r.cambios.length) {
      const { notas, ...resto } = r.patch;
      const { error } = await sb.from("proyectos").update({
        ...resto,
        ...("notas" in r.patch ? { brief_cliente: notas } : {}),
        campos_cliente: r.camposCliente,
        detalles_cliente_at: ahora,
        updated_at: ahora,
      }).eq("id", ped.proyectoId);
      if (error) {
        console.error("[detalles-cliente] proyecto:", error.message);
        return { ok: false, status: 500, error: "No pudimos guardar tus detalles. Escríbenos por WhatsApp." };
      }
      unidades.push({ titulo: null, cambios: r.cambios });
    }
  }

  // ── Las canciones (EP/álbum) ─────────────────────────────────────────────
  if (Array.isArray(d.temas) && antes.esAlbum) {
    const porId = new Map(temas.map((t) => [t.id, t]));
    for (const crudo of d.temas.slice(0, MAX_TEMAS_POR_GUARDADO)) {
      const id = String((crudo as { id?: unknown })?.id ?? "");
      const tema = porId.get(id); // un id que no es de ESTE proyecto se ignora
      if (!tema) continue;
      const r = aplicarEdicionCliente({
        actual: {
          tonalidad: tema.tonalidad, bpm: numero(tema.bpm), compas: tema.compas,
          notas: tema.notas_cliente, camposCliente: tema.campos_cliente ?? [],
        },
        estado: fila.estado, cambios: soloCampos(crudo, ["tonalidad", "bpm", "compas", "notas"]), maxNotas: MAX_NOTAS_TEMA,
      });
      rechazados.push(...r.rechazados.map((x) => ({ ...x, tema: tema.titulo })));
      if (!r.cambios.length) continue;
      const { notas, ...resto } = r.patch;
      const { error } = await sb.from("proyecto_tareas").update({
        ...resto,
        ...("notas" in r.patch ? { notas_cliente: notas } : {}),
        campos_cliente: r.camposCliente,
      }).eq("id", tema.id);
      if (error) {
        console.error("[detalles-cliente] tema:", error.message);
        return { ok: false, status: 500, error: "No pudimos guardar los detalles de una canción. Escríbenos por WhatsApp." };
      }
      unidades.push({ titulo: tema.titulo, cambios: r.cambios });
    }
    // Tocar una canción también cuenta como "el cliente actualizó su proyecto".
    if (unidades.some((u) => u.titulo !== null) && !unidades.some((u) => u.titulo === null)) {
      await sb.from("proyectos").update({ detalles_cliente_at: ahora }).eq("id", ped.proyectoId);
    }
  }

  const guardados = unidades.reduce((n, u) => n + u.cambios.length, 0);
  if (guardados > 0) {
    await avisarAlEquipo(sb, {
      proyectoId: ped.proyectoId, titulo: fila.titulo, email: d.email, unidades,
      responsables: fila.responsables ?? [], ultimoAviso: fila.detalles_cliente_at,
    });
  }

  const vista = (await detallesDelPedido(d.email, d.orderId)) ?? antes;
  return { ok: true, vista, rechazados, guardados };
}

/** Bitácora siempre; push al equipo cuando hace rato que el cliente no tocaba nada. Nunca tumba el guardado. */
async function avisarAlEquipo(sb: SB, d: {
  proyectoId: string; titulo: string | null; email: string; unidades: CambiosDeUnidad[];
  responsables: string[]; ultimoAviso: string | null;
}) {
  try {
    const resumen = resumirCambios(d.unidades);
    const nombre = d.titulo ?? "su proyecto";
    await registrarActividad(sb, {
      tipo: "cliente_detalles",
      titulo: `El cliente actualizó los detalles de “${nombre}”: ${resumen}`,
      actor: d.email,
      proyecto_id: d.proyectoId,
      // El texto completo de los comentarios queda aquí: la columna solo guarda el último.
      meta: {
        cambios: d.unidades.map((u) => ({
          tema: u.titulo,
          cambios: u.cambios.map((c) => ({ ...c, despues: typeof c.despues === "string" ? c.despues.slice(0, 600) : c.despues })),
        })),
      },
    });

    const reciente = d.ultimoAviso && Date.now() - new Date(d.ultimoAviso).getTime() < PUSH_CADA_MS;
    if (reciente) return;
    let correosResp: (string | null)[] = [];
    if (d.responsables.length) {
      const { data: eq } = await sb.from("equipo").select("email").in("id", d.responsables);
      correosResp = ((eq ?? []) as { email: string | null }[]).map((e) => e.email);
    }
    const hint = tocoTempo(d.unidades) ? " · si ya abriste la sesión en REAPER, ponle el tempo a mano" : "";
    await pushAEmails(sb, [...correosResp, ...adminEmails()], {
      titulo: "📝 El cliente agregó detalles",
      cuerpo: conProyecto(d.titulo, `${resumen}${hint}`),
      url: destinoProyecto(d.proyectoId),
    });
  } catch (e) {
    console.error("[detalles-cliente] aviso:", e);
  }
}
