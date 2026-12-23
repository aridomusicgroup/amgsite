import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import driveLinks from "@/data/drive-links.json";
import rawBeats from "@/data/beats-beatstars.json";
import licensesRaw from "@/data/licenses.json";
import { cleanTitle } from "@/lib/beatstars";
import { EXCLUSIVE_DIRECT_PRICE } from "@/lib/exclusive";
import { overridesCarpetas } from "@/lib/beat-carpetas";
import { licenciaDeRenglonPuro, licenciaPorMontoPuro } from "@/lib/licencia-renglon";
import { firmarEnlace, llavesDeEntorno, verificarEnlace } from "@/lib/firma-enlaces";

/**
 * Descarga de un beat comprado en el sitio.
 *
 * Los botones apuntan a `/api/beat/descarga/[token]`, que lee el archivo de
 * Drive con la CUENTA DE SERVICIO y se lo entrega al cliente desde el sitio. El
 * cliente nunca ve Drive y las carpetas pueden quedarse privadas (antes se
 * redirigía a Google y, con la carpeta cerrada, salía "no tienes acceso").
 *
 * STEMS son varios archivos: la ruta muestra la lista, cada uno con su botón.
 *
 * El enlace va firmado (pedido + renglón + formato) para que sirva también desde
 * el correo, sin sesión.
 */

export type Formato = "MP3" | "WAV" | "STEMS";
export const DIRECTOS: readonly Formato[] = ["MP3", "WAV", "STEMS"];

export interface CarpetaBeat {
  driveFolderId: string;
  subfolders?: Record<string, string>;
}

export interface Descarga {
  label: string;
  url: string;
  /** true = pasa por el sitio; false = abre una carpeta de Drive. */
  directo: boolean;
}

const links = driveLinks as Record<string, CarpetaBeat>;
const catalogo = rawBeats as Array<{ id: string; title: string }>;
const licencias = licensesRaw as Array<{ id: string; price: number | null; exclusive: boolean; files: string[] }>;

export const carpetaUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;

const clave = (t: string) => cleanTitle(t).toLowerCase();

/**
 * Título del beat → su carpeta. Los del catálogo original, los agregados desde
 * el panel (tabla `beats`) y, por encima de todo, la carpeta asignada a mano.
 */
export async function mapaDeCarpetas(sb: SupabaseClient): Promise<Map<string, CarpetaBeat>> {
  const mapa = new Map<string, CarpetaBeat>();
  const tituloPorId = new Map<string, string>();
  for (const b of catalogo) {
    tituloPorId.set(b.id, b.title);
    if (links[b.id]) mapa.set(clave(b.title), links[b.id]);
  }
  try {
    const { data } = await sb.from("beats").select("id, title, drive_folder_id, drive_subfolders");
    for (const b of data ?? []) {
      tituloPorId.set(b.id as string, b.title as string);
      if (b.drive_folder_id) {
        mapa.set(clave(b.title as string), {
          driveFolderId: b.drive_folder_id as string,
          subfolders: (b.drive_subfolders as Record<string, string>) || undefined,
        });
      }
    }
  } catch {
    /* sin beats extra en DB */
  }
  for (const [id, carpeta] of await overridesCarpetas()) {
    const t = tituloPorId.get(id);
    if (t) mapa.set(clave(t), carpeta);
  }
  return mapa;
}

export const carpetaDe = (mapa: Map<string, CarpetaBeat>, descripcion: string) =>
  mapa.get(String(descripcion).toLowerCase()) ?? mapa.get(clave(descripcion));

/** Pedidos viejos: según el monto pagado se deduce la licencia y qué formatos incluye. */
export function licenciaPorMonto(monto: number): { files: Formato[] | null; exclusive: boolean } {
  const r = licenciaPorMontoPuro(monto, licencias, EXCLUSIVE_DIRECT_PRICE);
  return { files: r.files as Formato[] | null, exclusive: r.exclusive };
}

/**
 * La licencia de un renglón: la que guardó el webhook (`license_id`) o, en
 * pedidos de antes de los precios por beat, la que se deduce del monto.
 */
export function licenciaDeRenglon(it: { amount: number; license_id?: string | null }): { files: Formato[] | null; exclusive: boolean } {
  const r = licenciaDeRenglonPuro(it, licencias, EXCLUSIVE_DIRECT_PRICE);
  return { files: r.files as Formato[] | null, exclusive: r.exclusive };
}

/**
 * Los renglones de un pedido en orden fijo. El token guarda la POSICIÓN del
 * renglón, y los ids de `order_items` cambian si Stripe reintenta el webhook
 * (se borran y se vuelven a insertar); el orden por descripción no.
 */
export function itemsOrdenados<T extends { description: string; amount: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.description.localeCompare(b.description) || a.amount - b.amount);
}

// Se firma con `LINK_SIGNING_SECRET` (ver `firma-enlaces.ts`). La llave de Supabase
// ya sólo se usa para reconocer los enlaces enviados antes de que existiera.
const PROPOSITO_DESCARGA = "arido-descarga-beat";
const LARGO_FIRMA = 24;

const llaves = () => llavesDeEntorno(process.env, [process.env.SUPABASE_SERVICE_ROLE_KEY]);

export function tokenDescarga(orderId: string, idx: number, formato: Formato): string | null {
  const datos = `${orderId}.${idx}.${formato}`;
  const firma = firmarEnlace(PROPOSITO_DESCARGA, datos, llaves(), LARGO_FIRMA);
  return firma ? `${datos}.${firma}` : null;
}

export function leerTokenDescarga(token: string): { orderId: string; idx: number; formato: Formato } | null {
  const partes = String(token || "").split(".");
  if (partes.length !== 4) return null;
  const [orderId, i, formato, firma] = partes;
  const idx = Number(i);
  if (!/^[0-9a-f-]{36}$/i.test(orderId) || !Number.isInteger(idx) || idx < 0) return null;
  if (!(DIRECTOS as readonly string[]).includes(formato)) return null;
  if (!verificarEnlace(PROPOSITO_DESCARGA, `${orderId}.${idx}.${formato}`, firma, llaves(), LARGO_FIRMA)) return null;
  return { orderId, idx, formato: formato as Formato };
}

/**
 * Los botones de descarga de UN beat comprado, uno por formato de la licencia.
 * Exclusiva = los tres. Sin subcarpetas guardadas, la ruta las busca al bajar.
 * Sin saber la licencia = la carpeta general. `base` vacío para el panel; absoluta para el
 * correo. Sin `orderId` (no se guardó el pedido) no hay token: carpetas.
 */
export function descargasDeBeat(opts: {
  orderId: string | null;
  idx: number;
  carpeta: CarpetaBeat;
  monto: number;
  base?: string;
  /** La licencia exacta, cuando se conoce (el correo la trae por id). Si no, por monto. */
  licencia?: { files: Formato[] | null; exclusive: boolean };
}): Descarga[] {
  const { orderId, idx, carpeta, monto, base = "" } = opts;
  const { files, exclusive } = opts.licencia ?? licenciaPorMonto(monto);
  const sub = carpeta.subfolders;
  const formatos: Formato[] | null = exclusive ? ["WAV", "MP3", "STEMS"] : files;
  if (!formatos) return [{ label: "Todo", url: carpetaUrl(carpeta.driveFolderId), directo: false }];

  const out: Descarga[] = [];
  for (const f of formatos) {
    const id = sub?.[f];
    if (sub && !id) continue;
    const token = orderId ? tokenDescarga(orderId, idx, f) : null;
    out.push(token
      ? { label: f, url: `${base}/api/beat/descarga/${token}`, directo: true }
      : { label: f, url: carpetaUrl(id ?? carpeta.driveFolderId), directo: false });
  }
  return out.length ? out : [{ label: "Descargar", url: carpetaUrl(carpeta.driveFolderId), directo: false }];
}
