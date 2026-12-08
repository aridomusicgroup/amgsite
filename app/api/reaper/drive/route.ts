import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { carpetaDelProyecto } from "@/lib/proyecto-carpeta";
import { buscarOCrearCarpeta, tokenParaNavegador, diagnosticoDrive } from "@/lib/drive-oauth";
import { alarmaDrive } from "@/lib/drive-alarma";
import { esCadenaStems, sufijoCarpetaStems, type CadenaStems } from "@/lib/render-opciones";
import { destinoDeBeat, esBeatDeCanal } from "@/lib/beat-proyecto";
import { asegurarRuta } from "@/lib/beat-proyecto-drive";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Le dice al script local DÓNDE subir un render y le presta un token para
 * hacerlo.
 *
 * Por qué así y no subiendo desde aquí: los archivos están en el disco de la
 * máquina con REAPER, y un WAV de entregables pesa ~85 MB — pasarlo por Vercel
 * sería lento y toparía con los límites de payload. El script sube directo a
 * Google con un token de una hora, y esta ruta se queda con la única parte que
 * sí debe vivir en el servidor: resolver la carpeta (misma estructura que usa
 * el resto del panel) sin repartir las credenciales de Google por ahí.
 *
 * Estructura que devuelve, espejo de la del disco:
 *   Clientes ARIDO / {cliente} / {folio} — {título} / [canción] / PREVIOS
 *                                                               / ENTREGABLES
 *                                                               / ENTREGABLES/{nombre} STEMS
 */
export async function POST(req: NextRequest) {
  // Secreto propio, no el CRON_SECRET: ese está guardado como "Secret" en
  // Vercel y no se puede volver a leer, así que compartirlo con la máquina
  // local obligaría a rotarlo y a arriesgar los crons que ya dependen de él.
  const secret = process.env.REAPER_SECRET;
  // A diferencia de las rutas de cron, aquí NO se permite pasar sin secreto:
  // esta entrega un token de escritura en Drive.
  if (!secret) return NextResponse.json({ error: "Falta REAPER_SECRET" }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const b = await req.json().catch(() => ({}));

  // Token pelón, sin armar carpetas: lo pide el script cuando va a BAJAR un
  // archivo (la pista que subió un músico) en vez de subir uno. Un stem son
  // decenas de MB, así que baja directo de Google y no por aquí.
  if (b.soloToken) {
    const solo = await tokenParaNavegador();
    if (!solo) {
      const motivo = (await diagnosticoDrive()) ?? "Drive no está conectado.";
      // El script pide token cada 2 min: aquí es donde se sabe, en el momento,
      // que Drive dejó de servir. La alarma se encarga de no repetirse.
      await alarmaDrive(supabaseAdmin(), motivo);
      return NextResponse.json({ error: motivo }, { status: 503 });
    }
    return NextResponse.json({ accessToken: solo.accessToken, expiresAt: solo.expiresAt });
  }

  const proyectoId = String(b.proyectoId || "").trim();
  const tareaId = b.tareaId ? String(b.tareaId).trim() : null;
  const tipo = String(b.tipo || "").trim();
  if (!proyectoId) return NextResponse.json({ error: "Falta el proyecto." }, { status: 400 });

  const cred = await tokenParaNavegador();
  if (!cred) {
    const motivo = (await diagnosticoDrive()) ?? "Drive no está conectado.";
    await alarmaDrive(supabaseAdmin(), motivo);
    return NextResponse.json({ error: motivo }, { status: 503 });
  }

  const sb = supabaseAdmin();
  let carpeta = await carpetaDelProyecto(sb, proyectoId);
  if (!carpeta) return NextResponse.json({ error: "No se pudo resolver la carpeta del proyecto." }, { status: 409 });

  // Canción de EP/Álbum: cuelga de la del álbum, igual que en el disco.
  let nombreBase: string | null = null;
  if (tareaId) {
    const { data: t } = await sb.from("proyecto_tareas").select("titulo").eq("id", tareaId).single();
    if (!t) return NextResponse.json({ error: "La canción ya no existe." }, { status: 409 });
    nombreBase = String(t.titulo);
    carpeta = await buscarOCrearCarpeta(nombreBase, carpeta);
    if (!carpeta) return NextResponse.json({ error: "No se pudo crear la carpeta de la canción." }, { status: 502 });
  } else {
    const { data: p } = await sb.from("proyectos").select("titulo, clase, tipo").eq("id", proyectoId).single();
    nombreBase = p ? String(p.titulo) : "Producción";

    // Beat para canal: cada formato a su subcarpeta de la entrega.
    if (p && esBeatDeCanal(p)) {
      const cadena = esCadenaStems(b.cadena) ? b.cadena : null;
      const d = destinoDeBeat({
        tipo,
        sufijoStems: tipo === "stems" ? sufijoCarpetaStems({ sinFx: b.sinFx === true, cadena }) : "",
        silenciado: b.silenciado === true,
      });
      const folderId = await asegurarRuta(carpeta, d.base);
      const porExtension: Record<string, string> = {};
      for (const [ext, ruta] of Object.entries(d.porExtension ?? {})) {
        const id = await asegurarRuta(carpeta, ruta);
        if (!id) return NextResponse.json({ error: "No se pudo crear la carpeta de destino." }, { status: 502 });
        porExtension[ext] = id;
      }
      if (!folderId) return NextResponse.json({ error: "No se pudo crear la carpeta de destino." }, { status: 502 });
      return NextResponse.json({ folderId, porExtension, accessToken: cred.accessToken, expiresAt: cred.expiresAt });
    }
  }

  // Los previos de músico van aparte: son los únicos que se comparten con un
  // enlace público, y tenerlos en su propia carpeta hace obvio qué está expuesto.
  const destino =
    tipo === "musico"
      ? await buscarOCrearCarpeta("MUSICOS", carpeta)
      : tipo === "previo"
        ? await buscarOCrearCarpeta("PREVIOS", carpeta)
        // `cadena` sólo cuenta si es uno de los niveles conocidos: cualquier otra cosa
        // cae en la carpeta de siempre, que es donde el script la renderizó.
        : await entregables(carpeta, tipo, nombreBase, b.sinFx === true, esCadenaStems(b.cadena) ? b.cadena : null);
  if (!destino) return NextResponse.json({ error: "No se pudo crear la carpeta de destino." }, { status: 502 });

  return NextResponse.json({
    folderId: destino,
    accessToken: cred.accessToken,
    expiresAt: cred.expiresAt,
  });
}

/**
 * ENTREGABLES, y para stems una subcarpeta propia — igual que en el disco.
 * Los stems sin FX y los que pasan por la cadena de bus van cada uno en la suya:
 * tienen los mismos nombres de archivo que los procesados de siempre y Drive
 * reemplaza por nombre dentro de una carpeta (pisaría los que el cliente ya tiene).
 * El sufijo es el mismo que usa el script en el disco.
 */
async function entregables(
  carpeta: string,
  tipo: string,
  nombreBase: string | null,
  sinFx: boolean,
  cadena: CadenaStems | null,
): Promise<string | null> {
  const ent = await buscarOCrearCarpeta("ENTREGABLES", carpeta);
  if (!ent || tipo !== "stems") return ent;
  return buscarOCrearCarpeta(`${(nombreBase || "PROYECTO").toUpperCase()} STEMS${sufijoCarpetaStems({ sinFx, cadena })}`, ent);
}
