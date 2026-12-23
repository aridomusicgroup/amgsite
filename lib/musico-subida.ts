import "server-only";
import { getMusico, asignacionDeMusico } from "@/lib/musico-data";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { carpetaDelProyecto } from "@/lib/proyecto-carpeta";
import {
  buscarOCrearCarpeta, diagnosticoDrive, driveOAuthConfigured, iniciarSubidaResumible, metadatosArchivo,
} from "@/lib/drive-oauth";
import { nombreDeSubida, mimeDeSubida, bytesDeSubida, etiquetaDeCanal } from "@/lib/subida-validar";
import { rateLimit } from "@/lib/rate-limit";
import { registrarActividad } from "@/lib/actividad";
import { pushAResponsables, pushAEmails, destinoProyecto, destinoProyectoTab, conProyecto } from "@/lib/push";
import { adminEmails } from "@/lib/supabase/auth-server";
import { preguntaDePago, pagoParaQuienPalomeo } from "@/lib/pago-grabacion";
import { retirarAnteriores, completarTareaDelMusico } from "@/lib/musico-subida-efectos";
import { correccionRespondida } from "@/lib/musico-correccion-server";

/**
 * La subida de un archivo del músico, en dos pasos: ABRIR la sesión de Drive y
 * CONFIRMAR que llegó. Es el mismo código que tenían `subida/route.ts` y
 * `subida-confirmada/route.ts`, movido aquí sin cambiar su comportamiento, porque
 * ahora hay dos caminos hasta él:
 *
 *   - el portal /musico, con la cookie del músico (los botones de subir);
 *   - el script de REAPER, con un código de envío (`musico-envio.ts`).
 *
 * Quien llama ya autenticó al músico y eligió la asignación; aquí se vuelve a
 * comprobar que sea suya y que siga teniendo portal. `verificarEnDrive` (sólo el
 * script) además exige que el archivo esté de verdad en Drive, en la carpeta
 * esperada, con el nombre que puso el servidor y el tamaño declarado: a diferencia
 * del navegador, el script no es una página nuestra y su `driveId` no es de fiar.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

export interface RespuestaSubida {
  status: number;
  body: Record<string, unknown>;
}
const ok = (body: Record<string, unknown>, status = 200): RespuestaSubida => ({ status, body });
const falla = (error: string, status: number): RespuestaSubida => ({ status, body: { error } });

/** Mismo criterio que `subida-confirmada`: el previo se oye en el panel (mp3), la pista se mezcla (wav). */
const FORMATO: Record<string, RegExp> = { previo: /\.mp3$/i, stem: /\.wav$/i };
const CLASES = ["previo", "stem"] as const;
const MAX_NOMBRE = 200;
/** Un id de archivo de Drive: sólo estos caracteres. Lo demás no es un id y no entra a la base. */
const RE_DRIVE_ID = /^[A-Za-z0-9_-]{10,}$/;
const MAX_PISTAS = 4;

interface Asig { id: string; proyectoId: string; tareaId: string | null; instrumento: string }

const limpio = (s: string) => s.replace(/[\\/:*?"<>|]/g, "").trim();

/** Cómo empieza el nombre de TODO lo que sube un músico: de quién es y de qué instrumento. */
function prefijoDeNombre(asig: Asig, musico: { nombre: string }): string {
  return `${limpio(asig.instrumento).toUpperCase()} - ${limpio(musico.nombre)} - `;
}

/** La carpeta MUSICOS de la canción o el proyecto (creada si es la primera vez), o por qué no se pudo. */
async function carpetaMusicos(sb: SB, asig: Asig): Promise<{ ok: true; destino: string } | { ok: false; status: number; error: string }> {
  let carpeta = await carpetaDelProyecto(sb, asig.proyectoId);
  if (!carpeta) return { ok: false, status: 409, error: "No se pudo resolver la carpeta del proyecto." };

  // Canción de EP/álbum: cuelga de la del álbum, igual que en el disco.
  if (asig.tareaId) {
    const { data: t } = await sb.from("proyecto_tareas").select("titulo, es_cancion").eq("id", asig.tareaId).maybeSingle();
    if (t?.es_cancion) {
      const sub = await buscarOCrearCarpeta(String(t.titulo), carpeta);
      if (sub) carpeta = sub;
    }
  }
  const destino = await buscarOCrearCarpeta("MUSICOS", carpeta);
  if (!destino) return { ok: false, status: 502, error: "No se pudo crear la carpeta de destino." };
  return { ok: true, destino };
}

/**
 * A Charly lo graba Diego guerra: su portal es de consulta y sus pistas las sube
 * Diego desde el suyo. El portal ni le enseña el botón; esto cierra la puerta
 * también para el código de REAPER o una llamada a mano.
 */
function soloConsulta(musico: { grabadoPor: { nombre: string } | null }): RespuestaSubida | null {
  return musico.grabadoPor
    ? falla(`Tus pistas las sube ${musico.grabadoPor.nombre}, que es quien te graba.`, 403)
    : null;
}

/**
 * Abre la subida de UN archivo del músico a la carpeta MUSICOS de su proyecto.
 *
 * Antes esta ruta se llamaba `drive-token` y le prestaba al músico el token de la
 * app (`drive.file`, ~1 h), que abre todo lo que la app ha creado — de todos los
 * clientes. Ahora la sesión resumible se abre aquí y a quien sube sólo le llega su
 * URL. El nombre también lo pone el servidor: en Drive se tiene que leer de quién
 * es y de qué instrumento aunque suba un "audio final FINAL 2.wav".
 */
export async function abrirSubidaMusico(d: {
  musicoId: string;
  asignacionId: string;
  body: unknown;
  origin: string;
}): Promise<RespuestaSubida> {
  // Que siga teniendo portal, no sólo que traiga cookie o código.
  const musico = await getMusico(d.musicoId);
  if (!musico) return falla("No autorizado", 401);
  const bloqueo = soloConsulta(musico);
  if (bloqueo) return bloqueo;

  if (!rateLimit(`musesion:${d.musicoId}`, 30, 10 * 60_000)) {
    return falla("Demasiadas subidas seguidas. Espera unos minutos.", 429);
  }

  const asig = await asignacionDeMusico(d.musicoId, d.asignacionId);
  if (!asig) return falla("Esa asignación no es tuya.", 404);

  const b = (d.body ?? {}) as Record<string, unknown>;
  const clase = String(b.clase || "");
  const nombre = nombreDeSubida(b.nombre);
  const bytes = bytesDeSubida(b.bytes);
  if (!Object.hasOwn(FORMATO, clase)) return falla("Tipo de archivo desconocido.", 400);
  if (!nombre || !FORMATO[clase].test(nombre)) {
    return falla(clase === "previo" ? "El previo tiene que ser un MP3." : "La pista tiene que ser un WAV.", 400);
  }
  if (bytes == null) return falla("Ese archivo está vacío o pesa demasiado.", 400);

  if (!driveOAuthConfigured()) return falla((await diagnosticoDrive()) ?? "Drive no está conectado.", 503);

  const sb = supabaseAdmin();
  const carpeta = await carpetaMusicos(sb, asig);
  if (!carpeta.ok) return falla(carpeta.error, carpeta.status);

  // El canal ("L", "Pista 2") entra en el nombre para que en Drive se distingan
  // las dos charchetas sin abrirlas — y para que la segunda no pise a la primera.
  const canal = clase === "stem" ? etiquetaDeCanal(b.canal) : "";
  const nombreDrive = `${prefijoDeNombre(asig, musico)}${canal ? `${canal} - ` : ""}${nombre}`;

  const mime = mimeDeSubida(b.mime, nombre);
  const uploadUrl = await iniciarSubidaResumible({ nombre: nombreDrive, mime, bytes, parentId: carpeta.destino, origin: d.origin });
  if (!uploadUrl) return falla("Google no aceptó la subida. Intenta en un momento.", 502);
  return ok({ uploadUrl, mime });
}

/**
 * Registra lo que el músico acaba de subir a Drive y avisa al equipo.
 *
 * A diferencia del portal de clientes —donde este paso es un aviso y ya— aquí es
 * la pieza central: es lo que crea la fila de `musico_archivos`, que es lo que
 * hace que `reaper-sync` baje la pista y que aparezca el botón de aprobar el
 * previo. Sin esta llamada el archivo existe en Drive y para nadie más.
 *
 * El archivo NO se comparte con el cliente aquí. Un previo entra sin aprobar; la
 * puerta al cliente es `render_jobs.compartir`, y eso lo prende una persona del
 * estudio desde el panel.
 */
export async function confirmarSubidaMusico(d: {
  musicoId: string;
  asignacionId: string;
  body: unknown;
  verificarEnDrive?: boolean;
  /** El canal con el que se abrió la sesión (envío desde REAPER): tiene que estar en el nombre que Drive guardó. */
  canal?: string;
}): Promise<RespuestaSubida> {
  const musico = await getMusico(d.musicoId);
  if (!musico) return falla("No autorizado", 401);
  const bloqueo = soloConsulta(musico);
  if (bloqueo) return bloqueo;

  if (!rateLimit(`musubida:${d.musicoId}`, 30, 10 * 60_000)) {
    return falla("Demasiadas subidas seguidas. Espera unos minutos.", 429);
  }

  const asig = await asignacionDeMusico(d.musicoId, d.asignacionId);
  if (!asig) return falla("Esa asignación no es tuya.", 404);

  const b = (d.body ?? {}) as Record<string, unknown>;
  const clase = String(b.clase || "");
  const nombre = String(b.nombre || "").trim().slice(0, MAX_NOMBRE);
  const driveId = String(b.driveId || "").trim();
  const bytes = Number(b.bytes);
  // A qué canal va. Lo elige el músico con el botón (o el servidor, por el nombre de la
  // pista en REAPER), no se deduce del orden. Hasta 4 pistas por instrumento (decisión
  // del dueño 2026-09-29): el trombón a veces graba primera, segunda y adornos.
  const slot = Math.min(Math.max(0, Math.trunc(Number(b.slot) || 0)), MAX_PISTAS - 1);

  if (!(CLASES as readonly string[]).includes(clase)) return falla("Tipo de archivo desconocido.", 400);
  if (!nombre || !driveId) return falla("Falta el archivo.", 400);
  // Un id que no parece de Drive no entra: luego se usa para mandarlo a la papelera.
  if (!RE_DRIVE_ID.test(driveId)) return falla("Ese archivo no es válido.", 400);
  // Mismo criterio que el portal: un previo que no sea mp3 no se puede reproducir en el
  // panel del cliente, y una pista que no sea wav no sirve para mezclar. Se revalida aquí
  // porque la del navegador es una comodidad.
  if (clase === "previo" && !/\.mp3$/i.test(nombre)) return falla("El previo tiene que ser un MP3.", 400);
  if (clase === "stem" && !/\.wav$/i.test(nombre)) return falla("La pista tiene que ser un WAV.", 400);

  const sb = supabaseAdmin();

  // Lo que Drive dice que pesa el archivo, si se le preguntó: es el dato de fiar.
  let bytesDeDrive: number | null = null;
  if (d.verificarEnDrive) {
    const carpeta = await carpetaMusicos(sb, asig);
    if (!carpeta.ok) return falla(carpeta.error, carpeta.status);
    let meta: Awaited<ReturnType<typeof metadatosArchivo>>;
    try {
      meta = await metadatosArchivo(driveId);
    } catch (e) {
      console.error("musico-subida: no se pudo consultar a Drive:", e);
      return falla("No pude comprobar el archivo en Drive. Intenta otra vez en un momento.", 502);
    }
    // Sólo cuenta un archivo creado por una sesión que abrió ESTE servidor: en la carpeta
    // MUSICOS de esa canción, con el nombre `INSTRUMENTO - Músico - <canal> - …` (el canal
    // también, para que una pista no se registre en el hueco de otra) y del tipo que toca.
    const canal = clase === "stem" ? etiquetaDeCanal(d.canal) : "";
    const esperado = `${prefijoDeNombre(asig, musico)}${canal ? `${canal} - ` : ""}`;
    if (!meta || !meta.parents.includes(carpeta.destino) || !meta.name.startsWith(esperado) || !FORMATO[clase].test(meta.name)) {
      return falla("No encontré ese archivo en la carpeta de tu proyecto. Súbelo otra vez.", 400);
    }
    if (meta.size != null && Number.isFinite(bytes) && bytes > 0 && meta.size !== Math.round(bytes)) {
      return falla("El archivo que llegó a Drive no pesa lo mismo que el original. Súbelo otra vez.", 400);
    }
    bytesDeDrive = meta.size ?? null;
  }

  // El mismo archivo no se registra dos veces (un reintento, un doble envío): se contesta que
  // sí y no se toca nada. Con dos filas del mismo id, quitar una mandaría a la papelera la otra.
  const { data: yaEsta } = await sb.from("musico_archivos").select("id")
    .eq("asignacion_id", asig.id).eq("drive_id", driveId).limit(1);
  if (yaEsta && yaEsta.length > 0) return ok({ ok: true, completada: null, repetido: true });

  const bytesGuardados = bytesDeDrive ?? (Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes) : null);
  const { data: nuevo, error } = await sb.from("musico_archivos").insert({
    asignacion_id: asig.id,
    clase,
    nombre,
    drive_id: driveId,
    slot: clase === "stem" ? slot : 0,
    bytes: bytesGuardados,
  }).select("id").single();
  if (error) {
    // El detalle (tablas, columnas) se queda en el servidor; a quien subió no le sirve.
    console.error("musico-subida: no se pudo registrar el archivo:", error.message);
    return falla("No se pudo registrar el archivo. Intenta otra vez.", 500);
  }

  // "Cambiar pista": la nueva reemplaza a la anterior del mismo canal. Antes se
  // quedaban las dos y el script habría metido las dos veces al proyecto.
  if (clase === "stem" && nuevo?.id) {
    await retirarAnteriores(sb, asig.id, slot, nuevo.id as string, musico.email ?? "portal-musicos");
  }

  // Una pista entregada mueve la asignación; un previo es un avance, no la entrega.
  if (clase === "stem") {
    await sb.from("musico_asignaciones")
      .update({ estado: "entregado", updated_at: new Date().toISOString() })
      .eq("id", asig.id);
  }

  // Con la última pista que se le pidió (Charchetas son dos: L y R), su tarea
  // "Grabar X" queda hecha sola, igual que si alguien la palomeara en el tablero. Una
  // pista de más o un reemplazo ya no la vuelve a tocar.
  const completada = clase === "stem" && asig.tareaId
    ? await completarTareaDelMusico(sb, { asignacionId: asig.id, tareaId: asig.tareaId, instrumento: asig.instrumento, musico })
    : null;

  // Ya mandó todo: a los admins les llega "¿le pagas?" (el músico no es quien paga, así
  // que aquí nunca se abre nada; ver lib/pago-grabacion).
  if (completada && asig.tareaId) {
    try {
      const { data: t } = await sb.from("proyecto_tareas").select("es_cancion").eq("id", asig.tareaId).maybeSingle();
      await pagoParaQuienPalomeo(
        sb,
        await preguntaDePago(sb, { proyectoId: asig.proyectoId, temaId: t?.es_cancion ? asig.tareaId : null, instrumento: asig.instrumento }),
        { esAdmin: false, quien: `${musico.nombre} mandó sus pistas` },
      );
    } catch { /* el aviso de pago nunca tumba la subida */ }
  }

  const { data: proy } = await sb.from("proyectos")
    .select("titulo, responsables, responsable_id")
    .eq("id", asig.proyectoId)
    .maybeSingle();

  // Si con esto queda respondida una corrección, el aviso lo dice.
  const respondida = clase === "stem" ? await correccionRespondida(sb, asig.id) : null;
  const que = clase === "previo" ? "un previo"
    : respondida ? `la corrección de ${asig.instrumento}`
    : `su pista de ${asig.instrumento}`;
  const texto = `${musico.nombre} subió ${que}`;

  await registrarActividad(sb, {
    tipo: "musico_archivo",
    titulo: texto,
    actor: musico.email ?? null,
    proyecto_id: asig.proyectoId,
    tarea_id: asig.tareaId,
    // Sin `entidad` a propósito: "musico" está en ENTIDADES_SENSIBLES (por los pagos), y
    // marcarlo así escondería este aviso justo de Diego y Leo, que son quienes tienen que
    // enterarse. Con proyecto_id basta para que caiga en la bitácora de Producción.
    meta: { clase, nombre, instrumento: asig.instrumento, musico: musico.nombre },
  });

  const responsables = [
    ...(((proy?.responsables as string[] | null) ?? []) as string[]),
    (proy?.responsable_id as string | null) ?? null,
  ];

  /*
   * Un previo pide una DECISIÓN; una pista es sólo una noticia.
   *
   * El previo se queda parado hasta que alguien le da el visto bueno, así que el aviso
   * tiene que decir eso y llevar al botón, no al tablero. Y va también a los admins: el
   * único responsable de EL NECIO era otra persona, y el previo de Martín se quedó
   * esperando sin que se enterara nadie que pudiera aprobarlo.
   *
   * Los correos se juntan en UNA sola lista antes de mandar. Con dos llamadas separadas,
   * un admin que además sea responsable recibiría la notificación dos veces: cada llamada
   * deduplica por dentro, pero no entre ellas.
   */
  const esPrevio = clase === "previo";
  const msg = {
    titulo: "ARIDO · Producción",
    cuerpo: conProyecto(
      (proy?.titulo as string | null) ?? null,
      esPrevio
        ? `${texto} — falta tu visto bueno para que lo oiga el cliente`
        : completada ? `${texto} — “${completada}” quedó completa ✅` : texto,
    ),
    url: esPrevio ? destinoProyectoTab(asig.proyectoId, "produccion") : destinoProyecto(asig.proyectoId),
  };

  if (!esPrevio) {
    await pushAResponsables(sb, responsables, msg);
  } else {
    const ids = [...new Set(responsables.filter((x): x is string => Boolean(x)))];
    const { data: eq } = ids.length
      ? await sb.from("equipo").select("email").in("id", ids)
      : { data: [] as { email: string | null }[] };
    const correos = [
      ...(eq ?? []).map((r: { email: string | null }) => r.email),
      ...adminEmails(),
    ];
    await pushAEmails(sb, correos, msg);
  }

  return ok({ ok: true, completada });
}
