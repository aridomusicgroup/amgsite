import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { descargarArchivo, findSubfolders, hijosDeCarpetas, type HijoDrive } from "@/lib/drive-api";
import {
  carpetaDe,
  itemsOrdenados,
  leerTokenDescarga,
  licenciaDeRenglon,
  mapaDeCarpetas,
} from "@/lib/beat-descarga";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

type Props = { params: Promise<{ token: string }> };

const EXT: Record<string, RegExp> = { MP3: /\.mp3$/i, WAV: /\.wav$/i };

const noDisponible = () =>
  new NextResponse("Este enlace de descarga no es válido. Escríbenos y te lo reenviamos.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });

const fallo = () =>
  new NextResponse("No pudimos preparar tu descarga. Escríbenos y te mandamos tu beat enseguida.", {
    status: 502,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Lista de archivos (STEMS): cada uno con su botón, sin salir del sitio. */
function paginaLista(titulo: string, ruta: string, archivos: HijoDrive[]) {
  const filas = archivos
    .map((a) => `<a href="${ruta}?f=${encodeURIComponent(a.id)}">⬇ ${esc(a.name)}</a>`)
    .join("");
  return new NextResponse(
    `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<meta name="robots" content="noindex"><title>Tus stems</title>` +
      `<style>body{background:#0a0a0a;color:#fff;font:15px system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 16px}` +
      `a{display:block;background:#c42f42;color:#fff;text-decoration:none;padding:13px 18px;border-radius:30px;margin:0 0 10px;overflow-wrap:anywhere}</style>` +
      `<h1 style="font-size:20px">${esc(titulo)} — STEMS</h1>${filas}</html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

/** El archivo pasa en flujo (sin guardarse en memoria): un WAV pesa ~80 MB. */
async function entregar(archivo: HijoDrive) {
  const res = await descargarArchivo(archivo.id).catch(() => null);
  if (!res?.ok || !res.body) return fallo();
  const headers = new Headers({
    "content-type": res.headers.get("content-type") ?? "application/octet-stream",
    "content-disposition": `attachment; filename="${archivo.name.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(archivo.name)}`,
    "cache-control": "private, no-store",
  });
  const largo = res.headers.get("content-length");
  if (largo) headers.set("content-length", largo);
  return new NextResponse(res.body, { headers });
}

/**
 * Botón de descarga de un beat comprado (ver lib/beat-descarga): lee el archivo
 * con la cuenta de servicio y lo entrega desde el sitio. STEMS con varios
 * archivos muestra la lista; `?f=<id>` baja uno de ellos.
 */
export async function GET(req: NextRequest, { params }: Props) {
  const { token } = await params;
  const t = leerTokenDescarga(token);
  if (!t) return noDisponible();

  const sb = supabaseAdmin();
  // `license_id` es columna nueva: si aún no existe, se lee como antes.
  const consulta = (select: string) => sb.from("orders").select(select).eq("id", t.orderId).maybeSingle();
  const conLicencia = await consulta("type, status, order_items(description, amount, license_id)");
  const data = conLicencia.error ? (await consulta("type, status, order_items(description, amount)")).data : conLicencia.data;
  const order = data as { type: string; status: string; order_items: unknown } | null;
  if (!order || order.type !== "beat" || order.status === "cancelado") return noDisponible();

  const items = itemsOrdenados(
    ((order.order_items as { description: string; amount: number; license_id?: string | null }[] | null) ?? []).map((i) => ({
      description: String(i.description),
      amount: Number(i.amount),
      license_id: i.license_id ?? null,
    })),
  );
  const item = items[t.idx];
  if (!item) return noDisponible();

  // El token sólo se emite para los formatos de la licencia comprada. Aun así,
  // si la licencia del renglón (guardada, o por monto en pedidos viejos) NO lo
  // incluye, no se entrega.
  const { files, exclusive } = licenciaDeRenglon(item);
  if (!exclusive && files && !files.includes(t.formato)) return noDisponible();

  const carpeta = carpetaDe(await mapaDeCarpetas(sb), item.description);
  if (!carpeta) return noDisponible();
  const sub =
    carpeta.subfolders?.[t.formato] ??
    (await findSubfolders(carpeta.driveFolderId).catch(() => null))?.[t.formato];

  // Sin subcarpeta del formato, los archivos sueltos de la carpeta del beat.
  const hijos = (await hijosDeCarpetas([sub ?? carpeta.driveFolderId]).catch(() => null)) ?? [];
  let archivos = hijos.filter((h) => !h.esCarpeta);
  if (t.formato !== "STEMS") {
    const delFormato = archivos.filter((h) => EXT[t.formato].test(h.name));
    archivos = (delFormato.length ? delFormato : sub ? archivos : []).slice(0, 1);
  } else if (!sub) {
    archivos = archivos.filter((h) => /\.(zip|rar)$/i.test(h.name));
  }
  if (!archivos.length) return fallo();

  // `?f=` sólo puede pedir un archivo de ESTA lista: el token no abre nada más.
  const pedido = req.nextUrl.searchParams.get("f");
  if (pedido) {
    const archivo = archivos.find((a) => a.id === pedido);
    return archivo ? entregar(archivo) : noDisponible();
  }
  if (archivos.length === 1) return entregar(archivos[0]);
  return paginaLista(item.description, req.nextUrl.pathname, archivos);
}
