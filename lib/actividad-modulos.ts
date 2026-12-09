// A qué módulo pertenece cada movimiento de la bitácora, y a dónde lleva al
// tocarlo.
//
// Módulo PURO: lo usan la campanita (navegador) y la API que la alimenta
// (servidor). Si cada uno decidiera por su cuenta, la campanita de Clientes
// contaría cosas que luego no aparecen en su lista.
//
// OJO con cómo se identifica Producción: sus eventos son los más viejos del
// panel y NO llenan `entidad` — se identifican por `proyecto_id` / `tarea_id`.
// Por eso la regla no puede ser solo "entidad = tal".

/** Módulo al que pertenece el movimiento (para filtrar la bitácora). */
export type ActividadEntidad =
  | "proyecto" | "tarea" | "venta" | "pago" | "cotizacion"
  | "contrato" | "contacto" | "egreso" | "ingreso" | "gasto_recurrente" | "usuario" | "musico"
  | "almacenamiento" | "reparto" | "beat" | "servicio";

/**
 * Entidades de dinero/comercial: solo las ven los admins.
 *
 * Vive aquí, en el módulo puro, y no en `lib/actividad.ts`, porque ese es
 * `server-only` y esta lista la necesita también quien arma consultas desde
 * archivos que el navegador termina importando (aunque sea solo por tipos).
 */
export const ENTIDADES_SENSIBLES: ActividadEntidad[] = ["venta", "pago", "egreso", "ingreso", "gasto_recurrente", "cotizacion", "contrato", "usuario", "musico", "reparto"];

export type Modulo = "produccion" | "clientes" | "finanzas";

/** Lo mínimo de un renglón de bitácora para saber a dónde pertenece. */
export interface ItemActividad {
  id: string;
  tipo: string;
  titulo: string;
  proyecto_id: string | null;
  tarea_id: string | null;
  entidad: string | null;
  entidad_id: string | null;
  entidad_nombre: string | null;
  actor: string | null;
  created_at: string;
  /** Proyecto y cliente a los que pertenece el aviso: los pone la API al leer
   *  (ver `lib/actividad-contexto.ts`), no se guardan en la bitácora. */
  proyecto_titulo?: string | null;
  cliente_nombre?: string | null;
}

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const escaparRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Qué decir debajo del aviso: el proyecto y el cliente. Se calla lo que el
 * texto del aviso ya menciona (una venta nueva ya trae "(cliente)"), para no
 * repetirlo. La comparación es por palabra completa: un cliente "Luis" no se
 * esconde porque otra palabra del aviso contenga esas letras.
 */
export function contextoDe(
  it: Pick<ItemActividad, "titulo" | "proyecto_titulo" | "cliente_nombre">,
): { proyecto: string | null; cliente: string | null } {
  const texto = sinAcentos(it.titulo);
  const nuevo = (v: string | null | undefined): string | null => {
    const limpio = v?.trim();
    if (!limpio) return null;
    const palabra = new RegExp(`(^|[^\\p{L}\\p{N}])${escaparRegex(sinAcentos(limpio))}($|[^\\p{L}\\p{N}])`, "u");
    return palabra.test(texto) ? null : limpio;
  };
  return { proyecto: nuevo(it.proyecto_titulo), cliente: nuevo(it.cliente_nombre) };
}

/** Entidades que sí llenan la columna, por módulo. */
export const ENTIDADES_DE: Record<Modulo, string[]> = {
  produccion: ["proyecto", "tarea"],
  clientes: ["contacto", "cotizacion", "contrato"],
  finanzas: ["egreso", "ingreso", "gasto_recurrente", "musico", "reparto"],
};

export function moduloDe(it: ItemActividad): Modulo | null {
  if (it.proyecto_id || it.tarea_id) return "produccion";
  if (it.entidad && ENTIDADES_DE.produccion.includes(it.entidad)) return "produccion";
  if (it.entidad && ENTIDADES_DE.clientes.includes(it.entidad)) return "clientes";
  if (it.entidad && ENTIDADES_DE.finanzas.includes(it.entidad)) return "finanzas";
  return null; // ventas, pagos, accesos, etc.: viven en la bitácora completa, no en una campanita
}

/**
 * A dónde lleva tocar el aviso. `destacar` es lo que hace que la pantalla de
 * destino abra ESO y le prenda el resplandor — sin él, caerías en la lista
 * completa a buscar de qué te estaban hablando.
 */
export function destinoDe(it: ItemActividad): string {
  if (it.tarea_id) return `/admin/produccion?destacar=${it.tarea_id}`;
  if (it.proyecto_id) return `/admin/produccion?destacar=${it.proyecto_id}`;

  switch (it.entidad) {
    case "proyecto":
    case "tarea":
      return it.entidad_id ? `/admin/produccion?destacar=${it.entidad_id}` : "/admin/produccion";
    case "contacto":
      return it.entidad_id ? `/admin/clientes?destacar=${it.entidad_id}` : "/admin/clientes";
    // Cotizaciones y contratos tienen su propia pantalla; se abre el módulo,
    // todavía sin resplandor adentro.
    case "cotizacion":
    case "contrato":
      return "/admin/cotizaciones";
    // Finanzas no tiene anclas por renglón todavía: se abre la pestaña donde
    // vive la cosa, sin resplandor.
    case "egreso":
    case "ingreso":
      return "/admin/finanzas?seccion=movimientos";
    case "gasto_recurrente":
    case "musico":
      return "/admin/finanzas?seccion=pagos";
    case "reparto":
      return "/admin/finanzas";
    case "servicio":
      return "/admin/servicios";
    case "beat":
      return it.entidad_id ? `/admin/beats/${encodeURIComponent(it.entidad_id)}` : "/admin/beats";
    default:
      return "/admin/actividad";
  }
}

/** Color del punto por tipo de evento (la campanita y la bitácora comparten). */
export const DOT_ACTIVIDAD: Record<string, string> = {
  proyecto_creado: "bg-green-400",
  proyecto_estado: "bg-blue-400",
  proyecto_responsables: "bg-purple-400",
  tarea_creada: "bg-white/50",
  tarea_asignada: "bg-amber-400",
  tarea_completada: "bg-green-400",
  musico_asignado: "bg-white/50",
  musico_archivo: "bg-blue-400",
  musico_archivo_retirado: "bg-white/30",
  musico_previo_compartido: "bg-green-400",
  voz_cliente: "bg-blue-400",
  comentario_previo: "bg-amber-400",
  cliente_detalles: "bg-blue-400",
  render_compartido: "bg-green-400",
  render_reintentado: "bg-amber-400",
  entrega_preparada: "bg-blue-400",
  entrega_subida: "bg-green-400",
  entrega_liberada: "bg-green-400",
  nombre_sincronizado: "bg-blue-400",
  edicion_enviada: "bg-blue-400",
  edicion_revision: "bg-green-400",
  tarea_reabierta: "bg-white/40",
  subtarea_asignada: "bg-amber-400",
  contacto_creado: "bg-green-400",
  contacto_editado: "bg-blue-400",
  contacto_eliminado: "bg-red-400",
  acuerdo_recordado: "bg-amber-400",
  acuerdo_firmado: "bg-green-400",
  produccion_liberada: "bg-amber-400",
  cobranza_enviada: "bg-amber-400",
  drive_caido: "bg-red-400",
  recompra_enviada: "bg-green-400",
  curso_acceso_dado: "bg-green-400",
  curso_acceso_renovado: "bg-blue-400",
  curso_acceso_quitado: "bg-white/30",
  curso_entrega_recibida: "bg-amber-400",
  curso_retro_enviada: "bg-green-400",
  curso_vendido: "bg-green-400",
  curso_estado_cambiado: "bg-blue-400",
  curso_estreno_avisado: "bg-green-400",
  seguimiento_programado: "bg-amber-400",
  seguimiento_cerrado: "bg-white/40",
  cotizacion_enviada: "bg-amber-400",
  contrato_enviado: "bg-amber-400",
  pago_recurrente_pendiente: "bg-red-400",
  pago_musico_pendiente: "bg-red-400",
  beat_editado: "bg-blue-400",
  beat_precio: "bg-amber-400",
  beat_portada: "bg-blue-400",
  beat_visibilidad: "bg-white/50",
  beat_publicacion: "bg-green-400",
  servicio_creado: "bg-green-400",
  servicio_editado: "bg-amber-400",
  servicio_visibilidad: "bg-white/50",
};
