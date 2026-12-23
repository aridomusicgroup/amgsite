import { NextRequest, NextResponse } from "next/server";
import { getMusicoId } from "@/lib/musico-auth";
import { getMusico, asignacionDeMusico, referenciaDeAsignacion } from "@/lib/musico-data";
import { tokenParaNavegador } from "@/lib/drive-oauth";
import { tipoDeAudio } from "@/lib/musico-referencia";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { correccionesAbiertas, mezclaActual } from "@/lib/musico-correccion-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Props = { params: Promise<{ id: string }> };

/**
 * Reproduce la pista de referencia de una asignación dentro del portal.
 *
 * Mismo mecanismo que el reproductor del panel de clientes
 * (`/api/cuenta/pedido/[id]/archivo`): el archivo se baja de Drive con el token
 * del servidor y se entrega con el header `Range` tal cual, que es lo que deja
 * saltar a la mitad de la canción sin bajarla entera — y lo que hace viable un
 * WAV de decenas de MB.
 *
 * Sólo se REPRODUCE aquí. La descarga del correo y del botón "Descargar" va
 * directo a Drive: una descarga completa por una función serverless tiene el
 * tope de tiempo de la función, y el archivo ya es público por diseño (es lo
 * que lleva el correo).
 *
 * Qué previo suena lo decide `referenciaDeAsignacion`, la misma regla de la
 * tarjeta: nunca se elige por un id que mande el navegador.
 */
/** La mezcla del cliente sólo se abre mientras tenga una corrección que hacer sobre ella. */
async function mezclaDeCorreccion(asig: { id: string; proyectoId: string; tareaId: string | null }) {
  const sb = supabaseAdmin();
  if (!(await correccionesAbiertas(sb, [asig.id])).has(asig.id)) return null;
  const { data: t } = asig.tareaId
    ? await sb.from("proyecto_tareas").select("es_cancion").eq("id", asig.tareaId).maybeSingle()
    : { data: null };
  return mezclaActual(sb, asig.proyectoId, t?.es_cancion ? asig.tareaId : null);
}

export async function GET(req: NextRequest, { params }: Props) {
  const musicoId = await getMusicoId();
  if (!musicoId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // Que siga teniendo portal, no sólo que traiga cookie.
  if (!(await getMusico(musicoId))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const asig = await asignacionDeMusico(musicoId, id);
  if (!asig) return NextResponse.json({ error: "Esa asignación no es tuya." }, { status: 404 });

  const archivo = new URL(req.url).searchParams.has("mezcla")
    ? await mezclaDeCorreccion(asig)
    : await referenciaDeAsignacion(musicoId, asig);
  if (!archivo) return NextResponse.json({ error: "Todavía no hay pista de referencia." }, { status: 404 });

  const cred = await tokenParaNavegador();
  if (!cred) return NextResponse.json({ error: "Almacenamiento no disponible." }, { status: 503 });

  const rango = req.headers.get("range");
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(archivo.id)}?alt=media`, {
    headers: {
      authorization: `Bearer ${cred.accessToken}`,
      ...(rango ? { range: rango } : {}),
    },
  });
  if (!res.ok || !res.body) {
    return NextResponse.json({ error: "No se pudo leer el archivo." }, { status: 502 });
  }

  const cabeceras = new Headers({
    "content-type": tipoDeAudio(archivo.archivo),
    "accept-ranges": "bytes",
    // Privado: es material de un cliente, no debe quedarse en caches de terceros.
    "cache-control": "private, max-age=0, no-store",
    "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(archivo.archivo || "referencia")}`,
  });
  for (const h of ["content-length", "content-range"]) {
    const v = res.headers.get(h);
    if (v) cabeceras.set(h, v);
  }

  return new NextResponse(res.body, { status: res.status, headers: cabeceras });
}
