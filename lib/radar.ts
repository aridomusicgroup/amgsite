// "Se nos está pasando": las reglas del radar de la pantalla Hoy.
//
// Módulo PURO (sin base de datos): la lectura vive en `hoy-data.ts`. Así las
// reglas se prueban solas y, cuando el aviso de las 9 am se junte en uno solo,
// el push y la pantalla dirán exactamente lo mismo (la lección de
// `vencimientos.ts`: si cada uno tiene su regla, nadie sabe a cuál creerle).
//
// La idea que manda en todo el archivo: el radar NO es la lista de pendientes.
// El 13-dic-2026 había 86 seguimientos vencidos (65 de más de un mes) y 63
// cotizaciones "enviadas" (51 de más de un mes). Enseñarlo todo era 160 avisos
// el primer día y una pantalla que nadie abre al tercero. Por eso cada regla
// tiene VENTANA: sólo entra lo que todavía se puede salvar con un clic.


export type TipoSenal =
  | "atrasados" | "cobrar" | "musicos" | "cotizaciones" | "seguimientos" | "leads" | "quietos";

/** Orden fijo de las tarjetas: primero lo que ya se pasó, luego el dinero. */
export const ORDEN_TARJETAS: TipoSenal[] = [
  "atrasados", "cobrar", "musicos", "cotizaciones", "seguimientos", "leads", "quietos",
];

/** Más viejo que esto ya no es "se nos está pasando": se nos pasó. Va a limpieza. */
export const VENTANA_DIAS = 30;
/** Igual que DIAS_TRAS_COTIZACION de seguimiento-auto: antes, es pronto para insistir. */
export const COTIZACION_DESDE = 3;
/** Un proyecto activo sin palomear nada en estos días se considera quieto. */
export const QUIETO_DESDE = 10;
/** Renglones que enseña cada tarjeta; el resto queda en "ver todos". */
export const MAX_RENGLONES = 3;

/** A partir de cuántos días el renglón se pinta en ámbar. */
export const AMBAR_DESDE: Record<TipoSenal, number> = {
  atrasados: 1, cobrar: 14, musicos: 7, cotizaciones: 14, seguimientos: 7, leads: 7, quietos: 14,
};

export const ETIQUETA: Record<TipoSenal, string> = {
  atrasados: "Se pasó la entrega",
  cobrar: "Cobrar",
  musicos: "Pagar a músicos",
  cotizaciones: "Cotizaciones sin respuesta",
  seguimientos: "Seguimientos",
  leads: "Leads sin siguiente paso",
  quietos: "Proyectos quietos",
};

const ACCION: Record<TipoSenal, { label: string; href: string }> = {
  atrasados: { label: "Ponerles fecha", href: "/admin/produccion?foco=atrasados" },
  cobrar: { label: "Ir a cobranza", href: "/admin/clientes#cobranza" },
  musicos: { label: "Ir a pagos", href: "/admin/finanzas?seccion=pagos" },
  cotizaciones: { label: "Ver cotizaciones", href: "/admin/cotizaciones" },
  seguimientos: { label: "Ver en Clientes", href: "/admin/clientes" },
  leads: { label: "Ver en Clientes", href: "/admin/clientes" },
  quietos: { label: "Ver tablero", href: "/admin/produccion" },
};

// ─── Fechas ──────────────────────────────────────────────────────────────────

/** Días de `desde` a `hasta` (YYYY-MM-DD), al mediodía para no pelear con el horario de verano. */
export const diasEntre = (desde: string, hasta: string): number =>
  Math.round((Date.parse(hasta + "T12:00:00Z") - Date.parse(desde + "T12:00:00Z")) / 86400000);

export function sumarDias(fecha: string, n: number): string {
  const d = new Date(fecha + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** El día en México de un timestamp: un "hecho a las 11 pm" no debe caer en mañana (UTC). */
export const fechaMexico = (iso: string): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date(iso));

/** "2026-12-11" → "11 dic". */
export const fechaCorta = (iso: string): string =>
  new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(iso + "T12:00:00Z")).replace(".", "");

export function cuantoTiempo(dias: number): string {
  if (dias <= 0) return "hoy";
  if (dias === 1) return "1 día";
  return `${dias} días`;
}

const peso = (n: number): string =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);

// ─── Lo que produce el radar ─────────────────────────────────────────────────

export interface Senal {
  /** "<tipo>:<id>". Es lo que se guarda al posponer. */
  clave: string;
  tipo: TipoSenal;
  titulo: string;
  detalle: string | null;
  monto: number | null;
  /** La antigüedad que importa para esa regla (sin contacto, sin respuesta…). */
  dias: number;
  diasTexto: string;
  ambar: boolean;
  href: string;
  /** Sólo seguimientos: se cierran o se mueven en el CRM, no con "posponer". */
  contactoId: string | null;
}

export interface Tarjeta {
  tipo: TipoSenal;
  etiqueta: string;
  resumen: string;
  senales: Senal[];
  accion: { label: string; href: string };
}

function senal(tipo: TipoSenal, id: string, s: Omit<Senal, "clave" | "tipo" | "diasTexto" | "ambar" | "contactoId"> & { contactoId?: string | null; diasTexto?: string }): Senal {
  return {
    clave: `${tipo}:${id}`,
    tipo,
    titulo: s.titulo,
    detalle: s.detalle,
    monto: s.monto,
    dias: s.dias,
    diasTexto: s.diasTexto ?? cuantoTiempo(s.dias),
    ambar: s.dias >= AMBAR_DESDE[tipo],
    href: s.href,
    contactoId: s.contactoId ?? null,
  };
}

/** "Martín Montijo " → "martin-montijo": la clave de un músico, sin acentos ni espacios. */
export const slug = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "sin-nombre";

/** Lo más viejo primero (lo que está por salirse de la ventana); a la par, lo de más dinero. */
const porAntiguedad = (a: Senal, b: Senal): number => b.dias - a.dias || (b.monto ?? 0) - (a.monto ?? 0);

// ─── 1. Cobrar ───────────────────────────────────────────────────────────────

export interface DeudorLite {
  ventaId: string;
  folio: string;
  concepto: string;
  saldo: number;
  nombre: string | null;
  /** Días desde el último toque, o desde la venta si nunca se le escribió. */
  diasSinContacto: number;
  /** La espera de Cobranza (7/14/21 días) ya se cumplió. */
  listo: boolean;
  siguiente: 1 | 2 | 3 | null;
  bloqueo: string | null;
}

/** Saldos a los que YA toca escribirles: la misma espera que la escalera de Cobranza. */
export function senalesCobrar(ds: DeudorLite[]): Senal[] {
  return ds
    .filter((d) => d.listo && d.siguiente !== null && !d.bloqueo && d.saldo > 0.5)
    .map((d) => senal("cobrar", d.ventaId, {
      titulo: `${d.folio} · ${d.concepto}`,
      detalle: `${d.nombre ?? "Sin nombre"} · le toca el toque ${d.siguiente}`,
      monto: d.saldo,
      dias: d.diasSinContacto,
      diasTexto: `${cuantoTiempo(d.diasSinContacto)} sin escribirle`,
      href: "/admin/clientes#cobranza",
    }))
    .sort((a, b) => (b.monto ?? 0) - (a.monto ?? 0));
}

// ─── 2. Pagar a músicos ──────────────────────────────────────────────────────

export interface PagoMusicoLite {
  id: string;
  musico: string | null;
  /** Lo que falta por darle (monto menos abonos). */
  porPagar: number;
  /** Ya se palomeó su "Grabar …". Si no, todavía no se le debe: no se avisa. */
  grabado: boolean;
  /** Día en que se palomeó, si se sabe. */
  grabadoEl: string | null;
  proyecto: string | null;
}

/**
 * Sólo a quien YA grabó. El 13-dic había 12 pagos pendientes y 10 eran de
 * grabaciones que no habían pasado: avisar por ésos es cobrarnos a nosotros
 * mismos algo que todavía no debemos. Se agrupa por músico: se le paga a una
 * persona, no a una fila.
 */
export function senalesMusicos(pagos: PagoMusicoLite[], hoy: string): Senal[] {
  const grupos = new Map<string, { musico: string; monto: number; dias: number; conFecha: boolean; proyectos: string[] }>();
  for (const p of pagos) {
    if (!p.grabado || p.porPagar <= 0) continue;
    const musico = (p.musico ?? "").trim() || "Músico sin nombre";
    const k = slug(musico);
    const g = grupos.get(k) ?? { musico, monto: 0, dias: 0, conFecha: false, proyectos: [] };
    grupos.set(k, {
      ...g,
      monto: g.monto + p.porPagar,
      dias: p.grabadoEl ? Math.max(g.dias, Math.max(0, diasEntre(p.grabadoEl, hoy))) : g.dias,
      conFecha: g.conFecha || Boolean(p.grabadoEl),
      proyectos: p.proyecto && !g.proyectos.includes(p.proyecto) ? [...g.proyectos, p.proyecto] : g.proyectos,
    });
  }
  return [...grupos.entries()]
    .map(([k, g]) => {
      const donde = g.proyectos;
      const en = donde.length ? ` en ${donde.slice(0, 2).join(" y ")}${donde.length > 2 ? ` y ${donde.length - 2} más` : ""}` : "";
      // Una grabación de EP se palomea por tema (subtarea) y ésa no guarda fecha.
      const cuando = !g.conFecha ? "ya grabó" : g.dias === 0 ? "grabó hoy" : g.dias === 1 ? "grabó ayer" : `grabó hace ${g.dias} días`;
      return senal("musicos", k, {
        titulo: g.musico,
        detalle: en ? en.trim() : null,
        monto: Math.round(g.monto),
        dias: g.dias,
        diasTexto: cuando,
        href: "/admin/finanzas?seccion=pagos",
      });
    })
    .sort(porAntiguedad);
}

// ─── 3. Cotizaciones sin respuesta ───────────────────────────────────────────

export interface CotizacionLite {
  id: string;
  folio: string;
  cliente: string | null;
  monto: number;
  /** Última vez que se movió (al enviarla queda en `updated_at`). */
  actualizada: string;
  /** Su contacto ya tiene un seguimiento agendado: ya está en manos de alguien. */
  conSeguimiento: boolean;
}

export function senalesCotizaciones(cots: CotizacionLite[], hoy: string): Senal[] {
  return cots
    .map((c) => ({ c, d: diasEntre(c.actualizada, hoy) }))
    .filter(({ c, d }) => d >= COTIZACION_DESDE && d <= VENTANA_DIAS && !c.conSeguimiento)
    .map(({ c, d }) => senal("cotizaciones", c.id, {
      titulo: c.folio,
      detalle: c.cliente,
      monto: Math.round(c.monto),
      dias: d,
      diasTexto: `${cuantoTiempo(d)} sin respuesta`,
      href: `/admin/cotizaciones?destacar=${c.id}`,
    }))
    .sort(porAntiguedad);
}

// ─── 4 y 5. Contactos: seguimientos y leads ──────────────────────────────────

export interface ContactoLite {
  id: string;
  nombre: string | null;
  etapa: string;
  origen: string | null;
  /** Día de alta (YYYY-MM-DD). */
  creado: string;
  proximaFecha: string | null;
  proximaAccion: string | null;
  noContactar: boolean;
}

/** Seguimientos que vencieron hace un mes o menos (o vencen hoy). */
export function senalesSeguimientos(cs: ContactoLite[], hoy: string): Senal[] {
  return cs
    .filter((c) => !c.noContactar && c.proximaFecha && c.proximaFecha <= hoy && diasEntre(c.proximaFecha, hoy) <= VENTANA_DIAS)
    .map((c) => {
      const d = diasEntre(c.proximaFecha as string, hoy);
      return senal("seguimientos", c.id, {
        titulo: c.nombre ?? "Sin nombre",
        detalle: c.proximaAccion,
        monto: null,
        dias: d,
        diasTexto: d === 0 ? "toca hoy" : `venció hace ${cuantoTiempo(d)}`,
        href: `/admin/clientes?destacar=${c.id}`,
        contactoId: c.id,
      });
    })
    .sort(porAntiguedad);
}

const ETAPAS_LEAD = ["lead", "negociacion"];

/** Leads del último mes que nadie tiene agendados: el prospecto que se enfría solo. */
export function senalesLeads(cs: ContactoLite[], hoy: string): Senal[] {
  return cs
    .filter((c) => ETAPAS_LEAD.includes(c.etapa) && !c.proximaFecha && !c.noContactar && diasEntre(c.creado, hoy) <= VENTANA_DIAS)
    .map((c) => {
      const d = Math.max(0, diasEntre(c.creado, hoy));
      return senal("leads", c.id, {
        titulo: c.nombre ?? "Sin nombre",
        detalle: c.origen ? `llegó por ${c.origen}` : null,
        monto: null,
        dias: d,
        diasTexto: d === 0 ? "llegó hoy" : `llegó hace ${cuantoTiempo(d)}`,
        href: `/admin/clientes?destacar=${c.id}`,
      });
    })
    .sort(porAntiguedad);
}

// ─── 6 y 7. Proyectos: quietos y atrasados ───────────────────────────────────

export interface ProyectoLite {
  id: string;
  folio: string | null;
  titulo: string;
  estado: string;
  fechaEntrega: string | null;
  creado: string;
  /**
   * Último día en que se palomeó una tarea suya, dentro de la ventana que se lee
   * (VENTANA_AVANCE_DIAS). null = ninguno en esa ventana.
   */
  ultimoAvance: string | null;
  /** EP o álbum: avanza por subtareas, que no guardan cuándo se palomearon. */
  esAlbum?: boolean;
}

/** Hasta dónde se buscan avances: más atrás no cambia el aviso y sí cuesta egress. */
export const VENTANA_AVANCE_DIAS = 60;

const nombreProyecto = (p: ProyectoLite): string => (p.folio ? `${p.folio} · ${p.titulo}` : p.titulo);

/** Estados en los que se está trabajando (cola incluida: también puede estancarse). */
const TRABAJANDO = ["cola", "produccion", "revision"];

export function senalesQuietos(ps: ProyectoLite[], hoy: string): Senal[] {
  return ps
    // Un EP se mueve tema por tema (subtareas sin fecha): medirlo así lo daría por quieto siempre.
    .filter((p) => TRABAJANDO.includes(p.estado) && !p.esAlbum)
    .map((p) => {
      // Lo más reciente entre su alta y su último avance: uno recién creado no está quieto.
      const desde = p.ultimoAvance && p.ultimoAvance > p.creado ? p.ultimoAvance : p.creado;
      const limite = sumarDias(hoy, -VENTANA_AVANCE_DIAS);
      // Sin avances en la ventana y más viejo que ella: sólo se sabe que es "más de N días".
      const masDe = !p.ultimoAvance && p.creado < limite;
      return { p, d: masDe ? VENTANA_AVANCE_DIAS : diasEntre(desde, hoy), masDe };
    })
    .filter(({ d }) => d >= QUIETO_DESDE)
    .map(({ p, d, masDe }) => senal("quietos", p.id, {
      titulo: nombreProyecto(p),
      detalle: p.estado === "revision" ? "en revisión con el cliente" : null,
      monto: null,
      dias: d,
      diasTexto: masDe ? `más de ${d} días sin avance` : `${cuantoTiempo(d)} sin avance`,
      href: `/admin/produccion?destacar=${p.id}`,
    }))
    .sort(porAntiguedad);
}

/** La regla de atraso vive en vencimientos.ts (la misma del tablero y del push); aquí se recibe. */
export type ReglaAtraso = (fecha: string | null, estado: string, hoy: string) => boolean;

/** Pasó su fecha de entrega y se está trabajando (los pausados NO). */
export function senalesAtrasados(ps: ProyectoLite[], hoy: string, estaAtrasado: ReglaAtraso): Senal[] {
  return ps
    .filter((p) => estaAtrasado(p.fechaEntrega, p.estado, hoy))
    .map((p) => {
      const d = Math.max(1, diasEntre(p.fechaEntrega as string, hoy));
      return senal("atrasados", p.id, {
        titulo: nombreProyecto(p),
        detalle: `la entrega era el ${fechaCorta(p.fechaEntrega as string)}`,
        monto: null,
        dias: d,
        diasTexto: `${cuantoTiempo(d)} tarde`,
        href: `/admin/produccion?destacar=${p.id}`,
      });
    })
    .sort(porAntiguedad);
}

// ─── Armar el radar ──────────────────────────────────────────────────────────

/** Fuera lo que alguien pospuso y todavía no regresa. `pospuestos`: clave → día en que vuelve. */
export function sinPospuestos(ss: Senal[], pospuestos: ReadonlyMap<string, string>, hoy: string): Senal[] {
  return ss.filter((s) => {
    const vuelve = pospuestos.get(s.clave);
    return !vuelve || vuelve <= hoy;
  });
}

const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
const sumaMontos = (ss: Senal[]): number => ss.reduce((t, s) => t + (s.monto ?? 0), 0);

function resumenDe(tipo: TipoSenal, ss: Senal[]): string {
  const n = ss.length;
  switch (tipo) {
    case "cobrar": return `${plural(n, "saldo", "saldos")} · ${peso(sumaMontos(ss))}`;
    case "musicos": return `${plural(n, "músico", "músicos")} · ${peso(sumaMontos(ss))}`;
    case "cotizaciones": return `${n} · ${peso(sumaMontos(ss))}`;
    case "seguimientos": return ss.every((s) => s.dias === 0) ? `${n} para hoy` : `${n} por hacer`;
    case "leads": return `${n} del último mes`;
    case "quietos": return plural(n, "proyecto", "proyectos");
    case "atrasados": return plural(n, "proyecto", "proyectos");
  }
}

export type EntradaRadar = Partial<Record<TipoSenal, Senal[]>>;

/** Las tarjetas que se pintan: sólo las que tienen algo, en el orden fijo. */
export function armarRadar(entrada: EntradaRadar, pospuestos: ReadonlyMap<string, string>, hoy: string): Tarjeta[] {
  const tarjetas: Tarjeta[] = [];
  for (const tipo of ORDEN_TARJETAS) {
    const ss = sinPospuestos(entrada[tipo] ?? [], pospuestos, hoy);
    if (!ss.length) continue;
    tarjetas.push({ tipo, etiqueta: ETIQUETA[tipo], resumen: resumenDe(tipo, ss), senales: ss, accion: ACCION[tipo] });
  }
  return tarjetas;
}

/** Días que se puede posponer un aviso. Más de una semana es esconderlo. */
export const POSPONER_DIAS = [3, 7] as const;
export const posponerValido = (dias: unknown): dias is 3 | 7 => dias === 3 || dias === 7;
export const claveValida = (clave: unknown): clave is string =>
  typeof clave === "string" && /^(atrasados|cobrar|musicos|cotizaciones|seguimientos|leads|quietos):[a-z0-9-]{1,120}$/i.test(clave);

/** La tabla radar_pospuestos no existe todavía (Postgres 42P01 o el caché de PostgREST). Otro error NO es "falta el SQL". */
export function esTablaFaltante(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || /radar_pospuestos.*(does not exist|schema cache)/i.test(e.message ?? "");
}
