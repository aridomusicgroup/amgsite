import { NextRequest, NextResponse } from "next/server";
import { getProduccionEmail, getFullAdminEmail } from "@/lib/supabase/auth-server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { registrarActividad, nombresPorId, nombreDeActor } from "@/lib/actividad";
import { pushAResponsables, contextoProyecto, conProyecto, destinoTarea } from "@/lib/push";
import { pasoDeTitulo } from "@/lib/pasos-entrega";
import type { EntregaLista } from "@/lib/entrega";
import { efectosDeTareaCompletada } from "@/lib/tarea-completar";
import { anclarCarpeta } from "@/lib/carpeta-reaper";
import { limpiarCompas } from "@/lib/compas";
import { camposTrasCambioDelEquipo } from "@/lib/detalles-cliente";
import { preguntaTrasPalomear, pagoParaQuienPalomeo } from "@/lib/pago-grabacion";
import type { PreguntaPago } from "@/lib/pago-grabacion-tipos";
import { preguntaPrevioCliente } from "@/lib/previo-cliente";
import type { PreguntaPrevio } from "@/lib/previo-cliente-tipos";

export const dynamic = "force-dynamic";

/** Persiste el nuevo orden de las tareas (array de ids ya ordenado). En paralelo. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function reordenarTareas(sb: any, ids: unknown) {
  const clean = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  if (!clean.length) return NextResponse.json({ error: "Orden inválido." }, { status: 400 });
  await Promise.all(clean.map((id, i) => sb.from("proyecto_tareas").update({ orden: i }).eq("id", id)));
  return NextResponse.json({ ok: true });
}

// ── Agregar una tarea a un proyecto ──
export async function POST(req: NextRequest) {
  if (!(await getProduccionEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const proyectoId = String(b.proyecto_id || "").trim();
  const titulo = String(b.titulo || "").trim();
  if (!proyectoId || !titulo) return NextResponse.json({ error: "Faltan datos (proyecto o título)." }, { status: 400 });

  const sb = supabaseAdmin();
  const { data: ult } = await sb.from("proyecto_tareas").select("orden").eq("proyecto_id", proyectoId).order("orden", { ascending: false }).limit(1);
  const orden = (Number(ult?.[0]?.orden) || 0) + 1;

  // Si el proyecto está en revisión, la tarea nueva pertenece a la ronda en curso.
  const { data: proy } = await sb.from("proyectos").select("estado, revision_actual").eq("id", proyectoId).single();
  const revision = proy?.estado === "revision" ? Number(proy?.revision_actual) || 0 : 0;

  const fila: Record<string, unknown> = {
    proyecto_id: proyectoId, titulo, responsable_id: b.responsable_id || null, fecha: b.fecha || null, hecho: false, orden, revision,
  };
  // "Subir a Drive" escrito a mano también es el paso de entrega. Sin la
  // columna `paso` (SQL sin correr) se guarda igual, sin la marca.
  const paso = pasoDeTitulo(titulo);
  let { data: ins, error } = await sb.from("proyecto_tareas").insert(paso ? { ...fila, paso } : fila).select("id").single();
  if (error && paso) ({ data: ins, error } = await sb.from("proyecto_tareas").insert(fila).select("id").single());
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Bitácora: tarea agregada (con responsable si lo trae)
  try {
    const quien = await nombreDeActor(sb, await getProduccionEmail());
    let resTxt = "";
    if (b.responsable_id) {
      const nombres = await nombresPorId(sb, [b.responsable_id]);
      resTxt = ` · para ${nombres[b.responsable_id] || "—"}`;
    }
    await registrarActividad(sb, {
      tipo: "tarea_creada",
      titulo: `${quien} agregó la tarea “${titulo}”${resTxt}`,
      proyecto_id: proyectoId, tarea_id: ins?.id ?? null,
      meta: { responsable_id: b.responsable_id || null },
    });
    if (b.responsable_id) {
      const ctx = await contextoProyecto(sb, proyectoId);
      await pushAResponsables(sb, [b.responsable_id], {
        titulo: "Nueva tarea",
        cuerpo: conProyecto(ctx.titulo, `Te asignaron: ${titulo}`),
        // Al proyecto NO: a la tarea. Abre su ventana con el resplandor puesto.
        url: ins?.id ? destinoTarea(ins.id as string) : ctx.url,
      });
    }
  } catch { /* bitácora best-effort */ }

  return NextResponse.json({ ok: true });
}

// ── Marcar hecho / editar una tarea ──
export async function PATCH(req: NextRequest) {
  const email = await getProduccionEmail();
  if (!email) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const sb = supabaseAdmin();

  // Reordenar: el cliente manda el array completo de ids ya ordenado (optimista).
  if (Array.isArray(b.orden_ids)) {
    return reordenarTareas(sb, b.orden_ids);
  }

  const id = String(b.id || "").trim();
  if (!id) return NextResponse.json({ error: "Falta el id de la tarea." }, { status: 400 });

  const patch: Record<string, unknown> = {};
  if ("hecho" in b) {
    patch.hecho = Boolean(b.hecho);
    patch.completado_at = b.hecho ? new Date().toISOString() : null; // sella/limpia para medir rendimiento
  }
  if (b.titulo && String(b.titulo).trim()) patch.titulo = String(b.titulo).trim();
  if ("responsable_id" in b) patch.responsable_id = b.responsable_id || null;
  if ("notas" in b) patch.notas = b.notas ? String(b.notas) : null;
  if ("fecha" in b) patch.fecha = b.fecha || null;
  if ("link_post" in b) patch.link_post = b.link_post ? String(b.link_post) : null;
  if ("visible_cliente" in b) patch.visible_cliente = Boolean(b.visible_cliente);
  // Tonalidad y BPM por tema (EP/álbum). Vacío = sin dato; un BPM fuera de
  // 20-400 no se guarda (es el mismo rango que exige el previo para músico).
  const ficha: Record<string, unknown> = {};
  if ("tonalidad" in b) ficha.tonalidad = String(b.tonalidad ?? "").trim().slice(0, 12) || null;
  if ("bpm" in b) {
    const n = Math.round(Number(b.bpm));
    ficha.bpm = Number.isFinite(n) && n >= 20 && n <= 400 ? n : null;
  }
  if ("compas" in b) ficha.compas = limpiarCompas(b.compas);
  if (Object.keys(patch).length === 0 && Object.keys(ficha).length === 0) {
    return NextResponse.json({ error: "Nada que actualizar." }, { status: 400 });
  }

  // Estado previo: para registrar SOLO asignación/completado (no el autoguardado de notas)
  const { data: prev } = await sb.from("proyecto_tareas")
    .select("titulo, responsable_id, hecho, proyecto_id, visible_cliente, es_cancion").eq("id", id).single();
  // Sólo un tema de EP/álbum lleva su propia tonalidad y BPM; en lo demás
  // viven en el proyecto (Editar proyecto).
  if (prev?.es_cancion) Object.assign(patch, ficha);
  // Igual que en el proyecto: lo que el equipo cambie de una canción deja de ser "del
  // cliente". Sin supabase-detalles-cliente.sql no hay columna y no se hace nada.
  if (prev?.es_cancion && Object.keys(ficha).length) {
    const { data: delCliente, error: errCliente } = await sb.from("proyecto_tareas").select("tonalidad, bpm, compas, campos_cliente").eq("id", id).maybeSingle();
    if (!errCliente && delCliente) {
      const campos = camposTrasCambioDelEquipo({
        camposCliente: (delCliente.campos_cliente as string[] | null) ?? [],
        actual: { tonalidad: delCliente.tonalidad ?? null, bpm: delCliente.bpm == null ? null : Number(delCliente.bpm), compas: delCliente.compas ?? null },
        patch: ficha,
      });
      if (campos) patch.campos_cliente = campos;
    }
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Tonalidad y BPM sólo se guardan en los temas de un EP o álbum." }, { status: 400 });
  }
  // Un TEMA de EP con carpeta en disco: anclarla antes de renombrarlo, o el
  // script del estudio la pierde. La pregunta de si se renombra la hace la
  // ventana de la tarea al cerrarse (aquí llega cada 0.7 s mientras se escribe).
  if (patch.titulo && String(patch.titulo).trim() !== String(prev?.titulo ?? "").trim()) {
    await anclarCarpeta(sb, "proyecto_tareas", id, prev?.titulo as string, patch.titulo as string);
  }
  let { error } = await sb.from("proyecto_tareas").update(patch).eq("id", id);
  // Sin supabase-compas.sql todavía: se guarda lo demás, no se pierde el autoguardado entero.
  if (error && "compas" in patch && /compas/i.test(error.message)) {
    const { compas: _c, ...sinCompas } = patch;
    void _c;
    ({ error } = Object.keys(sinCompas).length
      ? await sb.from("proyecto_tareas").update(sinCompas).eq("id", id)
      : { error: null });
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // ¿Con esto ya sólo falta subir a Drive? Entonces el navegador abre el cuadro
  // de entrega (Entregables + Stems). Se revisa con CUALQUIER palomeo, no sólo
  // el de "Aprobada": la última tarea pendiente puede ser otra.
  let entrega: EntregaLista | null = null;
  let estado: string | null = null;
  if (patch.hecho === true && !prev?.hecho) {
    // Subtareas, columna (Cola → Producción → En revisión), entrega y aviso al
    // cliente: lo mismo que cuando el portal de músicos palomea "Grabar X".
    ({ estado, entrega } = await efectosDeTareaCompletada(sb, {
      tareaId: id,
      proyectoId: (prev?.proyecto_id as string | null) ?? null,
      titulo: (patch.titulo as string) || (prev?.titulo as string) || "una tarea",
      visibleCliente: (prev?.visible_cliente as boolean | null) ?? null,
      actor: email,
    }));
  }

  // "Grabar Charchetas" palomeada: ¿ya se le pagó al músico? (ver lib/pago-grabacion)
  let pagoMusico: PreguntaPago | null = null;
  if (patch.hecho === true && !prev?.hecho && !prev?.es_cancion) {
    const titulo = (patch.titulo as string) || (prev?.titulo as string) || null;
    pagoMusico = await pagoParaQuienPalomeo(
      sb,
      await preguntaTrasPalomear(sb, { proyectoId: (prev?.proyecto_id as string | null) ?? null, temaId: null, titulo }),
      { esAdmin: Boolean(await getFullAdminEmail()), quien: `${await nombreDeActor(sb, email)} palomeó “${titulo}”` },
    );
  }

  // "Mezclar" o "Masterizar" palomeada: ¿se le manda un previo al cliente?
  let previoCliente: PreguntaPrevio | null = null;
  if (patch.hecho === true && !prev?.hecho && !prev?.es_cancion) {
    previoCliente = await preguntaPrevioCliente(sb, {
      proyectoId: (prev?.proyecto_id as string | null) ?? null,
      temaId: null,
      titulo: (patch.titulo as string) || (prev?.titulo as string) || null,
    });
  }

  // Bitácora: asignación y completado/reapertura (ignora ediciones de notas)
  try {
    const tareaTitulo = (patch.titulo as string) || (prev?.titulo as string) || "tarea";
    const proyId = (prev?.proyecto_id as string) ?? null;
    let quien: string | null = null;
    if ("responsable_id" in patch && (patch.responsable_id ?? null) !== (prev?.responsable_id ?? null)) {
      quien = await nombreDeActor(sb, email);
      const nombres = await nombresPorId(sb, [patch.responsable_id as string | null]);
      const dest = patch.responsable_id ? (nombres[patch.responsable_id as string] || "—") : "nadie";
      await registrarActividad(sb, {
        tipo: "tarea_asignada",
        titulo: `${quien} asignó la tarea “${tareaTitulo}” a ${dest}`,
        actor: email, proyecto_id: proyId, tarea_id: id,
        meta: { responsable_id: patch.responsable_id ?? null },
      });
      if (patch.responsable_id) {
        const ctx = await contextoProyecto(sb, proyId);
        await pushAResponsables(sb, [patch.responsable_id as string], {
          titulo: "Tarea asignada",
          cuerpo: conProyecto(ctx.titulo, `Te asignaron: ${tareaTitulo}`),
          url: destinoTarea(id),
        });
      }
    }
    if ("hecho" in patch && Boolean(patch.hecho) !== Boolean(prev?.hecho)) {
      quien = quien ?? (await nombreDeActor(sb, email));
      await registrarActividad(sb, {
        tipo: patch.hecho ? "tarea_completada" : "tarea_reabierta",
        titulo: patch.hecho
          ? `${quien} completó la tarea “${tareaTitulo}” ✅`
          : `${quien} reabrió la tarea “${tareaTitulo}”`,
        actor: email, proyecto_id: proyId, tarea_id: id,
      });
    }
  } catch { /* bitácora best-effort */ }

  return NextResponse.json({ ok: true, entrega, estado, pagoMusico, previoCliente });
}

// ── Borrar una tarea ──
export async function DELETE(req: NextRequest) {
  if (!(await getProduccionEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const id = String(b.id || new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "Falta el id de la tarea." }, { status: 400 });

  const sb = supabaseAdmin();
  const { error } = await sb.from("proyecto_tareas").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
