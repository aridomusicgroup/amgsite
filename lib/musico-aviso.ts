import "server-only";
import { Resend } from "resend";
import { previoMusicoEmail } from "@/lib/emails";
import { hacerPublico } from "@/lib/drive-oauth";
import { makeTokenMusico } from "@/lib/musico-auth";
import { archivoDeReferencia } from "@/lib/musico-referencia";
import { elegirPaquete } from "@/lib/musico-paquete";
import { DOMAINS } from "@/lib/site";
import type { ResultadoAviso } from "@/lib/render-aviso";
import { REMITENTE } from "@/lib/correo-marca";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

/**
 * Cuánto vale el botón "Escucharla en el portal" del correo. Es el mismo plazo
 * que el "mándame otro enlace" de `/api/musico/enlace`: el correo del previo
 * hace el papel de un enlace de acceso, así que no debe ser más permisivo que él.
 */
const DIAS_ENLACE_PORTAL = 7;

/**
 * La entrada al portal para el correo del previo, o null si no se puede armar.
 *
 * Va por `/musico/entrar`, no por `/musico` a secas: un músico sin sesión abierta
 * (su cookie dura 30 días) caería en "Ese enlace no es válido", que es lo que
 * menos se quiere ver al abrir un correo que dice "escúchalo aquí".
 *
 * El dominio es FIJO, nunca el Origin de quien llama: desviar este enlace es
 * desviar la llave del portal (misma regla que `/api/musico/enlace`).
 */
function enlaceAlPortal(musicoId: string): string | null {
  try {
    return `${DOMAINS.main}/musico/entrar?token=${makeTokenMusico(musicoId, 60 * 24 * DIAS_ENLACE_PORTAL)}`;
  } catch {
    // Sin MUSICO_SESSION_SECRET no se puede firmar; el correo sale igual, sin ese botón.
    return null;
  }
}

/**
 * Le manda al músico de sesión el previo sobre el que va a grabar.
 *
 * Vive aquí, y no dentro de `/api/reaper/aviso` donde nació, porque ahora hay
 * DOS caminos hasta este mismo correo: el script local cuando termina de subir
 * el render, y el botón "Mandar a otro músico" del panel, que reenvía un previo
 * ya hecho sin volver a pasar por REAPER. Es exactamente el motivo por el que
 * existe `render-aviso.ts` para el lado del cliente — duplicarlo era garantizar
 * que un día los dos correos dejaran de decir lo mismo.
 *
 * A diferencia del cliente, el músico no tiene cuenta en el sitio: el archivo se
 * marca como "cualquiera con el enlace" y se le manda esa URL. El enlace queda
 * en `enlace_publico` para poder revocarlo después, y es lo que el portal
 * `/musico` muestra como "pista de referencia".
 *
 * Nunca lanza por falta de datos: devuelve el motivo. El render ya está bien
 * hecho y eso no debe verse como un fallo.
 */
export async function avisarMusicoDeRender(sb: SB, jobId: string): Promise<ResultadoAviso> {
  const { data: job } = await sb
    .from("render_jobs")
    .select("id, proyecto_id, tarea_id, estado, avisado_en, drive_urls, enlace_publico, musico_id, opciones")
    .eq("id", jobId)
    .single();

  if (!job) return { ok: true, omitido: "el trabajo ya no existe" };
  if (!job.musico_id) return { ok: true, omitido: "ese render no va para un músico" };
  if (job.estado !== "listo") return { ok: true, omitido: "el render no terminó" };
  if (job.avisado_en) return { ok: true, omitido: "ya se avisó antes" };

  const archivos = (job.drive_urls as { archivo: string; id: string }[] | null) ?? [];
  // El previo es el primer AUDIO: el proyecto de REAPER para grabar viaja en el
  // mismo trabajo como un .zip y no debe confundirse con la pista.
  const previo = archivoDeReferencia({ drive_urls: archivos });
  if (!previo) return { ok: true, omitido: "no hay archivos en Drive" };

  const { data: m } = await sb
    .from("musicos")
    .select("nombre, email, instrumentos, activo, portal_activo")
    .eq("id", job.musico_id)
    .maybeSingle();
  const correo = String(m?.email || "").trim().toLowerCase();
  if (!correo) return { ok: true, omitido: "el músico no tiene correo" };

  // En un reenvío el archivo ya suele ser público de la vez pasada; `hacerPublico`
  // se traga el 400 de "duplicate" y devuelve la misma URL, así que llamarlo de
  // nuevo no cuesta un permiso extra ni cambia el enlace.
  const enlace = await hacerPublico(previo.id);
  if (!enlace) return { ok: true, omitido: "no se pudo generar el enlace de Drive" };

  const op = (job.opciones ?? {}) as Record<string, unknown>;

  // El proyecto de ESTE músico: a cada uno le toca el zip de su instrumento. Sin
  // instrumento en el envío se usa el único de su catálogo, si tiene uno solo.
  // Si no se puede hacer público no es motivo para no mandar la pista: el correo
  // sale sin ese bloque y el portal tampoco lo ofrece (ver `paqueteUrl` abajo).
  const delCatalogo = (m?.instrumentos as string[] | null) ?? [];
  const instrumento = String(op.instrumento ?? "").trim() || (delCatalogo.length === 1 ? delCatalogo[0] : "");
  const paquete = elegirPaquete(archivos, instrumento);
  const proyectoUrl = paquete ? await hacerPublico(paquete.id) : null;

  // Se marca ANTES de mandar: si el script reintenta o alguien le pica dos veces
  // al botón, vale más que falte un correo a que al músico le lleguen tres.
  // `paqueteUrl` queda en las opciones de ESTA fila: es lo que el portal lee para
  // ofrecer la descarga, y sólo existe si el zip ya es público — así el portal
  // nunca enseña un enlace que pida permiso.
  await sb
    .from("render_jobs")
    .update({
      avisado_en: new Date().toISOString(),
      enlace_publico: enlace,
      ...(proyectoUrl ? { opciones: { ...op, paqueteUrl: proyectoUrl } } : {}),
    })
    .eq("id", job.id);

  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: true, omitido: "Resend no está configurado" };

  const mail = previoMusicoEmail({
    musico: String(m?.nombre || "").split(" ")[0] || null,
    proyecto: await tituloDelPrevio(sb, job.proyecto_id as string, job.tarea_id as string | null),
    bpm: Number(op.bpm) || 0,
    tonalidad: String(op.tonalidad || "—"),
    compas: await compasDelPrevio(sb, job.proyecto_id as string, job.tarea_id as string | null),
    instrumentos: (m?.instrumentos as string[] | null) ?? [],
    nota: String(op.nota ?? "").trim() || null,
    url: enlace,
    proyectoUrl,
    // Sin portal prendido (o con el músico dado de baja) el botón llevaría a
    // "sin acceso": mejor no ponerlo. Mismo criterio que `getMusico`.
    portalUrl: m?.activo && m?.portal_activo ? enlaceAlPortal(job.musico_id as string) : null,
  });

  try {
    const resend = new Resend(key);
    await resend.emails.send({
      from: REMITENTE.acceso,
      to: correo,
      subject: mail.subject,
      html: mail.html,
    });
  } catch (e) {
    return { ok: true, omitido: `Resend falló: ${e instanceof Error ? e.message : e}` };
  }

  return { ok: true, avisado: correo };
}

/**
 * Mandarle a otro músico un previo que YA está hecho: una fila NUEVA de
 * `render_jobs` sobre el mismo archivo de Drive (ver /api/admin/previo-musico,
 * que explica por qué fila nueva) y su correo.
 *
 * Lo usan el botón "Mandar a otro músico" y el "a todos los de la venta" del
 * cuadro de render, que reparte al terminar el render. Idempotente por
 * (músico, previo original): el script puede reintentar el aviso y a nadie le
 * deben llegar dos correos iguales.
 */
export async function reenviarPrevio(
  sb: SB,
  jobId: string,
  musicoId: string,
  instrumento: string | null,
  nota: string | null,
  actor: string,
): Promise<{ ok: true; id: string; aviso: ResultadoAviso; yaEstaba?: boolean } | { ok: false; error: string }> {
  const { data: job } = await sb
    .from("render_jobs")
    .select("id, proyecto_id, tarea_id, drive_urls, enlace_publico, opciones")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return { ok: false, error: "Ese previo ya no existe." };

  const { data: ya } = await sb.from("render_jobs").select("id")
    .eq("musico_id", musicoId).eq("origen", "reenvio").contains("opciones", { reenvioDe: jobId }).limit(1);
  if (ya?.length) return { ok: true, id: ya[0].id as string, aviso: { ok: true, omitido: "ya se le había mandado" }, yaEstaba: true };

  const { bpm, tonalidad } = await tempoYTono(sb, job);
  const { data: nueva, error } = await sb
    .from("render_jobs")
    .insert({
      proyecto_id: job.proyecto_id,
      tarea_id: job.tarea_id,
      tipo: "musico",
      // Nace terminada: el archivo ya existe. El script sólo reclama
      // `pendiente`, así que nunca la va a tomar para renderizar.
      estado: "listo",
      musico_id: musicoId,
      // El MISMO archivo de Drive, mismo id. Ojo: el día que se implemente
      // `quitarPublico()` —hoy no tiene ni un llamador— revocar el enlace por
      // una de estas filas se lo quita también a la otra.
      drive_urls: job.drive_urls,
      enlace_publico: job.enlace_publico ?? null,
      opciones: { bpm, tonalidad, instrumento: instrumento || null, nota, reenvioDe: job.id },
      origen: "reenvio",
      compartir: false,   // esto NUNCA va al cliente
      pedido_por: actor,
    })
    .select("id")
    .single();
  if (error || !nueva) return { ok: false, error: error?.message ?? "No se pudo guardar el reenvío." };

  return { ok: true, id: nueva.id as string, aviso: await avisarMusicoDeRender(sb, nueva.id as string) };
}

/**
 * El tempo y la tonalidad que van en el correo.
 *
 * Salen de las opciones del render original, que es lo que de verdad se
 * renderizó. Un trabajo viejo puede no traerlas: ahí se caen a la canción y
 * luego al proyecto, que es donde el propio flujo de render las deja guardadas
 * al encolar.
 */
async function tempoYTono(sb: SB, job: { proyecto_id: string; tarea_id: string | null; opciones: unknown }) {
  const op = (job.opciones ?? {}) as Record<string, unknown>;
  let bpm = Number(op.bpm) || 0;
  let tonalidad = String(op.tonalidad ?? "").trim();
  if (bpm && tonalidad) return { bpm, tonalidad };

  const fuente = job.tarea_id
    ? await sb.from("proyecto_tareas").select("tonalidad, bpm").eq("id", job.tarea_id).maybeSingle()
    : await sb.from("proyectos").select("tonalidad, bpm").eq("id", job.proyecto_id).maybeSingle();
  bpm = bpm || Number(fuente?.data?.bpm) || 0;
  tonalidad = tonalidad || String(fuente?.data?.tonalidad ?? "").trim();
  return { bpm, tonalidad };
}

/**
 * Cómo se llama lo que va a grabar.
 *
 * En un EP el previo es de UNA canción, y el archivo que baja se llama con el
 * título de esa canción (`jobs.js` arma el patrón con `nombreCarpeta(t.titulo)`).
 * El correo decía el título del ÁLBUM, así que el asunto y el archivo adjunto
 * hablaban de cosas distintas. Manda la canción cuando hay canción.
 */
async function tituloDelPrevio(sb: SB, proyectoId: string, tareaId: string | null): Promise<string> {
  if (tareaId) {
    const { data: t } = await sb.from("proyecto_tareas").select("titulo").eq("id", tareaId).maybeSingle();
    const titulo = String(t?.titulo || "").trim();
    if (titulo) return titulo;
  }
  const { data: p } = await sb.from("proyectos").select("titulo").eq("id", proyectoId).maybeSingle();
  return String(p?.titulo || "").trim() || "la producción";
}

/**
 * El compás de lo que se graba: el del tema en un EP y, si el tema no lo
 * tiene, el del proyecto. Se lee de la base al mandar y no de las opciones del
 * render, porque el render nunca lo pidió — y así los previos ya hechos que se
 * reenvían también lo llevan. null si nadie lo ha capturado (o la columna no existe).
 */
async function compasDelPrevio(sb: SB, proyectoId: string, tareaId: string | null): Promise<string | null> {
  const limpio = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  if (tareaId) {
    const { data: t, error } = await sb.from("proyecto_tareas").select("compas").eq("id", tareaId).maybeSingle();
    if (!error && limpio(t?.compas)) return limpio(t?.compas);
  }
  const { data: p, error } = await sb.from("proyectos").select("compas").eq("id", proyectoId).maybeSingle();
  return error ? null : limpio(p?.compas);
}
