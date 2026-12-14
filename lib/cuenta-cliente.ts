import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { anclarCarpeta } from "@/lib/carpeta-reaper";
import { saldoDeVenta } from "@/lib/cobranza";
import { paraCliente, type ComentarioDelCliente } from "@/lib/previo-comentarios";
import { comentariosDeProyecto } from "@/lib/previo-comentarios-server";
import { finiquitadoProyecto, liberarEntregas, marcaDe, urlDePago, ventaLiquidada, cuentaCobro, retenidoHastaLiquidar, avisoRetenido } from "@/lib/entrega";
import { rendersEnCursoParaCliente, esSueltoRetenible, CADUCA_HORAS, type FilaRender, type RenderEnCurso } from "@/lib/render-en-curso";

/**
 * Capa de datos del panel de CLIENTE (/cuenta): elegibilidad de acceso,
 * credenciales (contraseña), perfil que alimenta el CRM (`contactos`) y
 * contratos propios. Todo por correo, aislado del admin.
 */

/**
 * Correos que son la MISMA cuenta de cliente: el correo dado + su principal (si
 * es un alias) + todos los alias de ese principal. Los liga el admin en Clientes
 * (tabla `cliente_alias`). Así dos correos ven los mismos pedidos y contratos.
 *
 * Memoizada POR PETICIÓN (`cache` de React): una sola página del cliente la
 * pide varias veces con el mismo correo (acuerdos, pedido, proyecto…) y los
 * alias no cambian a media petición. Fuera de un render, `cache` no recuerda
 * nada y se comporta como la función de siempre.
 */
export const emailsDeCliente = cache(async (email: string): Promise<string[]> => {
  const clean = email.trim().toLowerCase();
  if (!clean) return [];
  const sb = supabaseAdmin();
  try {
    const { data: aliasRow } = await sb
      .from("cliente_alias").select("principal_email").eq("alias_email", clean).maybeSingle();
    const principal = ((aliasRow?.principal_email as string | null) || clean).toLowerCase();
    const { data: aliases } = await sb.from("cliente_alias").select("alias_email").eq("principal_email", principal);
    const set = new Set<string>([clean, principal]);
    for (const a of aliases ?? []) { const e = String(a.alias_email || "").toLowerCase(); if (e) set.add(e); }
    return [...set];
  } catch {
    return [clean];
  }
});

/** Un correo puede acceder si él (o un correo ligado) tiene ≥1 compra, contrato o curso vigente. */
export async function clienteElegible(email: string): Promise<boolean> {
  const emails = await emailsDeCliente(email);
  if (!emails.length) return false;
  const sb = supabaseAdmin();
  try {
    const { data: cust } = await sb.from("customers").select("id, orders(id)").in("email", emails);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const c of cust ?? []) if ((c.orders as any[])?.length) return true;
  } catch { /* sin tienda */ }
  try {
    const { data: ctr } = await sb.from("contratos").select("id").in("cliente_email", emails).limit(1);
    if (ctr && ctr.length) return true;
  } catch { /* sin contratos */ }
  // Quien SOLO compró un curso (sin pedidos ni contratos) también necesita
  // entrar: sin esto nunca le llegaba el enlace para crear su contraseña.
  try {
    const { data: acc, error } = await sb.from("curso_accesos").select("vence_en").in("email", emails);
    if (!error && (acc ?? []).some((a) => !a.vence_en || Date.parse(a.vence_en as string) > Date.now())) return true;
    if (error) {
      // SQL de cursos v2 sin correr todavía: sin vencimientos, cualquier acceso vale.
      const { data: acc1 } = await sb.from("curso_accesos").select("id").in("email", emails).limit(1);
      if (acc1 && acc1.length) return true;
    }
  } catch { /* sin cursos */ }
  return false;
}

/** Hash de contraseña guardado para un correo, o null si aún no tiene. */
export async function getCredencial(email: string): Promise<string | null> {
  try {
    const sb = supabaseAdmin();
    const { data } = await sb.from("cliente_credenciales").select("password_hash").eq("email", email.trim().toLowerCase()).maybeSingle();
    return (data?.password_hash as string | null) ?? null;
  } catch {
    return null;
  }
}

/** Crea o actualiza la contraseña (hash) de un correo. */
export async function setCredencial(email: string, passwordHash: string): Promise<void> {
  const sb = supabaseAdmin();
  await sb.from("cliente_credenciales").upsert(
    { email: email.trim().toLowerCase(), password_hash: passwordHash, updated_at: new Date().toISOString() },
    { onConflict: "email" }
  );
}

export interface ClienteProfile {
  contactoId: string | null;
  nombre: string | null;
  telefono: string | null;
  direccion: string | null;
  completo: boolean;
}

/** Perfil del cliente desde `contactos` (resuelve merged_into). */
export async function getClienteProfile(email: string): Promise<ClienteProfile> {
  const clean = email.trim().toLowerCase();
  const vacio: ClienteProfile = { contactoId: null, nombre: null, telefono: null, direccion: null, completo: false };
  try {
    const sb = supabaseAdmin();
    const { data } = await sb
      .from("contactos")
      .select("id, nombre, telefono, direccion, merged_into")
      .eq("email", clean)
      .limit(1)
      .maybeSingle();
    if (!data) return vacio;
    // Si la ficha está fusionada, sigue al contacto bueno.
    let row = data;
    if (data.merged_into) {
      const { data: target } = await sb.from("contactos").select("id, nombre, telefono, direccion").eq("id", data.merged_into).maybeSingle();
      if (target) row = { ...target, merged_into: null };
    }
    const nombre = (row.nombre as string | null) ?? null;
    const telefono = (row.telefono as string | null) ?? null;
    const direccion = (row.direccion as string | null) ?? null;
    return {
      contactoId: (row.id as string) ?? null,
      nombre, telefono, direccion,
      completo: Boolean(nombre && direccion),
    };
  } catch {
    return vacio;
  }
}

/** Guarda el perfil del cliente en `contactos` (por correo). Crea la ficha si no existe. */
export async function upsertClienteProfile(
  email: string,
  patch: { nombre?: string | null; telefono?: string | null; direccion?: string | null }
): Promise<void> {
  const clean = email.trim().toLowerCase();
  const sb = supabaseAdmin();
  const prof = await getClienteProfile(clean);
  const campos: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.nombre !== undefined) campos.nombre = patch.nombre?.trim() || null;
  if (patch.telefono !== undefined) campos.telefono = patch.telefono?.trim() || null;
  if (patch.direccion !== undefined) campos.direccion = patch.direccion?.trim() || null;

  if (prof.contactoId) {
    // Su nombre es el de su carpeta de REAPER (RAÍZ / CLIENTE / PROYECTO): si
    // lo cambia aquí, se ancla la de siempre o el estudio la pierde (pasó con
    // "Bryan De La Cruz" → "Brayan Allan De La Cruz"). Sin preguntar: mover
    // carpetas lo decide el estudio desde el panel, no el cliente.
    const nuevo = campos.nombre as string | null | undefined;
    if (nuevo && nuevo !== (prof.nombre ?? "").trim()) {
      await anclarCarpeta(sb, "contactos", prof.contactoId, prof.nombre, nuevo);
    }
    await sb.from("contactos").update(campos).eq("id", prof.contactoId);
  } else {
    await sb.from("contactos").insert({ email: clean, etapa: "cliente", origen: "sitio", ...campos });
  }
}

export interface ClienteContrato {
  id: string;
  folio: string;
  concepto: string | null;
  estado: string;
  fecha: string;
}

export interface PedidoTarea {
  id: string;
  titulo: string;
  hecho: boolean;
  completadoAt: string | null;
  /** Ronda de revisión de esta tarea: 0 = producción; 1+ = cambio de esa ronda. */
  revision: number;
  /** Pasos internos completados / totales. 0/0 = la tarea no tiene desglose. */
  subHechas: number;
  subTotal: number;
  /** Los pasos de esa canción, en orden. Vacío = la tarea no tiene desglose. */
  pasos: { id: string; titulo: string; hecho: boolean }[];
}
export interface PedidoDetalle {
  orderId: string;
  concepto: string;
  status: string;
  tipo: "beat" | "servicio";
  fecha: string;
  proyectoEstado: string | null;
  entregableUrl: string | null;
  /** Ronda de revisión en curso del proyecto (0 = sin revisiones). */
  revisionActual: number;
  /** EP o Álbum: cada tarea es una canción, no una etapa. Cambia el lenguaje. */
  esAlbum: boolean;
  /**
   * Entrega ESTIMADA (`proyectos.fecha_entrega`, YYYY-MM-DD). null si no se ha
   * fijado o si el equipo no la quiere enseñar (`entrega_visible_cliente`).
   */
  fechaEntrega: string | null;
  /** Entrega REAL, cuando ya se entregó. Manda sobre la estimada al pintarla. Misma regla de visibilidad. */
  fechaEntregaReal: string | null;
  tareas: PedidoTarea[];
  hechas: number;
  total: number;
  pct: number;
}

export interface ProyectoDePedido {
  proyectoId: string;
  contactoId: string | null;
  folio: string | null;
  titulo: string | null;
  tipo: string | null;
  limiteAlmacenamientoMb: number | null;
}

/**
 * El proyecto ligado a un pedido, SOLO si el pedido es de este correo (o un
 * alias suyo) — la misma verificación de dueño que `getPedidoDetalle`, pero
 * sin cargar tareas/avance (lo necesita la subida de archivos, que no pinta
 * el pipeline). Devuelve null si el pedido no es suyo o no tiene proyecto.
 *
 * Memoizada POR PETICIÓN (`cache` de React): la página del pedido la necesita
 * para la entrega, los renders, los comentarios y los detalles; sin esto cada
 * uno repetía la misma búsqueda (pedido → correos → proyecto). Sólo guarda
 * identidad (ids, folio, título, tipo), nada que cambie dentro de una petición.
 */
export const proyectoDelPedido = cache(async (email: string, orderId: string): Promise<ProyectoDePedido | null> => {
  const clean = email.trim().toLowerCase();
  const sb = supabaseAdmin();
  try {
    const { data: o } = await sb
      .from("orders")
      .select("id, customers(email)")
      .eq("id", orderId)
      .maybeSingle();
    if (!o) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ownerEmail = ((o.customers as any)?.email as string | null)?.toLowerCase();
    const emails = await emailsDeCliente(clean);
    if (!ownerEmail || !emails.includes(ownerEmail)) return null;

    // limite_almacenamiento_mb pedido con reintento sin la columna (SQL de
    // almacenamiento sin correr) — no debe tumbar la subida de archivos.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let proy: any = (await sb.from("proyectos").select("id, contacto_id, folio, titulo, tipo, limite_almacenamiento_mb").eq("order_id", orderId).maybeSingle()).data;
    if (!proy) {
      proy = (await sb.from("proyectos").select("id, contacto_id, folio, titulo, tipo").eq("order_id", orderId).maybeSingle()).data;
    }
    if (!proy) return null;
    return {
      proyectoId: proy.id as string,
      contactoId: (proy.contacto_id as string | null) ?? null,
      folio: (proy.folio as string | null) ?? null,
      titulo: (proy.titulo as string | null) ?? null,
      tipo: (proy.tipo as string | null) ?? null,
      limiteAlmacenamientoMb: "limite_almacenamiento_mb" in proy ? (Number(proy.limite_almacenamiento_mb) || null) : null,
    };
  } catch {
    return null;
  }
});

/**
 * Detalle de un pedido del cliente con el avance FINO de tareas visibles del
 * proyecto ligado. Devuelve null si el pedido no es de este correo.
 */
export async function getPedidoDetalle(email: string, orderId: string): Promise<PedidoDetalle | null> {
  const clean = email.trim().toLowerCase();
  const sb = supabaseAdmin();
  try {
    const { data: o } = await sb
      .from("orders")
      .select("id, type, status, summary, created_at, customers(email)")
      .eq("id", orderId)
      .maybeSingle();
    if (!o) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ownerEmail = ((o.customers as any)?.email as string | null)?.toLowerCase();
    const emails = await emailsDeCliente(clean);
    if (!ownerEmail || !emails.includes(ownerEmail)) return null; // no es su pedido (ni de un correo ligado)

    let proyectoEstado: string | null = null;
    let entregableUrl: string | null = null;
    let revisionActual = 0;
    let esAlbum = false;
    let fechaEntrega: string | null = null;
    let fechaEntregaReal: string | null = null;
    let tareas: PedidoTarea[] = [];
    const COLS_PROY = "id, tipo, estado, entregable_url, revision_actual, fecha_entrega, fecha_entrega_real";
    const leerProy = (cols: string) => sb.from("proyectos").select(cols).eq("order_id", orderId).maybeSingle();
    let res = await leerProy(`${COLS_PROY}, entrega_visible_cliente`);
    // Sin supabase-entrega-visible-cliente.sql la columna no existe: se lee lo
    // demás (el avance no se puede quedar en blanco) y las fechas siguen ocultas.
    if (res.error) res = await leerProy(COLS_PROY);
    const proy = res.data as Record<string, unknown> | null;
    if (proy) {
      proyectoEstado = (proy.estado as string) ?? null;
      entregableUrl = (proy.entregable_url as string | null) ?? null;
      revisionActual = Number(proy.revision_actual) || 0;
      esAlbum = ["ep", "album"].includes(String(proy.tipo ?? ""));
      // Por default el cliente NO ve fechas de entrega: sólo si el equipo palomeó
      // "El cliente ve la fecha" en la ficha del proyecto.
      if (proy.entrega_visible_cliente === true) {
        fechaEntrega = (proy.fecha_entrega as string | null) ?? null;
        fechaEntregaReal = (proy.fecha_entrega_real as string | null) ?? null;
      }
      const { data: ts } = await sb
        .from("proyecto_tareas")
        .select("id, titulo, hecho, completado_at, orden, visible_cliente, revision")
        .eq("proyecto_id", proy.id)
        .eq("visible_cliente", true)
        .order("orden", { ascending: true });

      // Pasos internos de cada tarea. Solo se piden los de tareas VISIBLES:
      // las subtareas no tienen bandera propia, así que heredan la del padre.
      // Se traen con su TÍTULO: en un EP cada tarea es una canción, y el cliente
      // puede abrirla para ver en qué va (grabar, mezclar, masterizar…).
      const ids = (ts ?? []).map((t) => t.id as string);
      const pasosPorTarea = new Map<string, { id: string; titulo: string; hecho: boolean }[]>();
      if (ids.length) {
        const { data: subs } = await sb
          .from("proyecto_subtareas")
          .select("id, tarea_id, titulo, hecho, orden")
          .in("tarea_id", ids)
          .order("orden", { ascending: true });
        for (const s of subs ?? []) {
          const k = s.tarea_id as string;
          const arr = pasosPorTarea.get(k) ?? [];
          arr.push({ id: s.id as string, titulo: (s.titulo as string) ?? "", hecho: Boolean(s.hecho) });
          pasosPorTarea.set(k, arr);
        }
      }

      tareas = (ts ?? []).map((t) => {
        const pasos = pasosPorTarea.get(t.id as string) ?? [];
        return {
          id: t.id as string,
          titulo: t.titulo as string,
          hecho: Boolean(t.hecho),
          completadoAt: (t.completado_at as string | null) ?? null,
          revision: Number(t.revision) || 0,
          subHechas: pasos.filter((p) => p.hecho).length,
          subTotal: pasos.length,
          pasos,
        };
      });
    }
    const hechas = tareas.filter((t) => t.hecho).length;
    const total = tareas.length;
    // Avance ponderado, IGUAL que el del tablero del equipo (getProyectos):
    // cada tarea vale lo mismo y una tarea a medias aporta su fracción de pasos.
    // Antes se contaban tareas enteras y una canción al 80% valía 0 para el cliente.
    const avance = tareas.reduce(
      (a, t) => a + (t.hecho ? 1 : t.subTotal > 0 ? t.subHechas / t.subTotal : 0),
      0,
    );
    return {
      orderId: o.id as string,
      concepto: (o.summary as string | null) || "Tu producción",
      status: (o.status as string) || "nuevo",
      tipo: o.type === "servicio" ? "servicio" : "beat",
      fecha: (o.created_at as string) || new Date().toISOString(),
      proyectoEstado,
      entregableUrl,
      revisionActual,
      esAlbum,
      fechaEntrega,
      fechaEntregaReal,
      tareas,
      hechas,
      total,
      pct: total > 0 ? Math.round((avance / total) * 100) : 0,
    };
  } catch {
    return null;
  }
}

/** Contratos del cliente (excluye borradores que aún no se le comparten). */
export async function getClienteContratos(email: string): Promise<ClienteContrato[]> {
  try {
    const sb = supabaseAdmin();
    const emails = await emailsDeCliente(email);
    const { data } = await sb
      .from("contratos")
      .select("id, folio, concepto, estado, created_at")
      .in("cliente_email", emails)
      .neq("estado", "borrador")
      .order("created_at", { ascending: false });
    return (data ?? []).map((c) => ({
      id: c.id as string,
      folio: (c.folio as string) || "",
      concepto: (c.concepto as string | null) ?? null,
      estado: (c.estado as string) || "enviado",
      fecha: (c.created_at as string) || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export interface EntregaDelPedido {
  /** Ya no debe nada: ve sus archivos finales. */
  finiquitado: boolean;
  saldo: number;
  /** Ya hay una entrega en Drive (la vea o no). */
  listas: boolean;
  /** El botón "Pagar y descargar", si al preparar la entrega se eligió ponerlo. */
  urlPago: string | null;
}

/**
 * Cómo va la entrega de este pedido, para el aviso de "se desbloquea al liquidar".
 *
 * Además LIBERA lo retenido si ya liquidó y nadie lo liberó todavía: el pago
 * pudo entrar por un camino que no avisa (una transferencia capturada días
 * después, la conciliación de ventas). Por eso se llama ANTES de
 * `rendersDelPedido`: así lo recién liberado ya aparece en la misma visita.
 */
export async function entregaDelPedido(email: string, orderId: string): Promise<EntregaDelPedido> {
  const vacio: EntregaDelPedido = { finiquitado: true, saldo: 0, listas: false, urlPago: null };
  const proy = await proyectoDelPedido(email, orderId);
  if (!proy) return vacio;

  const sb = supabaseAdmin();
  try {
    const { data: p } = await sb.from("proyectos").select("venta_id").eq("id", proy.proyectoId).maybeSingle();
    const ventaId = (p?.venta_id as string | null) ?? null;
    const s = ventaId ? await saldoDeVenta(sb, ventaId) : null;
    // Misma regla que el candado de la entrega: sin pagos registrados no cuenta como pagada.
    const finiquitado = ventaLiquidada(s);

    const { data: js } = await sb
      .from("render_jobs")
      .select("compartir, avisado_en, opciones")
      .eq("proyecto_id", proy.proyectoId)
      .in("tipo", ["entregables", "stems"])
      .eq("estado", "listo");
    const cerradas = (js ?? []).filter((j) => marcaDe(j)?.cerrado);

    const pendiente = cerradas.some((j) => !j.compartir) || (js ?? []).some(avisoRetenido);
    if (finiquitado && ventaId && pendiente) await liberarEntregas(sb, ventaId);

    const conPago = cerradas.some((j) => marcaDe(j)?.conPago);
    return {
      finiquitado,
      saldo: s ? cuentaCobro(s).saldo : 0,
      listas: cerradas.length > 0,
      urlPago: !finiquitado && conPago ? urlDePago(ventaId) : null,
    };
  } catch {
    return vacio;
  }
}

export interface ArchivoRender {
  /** Índice dentro del trabajo — así el navegador nunca ve el id de Drive. */
  idx: number;
  nombre: string;
  /** Si se reproduce embebido en la página. Ver `sePuedeOir`. */
  audio: boolean;
}

/**
 * Sólo el PREVIO (WAV 16-bit/44.1 kHz, o MP3 en los anteriores a oct-2026) se
 * reproduce dentro del panel.
 *
 * El reproductor va contra un proxy del sitio, así que cada segundo escuchado
 * pasa por Vercel. Un previo en WAV son ~35 MB por canción: se aguanta porque el
 * proxy reenvía `Range` (el navegador baja sólo lo que reproduce, y saltar en la
 * barra pide un pedazo, no el archivo). Un WAV de entregables ronda los 85 MB y
 * los stems son varios de esos — reproducirlos embebidos sería mover cientos de
 * MB por una función serverless cada vez que alguien mueve la barra de
 * progreso. Esos se descargan y ya.
 */
const sePuedeOir = (tipo: string, nombre: string) => tipo === "previo" && /\.(mp3|wav)$/i.test(nombre);

export interface RenderDelPedido {
  jobId: string;
  tipo: "previo" | "entregables" | "stems";
  previoNum: number | null;
  fecha: string;
  archivos: ArchivoRender[];
  /** El tema, en un EP/álbum: los previos se agrupan por tema. */
  tareaId: string | null;
  tema: string | null;
}

/**
 * Los renders que el equipo decidió COMPARTIR con este cliente, del más
 * reciente al más viejo.
 *
 * Dos puertas:
 *   · `compartir`: un previo interno (la casilla desmarcada al encolarlo) no
 *     existe para el cliente aunque esté subido a Drive.
 *   · el saldo: los archivos FINALES (entregables y stems) sólo aparecen si ya
 *     liquidó. Los previos no se bloquean: son para aprobar, y frenarlos frena
 *     la producción. Tampoco los stems DE TRABAJO, que son para grabar encima. El proxy de descarga revisa lo mismo, así que esconderlos
 *     aquí no es cosmético.
 */
export async function rendersDelPedido(email: string, orderId: string): Promise<RenderDelPedido[]> {
  const proy = await proyectoDelPedido(email, orderId);
  if (!proy) return [];

  const sb = supabaseAdmin();
  try {
    const [{ data }, finiquitado] = await Promise.all([
      sb
        .from("render_jobs")
        .select("id, tipo, previo_num, drive_urls, updated_at, tarea_id, opciones")
        .eq("proyecto_id", proy.proyectoId)
        .eq("compartir", true)
        .eq("estado", "listo")
        .not("drive_urls", "is", null)
        .order("updated_at", { ascending: false }),
      finiquitadoProyecto(sb, proy.proyectoId),
    ]);

    const visibles = (data ?? []).filter((j) => finiquitado || !retenidoHastaLiquidar(j));
    const idsTema = [...new Set(visibles.map((j) => j.tarea_id as string | null).filter(Boolean))] as string[];
    const temas = new Map<string, string>();
    if (idsTema.length) {
      const { data: ts } = await sb.from("proyecto_tareas").select("id, titulo").in("id", idsTema);
      for (const t of ts ?? []) temas.set(t.id as string, t.titulo as string);
    }

    return visibles
      .map((j) => {
        const urls = (j.drive_urls as { archivo: string }[] | null) ?? [];
        const tareaId = (j.tarea_id as string | null) ?? null;
        return {
          jobId: j.id as string,
          tipo: j.tipo as RenderDelPedido["tipo"],
          previoNum: j.previo_num === null || j.previo_num === undefined ? null : Number(j.previo_num),
          fecha: j.updated_at as string,
          archivos: urls.map((a, idx) => ({
            idx,
            nombre: a.archivo,
            audio: sePuedeOir(j.tipo as string, a.archivo),
          })),
          tareaId,
          tema: tareaId ? temas.get(tareaId) ?? null : null,
        };
      })
      .filter((r) => r.archivos.length > 0);
  } catch {
    // La columna `compartir` puede no existir todavía (SQL sin correr): el
    // panel del cliente no debe romperse por eso.
    return [];
  }
}

/**
 * Los renders que el estudio le mandó a este cliente y todavía se están
 * haciendo, para enseñarle el avance en su cuenta (previo, entregables, stems).
 *
 * Qué cuenta y qué no lo decide `rendersEnCursoParaCliente`. Aquí sólo se
 * traen las filas y se le pone nombre al tema. Lo devuelto viaja al navegador:
 * no se agrega nada que no deba ver (opciones, errores, enlaces de Drive).
 * Lo que se esconde (previos internos, músicos, entregas sin aviso, lo que se
 * quedó atorado) lo decide esa función; ver también `esSueltoRetenible`: un
 * entregable o stem final suelto con saldo pendiente no se enseña, porque
 * nunca vería cómo acaba. Las entregas (Preparar entrega) sí, y al terminar
 * les sale el aviso de "se desbloquean al liquidar".
 *
 * Devuelve `[]` si el pedido no es suyo o no hay nada corriendo, y `null` si
 * FALLÓ la consulta: quien llama no debe confundir un error con "ya terminó
 * todo" (haría desaparecer las tarjetas y refrescar la página de balde).
 */
export async function rendersEnCursoDelPedido(email: string, orderId: string): Promise<RenderEnCurso[] | null> {
  const proy = await proyectoDelPedido(email, orderId);
  if (!proy) return [];

  const sb = supabaseAdmin();
  try {
    const desde = new Date(Date.now() - CADUCA_HORAS * 3_600_000).toISOString();
    const { data, error } = await sb
      .from("render_jobs")
      .select("id, tipo, estado, previo_num, tarea_id, created_at, updated_at, compartir, opciones")
      .eq("proyecto_id", proy.proyectoId)
      .in("tipo", ["previo", "entregables", "stems"])
      // En vuelo, o ya listo pero de una entrega que todavía no se cierra. El
      // `error` entra sólo para saber que un hermano de la entrega falló.
      .or("estado.in.(pendiente,renderizando,subiendo,error),and(estado.eq.listo,compartir.eq.false)")
      .gte("created_at", desde);
    // Sin la columna `compartir` (SQL sin correr) tampoco se puede saber: se calla, pero no como "terminó".
    if (error) return null;

    const filas = (data ?? []) as FilaRender[];
    // El saldo sólo se consulta si hay algo que dependa de él.
    const finiquitado = filas.some(esSueltoRetenible) ? await finiquitadoProyecto(sb, proy.proyectoId) : true;
    const base = rendersEnCursoParaCliente(filas, Date.now(), finiquitado);
    if (!base.length) return [];

    const idsTema = [...new Set(base.map((j) => j.tareaId).filter((t): t is string => Boolean(t)))];
    const temas = new Map<string, string>();
    if (idsTema.length) {
      // Si esto falla sólo se pierde el nombre del tema: no es motivo para esconder el avance.
      const { data: ts } = await sb.from("proyecto_tareas").select("id, titulo").in("id", idsTema);
      for (const t of ts ?? []) temas.set(t.id as string, t.titulo as string);
    }

    return base.map(({ tareaId, ...resto }) => ({ ...resto, tema: tareaId ? temas.get(tareaId) ?? null : null }));
  } catch {
    return null;
  }
}

/**
 * Lo que el cliente ya comentó de sus previos, para pintarlo bajo cada uno.
 * `disponible: false` = la tabla todavía no existe (SQL sin correr): la caja
 * de comentarios no se muestra, igual que la de voces.
 */
export async function comentariosDelPedido(
  email: string, orderId: string,
): Promise<{ disponible: boolean; comentarios: ComentarioDelCliente[] }> {
  const proy = await proyectoDelPedido(email, orderId);
  if (!proy) return { disponible: false, comentarios: [] };
  const r = await comentariosDeProyecto(supabaseAdmin(), proy.proyectoId);
  return { disponible: r.disponible, comentarios: r.comentarios.map(paraCliente) };
}
