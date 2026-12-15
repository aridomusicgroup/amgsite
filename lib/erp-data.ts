import { supabaseAdmin } from "@/lib/supabase/admin";
import { extraerShortcode } from "@/lib/shortcode";
import { esProyectoDeCliente } from "@/lib/pedido-sync";
import { ESTADOS_NO_ABIERTOS, calcEntregas, type DashProyecto, type EntregasResumen } from "@/lib/entregas";
import { ENTIDADES_SENSIBLES } from "@/lib/actividad-modulos";
import { pasoDe, ESPERA_PROYECTO, ESPERA_TEMA, type EstadoEntrega, type PasoEntrega } from "@/lib/pasos-entrega";
import { mapaDeEntregas, claveUnidad, type ResumenEntrega } from "@/lib/entrega-estado";
import { AJUSTES_DEFAULT, type AjustesBolsas, type EscalonSueldo, type MesFinanzas } from "@/lib/bolsas";
import { limpiarAbonos, restaPorPagar, type AbonoMusico } from "@/lib/abonos-musico";
import { armarFuente, type FuenteOperacion } from "@/lib/operacion";
import { ventasPagoPendiente } from "@/lib/pago-pendiente";

export type { DashProyecto };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FilaLibre = Record<string, any>;

/**
 * `paso` es columna nueva (supabase-pasos-entrega.sql). Una columna que no
 * existe no deja el dato vacío: VACÍA LA PANTALLA ENTERA. Así que se pide con
 * ella y, si falla, sin ella.
 */
async function conRespaldo(
  ...intentos: (() => PromiseLike<{ data: unknown; error: unknown }>)[]
): Promise<{ data: FilaLibre[] }> {
  // De la consulta más completa a la más pelada; la última va sin red.
  for (const [i, intento] of intentos.entries()) {
    const r = await intento();
    if (!r.error || i === intentos.length - 1) return { data: (r.data as FilaLibre[] | null) ?? [] };
  }
  return { data: [] };
}

const COLS_TAREA = "id, proyecto_id, titulo, hecho, responsable_id, notas, fecha, orden, link_post, visible_cliente, revision, es_cancion, tonalidad, bpm";
/** Lo que el cliente escribe de cada canción (supabase-detalles-cliente.sql). */
const COLS_TAREA_CLIENTE = "notas_cliente, campos_cliente";
const COLS_SUB = "id, tarea_id, titulo, hecho, responsable_id, orden";
const EN_VUELO_RENDER = ["pendiente", "renderizando", "subiendo"];
const ACTIVOS_ENTREGA = ["cola", "produccion", "revision"];

/**
 * Cuelga el estado de la entrega de la tarea donde se ve: "Subir a Drive" en
 * una producción normal, o el TEMA en un EP (su "Subir a Drive" es subtarea).
 * Sólo en proyectos de cliente: lo interno no se entrega.
 */
function adjuntarEntregas(
  p: { id: string; clase?: string | null; tipo?: string | null; estado?: string | null },
  tareas: ProyectoTarea[],
  mapa: Map<string, ResumenEntrega>,
): void {
  if (!esProyectoDeCliente(p)) return;
  // Un proyecto ya entregado o en pausa no ofrece "Preparar entrega": el
  // cuadro no lo encontraría para renderizar.
  const activo = ACTIVOS_ENTREGA.includes(String(p.estado ?? ""));
  const vacio: ResumenEntrega = { jobs: [], retenido: false, compartido: false };
  // "Preparar entrega" sólo se habilita en revisión (ver `porQueNoEntregar`).
  const enRevision = p.estado === "revision";
  for (const t of tareas) {
    if (t.es_cancion) {
      const sub = t.subtareas.find((s) => s.paso === "entrega");
      const m = mapa.get(claveUnidad(p.id, t.id));
      if (sub || m) {
        // En un EP la revisión es del TEMA: todos sus pasos hechos menos los dos de entrega.
        const temaListo = t.subtareas.every((s) => s.paso || s.hecho);
        const e: EstadoEntrega = {
          proyectoId: p.id, tareaId: t.id, abierto: activo && !!sub && !sub.hecho && !t.hecho,
          habilitado: temaListo, porQue: temaListo ? null : ESPERA_TEMA, ...(m ?? vacio),
        };
        t.entrega = e;
      }
    } else if (t.paso === "entrega") {
      t.entrega = {
        proyectoId: p.id, tareaId: null, abierto: activo && !t.hecho,
        habilitado: enRevision, porQue: enRevision ? null : ESPERA_PROYECTO,
        ...(mapa.get(claveUnidad(p.id, null)) ?? vacio),
      };
    }
  }
}

// ─── CRM: contactos ──────────────────────────────────────────────────────────
export interface Contacto {
  id: string;
  nombre: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  etapa: string;
  origen: string | null;
  /** Reel de Instagram del que llegó (social_posts.id). */
  origenPostId: string | null;
  /** Link del video de TikTok/YouTube/Facebook del que llegó. */
  origenEnlace: string | null;
  servicio_interes: string | null;
  motivo_perdida: string | null;
  ltv: number;
  created_at: string;
  /** Nombres de fichas duplicadas que se fusionaron en esta (para validar el dedup) */
  mergedFrom: string[];
  /** Número de ventas asociadas */
  ventasCount: number;
  /** Fecha de la última compra (para recencia / reactivación) */
  ultimaCompra: string | null;
  /** Qué compró esa última vez ("LUNA DE MIEL", "EP") — para el mensaje de recompra. */
  ultimaCompraConcepto: string | null;
  /**
   * Tipo de esa última venta ("Licencia básica", "Beat personalizado"). El
   * concepto suele ser el nombre del beat, así que el TIPO es lo único que dice
   * en qué escalón va el cliente y qué toca ofrecerle después.
   */
  ultimaCompraTipo: string | null;
  /** Proyectos suyos que siguen abiertos (ni entregados, ni cerrados, ni cancelados). */
  proyectosAbiertos: number;
  /** Qué toca hacer con este contacto ("llamar", "mandar cotización"). */
  proximaAccion: string | null;
  /** Cuándo toca (YYYY-MM-DD). Vencida = ya pasó y sigue abierta. */
  proximaFecha: string | null;
  /**
   * Lo que este cliente debe, sumando TODAS sus ventas con saldo.
   *
   * Se persigue por PERSONA y no por venta: `getVentas()` devuelve el saldo
   * suelto por folio, así que un cliente con dos ventas parciales se acababa
   * persiguiendo dos veces. Y Clientes —que es donde está el historial
   * completo— no mostraba dinero en absoluto.
   *
   * Misma regla que `getVentas()`: **venta sin renglones en `pagos` = cobrada
   * al 100%**. Es discutible, pero tiene que ser la MISMA en las dos partes,
   * o Clientes y Ventas dirían números distintos del mismo dinero. Lo que hace
   * esa regla verdadera es conciliar (ver `ConciliarVentas`).
   */
  saldo: number;
  /** Días de la deuda más VIEJA. Para cobrar, la antigüedad pesa más que el monto. */
  saldoDias: number;
  /**
   * No escribirle por ningún canal automático.
   *
   * Lo único que hace segura cualquier automatización, y hasta ahora no
   * existía: sin esto le seguiríamos mandando correos a quien ya nos bloqueó
   * en WhatsApp e Instagram. Excluye de cobranza, de recompra y del
   * recordatorio diario.
   */
  noContactar: boolean;
}

export const ETAPAS = ["lead", "negociacion", "cliente", "recurrente", "perdido", "inactivo"] as const;

export const ETAPA_LABEL: Record<string, string> = {
  lead: "Lead",
  negociacion: "Negociación",
  cliente: "Cliente",
  recurrente: "Recurrente",
  perdido: "Perdido",
  inactivo: "Inactivo",
};

export async function getContactos(): Promise<Contacto[]> {
  const sb = supabaseAdmin();
  const [activosRes, fusionadosRes, ventasRes, proyRes, pagosRes, pendientes] = await Promise.all([
    // `no_contactar` es columna nueva. PostgREST falla la consulta ENTERA ante
    // una columna inexistente, así que sin este reintento la pantalla de
    // Clientes se quedaría EN BLANCO —no sin ese dato, en blanco— desde el
    // despliegue hasta que alguien corra supabase-cobranza.sql.
    (async () => {
      const COLS = "id, nombre, telefono, email, direccion, etapa, origen, servicio_interes, motivo_perdida, ltv, created_at, proxima_accion, proxima_fecha";
      // Reel/link de origen también son nuevos (supabase-origen-clientes.sql).
      const conOrigen = await sb.from("contactos").select(`${COLS}, no_contactar, origen_post_id, origen_enlace`)
        .is("merged_into", null).order("ltv", { ascending: false }).limit(2000);
      if (!conOrigen.error) return conOrigen;
      const conMarca = await sb.from("contactos").select(`${COLS}, no_contactar`)
        .is("merged_into", null).order("ltv", { ascending: false }).limit(2000);
      if (!conMarca.error) return conMarca;
      return sb.from("contactos").select(COLS)
        .is("merged_into", null).order("ltv", { ascending: false }).limit(2000);
    })(),
    sb.from("contactos").select("nombre, merged_into").not("merged_into", "is", null),
    sb.from("ventas").select("id, contacto_id, fecha, beat_nombre, tipo, total_mxn").not("contacto_id", "is", null),
    sb.from("proyectos").select("contacto_id, estado").not("contacto_id", "is", null),
    // Para el saldo por persona. Va aparte de `ventas` porque `pagos` no tiene
    // `contacto_id`: se cruza por `venta_id`.
    sb.from("pagos").select("venta_id, monto_mxn"),
    ventasPagoPendiente(sb),
  ]);

  // Nombres consolidados por ficha sobreviviente
  const mergedBy = new Map<string, string[]>();
  for (const f of fusionadosRes.data ?? []) {
    const t = f.merged_into as string;
    if (!t) continue;
    const arr = mergedBy.get(t) ?? [];
    if (f.nombre) arr.push(f.nombre as string);
    mergedBy.set(t, arr);
  }
  // Conteo de ventas y última compra por contacto
  const ventasBy = new Map<string, number>();
  const ultimaBy = new Map<string, string>();
  const conceptoBy = new Map<string, string | null>();
  const tipoBy = new Map<string, string | null>();
  for (const v of ventasRes.data ?? []) {
    const id = v.contacto_id as string;
    ventasBy.set(id, (ventasBy.get(id) ?? 0) + 1);
    const f = v.fecha as string | null;
    if (f && (!ultimaBy.has(id) || f > ultimaBy.get(id)!)) {
      ultimaBy.set(id, f);
      conceptoBy.set(id, (v.beat_nombre as string | null) || (v.tipo as string | null) || null);
      tipoBy.set(id, (v.tipo as string | null) ?? null);
    }
  }
  // ── Saldo por persona ─────────────────────────────────────────────────────
  const cobradoPorVenta = new Map<string, number>();
  // Las que no han pagado nada cuentan como "con pagos por $0" (lib/pago-pendiente.ts).
  const tienePagos = new Set<string>(pendientes);
  for (const p of pagosRes.data ?? []) {
    const id = p.venta_id as string;
    tienePagos.add(id);
    cobradoPorVenta.set(id, (cobradoPorVenta.get(id) ?? 0) + (Number(p.monto_mxn) || 0));
  }
  const saldoBy = new Map<string, number>();
  const saldoDesdeBy = new Map<string, string>();
  for (const v of ventasRes.data ?? []) {
    const vid = v.id as string;
    // Sin pagos = cobrada. Misma regla que getVentas(), a propósito.
    if (!tienePagos.has(vid)) continue;
    const total = Number(v.total_mxn) || 0;
    const saldo = total - (cobradoPorVenta.get(vid) ?? 0);
    if (saldo <= 0.5) continue;
    const cid = v.contacto_id as string;
    saldoBy.set(cid, (saldoBy.get(cid) ?? 0) + saldo);
    const f = v.fecha as string | null;
    // La más VIEJA de sus deudas manda: es la que marca la urgencia.
    if (f && (!saldoDesdeBy.has(cid) || f < saldoDesdeBy.get(cid)!)) saldoDesdeBy.set(cid, f);
  }

  // Trabajo que todavía les debemos: bloquea la oferta de recompra.
  const abiertosBy = new Map<string, number>();
  for (const p of proyRes.data ?? []) {
    if (ESTADOS_NO_ABIERTOS.includes(p.estado as string)) continue;
    const id = p.contacto_id as string;
    abiertosBy.set(id, (abiertosBy.get(id) ?? 0) + 1);
  }

  return (activosRes.data ?? []).map((c) => ({
    ...c,
    ltv: Number(c.ltv) || 0,
    mergedFrom: mergedBy.get(c.id as string) ?? [],
    ventasCount: ventasBy.get(c.id as string) ?? 0,
    ultimaCompra: ultimaBy.get(c.id as string) ?? null,
    ultimaCompraConcepto: conceptoBy.get(c.id as string) ?? null,
    ultimaCompraTipo: tipoBy.get(c.id as string) ?? null,
    proyectosAbiertos: abiertosBy.get(c.id as string) ?? 0,
    proximaAccion: (c.proxima_accion as string | null) ?? null,
    proximaFecha: (c.proxima_fecha as string | null) ?? null,
    noContactar: (c as Record<string, unknown>).no_contactar === true,
    origenPostId: ((c as Record<string, unknown>).origen_post_id as string | null) ?? null,
    origenEnlace: ((c as Record<string, unknown>).origen_enlace as string | null) ?? null,
    saldo: saldoBy.get(c.id as string) ?? 0,
    saldoDias: (() => {
      const f = saldoDesdeBy.get(c.id as string);
      return f ? Math.floor((Date.now() - new Date(f).getTime()) / 86400000) : 0;
    })(),
  })) as Contacto[];
}

/**
 * Ciclos de recompra ya resueltos (programados u omitidos). Se guardan como
 * `interacciones.external_id = recompra:<contacto>:<fecha última compra>`, así
 * que basta un `like` para saber a quién ya no hay que volver a proponer.
 */
export async function getRecompraMarcas(): Promise<Set<string>> {
  const sb = supabaseAdmin();
  const { data } = await sb
    .from("interacciones")
    .select("external_id")
    .like("external_id", "recompra:%")
    .limit(5000);
  return new Set((data ?? []).map((r) => r.external_id as string));
}

// ─── Ventas ──────────────────────────────────────────────────────────────────
export interface Venta {
  id: string;
  folio: string | null;
  fecha: string;
  cliente: string | null;
  tipo: string | null;
  beat_nombre: string | null;
  canal: string | null;
  moneda: string;
  total_mxn: number;
  /** Comisión de plataforma asociada (egreso BSC-…) si la hay. */
  comision: number;
  /** total_mxn − comisión: lo que de verdad entra. */
  neto: number;
  /** Suma de pagos recibidos (base efectivo). Sin pagos = cobrada al 100%. */
  cobrado: number;
  /** total_mxn − cobrado: lo que falta por cobrar. */
  saldo: number;
  /** liquidada · parcial (anticipo) · pendiente (registrada sin pago) */
  estadoPago: "liquidada" | "parcial" | "pendiente";
  /**
   * Si la venta tiene AL MENOS un renglón en `pagos`.
   *
   * Distingue las dos cosas que `estadoPago: "liquidada"` mezcla: cobrada de
   * verdad (con su rastro de pagos) contra **cobrada por suposición** — la
   * regla de arriba, "sin pagos = 100%". Son 231 de 262 ventas por $410,240,
   * y 28 de ellas son trabajos de estudio de $7,000 a $12,000 donde esa
   * suposición no es obvia. Sin este campo no hay forma de saber cuáles
   * revisar, y el "por cobrar" del panel es una creencia, no un dato.
   */
  tienePagos: boolean;
  /** Para poder juntar la deuda POR PERSONA y no sólo por venta. */
  contactoId: string | null;
  /** costo de músicos de sesión (COGS de la venta) — editable */
  costo_extra: number;
  /** instrumentos/músicos de la venta ("TOLOLOCHE, CHARCHETAS") — para sugerir músicos */
  extras: string | null;
  medio_pago: string | null;
  quien_cerro: string | null;
}

export async function getVentas(): Promise<Venta[]> {
  const sb = supabaseAdmin();
  // ventas/pagos piden comision_stripe_mxn con reintento sin la columna — ver
  // el mismo patrón en getFinanzasERP (si el SQL no ha corrido, no se pierden
  // ventas/pagos enteros por pedir una columna que aún no existe).
  const ventasQuery = (async () => {
    const withComision = await sb
      .from("ventas")
      .select("id, folio, fecha, tipo, beat_nombre, canal, moneda, total_mxn, costo_extra, extras, medio_pago, quien_cerro, contacto_id, comision_stripe_mxn, contactos(nombre)")
      .order("fecha", { ascending: false })
      .limit(1000);
    if (!withComision.error) return withComision;
    return sb
      .from("ventas")
      .select("id, folio, fecha, tipo, beat_nombre, canal, moneda, total_mxn, costo_extra, extras, medio_pago, quien_cerro, contacto_id, contactos(nombre)")
      .order("fecha", { ascending: false })
      .limit(1000);
  })();
  const pagosQuery = (async () => {
    const withComision = await sb.from("pagos").select("venta_id, monto_mxn, comision_stripe_mxn");
    if (!withComision.error) return withComision;
    return sb.from("pagos").select("venta_id, monto_mxn");
  })();
  const [ventasRes, comisionesRes, pagosRes, pendientes] = await Promise.all([
    ventasQuery,
    // Comisiones (egresos BSC-{idKey}) → para mostrar el neto junto al bruto.
    sb.from("egresos").select("folio, total_mxn").like("folio", "BSC-%"),
    // Pagos (anticipos/finiquitos). Si la tabla aún no existe, .data es null → [].
    pagosQuery,
    ventasPagoPendiente(sb),
  ]);

  const comisionPorClave = new Map<string, number>();
  for (const e of comisionesRes.data ?? []) {
    const folio = e.folio as string | null;
    if (folio) comisionPorClave.set(folio.slice(4), Number(e.total_mxn) || 0); // quita "BSC-"
  }

  // Cobrado por venta. Solo las ventas con pagos usan el modelo de anticipos;
  // las que no tienen pagos se asumen cobradas al 100% (instantáneo / histórico).
  // De paso suma la comisión real de Stripe de sus tramos (cotización pagada
  // por partes) — el checkout directo trae la suya propia en `ventas`.
  const cobradoPorVenta = new Map<string, number>();
  const comisionStripePorVenta = new Map<string, number>();
  // Las que no han pagado nada: "con pagos por $0" → deben el total y no se concilian.
  const tienePagos = new Set<string>(pendientes);
  for (const p of pagosRes.data ?? []) {
    const id = p.venta_id as string;
    tienePagos.add(id);
    cobradoPorVenta.set(id, (cobradoPorVenta.get(id) ?? 0) + (Number(p.monto_mxn) || 0));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const comisionTramo = Number((p as any).comision_stripe_mxn) || 0;
    if (comisionTramo > 0) comisionStripePorVenta.set(id, (comisionStripePorVenta.get(id) ?? 0) + comisionTramo);
  }

  return (ventasRes.data ?? []).map((v) => {
    const id = v.id as string;
    const folio = v.folio as string | null;
    const total = Number(v.total_mxn) || 0;
    const comisionBeatstars = folio && folio.startsWith("BS-") ? comisionPorClave.get(folio.slice(3)) ?? 0 : 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const comisionStripe = Number((v as any).comision_stripe_mxn) || comisionStripePorVenta.get(id) || 0;
    const comision = comisionBeatstars + comisionStripe;
    const tiene = tienePagos.has(id);
    const cobrado = tiene ? cobradoPorVenta.get(id) ?? 0 : total;
    const saldo = Math.max(0, total - cobrado);
    const estadoPago: Venta["estadoPago"] =
      saldo <= 0.5 ? "liquidada" : cobrado > 0.5 ? "parcial" : "pendiente";
    return {
      id,
      folio,
      tienePagos: tiene,
      contactoId: (v.contacto_id as string | null) ?? null,
      fecha: v.fecha as string,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      cliente: ((v.contactos as any)?.nombre ?? null) as string | null,
      tipo: v.tipo as string | null,
      beat_nombre: v.beat_nombre as string | null,
      canal: v.canal as string | null,
      moneda: (v.moneda as string) || "MXN",
      total_mxn: total,
      comision,
      neto: total - comision,
      cobrado,
      saldo,
      estadoPago,
      costo_extra: Number(v.costo_extra) || 0,
      extras: (v.extras as string | null) ?? null,
      medio_pago: v.medio_pago as string | null,
      quien_cerro: v.quien_cerro as string | null,
    };
  });
}

// ─── Inventario de beats (para el selector y la reconciliación) ──────────────
export interface InventarioBeat {
  id: string;
  folio: string | null;
  nombre: string;
  estado: string;
  catalogo_beat_id: string | null;
}

export async function getInventario(): Promise<InventarioBeat[]> {
  const sb = supabaseAdmin();
  const { data } = await sb
    .from("inventario_beats")
    .select("id, folio, nombre, estado, catalogo_beat_id")
    .order("nombre", { ascending: true })
    .limit(2000);
  return (data ?? []) as InventarioBeat[];
}

// ─── Finanzas + Reparto trimestral ───────────────────────────────────────────
export interface QuarterAgg {
  key: string;            // "2026-T1"
  label: string;          // "T1 2026"
  ingresos: number;
  costosDirectos: number; // músicos (costo_extra de ventas)
  gastosOperativos: number; // egresos no-capex
  nomina: number;         // sueldos pagados
}
export interface SocioMin { id: string; nombre: string; participacion_pct: number }
/** Un reparto ya hecho (a cuenta o de cierre de trimestre). */
export interface RepartoRow { id: string; periodo: string; estado: string; notas: string | null; total: number; fecha: string | null }
export interface EquipoRow {
  id: string; nombre: string; rol: string; participacion_pct: number;
  pago_base: number; periodicidad: string; pago_variable: boolean; activo: boolean;
}
export interface EgresoRow {
  id: string; fecha: string; categoria: string | null; proveedor: string | null;
  descripcion: string | null; total_mxn: number; es_capex: boolean;
}
export interface NominaRow {
  id: string; persona: string; periodo_inicio: string; monto: number; estado: string; tipo: string;
}
export interface IngresoRow {
  id: string; folio: string | null; fecha: string; fuente: string | null;
  concepto: string | null; moneda: string; monto_mxn: number; recurrente: boolean; nota: string | null;
}
/** Una venta para elegir a cuál se liga un pago a músico. */
export interface VentaParaPago {
  id: string; folio: string | null; fecha: string | null; concepto: string | null; cliente: string | null; extras: string | null;
}

export interface PagoMusicoRow {
  id: string; venta: string | null; beat: string | null; cliente: string | null; proyecto: string | null;
  musico: string | null;
  monto: number; fecha: string | null; medio_pago: string | null; pagado: boolean; nota: string | null;
  /** Anticipos que ya se le dieron de este pago (vacío si no hubo). */
  abonos: AbonoMusico[];
}

/** Los ajustes de las bolsas (`finanzas_ajustes`); sin la fila o sin la tabla, los valores por defecto. */
function ajustesDeFila(aj: FilaLibre | null): AjustesBolsas {
  if (!aj) return AJUSTES_DEFAULT;
  const num = (v: unknown, d: number) => (v === null || v === undefined || isNaN(Number(v)) ? d : Number(v));
  return {
    impuestosPct: num(aj.impuestos_pct, AJUSTES_DEFAULT.impuestosPct),
    colchonPct: num(aj.colchon_pct, AJUSTES_DEFAULT.colchonPct),
    colchonMeta: num(aj.colchon_meta, AJUSTES_DEFAULT.colchonMeta),
    colchonInicial: num(aj.colchon_inicial, 0),
    inicio: (aj.inicio as string | null) ?? AJUSTES_DEFAULT.inicio,
    escalones: Array.isArray(aj.escalones) && aj.escalones.length
      ? (aj.escalones as EscalonSueldo[]).map((e) => ({ desde: Number(e.desde) || 0, semanal: Number(e.semanal) || 0 }))
      : AJUSTES_DEFAULT.escalones,
    guardado: true,
  };
}

const quarterOf = (fecha: string) => {
  const d = new Date(fecha + "T12:00:00");
  const q = Math.floor(d.getMonth() / 3) + 1;
  return { key: `${d.getFullYear()}-T${q}`, label: `T${q} ${d.getFullYear()}` };
};

export async function getFinanzasERP() {
  const sb = supabaseAdmin();
  const [ventasRes, egresosRes, nominaRes, equipoRes, pagosRes, ingresosRes, pagosMusicoRes, repartosRes, ajustesRes, pendientes] = await Promise.all([
    sb.from("ventas").select("id, fecha, total_mxn, costo_extra, folio, beat_nombre, tipo, extras, contactos(nombre)"),
    sb.from("egresos").select("id, fecha, categoria, proveedor, descripcion, total_mxn, es_capex").order("fecha", { ascending: false }),
    // Toda la nómina (no solo la reciente): los totales por trimestre y por mes salen de aquí.
    sb.from("nomina").select("id, persona_id, periodo_inicio, monto, estado, tipo, equipo(nombre)").order("periodo_inicio", { ascending: false }).limit(5000),
    sb.from("equipo").select("id, nombre, rol, participacion_pct, pago_base, periodicidad, pago_variable, activo").order("rol"),
    // Pagos (anticipos/finiquitos). Si la tabla no existe, .data es null → [].
    sb.from("pagos").select("venta_id, fecha, monto_mxn"),
    // Otros ingresos (YouTube, streaming…). Si la tabla no existe, .data es null → [].
    sb.from("ingresos").select("id, folio, fecha, fuente, concepto, moneda, monto_mxn, recurrente, nota").order("fecha", { ascending: false }),
    // Pagos a músicos (COGS itemizado). Trae venta + cliente + proyecto ligado.
    // Si la tabla no existe, .data es null → [].
    // `abonos` (anticipos) es columna nueva: sin supabase-pagos-musico-anticipos.sql se pide sin ella.
    (async () => {
      const REL = "ventas(folio, beat_nombre, contactos(nombre), proyectos(titulo))";
      const leer = (cols: string) => sb.from("pagos_musico").select(`${cols}, ${REL}`).order("fecha", { ascending: false });
      const conAbonos = await leer("id, monto, fecha, medio_pago, pagado, nota, musico, abonos");
      return conAbonos.error ? leer("id, monto, fecha, medio_pago, pagado, nota, musico") : conAbonos;
    })(),
    // Repartos ya hechos, con lo que recibió cada socio.
    sb.from("repartos").select("id, periodo, estado, notas, created_at, reparto_socio(socio_id, monto, estado, fecha_pago)").order("created_at", { ascending: false }),
    // Ajustes de las bolsas (supabase-bolsas.sql). Sin la tabla → valores por defecto.
    sb.from("finanzas_ajustes").select("*").eq("id", 1).maybeSingle(),
    ventasPagoPendiente(sb),
  ]);

  const quarters = new Map<string, QuarterAgg>();
  const ensureQ = (fecha: string) => {
    const { key, label } = quarterOf(fecha);
    if (!quarters.has(key)) quarters.set(key, { key, label, ingresos: 0, costosDirectos: 0, gastosOperativos: 0, nomina: 0 });
    return quarters.get(key)!;
  };
  // Lo mismo por mes, para las bolsas (lib/bolsas.ts): ahí "directos" incluye
  // las comisiones de plataforma y "operación" la nómina de colaboradores.
  const meses = new Map<string, MesFinanzas>();
  const ensureM = (fecha: string) => {
    const mes = fecha.slice(0, 7);
    if (!meses.has(mes)) meses.set(mes, { mes, cobrado: 0, directos: 0, operacion: 0, sueldosSocios: 0 });
    return meses.get(mes)!;
  };

  // Ventas que tienen pagos registrados → su ingreso se reconoce por pago (base
  // efectivo), no por el total al cierre. Las demás cuentan su total en su fecha.
  // Las que no han pagado nada tampoco cuentan su total: no ha entrado dinero.
  const ventasConPagos = new Set<string>(pendientes);
  for (const p of pagosRes.data ?? []) if (p.venta_id) ventasConPagos.add(p.venta_id as string);

  let ingresosTot = 0, costosTot = 0, gastosTot = 0, nominaTot = 0, capexTot = 0;
  for (const v of ventasRes.data ?? []) {
    if (!v.fecha) continue;
    const q = ensureQ(v.fecha);
    // El costo de músicos (COGS) se imputa siempre en la fecha de la venta.
    q.costosDirectos += Number(v.costo_extra) || 0;
    costosTot += Number(v.costo_extra) || 0;
    ensureM(v.fecha).directos += Number(v.costo_extra) || 0;
    // Ingreso: si no tiene pagos, su total cuenta en su fecha (instantáneo/histórico).
    if (!ventasConPagos.has(v.id as string)) {
      q.ingresos += Number(v.total_mxn) || 0;
      ingresosTot += Number(v.total_mxn) || 0;
      ensureM(v.fecha).cobrado += Number(v.total_mxn) || 0;
    }
  }
  // Ingreso de las ventas con anticipos: cada pago en el trimestre de su fecha.
  for (const p of pagosRes.data ?? []) {
    const f = p.fecha as string | null;
    if (!f) continue;
    const monto = Number(p.monto_mxn) || 0;
    ensureQ(f).ingresos += monto;
    ensureM(f).cobrado += monto;
    ingresosTot += monto;
  }
  // Otros ingresos (YouTube/streaming/payouts): entran igual que las ventas.
  const ingresos: IngresoRow[] = [];
  for (const i of ingresosRes.data ?? []) {
    const row: IngresoRow = {
      id: i.id as string, folio: (i.folio as string | null) ?? null, fecha: i.fecha as string,
      fuente: (i.fuente as string | null) ?? null, concepto: (i.concepto as string | null) ?? null,
      moneda: (i.moneda as string) || "MXN", monto_mxn: Number(i.monto_mxn) || 0,
      recurrente: Boolean(i.recurrente), nota: (i.nota as string | null) ?? null,
    };
    ingresos.push(row);
    if (row.fecha) { ensureQ(row.fecha).ingresos += row.monto_mxn; ingresosTot += row.monto_mxn; ensureM(row.fecha).cobrado += row.monto_mxn; }
  }
  const egresos: EgresoRow[] = [];
  for (const e of egresosRes.data ?? []) {
    const row: EgresoRow = {
      id: e.id as string, fecha: e.fecha as string, categoria: e.categoria as string | null,
      proveedor: e.proveedor as string | null, descripcion: e.descripcion as string | null,
      total_mxn: Number(e.total_mxn) || 0, es_capex: Boolean(e.es_capex),
    };
    egresos.push(row);
    if (e.fecha) {
      if (row.es_capex) capexTot += row.total_mxn;
      // Sueldos capturados como egreso antes de que existiera la tabla
      // `nomina` (abr–jun 2026): son nómina, no gasto operativo. La utilidad
      // no cambia; cambia en qué renglón se ven.
      else if (row.categoria === "Nómina") { ensureQ(e.fecha).nomina += row.total_mxn; nominaTot += row.total_mxn; ensureM(e.fecha).operacion += row.total_mxn; }
      else {
        ensureQ(e.fecha).gastosOperativos += row.total_mxn; gastosTot += row.total_mxn;
        // Comisiones de plataforma: costo directo de la venta, no operación.
        if ((row.categoria ?? "").startsWith("Comisión")) ensureM(e.fecha).directos += row.total_mxn;
        else ensureM(e.fecha).operacion += row.total_mxn;
      }
    }
  }
  // Comisión de Stripe: ya está sumada arriba como un Egreso normal (mismo
  // trato que BeatStars) — este total es solo informativo, para el pie de
  // página de Finanzas. NO se vuelve a sumar a ningún total.
  const comisionStripeTot = egresos.reduce((a, e) => a + (e.categoria === "Comisión Stripe" ? e.total_mxn : 0), 0);
  const socioIds = new Set((equipoRes.data ?? []).filter((e) => e.rol === "socio").map((e) => e.id as string));
  const nomina: NominaRow[] = [];
  for (const n of nominaRes.data ?? []) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const persona = ((n.equipo as any)?.nombre ?? "—") as string;
    nomina.push({
      id: n.id as string, persona, periodo_inicio: n.periodo_inicio as string,
      monto: Number(n.monto) || 0, estado: n.estado as string, tipo: n.tipo as string,
    });
    if (n.periodo_inicio) {
      ensureQ(n.periodo_inicio).nomina += Number(n.monto) || 0; nominaTot += Number(n.monto) || 0;
      const m = ensureM(n.periodo_inicio);
      if (socioIds.has(n.persona_id as string)) m.sueldosSocios += Number(n.monto) || 0;
      else m.operacion += Number(n.monto) || 0;
    }
  }

  const equipo = (equipoRes.data ?? []).map((e) => ({
    id: e.id as string, nombre: e.nombre as string, rol: e.rol as string,
    participacion_pct: Number(e.participacion_pct) || 0, pago_base: Number(e.pago_base) || 0,
    periodicidad: e.periodicidad as string, pago_variable: Boolean(e.pago_variable), activo: Boolean(e.activo),
  })) as EquipoRow[];

  const socios: SocioMin[] = equipo
    .filter((e) => e.rol === "socio")
    .map((e) => ({ id: e.id, nombre: e.nombre, participacion_pct: e.participacion_pct }));

  // Pagos a músicos (COGS itemizado). Ya vienen sumados en costo_extra de cada
  // venta (por eso NO se restan otra vez aquí); esta lista es solo para verlos.
  const pagosMusico: PagoMusicoRow[] = [];
  let musicoTot = 0, musicoPendiente = 0;
  for (const p of (pagosMusicoRes.data ?? []) as unknown as FilaLibre[]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const v = (p.ventas as any) ?? null;
    // proyectos embebido es arreglo (relación inversa por venta_id) → tomamos el 1º.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const proy = v ? ((Array.isArray(v.proyectos) ? v.proyectos[0] : v.proyectos) as any) : null;
    const monto = Number(p.monto) || 0;
    const pagado = Boolean(p.pagado);
    pagosMusico.push({
      id: p.id as string,
      venta: v ? ((v.folio as string) || null) : null,
      beat: v ? ((v.beat_nombre as string | null) ?? null) : null,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      cliente: v ? (((v.contactos as any)?.nombre as string | null) ?? null) : null,
      proyecto: (proy?.titulo as string | null) ?? null,
      musico: (p.musico as string | null) ?? null, monto, fecha: (p.fecha as string | null) ?? null,
      medio_pago: (p.medio_pago as string | null) ?? null, pagado, nota: (p.nota as string | null) ?? null,
      abonos: limpiarAbonos(p.abonos),
    });
    musicoTot += monto;
    // Lo pendiente es lo que falta darle, no el total: un anticipo ya salió.
    musicoPendiente += restaPorPagar(monto, pagado, limpiarAbonos(p.abonos));
  }

  // Repartos ya hechos (tablas `repartos` + `reparto_socio`), por trimestre.
  const repartos: RepartoRow[] = (repartosRes.data ?? []).map((r) => {
    const porSocio = (r.reparto_socio as FilaLibre[] | null) ?? [];
    return {
      id: r.id as string, periodo: r.periodo as string, estado: r.estado as string,
      notas: (r.notas as string | null) ?? null,
      total: porSocio.reduce((a, s) => a + (Number(s.monto) || 0), 0),
      fecha: (porSocio.find((s) => s.fecha_pago)?.fecha_pago as string | undefined) ?? ((r.created_at as string | null)?.slice(0, 10) ?? null),
    };
  });
  const repartidoPorTrimestre: Record<string, number> = {};
  for (const r of repartos) repartidoPorTrimestre[r.periodo] = (repartidoPorTrimestre[r.periodo] ?? 0) + r.total;

  const ajustes = ajustesDeFila(ajustesRes.data as FilaLibre | null);

  return {
    meses: [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes)),
    ajustes,
    repartos,
    repartidoPorTrimestre,
    quarters: [...quarters.values()].sort((a, b) => b.key.localeCompare(a.key)),
    socios,
    equipo,
    egresos,
    ingresos,
    nomina,
    pagosMusico,
    // Las más recientes primero: el pago a un músico casi siempre es de una venta de estas semanas.
    ventasParaPago: [...(ventasRes.data ?? [])]
      .sort((a, b) => String(b.fecha ?? "").localeCompare(String(a.fecha ?? "")))
      .map((v): VentaParaPago => ({
        id: v.id as string,
        folio: (v.folio as string | null) ?? null,
        fecha: (v.fecha as string | null) ?? null,
        concepto: ((v.beat_nombre as string | null) || (v.tipo as string | null)) ?? null,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        cliente: ((v.contactos as any)?.nombre as string | null) ?? null,
        extras: (v.extras as string | null) ?? null,
      })),
    totals: { ingresos: ingresosTot, costosDirectos: costosTot, gastosOperativos: gastosTot, nomina: nominaTot, capex: capexTot, musico: musicoTot, musicoPendiente, comisionStripe: comisionStripeTot },
  };
}

// ─── Dashboard dinámico (datos crudos para filtrar en el cliente) ────────────
export interface DashVenta {
  fecha: string; total_mxn: number; costo_extra: number;
  canal: string | null; tipo: string | null; beat_nombre: string | null; cliente: string | null;
}
/** Evento de ingreso en base efectivo (lo cobrado): 1 por pago, o el total si la
 *  venta no tiene pagos (instantáneo/histórico). Hereda los atributos de su venta. */
export interface DashIngreso {
  fecha: string; monto: number;
  canal: string | null; tipo: string | null; beat_nombre: string | null; cliente: string | null;
}
export interface DashEgreso { fecha: string; total_mxn: number; es_capex: boolean; categoria: string | null }
export interface DashContacto { created_at: string; etapa: string; origen: string | null; ltv: number; nombre: string | null }

export async function getDashboardData(): Promise<{
  ventas: DashVenta[]; ingresos: DashIngreso[]; egresos: DashEgreso[]; contactos: DashContacto[];
  proyectos: DashProyecto[];
  /** Para la pestaña Operación: se arma con lo ya leído aquí, sin volver a consultar tablas grandes. */
  fuenteOperacion: FuenteOperacion;
}> {
  const sb = supabaseAdmin();
  const [vRes, eRes, cRes, pRes, iRes, nRes, prRes, equipoRes, ajustesRes, pendientes] = await Promise.all([
    sb.from("ventas").select("id, fecha, total_mxn, costo_extra, canal, tipo, beat_nombre, contactos(nombre)").limit(5000),
    sb.from("egresos").select("fecha, total_mxn, es_capex, categoria, proveedor, descripcion").limit(5000),
    sb.from("contactos").select("created_at, etapa, origen, ltv, nombre").is("merged_into", null).limit(5000),
    sb.from("pagos").select("venta_id, fecha, monto_mxn").limit(5000),
    sb.from("ingresos").select("fecha, monto_mxn, fuente").limit(5000),
    sb.from("nomina").select("persona_id, periodo_inicio, fecha_pago, monto, estado").limit(5000),
    sb.from("proyectos").select("id, folio, titulo, clase, tipo, estado, venta_id, created_at, fecha_entrega, fecha_entrega_real").limit(5000),
    // Quién es del equipo y cuánto se le paga: de ahí sale el costo de operar.
    sb.from("equipo").select("id, nombre, rol, pago_base, periodicidad, activo"),
    // Ajustes de las bolsas (supabase-bolsas.sql). Sin la tabla → valores por defecto.
    sb.from("finanzas_ajustes").select("*").eq("id", 1).maybeSingle(),
    ventasPagoPendiente(sb),
  ]);

  // Pagos por venta (si la tabla no existe, queda vacío → todo se cobra al 100%).
  const pagosPorVenta = new Map<string, { fecha: string; monto: number }[]>();
  for (const p of pRes.data ?? []) {
    const id = p.venta_id as string;
    if (!id) continue;
    const arr = pagosPorVenta.get(id) ?? [];
    arr.push({ fecha: p.fecha as string, monto: Number(p.monto_mxn) || 0 });
    pagosPorVenta.set(id, arr);
  }

  const ventas: DashVenta[] = [];
  const ingresos: DashIngreso[] = [];
  for (const v of vRes.data ?? []) {
    const canal = v.canal as string | null;
    const tipo = v.tipo as string | null;
    const beat_nombre = v.beat_nombre as string | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cliente = ((v.contactos as any)?.nombre ?? null) as string | null;
    const total = Number(v.total_mxn) || 0;
    ventas.push({ fecha: v.fecha as string, total_mxn: total, costo_extra: Number(v.costo_extra) || 0, canal, tipo, beat_nombre, cliente });

    const pagos = pagosPorVenta.get(v.id as string);
    if (pagos && pagos.length) {
      // Base efectivo: cada pago cuenta como ingreso en SU fecha.
      for (const p of pagos) if (p.fecha) ingresos.push({ fecha: p.fecha, monto: p.monto, canal, tipo, beat_nombre, cliente });
    } else if (v.fecha && !pendientes.has(v.id as string)) {
      // Sin pagos = cobrada al 100% en la fecha de la venta (instantáneo/histórico),
      // salvo que esté marcada como "no ha pagado nada".
      ingresos.push({ fecha: v.fecha as string, monto: total, canal, tipo, beat_nombre, cliente });
    }
  }
  // Otros ingresos (YouTube/streaming/payouts) como ingreso en base efectivo.
  for (const i of iRes.data ?? []) {
    if (!i.fecha) continue;
    ingresos.push({
      fecha: i.fecha as string, monto: Number(i.monto_mxn) || 0,
      canal: (i.fuente as string | null) ?? null, tipo: "Otro ingreso", beat_nombre: null, cliente: null,
    });
  }
  const egresos: DashEgreso[] = (eRes.data ?? []).map((e) => ({
    fecha: e.fecha as string, total_mxn: Number(e.total_mxn) || 0,
    es_capex: Boolean(e.es_capex), categoria: e.categoria as string | null,
  }));
  // Nómina estructurada (tabla `nomina`) = sueldos pagados. Siempre OPEX, nunca CAPEX.
  // Se cuenta como egreso en el Dashboard para que la utilidad no quede inflada.
  for (const n of nRes.data ?? []) {
    if ((n.estado as string | null) === "cancelado") continue;
    const fecha = (n.fecha_pago ?? n.periodo_inicio) as string | null;
    if (!fecha) continue;
    egresos.push({ fecha, total_mxn: Number(n.monto) || 0, es_capex: false, categoria: "Nómina" });
  }
  const contactos: DashContacto[] = (cRes.data ?? []).map((c) => ({
    created_at: c.created_at as string, etapa: c.etapa as string,
    origen: c.origen as string | null, ltv: Number(c.ltv) || 0, nombre: c.nombre as string | null,
  }));

  // Proyectos para medir el tiempo de entrega (venta → entregado). La fecha de la
  // venta ligada es el arranque real del reloj; created_at es el respaldo.
  const fechaDeVenta = new Map<string, string>();
  for (const v of vRes.data ?? []) if (v.id && v.fecha) fechaDeVenta.set(v.id as string, v.fecha as string);

  const proyectos: DashProyecto[] = (prRes.data ?? []).map((p) => ({
    id: p.id as string,
    folio: (p.folio as string | null) ?? null,
    titulo: (p.titulo as string) ?? "",
    tipo: (p.tipo as string | null) ?? null,
    estado: (p.estado as string) ?? "cola",
    esCliente: esProyectoDeCliente({ clase: p.clase as string | null, tipo: p.tipo as string | null }),
    fechaVenta: p.venta_id ? fechaDeVenta.get(p.venta_id as string) ?? null : null,
    creado: ((p.created_at as string | null) ?? "").slice(0, 10),
    fechaEntrega: (p.fecha_entrega as string | null) ?? null,
    fechaEntregaReal: (p.fecha_entrega_real as string | null) ?? null,
  }));

  // Para la pestaña Operación: las filas crudas de las tablas (no `egresos` de arriba, que ya trae la nómina
  // mezclada como egreso "Nómina" y se contaría dos veces).
  const fuenteOperacion = armarFuente({
    ventas: vRes.data ?? [], pagos: pRes.data ?? [], ingresos: iRes.data ?? [], egresos: eRes.data ?? [],
    nomina: nRes.data ?? [], equipo: equipoRes.data ?? [], ajustes: ajustesDeFila(ajustesRes.data as FilaLibre | null),
    pendientes,
  });

  return { ventas, ingresos, egresos, contactos, proyectos, fuenteOperacion };
}

// ─── Producción / Proyectos ──────────────────────────────────────────────────
export const ESTADOS_PROY = ["cola", "produccion", "revision", "entregado", "cerrado", "pausado", "cancelado"] as const;
export const ESTADO_PROY_LABEL: Record<string, string> = {
  cola: "Cola", produccion: "Producción", revision: "Revisión", entregado: "Entregado",
  cerrado: "Cerrado", pausado: "Pausado", cancelado: "Cancelado",
};
/**
 * Color de cada estado. Vive aquí y no en el tablero porque lo usan varias
 * pantallas (Producción y REAPER) y dos paletas distintas para lo mismo se
 * vuelven ruido: el ámbar tiene que significar "en producción" en todas.
 */
export const ESTADO_PROY_COLOR: Record<string, string> = {
  cola: "bg-white/10 text-white/60",
  produccion: "bg-amber-500/15 text-amber-300",
  revision: "bg-purple-500/15 text-purple-300",
  entregado: "bg-blue-500/15 text-blue-300",
  cerrado: "bg-green-500/15 text-green-300",
  pausado: "bg-white/5 text-white/40",
  cancelado: "bg-white/5 text-white/35",
};

/** El mismo estado como borde/acento, para resaltar una tarjeta completa. */
export const ESTADO_PROY_BORDE: Record<string, string> = {
  cola: "border-l-white/25",
  produccion: "border-l-amber-400",
  revision: "border-l-purple-400",
  entregado: "border-l-blue-400",
  cerrado: "border-l-green-400",
  pausado: "border-l-white/15",
  cancelado: "border-l-white/10",
};

/** El mismo estado como punto, para listas compactas (Hoy: mañana, equipo). */
export const ESTADO_PROY_PUNTO: Record<string, string> = {
  cola: "bg-white/40",
  produccion: "bg-amber-400",
  revision: "bg-purple-400",
  entregado: "bg-blue-400",
  cerrado: "bg-green-400",
  pausado: "bg-white/20",
  cancelado: "bg-white/15",
};

export const TIPO_PROY_LABEL: Record<string, string> = {
  beat_personalizado: "Beat personalizado", bp_letra: "BP + Letra", grabacion: "Grabación",
  mezcla_master: "Mezcla / Master", mezcla_voces: "Mezcla de voces", exclusividad: "Exclusividad",
  beat: "Beat para canal", creacion_contenido: "Creación de contenido",
  ep: "EP", album: "Álbum", diseno: "Diseño visual",
  contenido: "Contenido", distribucion: "Distribución", admin: "Administrativo",
};
export const PRIORIDAD_LABEL: Record<string, string> = { baja: "Baja", media: "Media", alta: "Alta" };

export interface PostMetricas {
  media_id: string; permalink: string | null;
  likes: number; comentarios: number; guardados: number; compartidos: number;
  alcance: number; reproducciones: number; interacciones: number;
}
export interface SubTarea {
  id: string; titulo: string; hecho: boolean; orden: number; responsable: string | null; responsable_id: string | null;
  /** "Aprobada" / "Subir a Drive" de un tema de EP. */
  paso: PasoEntrega | null;
  /** Día en que se hace (supabase-subtareas-fecha.sql; null sin la columna). */
  fecha: string | null;
}
export interface ProyectoTarea {
  id: string; titulo: string; hecho: boolean;
  responsable: string | null; responsable_id: string | null; orden: number;
  notas: string | null; fecha: string | null;
  link_post: string | null; metricas: PostMetricas | null;
  visible_cliente: boolean;
  /** Ronda de revisión: 0 = producción original; 1+ = tarea de esa ronda de cambios. */
  revision: number;
  /** Un tema de EP/álbum: sus pasos son las subtareas. */
  es_cancion: boolean;
  /** Sólo en un tema de EP/álbum: cada canción tiene la suya (la del proyecto es la de un sencillo). */
  tonalidad: string | null;
  bpm: number | null;
  /** "6/8". Con el BPM, el script lo pone en el .rpp mientras nadie lo haya guardado. */
  compas: string | null;
  /** Lo que el cliente escribió de ESTA canción (supabase-detalles-cliente.sql). */
  notas_cliente: string | null;
  /** Cuáles de tonalidad/bpm/compas escribió el cliente (el resto, con valor, lo puso el estudio). */
  campos_cliente: string[];
  /** "Aprobada" / "Subir a Drive": los dos pasos que mueven la entrega automática. */
  paso: PasoEntrega | null;
  /** Cómo va la entrega, en la tarea donde se pinta la píldora (ver adjuntarEntregas). */
  entrega: EstadoEntrega | null;
  subtareas: SubTarea[];
}
export interface Proyecto {
  id: string; folio: string | null; clase: "produccion" | "interna";
  titulo: string; tipo: string | null; estado: string; prioridad: string;
  contacto: string | null; contacto_id: string | null;
  venta_id: string | null; ventaTotal: number; ventaSaldo: number;
  /**
   * La venta no tiene ni un renglón en `pagos`. `ventaSaldo` la da por cobrada (regla del panel),
   * pero la entrega NO: ahí cuenta como que falta todo. La tarjeta lo avisa en vez de decir "pagado".
   */
  ventaSinPagos: boolean;
  responsable: string | null; responsable_id: string | null;
  responsables: string[]; responsablesNombres: string[];
  fecha_inicio: string | null; fecha_entrega: string | null; fecha_entrega_real: string | null;
  /** Arranque del reloj para medir antigüedad: fecha de la venta ligada, si hay. */
  fechaVenta: string | null;
  /** created_at en YYYY-MM-DD (respaldo cuando el proyecto no tiene venta). */
  creado: string;
  brief: string | null; entregable_url: string | null; notas: string | null;
  tonalidad: string | null; bpm: number | null;
  /** "6/8". Con el BPM, el script lo pone en el .rpp mientras nadie lo haya guardado. */
  compas: string | null;
  /** Comentarios y referencias que escribió el cliente en su panel (supabase-detalles-cliente.sql). */
  brief_cliente: string | null;
  /** Cuáles de tonalidad/bpm/compas escribió el cliente (el resto, con valor, lo puso el estudio). */
  campos_cliente: string[];
  /** Lo último que tocó el cliente en sus detalles. */
  detalles_cliente_at: string | null;
  /** Cuándo se le mandó el correo de "ya creamos tu proyecto". */
  detalles_avisado_at: string | null;
  /** El cliente aún no firma el acuerdo de SU producción: el anticipo entró, pero el trabajo no arranca. */
  acuerdo_pendiente: boolean;
  /** El cliente ve la fecha de entrega en su cuenta (supabase-entrega-visible-cliente.sql). Por default no. */
  entrega_visible_cliente: boolean;
  /** Carpeta de Drive donde el cliente sube sus archivos (null si aún no se crea o Drive no está configurado). */
  drive_folder_id: string | null;
  plataforma: string | null; fecha_publicacion: string | null; link_post: string | null;
  /** Métricas reales del post ligado (por shortcode del link_post), si hay match. */
  metricas: PostMetricas | null;
  /** % de avance ponderado por tareas y subtareas (0–100) */
  progreso: number;
  /** Ronda de revisión en curso (0 = sin revisiones todavía). */
  revisionActual: number;
  tareas: ProyectoTarea[];
}

export async function getEquipoActivo(): Promise<{ id: string; nombre: string; email: string | null; rol: string | null }[]> {
  const sb = supabaseAdmin();
  const { data } = await sb.from("equipo").select("id, nombre, email, rol, activo").order("nombre");
  return (data ?? [])
    .filter((e) => e.activo !== false)
    .map((e) => ({
      id: e.id as string,
      nombre: e.nombre as string,
      email: (e.email as string | null) ?? null,
      rol: (e.rol as string | null) ?? null,
    }));
}

export async function getProyectos(): Promise<Proyecto[]> {
  const sb = supabaseAdmin();
  const [provRes, tareasRes, equipoRes, ventasRes, pagosRes, subtareasRes, postsRes, entregaRes, colaRes, pendientes] = await Promise.all([
    sb.from("proyectos").select("*, contactos(nombre)").order("created_at", { ascending: false }).limit(1000),
    conRespaldo(
      // `compas` es columna nueva (supabase-compas.sql); las del cliente, de supabase-detalles-cliente.sql.
      () => sb.from("proyecto_tareas").select(`${COLS_TAREA}, paso, compas, ${COLS_TAREA_CLIENTE}`).order("orden", { ascending: true }),
      () => sb.from("proyecto_tareas").select(`${COLS_TAREA}, paso, compas`).order("orden", { ascending: true }),
      () => sb.from("proyecto_tareas").select(`${COLS_TAREA}, paso`).order("orden", { ascending: true }),
      () => sb.from("proyecto_tareas").select(COLS_TAREA).order("orden", { ascending: true }),
    ),
    sb.from("equipo").select("id, nombre"),
    sb.from("ventas").select("id, total_mxn, fecha"),
    sb.from("pagos").select("venta_id, monto_mxn"),
    conRespaldo(
      () => sb.from("proyecto_subtareas").select(`${COLS_SUB}, paso, fecha`).order("orden", { ascending: true }),
      () => sb.from("proyecto_subtareas").select(`${COLS_SUB}, paso`).order("orden", { ascending: true }),
      () => sb.from("proyecto_subtareas").select(COLS_SUB).order("orden", { ascending: true }),
    ),
    sb.from("social_posts").select("media_id, permalink, likes, comentarios, guardados, compartidos, alcance, reproducciones"),
    // Para la píldora de la entrega: los renders de entrega, y toda la cola (un
    // previo de otro proyecto también va antes).
    sb.from("render_jobs").select("id, proyecto_id, tarea_id, tipo, estado, compartir, drive_urls, opciones, created_at")
      .in("tipo", ["entregables", "stems"]).not("opciones", "is", null).order("created_at", { ascending: false }).limit(1000),
    sb.from("render_jobs").select("id, estado, created_at").in("estado", EN_VUELO_RENDER),
    ventasPagoPendiente(sb),
  ]);
  const mapaEntregas = mapaDeEntregas(entregaRes.data ?? [], colaRes.data ?? []);

  // Mapa shortcode -> métricas reales, para ligar cada pieza de contenido a su post.
  const metricasPorCode = new Map<string, PostMetricas>();
  for (const sp of postsRes.data ?? []) {
    const code = extraerShortcode(sp.permalink as string | null);
    if (!code) continue;
    const likes = Number(sp.likes) || 0, comentarios = Number(sp.comentarios) || 0;
    const guardados = Number(sp.guardados) || 0, compartidos = Number(sp.compartidos) || 0;
    metricasPorCode.set(code, {
      media_id: sp.media_id as string, permalink: (sp.permalink as string | null) ?? null,
      likes, comentarios, guardados, compartidos,
      alcance: Number(sp.alcance) || 0, reproducciones: Number(sp.reproducciones) || 0,
      interacciones: likes + comentarios + guardados + compartidos,
    });
  }

  const equipoMap = new Map<string, string>();
  for (const e of equipoRes.data ?? []) equipoMap.set(e.id as string, e.nombre as string);

  const subtareasPorTarea = new Map<string, SubTarea[]>();
  for (const s of subtareasRes.data ?? []) {
    const tid = s.tarea_id as string;
    const arr = subtareasPorTarea.get(tid) ?? [];
    const srid = (s.responsable_id as string | null) ?? null;
    arr.push({
      id: s.id as string, titulo: s.titulo as string, hecho: Boolean(s.hecho), orden: Number(s.orden) || 0,
      responsable_id: srid, responsable: srid ? equipoMap.get(srid) ?? null : null,
      paso: pasoDe(s as { paso?: unknown; titulo?: string }),
      fecha: (s.fecha as string | null | undefined) ?? null,
    });
    subtareasPorTarea.set(tid, arr);
  }

  const ventaTotalMap = new Map<string, number>();
  const ventaFechaMap = new Map<string, string>();
  for (const v of ventasRes.data ?? []) {
    ventaTotalMap.set(v.id as string, Number(v.total_mxn) || 0);
    if (v.fecha) ventaFechaMap.set(v.id as string, v.fecha as string);
  }
  const cobradoPorVenta = new Map<string, number>();
  // "No ha pagado nada" = con pagos por $0: saldo del total, sin el atajo de "ya pagó completa".
  const tienePagos = new Set<string>(pendientes);
  for (const p of pagosRes.data ?? []) {
    const id = p.venta_id as string;
    if (!id) continue;
    tienePagos.add(id);
    cobradoPorVenta.set(id, (cobradoPorVenta.get(id) ?? 0) + (Number(p.monto_mxn) || 0));
  }

  const tareasPorProyecto = new Map<string, ProyectoTarea[]>();
  for (const t of tareasRes.data ?? []) {
    const pid = t.proyecto_id as string;
    const arr = tareasPorProyecto.get(pid) ?? [];
    const rid = (t.responsable_id as string | null) ?? null;
    arr.push({
      id: t.id as string, titulo: t.titulo as string, hecho: Boolean(t.hecho),
      responsable_id: rid, responsable: rid ? equipoMap.get(rid) ?? null : null, orden: Number(t.orden) || 0,
      notas: (t.notas as string | null) ?? null, fecha: (t.fecha as string | null) ?? null,
      link_post: (t.link_post as string | null) ?? null,
      metricas: metricasPorCode.get(extraerShortcode(t.link_post as string | null) ?? "") ?? null,
      visible_cliente: t.visible_cliente !== false,
      revision: Number(t.revision) || 0,
      es_cancion: Boolean(t.es_cancion),
      tonalidad: (t.tonalidad as string | null) ?? null,
      bpm: t.bpm == null ? null : Number(t.bpm),
      compas: (t.compas as string | null) ?? null,
      notas_cliente: (t.notas_cliente as string | null) ?? null,
      campos_cliente: Array.isArray(t.campos_cliente) ? (t.campos_cliente as string[]) : [],
      paso: pasoDe(t as { paso?: unknown; titulo?: string }),
      entrega: null,
      subtareas: subtareasPorTarea.get(t.id as string) ?? [],
    });
    tareasPorProyecto.set(pid, arr);
  }

  return (provRes.data ?? []).map((p) => {
    const ventaId = (p.venta_id as string | null) ?? null;
    const total = ventaId ? ventaTotalMap.get(ventaId) ?? 0 : 0;
    const cobrado = ventaId ? (tienePagos.has(ventaId) ? cobradoPorVenta.get(ventaId) ?? 0 : total) : 0;
    const rid = (p.responsable_id as string | null) ?? null;
    const respIds = (((p.responsables as string[] | null) ?? (rid ? [rid] : [])) as string[]).filter(Boolean);
    const respNombres = respIds.map((id) => equipoMap.get(id)).filter((n): n is string => !!n);
    // Avance ponderado: cada tarea vale igual; las que tienen subtareas aportan su fracción.
    const tareas = tareasPorProyecto.get(p.id as string) ?? [];
    adjuntarEntregas(p as { id: string; clase: string; tipo: string; estado: string }, tareas, mapaEntregas);
    let progreso = 0;
    if (tareas.length) {
      const sum = tareas.reduce((a, t) =>
        a + (t.hecho ? 1 : (t.subtareas.length ? t.subtareas.filter((s) => s.hecho).length / t.subtareas.length : 0)), 0);
      progreso = Math.round((sum / tareas.length) * 100);
    }
    return {
      id: p.id as string, folio: p.folio as string | null, clase: (p.clase as "produccion" | "interna") ?? "produccion",
      titulo: p.titulo as string, tipo: p.tipo as string | null, estado: p.estado as string, prioridad: (p.prioridad as string) || "media",
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      contacto: ((p.contactos as any)?.nombre ?? null) as string | null,
      contacto_id: (p.contacto_id as string | null) ?? null,
      venta_id: ventaId, ventaTotal: total, ventaSaldo: Math.max(0, total - cobrado),
      ventaSinPagos: ventaId ? !tienePagos.has(ventaId) : false,
      responsable_id: rid, responsable: rid ? equipoMap.get(rid) ?? null : null,
      responsables: respIds, responsablesNombres: respNombres,
      fecha_inicio: p.fecha_inicio as string | null, fecha_entrega: p.fecha_entrega as string | null,
      fecha_entrega_real: p.fecha_entrega_real as string | null,
      fechaVenta: ventaId ? ventaFechaMap.get(ventaId) ?? null : null,
      creado: ((p.created_at as string | null) ?? "").slice(0, 10),
      brief: p.brief as string | null, entregable_url: p.entregable_url as string | null, notas: p.notas as string | null,
      tonalidad: (p.tonalidad as string | null) ?? null, bpm: p.bpm == null ? null : Number(p.bpm),
      compas: (p.compas as string | null) ?? null,
      brief_cliente: (p.brief_cliente as string | null) ?? null,
      campos_cliente: Array.isArray(p.campos_cliente) ? (p.campos_cliente as string[]) : [],
      detalles_cliente_at: (p.detalles_cliente_at as string | null) ?? null,
      detalles_avisado_at: (p.detalles_avisado_at as string | null) ?? null,
      acuerdo_pendiente: !!p.acuerdo_pendiente,
      entrega_visible_cliente: p.entrega_visible_cliente === true,
      drive_folder_id: (p.drive_folder_id as string | null) ?? null,
      plataforma: (p.plataforma as string | null) ?? null,
      fecha_publicacion: (p.fecha_publicacion as string | null) ?? null,
      link_post: (p.link_post as string | null) ?? null,
      metricas: metricasPorCode.get(extraerShortcode(p.link_post as string | null) ?? "") ?? null,
      tareas, progreso,
      revisionActual: Number(p.revision_actual) || 0,
    } as Proyecto;
  });
}

// ─── Detalle completo de un proyecto (vista 360°) ────────────────────────────
export interface PagoProyecto { id: string; fecha: string; monto_mxn: number; medio_pago: string | null; tipo: string | null }
export interface ContratoResumen { id: string; folio: string | null; concepto: string | null; estado: string; monto: number; moneda: string | null; created_at: string }
export interface CotizacionResumen { id: string; folio: string | null; estado: string; created_at: string }
/** Un archivo ya subido a Drive. Ojo: NO es una lista de strings — el script
 *  guarda `{id, url, archivo}` por archivo, y tratarlo como texto pintaba
 *  "[object Object]" en el enlace de la pestaña Producción. */
export interface RenderArchivoDrive { id: string; url: string; archivo: string }
export interface RenderJobResumen {
  id: string; tipo: string; estado: string; tarea_id: string | null; created_at: string;
  drive_urls: RenderArchivoDrive[] | null;
  /** Si el cliente puede verlo en su cuenta. Es la única puerta hacia él. */
  compartir: boolean;
  /** Cuándo se le mandó el correo, o null si nunca. */
  avisado_en: string | null;
  /** Puesto = el render va para un MÚSICO, no para el cliente. No se comparte desde aquí. */
  musico_id: string | null;
  /** A quién se le mandó, para no tener que abrir la base para saberlo. */
  musico_nombre: string | null;
  /** El enlace de Drive "cualquiera con el enlace" que ya se le mandó al músico. */
  enlace_publico: string | null;
  /** Lo que se eligió al renderizar: `bpm`, `tonalidad`, `instrumento`, `nota`, `reenvioDe`. */
  opciones: Record<string, unknown> | null;
}
/**
 * Lo que el script local encontró en la carpeta de disco de un proyecto.
 *
 * OJO con las columnas: esto pedía `id`, `datos` y `updated_at`, que NO existen
 * en `render_inventario` (son `clave`, `proyectos` y `escaneado_en`). PostgREST
 * falla la consulta ENTERA ante una columna inexistente, así que esta lista
 * llegaba siempre vacía y la línea del panel no se mostraba nunca, aunque la
 * tabla tuviera filas. La lectura buena está en `lib/render-jobs.ts`.
 *
 * Una fila por carpeta: el proyecto, o cada canción si es EP/Álbum.
 */
export interface RenderInventarioItem {
  clave: string;
  tarea_id: string | null;
  carpeta: string | null;
  /** Los .rpp de esa carpeta, cada uno con sus pistas y marcadores. */
  proyectos: { archivo: string; bytes: number; pistas?: { nombre: string }[] }[];
  error: string | null;
  escaneado_en: string;
}
export interface ActividadItem { id: string; tipo: string; titulo: string; actor: string | null; created_at: string }
/** a_tiempo/en_riesgo comparan contra la mediana histórica del mismo tipo (ver getEntregasReferencia). */
export type SaludEntrega = "sin_fecha" | "a_tiempo" | "en_riesgo" | "atrasado" | "entregado";

export interface ProyectoDetalle extends Proyecto {
  contactoEmail: string | null;
  contactoTelefono: string | null;
  pagos: PagoProyecto[];
  contratos: ContratoResumen[];
  cotizacion: CotizacionResumen | null;
  renderJobs: RenderJobResumen[];
  renderInventario: RenderInventarioItem[];
  actividad: ActividadItem[];
  diasParaEntrega: number | null;
  diasDeAtraso: number | null;
  saludEntrega: SaludEntrega;
  entregasReferencia: EntregasResumen | null;
  /** La canción de la que sale este proyecto (un diseño, una mezcla de voces…). */
  temaOrigen: ProyectoLigado | null;
  /** Canción: lo que se le hizo después (diseños, mezcla de voces…). */
  ligados: ProyectoLigado[];
}

export interface ProyectoLigado { id: string; folio: string | null; titulo: string; tipo: string | null }

/**
 * El tema de origen de un proyecto (un diseño, una mezcla de voces) y lo que se
 * le hizo después a un tema. Consultas APARTE a propósito: si
 * `supabase-diseno.sql` no se ha corrido, la columna no existe y aquí sólo sale
 * vacío — metida en el select principal vaciaría la pantalla.
 */
async function ligasDeProyecto(
  sb: ReturnType<typeof supabaseAdmin>,
  id: string,
  origenId: string | null,
): Promise<{ temaOrigen: ProyectoLigado | null; ligados: ProyectoLigado[] }> {
  const aLigado = (r: Record<string, unknown>): ProyectoLigado => ({
    id: r.id as string, folio: (r.folio as string | null) ?? null, titulo: String(r.titulo || r.folio || ""),
    tipo: (r.tipo as string | null) ?? null,
  });
  const [origen, hijos] = await Promise.all([
    origenId ? sb.from("proyectos").select("id, folio, titulo, tipo").eq("id", origenId).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("proyectos").select("id, folio, titulo, tipo").eq("proyecto_origen_id", id).order("folio", { ascending: true }),
  ]);
  return {
    temaOrigen: origen.data ? aLigado(origen.data as Record<string, unknown>) : null,
    ligados: ((hijos.data ?? []) as Record<string, unknown>[]).map(aLigado),
  };
}

/** Cohorte de referencia (mismo tipo) para juzgar si ESTE proyecto va a tiempo — calcEntregas es agregado, aquí se compara 1 contra el resto. */
export async function getEntregasReferencia(tipo: string | null): Promise<EntregasResumen | null> {
  if (!tipo) return null;
  const sb = supabaseAdmin();
  const { data } = await sb.from("proyectos")
    .select("id, folio, titulo, tipo, estado, fecha_entrega, fecha_entrega_real, created_at, venta_id")
    .eq("tipo", tipo)
    .limit(500);
  if (!data || !data.length) return null;
  const ventaIds = [...new Set(data.map((p) => p.venta_id as string | null).filter((x): x is string => !!x))];
  const ventaFechaMap = new Map<string, string>();
  if (ventaIds.length) {
    const { data: vs } = await sb.from("ventas").select("id, fecha").in("id", ventaIds);
    for (const v of vs ?? []) if (v.fecha) ventaFechaMap.set(v.id as string, v.fecha as string);
  }
  const lista: DashProyecto[] = data.map((p) => ({
    id: p.id as string, folio: (p.folio as string | null) ?? null, titulo: p.titulo as string,
    tipo: p.tipo as string | null, estado: p.estado as string, esCliente: true,
    fechaVenta: p.venta_id ? ventaFechaMap.get(p.venta_id as string) ?? null : null,
    creado: ((p.created_at as string | null) ?? "").slice(0, 10),
    fechaEntrega: (p.fecha_entrega as string | null) ?? null,
    fechaEntregaReal: (p.fecha_entrega_real as string | null) ?? null,
  }));
  return calcEntregas(lista);
}

/** Vista 360° de un solo proyecto: todo lo que ya calcula getProyectos() más lo que le falta (contratos, cotización, renders, bitácora). */
/**
 * Todo lo de un proyecto para su página de detalle.
 *
 * `esAdmin` NO es cosmético: filtra la bitácora igual que
 * `/api/admin/actividad`. Sin él, quien no es admin vería en esta pestaña los
 * movimientos de dinero y comerciales (pagos, ventas, contratos, cotizaciones)
 * que el resto del panel le esconde. Hoy no hay ni una fila así ligada a un
 * proyecto, o sea que no se filtró nada; el candado es para que no empiece a
 * pasar el día que alguien registre un pago desde la pestaña Cliente y venta.
 */
export async function getProyectoDetalle(id: string, esAdmin = false): Promise<ProyectoDetalle | null> {
  const sb = supabaseAdmin();
  const { data: p } = await sb.from("proyectos").select("*, contactos(nombre, email, telefono)").eq("id", id).single();
  if (!p) return null;

  const ventaId = (p.venta_id as string | null) ?? null;
  const cotizacionId = (p.cotizacion_id as string | null) ?? null;

  const [tareasRes, equipoRes, ventaRes, pendientesFicha, contratosRes, cotizacionRes, renderJobsRes, renderInvRes, actividadRes, postsRes, referencia] = await Promise.all([
    conRespaldo(
      () => sb.from("proyecto_tareas").select(`${COLS_TAREA}, paso, compas, ${COLS_TAREA_CLIENTE}`).eq("proyecto_id", id).order("orden", { ascending: true }),
      () => sb.from("proyecto_tareas").select(`${COLS_TAREA}, paso, compas`).eq("proyecto_id", id).order("orden", { ascending: true }),
      () => sb.from("proyecto_tareas").select(`${COLS_TAREA}, paso`).eq("proyecto_id", id).order("orden", { ascending: true }),
      () => sb.from("proyecto_tareas").select(COLS_TAREA).eq("proyecto_id", id).order("orden", { ascending: true }),
    ),
    sb.from("equipo").select("id, nombre"),
    ventaId
      ? sb.from("ventas").select("id, total_mxn, fecha, moneda").eq("id", ventaId).single()
      : Promise.resolve({ data: null as { id: string; total_mxn: number; fecha: string | null; moneda: string | null } | null }),
    // Aparte de la venta: si `pago_pendiente` no existe, no tumba la ficha.
    ventaId ? ventasPagoPendiente(sb) : Promise.resolve(new Set<string>()),
    sb.from("contratos").select("id, folio, concepto, estado, monto, moneda, created_at").eq("proyecto_id", id).order("created_at", { ascending: false }),
    cotizacionId
      ? sb.from("cotizaciones").select("id, folio, estado, created_at").eq("id", cotizacionId).single()
      : Promise.resolve({ data: null as { id: string; folio: string | null; estado: string; created_at: string } | null }),
    // `enlace_publico`, `opciones` y el nombre del músico son para el bloque de
    // "Mandar a otro músico": sin ellos el renglón no puede decir a quién fue,
    // ni con qué tempo y tonalidad se renderizó. Las tres existen en producción
    // (`musico-data.ts` lee `enlace_publico` a diario), así que no hace falta el
    // reintento-sin-columna — pero ojo: una columna inexistente aquí no deja el
    // dato vacío, VACÍA LA PANTALLA ENTERA.
    sb.from("render_jobs").select("id, tipo, estado, tarea_id, created_at, drive_urls, compartir, avisado_en, musico_id, enlace_publico, opciones, musicos(nombre)").eq("proyecto_id", id).order("created_at", { ascending: false }),
    sb.from("render_inventario").select("clave, tarea_id, carpeta, proyectos, error, escaneado_en").eq("proyecto_id", id),
    (esAdmin
      ? sb.from("actividad").select("id, tipo, titulo, actor, created_at, entidad")
      : sb.from("actividad").select("id, tipo, titulo, actor, created_at, entidad")
          .or(`entidad.is.null,entidad.not.in.(${ENTIDADES_SENSIBLES.join(",")})`)
    ).eq("proyecto_id", id).order("created_at", { ascending: false }).limit(100),
    sb.from("social_posts").select("media_id, permalink, likes, comentarios, guardados, compartidos, alcance, reproducciones"),
    getEntregasReferencia(p.tipo as string | null),
  ]);

  const tareaIds = (tareasRes.data ?? []).map((t) => t.id as string);
  const [subtareasRes, pagosRes, colaRes] = await Promise.all([
    tareaIds.length
      ? conRespaldo(
          () => sb.from("proyecto_subtareas").select(`${COLS_SUB}, paso, fecha`).in("tarea_id", tareaIds).order("orden", { ascending: true }),
          () => sb.from("proyecto_subtareas").select(`${COLS_SUB}, paso`).in("tarea_id", tareaIds).order("orden", { ascending: true }),
          () => sb.from("proyecto_subtareas").select(COLS_SUB).in("tarea_id", tareaIds).order("orden", { ascending: true }),
        )
      : Promise.resolve({ data: [] as FilaLibre[] }),
    ventaId
      ? sb.from("pagos").select("id, fecha, monto_mxn, medio_pago, tipo").eq("venta_id", ventaId).order("fecha", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; fecha: string; monto_mxn: number; medio_pago: string | null; tipo: string | null }[] }),
    // Toda la cola de renders, para decir "en cola · 2 antes" en la píldora.
    sb.from("render_jobs").select("id, estado, created_at").in("estado", EN_VUELO_RENDER),
  ]);

  const equipoMap = new Map<string, string>();
  for (const e of equipoRes.data ?? []) equipoMap.set(e.id as string, e.nombre as string);

  const metricasPorCode = new Map<string, PostMetricas>();
  for (const sp of postsRes.data ?? []) {
    const code = extraerShortcode(sp.permalink as string | null);
    if (!code) continue;
    const likes = Number(sp.likes) || 0, comentarios = Number(sp.comentarios) || 0;
    const guardados = Number(sp.guardados) || 0, compartidos = Number(sp.compartidos) || 0;
    metricasPorCode.set(code, {
      media_id: sp.media_id as string, permalink: (sp.permalink as string | null) ?? null,
      likes, comentarios, guardados, compartidos,
      alcance: Number(sp.alcance) || 0, reproducciones: Number(sp.reproducciones) || 0,
      interacciones: likes + comentarios + guardados + compartidos,
    });
  }

  const subtareasPorTarea = new Map<string, SubTarea[]>();
  for (const s of subtareasRes.data ?? []) {
    const tid = s.tarea_id as string;
    const arr = subtareasPorTarea.get(tid) ?? [];
    const srid = (s.responsable_id as string | null) ?? null;
    arr.push({
      id: s.id as string, titulo: s.titulo as string, hecho: Boolean(s.hecho), orden: Number(s.orden) || 0,
      responsable_id: srid, responsable: srid ? equipoMap.get(srid) ?? null : null,
      paso: pasoDe(s as { paso?: unknown; titulo?: string }),
      fecha: (s.fecha as string | null | undefined) ?? null,
    });
    subtareasPorTarea.set(tid, arr);
  }

  const tareas: ProyectoTarea[] = (tareasRes.data ?? []).map((t) => {
    const rid = (t.responsable_id as string | null) ?? null;
    return {
      id: t.id as string, titulo: t.titulo as string, hecho: Boolean(t.hecho),
      responsable_id: rid, responsable: rid ? equipoMap.get(rid) ?? null : null, orden: Number(t.orden) || 0,
      notas: (t.notas as string | null) ?? null, fecha: (t.fecha as string | null) ?? null,
      link_post: (t.link_post as string | null) ?? null,
      metricas: metricasPorCode.get(extraerShortcode(t.link_post as string | null) ?? "") ?? null,
      visible_cliente: t.visible_cliente !== false,
      revision: Number(t.revision) || 0,
      es_cancion: Boolean(t.es_cancion),
      tonalidad: (t.tonalidad as string | null) ?? null,
      bpm: t.bpm == null ? null : Number(t.bpm),
      compas: (t.compas as string | null) ?? null,
      notas_cliente: (t.notas_cliente as string | null) ?? null,
      campos_cliente: Array.isArray(t.campos_cliente) ? (t.campos_cliente as string[]) : [],
      paso: pasoDe(t as { paso?: unknown; titulo?: string }),
      entrega: null,
      subtareas: subtareasPorTarea.get(t.id as string) ?? [],
    };
  });

  adjuntarEntregas(
    p as { id: string; clase: string; tipo: string; estado: string },
    tareas,
    mapaDeEntregas(
      (renderJobsRes.data ?? []).filter((j) => j.tipo === "entregables" || j.tipo === "stems").map((j) => ({ ...j, proyecto_id: id })),
      colaRes.data ?? [],
    ),
  );

  let progreso = 0;
  if (tareas.length) {
    const sum = tareas.reduce((a, t) =>
      a + (t.hecho ? 1 : (t.subtareas.length ? t.subtareas.filter((s) => s.hecho).length / t.subtareas.length : 0)), 0);
    progreso = Math.round((sum / tareas.length) * 100);
  }

  const venta = ventaRes.data;
  const ventaTotal = venta ? Number(venta.total_mxn) || 0 : 0;
  const pagos: PagoProyecto[] = (pagosRes.data ?? []).map((pg) => ({
    id: pg.id as string, fecha: pg.fecha as string, monto_mxn: Number(pg.monto_mxn) || 0,
    medio_pago: (pg.medio_pago as string | null) ?? null, tipo: (pg.tipo as string | null) ?? null,
  }));
  // Sin pagos = cobrada, salvo que esté marcada como "no ha pagado nada".
  const noHaPagado = Boolean(ventaId && pendientesFicha.has(ventaId));
  const cobrado = pagos.length || noHaPagado ? pagos.reduce((a, pg) => a + pg.monto_mxn, 0) : ventaTotal;
  const ventaSaldo = Math.max(0, ventaTotal - cobrado);

  const rid = (p.responsable_id as string | null) ?? null;
  const respIds = (((p.responsables as string[] | null) ?? (rid ? [rid] : [])) as string[]).filter(Boolean);
  const respNombres = respIds.map((r) => equipoMap.get(r)).filter((n): n is string => !!n);

  const hoyStr = new Date().toISOString().slice(0, 10);
  const fechaEntrega = (p.fecha_entrega as string | null) ?? null;
  const entregado = ["entregado", "cerrado"].includes(p.estado as string);
  let diasParaEntrega: number | null = null;
  let diasDeAtraso: number | null = null;
  let saludEntrega: SaludEntrega = "sin_fecha";
  if (entregado) {
    saludEntrega = "entregado";
  } else if (fechaEntrega) {
    const diff = Math.round((new Date(fechaEntrega + "T12:00:00").getTime() - new Date(hoyStr + "T12:00:00").getTime()) / 86400000);
    if (diff < 0) {
      diasDeAtraso = -diff;
      saludEntrega = "atrasado";
    } else {
      diasParaEntrega = diff;
      const umbral = referencia?.mediana != null ? Math.max(2, Math.round(referencia.mediana * 0.25)) : 3;
      saludEntrega = diff <= umbral ? "en_riesgo" : "a_tiempo";
    }
  }

  const contactoRaw = p.contactos as { nombre: string | null; email: string | null; telefono: string | null } | null;
  const { temaOrigen, ligados } = await ligasDeProyecto(sb, id, (p.proyecto_origen_id as string | null) ?? null);

  return {
    temaOrigen, ligados,
    id: p.id as string, folio: p.folio as string | null, clase: (p.clase as "produccion" | "interna") ?? "produccion",
    titulo: p.titulo as string, tipo: p.tipo as string | null, estado: p.estado as string, prioridad: (p.prioridad as string) || "media",
    contacto: contactoRaw?.nombre ?? null, contacto_id: (p.contacto_id as string | null) ?? null,
    venta_id: ventaId, ventaTotal, ventaSaldo,
    ventaSinPagos: Boolean(venta) && pagos.length === 0 && !noHaPagado,
    responsable_id: rid, responsable: rid ? equipoMap.get(rid) ?? null : null,
    responsables: respIds, responsablesNombres: respNombres,
    fecha_inicio: p.fecha_inicio as string | null, fecha_entrega: fechaEntrega,
    fecha_entrega_real: p.fecha_entrega_real as string | null,
    fechaVenta: venta?.fecha ?? null,
    creado: ((p.created_at as string | null) ?? "").slice(0, 10),
    brief: p.brief as string | null, entregable_url: p.entregable_url as string | null, notas: p.notas as string | null,
    tonalidad: (p.tonalidad as string | null) ?? null, bpm: p.bpm == null ? null : Number(p.bpm),
      compas: (p.compas as string | null) ?? null,
      brief_cliente: (p.brief_cliente as string | null) ?? null,
      campos_cliente: Array.isArray(p.campos_cliente) ? (p.campos_cliente as string[]) : [],
      detalles_cliente_at: (p.detalles_cliente_at as string | null) ?? null,
      detalles_avisado_at: (p.detalles_avisado_at as string | null) ?? null,
    acuerdo_pendiente: !!p.acuerdo_pendiente,
    entrega_visible_cliente: p.entrega_visible_cliente === true,
    drive_folder_id: (p.drive_folder_id as string | null) ?? null,
    plataforma: (p.plataforma as string | null) ?? null,
    fecha_publicacion: (p.fecha_publicacion as string | null) ?? null,
    link_post: (p.link_post as string | null) ?? null,
    metricas: metricasPorCode.get(extraerShortcode(p.link_post as string | null) ?? "") ?? null,
    tareas, progreso,
    revisionActual: Number(p.revision_actual) || 0,
    contactoEmail: contactoRaw?.email ?? null,
    contactoTelefono: contactoRaw?.telefono ?? null,
    pagos,
    contratos: (contratosRes.data ?? []).map((c) => ({
      id: c.id as string, folio: (c.folio as string | null) ?? null, concepto: (c.concepto as string | null) ?? null, estado: c.estado as string,
      monto: Number(c.monto) || 0, moneda: (c.moneda as string | null) ?? null, created_at: c.created_at as string,
    })),
    cotizacion: cotizacionRes.data
      ? { id: cotizacionRes.data.id, folio: cotizacionRes.data.folio ?? null, estado: cotizacionRes.data.estado, created_at: cotizacionRes.data.created_at }
      : null,
    renderJobs: (renderJobsRes.data ?? []).map((r) => ({
      id: r.id as string, tipo: r.tipo as string, estado: r.estado as string,
      tarea_id: (r.tarea_id as string | null) ?? null, created_at: r.created_at as string,
      drive_urls: (r.drive_urls as RenderArchivoDrive[] | null) ?? null,
      compartir: r.compartir === true,
      avisado_en: (r.avisado_en as string | null) ?? null,
      musico_id: (r.musico_id as string | null) ?? null,
      musico_nombre: ((r.musicos as unknown as { nombre: string } | null)?.nombre) ?? null,
      enlace_publico: (r.enlace_publico as string | null) ?? null,
      opciones: (r.opciones as Record<string, unknown> | null) ?? null,
    })),
    renderInventario: (renderInvRes.data ?? []) as RenderInventarioItem[],
    actividad: (actividadRes.data ?? []) as ActividadItem[],
    diasParaEntrega, diasDeAtraso, saludEntrega,
    entregasReferencia: referencia,
  };
}

// ─── Rendimiento del equipo ──────────────────────────────────────────────────
export interface RendEquipo { id: string; nombre: string; email: string | null; rol: string; pago_variable: boolean }
export interface RendTarea {
  responsable_id: string | null; hecho: boolean; completado_at: string | null; created_at: string | null;
  titulo: string; clase: string | null; tipo: string | null; fecha_entrega: string | null;
}
export interface RendProyectoMin { id: string; responsable_id: string | null; responsables: string[]; estado: string; fecha_entrega: string | null }
export interface RendHora { equipo_id: string; fecha: string; horas: number }
/** Una pieza de contenido publicada con su rendimiento real (ligado por shortcode). */
export interface RendContenido { responsable_id: string | null; fecha: string | null; reproducciones: number; interacciones: number }

const TIPOS_CONTENIDO_REND = ["creacion_contenido", "contenido", "beat"];

export async function getRendimiento(): Promise<{
  equipo: RendEquipo[]; tareas: RendTarea[]; proyectos: RendProyectoMin[]; horas: RendHora[]; contenido: RendContenido[];
}> {
  const sb = supabaseAdmin();
  const [eqRes, prRes, tRes, hRes, spRes] = await Promise.all([
    sb.from("equipo").select("id, nombre, email, rol, pago_variable, activo"),
    sb.from("proyectos").select("id, responsable_id, responsables, estado, fecha_entrega, clase, tipo, link_post, fecha_publicacion"),
    sb.from("proyecto_tareas").select("responsable_id, hecho, completado_at, created_at, titulo, proyecto_id, link_post, fecha"),
    sb.from("equipo_horas").select("equipo_id, fecha, horas"),
    sb.from("social_posts").select("permalink, likes, comentarios, guardados, compartidos, reproducciones"),
  ]);

  // Ligar posts a piezas de contenido por shortcode → rendimiento real por persona.
  const socialPorCode = new Map<string, { reproducciones: number; interacciones: number }>();
  for (const sp of spRes.data ?? []) {
    const code = extraerShortcode(sp.permalink as string | null);
    if (!code) continue;
    const inter = (Number(sp.likes) || 0) + (Number(sp.comentarios) || 0) + (Number(sp.guardados) || 0) + (Number(sp.compartidos) || 0);
    socialPorCode.set(code, { reproducciones: Number(sp.reproducciones) || 0, interacciones: inter });
  }
  const contenido: RendContenido[] = [];
  const vistos = new Set<string>();
  const pushContenido = (responsable_id: string | null, fecha: string | null, code: string | null) => {
    if (!code) return;
    const m = socialPorCode.get(code);
    if (!m) return;
    const key = `${responsable_id ?? "?"}|${code}`; // dedupe: un mismo post no cuenta doble por persona
    if (vistos.has(key)) return;
    vistos.add(key);
    contenido.push({ responsable_id, fecha, reproducciones: m.reproducciones, interacciones: m.interacciones });
  };
  // Nivel tarea: cada reel es una tarea con su link (fuente principal).
  for (const t of tRes.data ?? []) {
    pushContenido((t.responsable_id as string) ?? null, (t.fecha as string) ?? (t.completado_at as string) ?? null, extraerShortcode(t.link_post as string | null));
  }
  // Nivel proyecto: cuando un proyecto de contenido ES una sola pieza.
  for (const p of prRes.data ?? []) {
    const tipo = (p.tipo as string | null) ?? null;
    if (!tipo || !TIPOS_CONTENIDO_REND.includes(tipo)) continue;
    pushContenido((p.responsable_id as string) ?? null, (p.fecha_publicacion as string) ?? (p.fecha_entrega as string) ?? null, extraerShortcode(p.link_post as string | null));
  }

  const proyMap = new Map<string, { clase: string | null; tipo: string | null; fecha_entrega: string | null }>();
  const proyectos: RendProyectoMin[] = [];
  for (const p of prRes.data ?? []) {
    proyMap.set(p.id as string, { clase: (p.clase as string) ?? null, tipo: (p.tipo as string) ?? null, fecha_entrega: (p.fecha_entrega as string) ?? null });
    proyectos.push({ id: p.id as string, responsable_id: (p.responsable_id as string) ?? null, responsables: ((p.responsables as string[] | null) ?? []), estado: p.estado as string, fecha_entrega: (p.fecha_entrega as string) ?? null });
  }

  const tareas: RendTarea[] = (tRes.data ?? []).map((t) => {
    const pm = proyMap.get(t.proyecto_id as string) ?? { clase: null, tipo: null, fecha_entrega: null };
    return {
      responsable_id: (t.responsable_id as string) ?? null, hecho: Boolean(t.hecho),
      completado_at: (t.completado_at as string) ?? null, created_at: (t.created_at as string) ?? null,
      titulo: t.titulo as string, clase: pm.clase, tipo: pm.tipo, fecha_entrega: pm.fecha_entrega,
    };
  });

  const equipo: RendEquipo[] = (eqRes.data ?? [])
    .filter((e) => e.activo !== false)
    .map((e) => ({ id: e.id as string, nombre: e.nombre as string, email: (e.email as string) ?? null, rol: e.rol as string, pago_variable: Boolean(e.pago_variable) }));
  const horas: RendHora[] = (hRes.data ?? []).map((h) => ({ equipo_id: h.equipo_id as string, fecha: h.fecha as string, horas: Number(h.horas) || 0 }));

  return { equipo, tareas, proyectos, horas, contenido };
}

// ─── Resumen para encabezados ────────────────────────────────────────────────
export function crmResumen(contactos: Contacto[]) {
  const porEtapa: Record<string, number> = {};
  for (const c of contactos) porEtapa[c.etapa] = (porEtapa[c.etapa] ?? 0) + 1;
  const clientes = contactos.filter((c) => c.etapa === "cliente" || c.etapa === "recurrente");
  return {
    total: contactos.length,
    porEtapa,
    clientes: clientes.length,
    ltvTotal: clientes.reduce((a, c) => a + c.ltv, 0),
  };
}
