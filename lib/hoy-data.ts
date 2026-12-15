import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { deudores } from "@/lib/cobranza";
import { estaAtrasado, FUERA_TABLERO } from "@/lib/vencimientos";
import { instrumentoDeTarea, mismoInstrumento } from "@/lib/instrumento-grabar";
import { limpiarAbonos, restaPorPagar } from "@/lib/abonos-musico";
import { hoyEnMexico } from "@/lib/operacion";
import {
  armarRadar, esTablaFaltante, fechaMexico, sumarDias, VENTANA_AVANCE_DIAS, VENTANA_DIAS,
  senalesAtrasados, senalesCobrar, senalesCotizaciones, senalesLeads, senalesMusicos,
  senalesQuietos, senalesSeguimientos,
  type ContactoLite, type CotizacionLite, type DeudorLite, type EntradaRadar,
  type PagoMusicoLite, type ProyectoLite, type Tarjeta,
} from "@/lib/radar";
import { armarDia, PROYECTO_SIN_TRABAJO, type Dia, type TareaDia } from "@/lib/hoy-dia";
import type { Role } from "@/lib/supabase/auth-server";

// Lectura de la pantalla Hoy. Las reglas viven en radar.ts y hoy-dia.ts (puras);
// aquí sólo se traen los datos, y SÓLO las columnas que hacen falta: esta
// pantalla se vuelve a pintar con cada cambio del equipo (tiempo real), así que
// cada columna o fila de más es egress de Supabase multiplicado.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;
type Fila = Record<string, unknown>;
type Respuesta = { data: unknown; error: { message?: string; code?: string } | null };

export interface Persona { id: string; nombre: string }

export interface DiaPersona extends Persona { dia: Dia }

export interface DatosHoy {
  hoy: string;
  manana: string;
  /** Mi ficha en `equipo` (null si mi correo no está ligado a nadie). */
  yo: Persona | null;
  equipo: Persona[];
  miDia: Dia | null;
  /** El día de cada quien que tenga algo hoy (vista Equipo). */
  equipoDia: DiaPersona[];
  /** Radar con proyectos quietos/atrasados MÍOS. */
  radarYo: Tarjeta[];
  /** Radar con los de todo el equipo. */
  radarEquipo: Tarjeta[];
  /** Falta correr supabase-radar-pospuestos.sql: posponer no funcionará. */
  sinTablaPospuestos: boolean;
  /** Lo que no se pudo leer: la pantalla lo dice en vez de enseñar un "todo bien" falso. */
  fallas: string[];
}

/** Qué tarjetas puede ver cada quien, por su rol y sus módulos (mismo criterio que el resto del panel). */
function permisos(role: Role, modulos: string[]) {
  const admin = role === "admin";
  const clientes = admin || modulos.includes("/admin/clientes");
  return {
    // Cobranza vive en Clientes y su API ya admite admin y crm.
    cobrar: clientes && (admin || role === "crm"),
    // Pagos a músicos vive en Finanzas: sólo administradores.
    musicos: admin,
    cotizaciones: admin || modulos.includes("/admin/cotizaciones"),
    contactos: clientes && (admin || role === "crm"),
  };
}

/** Las filas de una respuesta de Supabase; un error se lanza para que `tolerar` lo registre. */
function filas(r: Respuesta, nombre: string): Fila[] {
  if (r.error) throw new Error(`${nombre}: ${r.error.message ?? "error"}`);
  return (r.data ?? []) as Fila[];
}

/** Una lectura que falla no tumba la pantalla: queda en el log de Vercel y en `fallas`. */
async function tolerar<T>(nombre: string, p: Promise<T>, vacio: T, fallas: string[]): Promise<T> {
  try {
    return await p;
  } catch (e) {
    console.error(`hoy: no se pudo leer ${nombre}:`, e);
    fallas.push(nombre);
    return vacio;
  }
}

const unDe = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

// ─── Tareas y proyectos ──────────────────────────────────────────────────────

function aTareaDia(t: Fila): TareaDia[] {
  const p = unDe(t.proyectos as Fila | Fila[] | null);
  if (!p) return [];
  const folio = (p.folio as string | null) ?? null;
  return [{
    id: t.id as string,
    titulo: String(t.titulo ?? ""),
    fecha: (t.fecha as string | null) ?? null,
    hecho: Boolean(t.hecho),
    completadaEl: t.completado_at ? fechaMexico(t.completado_at as string) : null,
    responsableId: (t.responsable_id as string | null) ?? null,
    proyectoId: t.proyecto_id as string,
    proyecto: folio ? `${folio} · ${p.titulo ?? ""}` : String(p.titulo ?? ""),
    proyectoEstado: String(p.estado ?? ""),
    proyectoEntrega: (p.fecha_entrega as string | null) ?? null,
    esCancion: Boolean(t.es_cancion),
  }];
}

async function leerTareas(sb: SB, inicioHoyUTC: string): Promise<TareaDia[]> {
  const base = "id, titulo, fecha, hecho, completado_at, responsable_id, proyecto_id, es_cancion";
  const [abiertas, hechasHoy] = await Promise.all([
    // Sólo de proyectos que se están trabajando: lo entregado o pausado nunca sale
    // en el día, y traerlo se comería el límite (y el egress) de lo que sí.
    sb.from("proyecto_tareas")
      .select(`${base}, proyectos!inner(folio, titulo, estado, fecha_entrega)`)
      .eq("hecho", false)
      .not("proyectos.estado", "in", `(${PROYECTO_SIN_TRABAJO.join(",")})`)
      .limit(2000),
    sb.from("proyecto_tareas")
      .select(`${base}, proyectos(folio, titulo, estado, fecha_entrega)`)
      .eq("hecho", true).gte("completado_at", inicioHoyUTC).limit(500),
  ]);
  return [...filas(abiertas, "tareas abiertas"), ...filas(hechasHoy, "tareas hechas hoy")].flatMap(aTareaDia);
}

/** Un paso de un tema de EP/álbum, con su canción y su proyecto, como tarea del día. */
function pasoATareaDia(sub: Fila): TareaDia[] {
  const tema = unDe(sub.proyecto_tareas as Fila | Fila[] | null);
  if (!tema || !tema.es_cancion) return [];
  const [base] = aTareaDia({ ...tema, id: sub.id, titulo: sub.titulo, fecha: sub.fecha, hecho: sub.hecho,
    completado_at: sub.completado_at, responsable_id: sub.responsable_id, es_cancion: false });
  return base ? [{ ...base, tema: { id: tema.id as string, titulo: String(tema.titulo ?? "") } }] : [];
}

/**
 * Los pasos de cada tema de EP/álbum: el trabajo de verdad de un disco. Mismo
 * recorte que las tareas (abiertos de proyectos en curso + los palomeados hoy).
 */
async function leerPasosDeTemas(sb: SB, inicioHoyUTC: string): Promise<TareaDia[]> {
  const cols = "id, titulo, fecha, hecho, completado_at, responsable_id";
  const tema = (inner: boolean) =>
    `proyecto_tareas!inner(id, titulo, es_cancion, proyecto_id, proyectos${inner ? "!inner" : ""}(folio, titulo, estado, fecha_entrega))`;
  const [abiertos, hechosHoy] = await Promise.all([
    sb.from("proyecto_subtareas").select(`${cols}, ${tema(true)}`)
      .eq("hecho", false).eq("proyecto_tareas.es_cancion", true)
      .not("proyecto_tareas.proyectos.estado", "in", `(${PROYECTO_SIN_TRABAJO.join(",")})`)
      .limit(2000),
    sb.from("proyecto_subtareas").select(`${cols}, ${tema(false)}`)
      .eq("hecho", true).eq("proyecto_tareas.es_cancion", true).gte("completado_at", inicioHoyUTC).limit(500),
  ]);
  return [...filas(abiertos, "pasos de los temas"), ...filas(hechosHoy, "pasos hechos hoy")].flatMap(pasoATareaDia);
}

interface ProyectoConGente extends ProyectoLite { gente: string[] }

/** Último día con un palomeo, por proyecto, dentro de la ventana. Sin `.in(ids)`: la URL no crece con los proyectos. */
async function leerAvances(sb: SB, hoy: string): Promise<Map<string, string>> {
  const desde = new Date(`${sumarDias(hoy, -VENTANA_AVANCE_DIAS)}T06:00:00Z`).toISOString();
  const r = await sb.from("proyecto_tareas")
    .select("proyecto_id, completado_at")
    .eq("hecho", true).gte("completado_at", desde)
    .limit(5000);
  // En un EP lo que avanza son los pasos de cada tema. Sin la columna
  // completado_at (supabase-subtareas-fecha.sql) sólo cuentan las tareas.
  const pasos: Respuesta = await sb.from("proyecto_subtareas")
    .select("completado_at, proyecto_tareas!inner(proyecto_id)")
    .eq("hecho", true).gte("completado_at", desde)
    .limit(5000);
  const delPaso = pasos.error ? [] : ((pasos.data ?? []) as Fila[]).map((x) => ({
    proyecto_id: unDe(x.proyecto_tareas as Fila | Fila[] | null)?.proyecto_id, completado_at: x.completado_at,
  }));
  const ultimo = new Map<string, string>();
  for (const h of [...filas(r, "avances"), ...delPaso]) {
    if (!h.proyecto_id || !h.completado_at) continue;
    const d = fechaMexico(h.completado_at as string);
    const id = h.proyecto_id as string;
    if (!ultimo.has(id) || d > (ultimo.get(id) as string)) ultimo.set(id, d);
  }
  return ultimo;
}

async function leerProyectos(sb: SB): Promise<ProyectoConGente[]> {
  const r = await sb.from("proyectos")
    .select("id, folio, titulo, tipo, estado, fecha_entrega, created_at, responsable_id, responsables")
    .not("estado", "in", `(${FUERA_TABLERO.join(",")})`)
    .limit(500);
  return filas(r, "proyectos").map((p) => ({
    id: p.id as string,
    folio: (p.folio as string | null) ?? null,
    titulo: String(p.titulo ?? ""),
    estado: String(p.estado ?? ""),
    fechaEntrega: (p.fecha_entrega as string | null) ?? null,
    creado: p.created_at ? fechaMexico(p.created_at as string) : "2000-01-01",
    ultimoAvance: null,
    esAlbum: ["ep", "album"].includes(String(p.tipo ?? "")),
    gente: [...new Set([p.responsable_id as string | null, ...(((p.responsables as string[] | null) ?? []))].filter(Boolean))] as string[],
  }));
}

// ─── Radar: dinero y clientes ────────────────────────────────────────────────

async function leerDeudores(sb: SB): Promise<DeudorLite[]> {
  const ds = await deudores(sb);
  return ds.map((d) => {
    const ultimo = d.enviados.length ? d.enviados[d.enviados.length - 1].fecha : d.fecha;
    const dias = ultimo ? Math.max(0, Math.floor((Date.now() - new Date(ultimo).getTime()) / 86400000)) : d.diasVenta;
    return {
      ventaId: d.ventaId, folio: d.folio, concepto: d.concepto, saldo: d.saldo, nombre: d.nombre,
      diasSinContacto: dias, listo: d.listo, siguiente: d.siguiente, bloqueo: d.bloqueo,
    };
  });
}

/** Los pagos pendientes, tolerando columnas que todavía no existan (como pago-grabacion.ts). */
async function pagosPendientes(sb: SB): Promise<Fila[]> {
  let ultimo: Respuesta | null = null;
  for (const cols of [
    "id, venta_id, musico, instrumento, nota, monto, pagado, abonos",
    "id, venta_id, musico, nota, monto, pagado",
  ]) {
    ultimo = await sb.from("pagos_musico").select(cols).eq("pagado", false).limit(500);
    if (!ultimo?.error) return (ultimo?.data ?? []) as Fila[];
  }
  return filas(ultimo as Respuesta, "pagos a músicos");
}

const instrumentoDePago = (p: Fila): string | null =>
  (p.instrumento as string | null) || /^auto:\s*(.+)$/i.exec(String(p.nota ?? "").trim())?.[1] || null;

type Grabacion = { proyectoId: string; instrumento: string; hecho: boolean; el: string | null };

/** Cada "Grabar X" de estos proyectos: la tarea (proyecto normal) o la subtarea de cada tema (EP). */
async function grabacionesDe(sb: SB, idsProy: string[]): Promise<Grabacion[]> {
  const tareas = filas(await sb.from("proyecto_tareas")
    .select("id, proyecto_id, titulo, hecho, completado_at, es_cancion").in("proyecto_id", idsProy), "grabaciones");
  const temas = tareas.filter((t) => t.es_cancion);
  const subs = temas.length
    ? await (async () => {
      const ids = temas.map((t) => t.id as string);
      // Con completado_at se sabe cuándo se grabó; sin la columna, sólo si ya.
      const r: Respuesta = await sb.from("proyecto_subtareas").select("tarea_id, titulo, hecho, completado_at").in("tarea_id", ids);
      return r.error
        ? filas(await sb.from("proyecto_subtareas").select("tarea_id, titulo, hecho").in("tarea_id", ids), "grabaciones por tema")
        : filas(r, "grabaciones por tema");
    })()
    : [];
  const temaPor = new Map(temas.map((t) => [t.id as string, t]));
  return [
    ...tareas.flatMap((t) => {
      const ins = instrumentoDeTarea(t.titulo as string);
      return ins ? [{ proyectoId: t.proyecto_id as string, instrumento: ins, hecho: Boolean(t.hecho), el: t.completado_at ? fechaMexico(t.completado_at as string) : null }] : [];
    }),
    ...subs.flatMap((s) => {
      const ins = instrumentoDeTarea(s.titulo as string);
      const tema = temaPor.get(s.tarea_id as string);
      const el = s.completado_at ? fechaMexico(s.completado_at as string) : null;
      return ins && tema ? [{ proyectoId: tema.proyecto_id as string, instrumento: ins, hecho: Boolean(s.hecho), el }] : [];
    }),
  ];
}

/**
 * ¿Ya grabó? Ya grabó si TODAS las "Grabar X" de su instrumento en los
 * proyectos de la venta están palomeadas. Sin instrumento conocido, cuentan
 * todas las grabaciones del proyecto. Un proyecto cancelado no cuenta.
 */
async function leerPagosMusico(sb: SB): Promise<PagoMusicoLite[]> {
  const pagos = await pagosPendientes(sb);
  const ventas = [...new Set(pagos.map((p) => p.venta_id as string).filter(Boolean))];
  if (!ventas.length) return [];

  const proyectos = filas(await sb.from("proyectos").select("id, titulo, venta_id")
    .in("venta_id", ventas).neq("estado", "cancelado"), "proyectos de los pagos");
  if (!proyectos.length) return [];
  const grabaciones = await grabacionesDe(sb, proyectos.map((p) => p.id as string));

  return pagos.map((p) => {
    const susProyectos = proyectos.filter((x) => x.venta_id === p.venta_id);
    const ids = susProyectos.map((x) => x.id as string);
    const ins = instrumentoDePago(p);
    const delProyecto = grabaciones.filter((g) => ids.includes(g.proyectoId));
    const suyas = ins ? delProyecto.filter((g) => mismoInstrumento(g.instrumento, ins)) : delProyecto;
    const fechas = suyas.map((g) => g.el).filter(Boolean).sort() as string[];
    return {
      id: p.id as string,
      musico: (p.musico as string | null) ?? null,
      porPagar: restaPorPagar(Number(p.monto) || 0, Boolean(p.pagado), limpiarAbonos(p.abonos)),
      grabado: suyas.length > 0 && suyas.every((g) => g.hecho),
      grabadoEl: fechas.at(-1) ?? null,
      proyecto: susProyectos[0] ? String(susProyectos[0].titulo ?? "") : null,
    };
  });
}

async function leerCotizaciones(sb: SB, hoy: string): Promise<CotizacionLite[]> {
  const desde = sumarDias(hoy, -(VENTANA_DIAS + 1));
  const cots = filas(await sb.from("cotizaciones")
    .select("id, folio, contacto_id, cliente_nombre, total_mxn, total, updated_at")
    .eq("estado", "enviada").gte("updated_at", desde).limit(300), "cotizaciones");
  const ids = [...new Set(cots.map((c) => c.contacto_id as string).filter(Boolean))];
  const cs = ids.length
    ? filas(await sb.from("contactos").select("id, proxima_fecha").in("id", ids), "contactos de las cotizaciones")
    : [];
  const agendado = new Set(cs.filter((c) => c.proxima_fecha).map((c) => c.id as string));
  return cots.map((c) => ({
    id: c.id as string,
    folio: String(c.folio ?? "Cotización"),
    cliente: (c.cliente_nombre as string | null) ?? null,
    monto: Number(c.total_mxn ?? c.total) || 0,
    actualizada: fechaMexico((c.updated_at as string) ?? new Date().toISOString()),
    conSeguimiento: Boolean(c.contacto_id) && agendado.has(c.contacto_id as string),
  }));
}

async function leerContactos(sb: SB, hoy: string): Promise<ContactoLite[]> {
  const desde = sumarDias(hoy, -VENTANA_DIAS);
  // Sólo los que pueden entrar a alguna de las dos reglas: seguimiento en la
  // ventana, o lead reciente sin nada agendado.
  const r = await sb.from("contactos")
    .select("id, nombre, etapa, origen, created_at, proxima_fecha, proxima_accion, no_contactar")
    .is("merged_into", null)
    .or(`and(proxima_fecha.gte.${desde},proxima_fecha.lte.${hoy}),and(proxima_fecha.is.null,etapa.in.(lead,negociacion),created_at.gte.${desde})`)
    .limit(500);
  return filas(r, "contactos").map((c) => ({
    id: c.id as string,
    nombre: (c.nombre as string | null) ?? null,
    etapa: String(c.etapa ?? ""),
    origen: (c.origen as string | null) ?? null,
    creado: c.created_at ? fechaMexico(c.created_at as string) : hoy,
    proximaFecha: (c.proxima_fecha as string | null) ?? null,
    proximaAccion: (c.proxima_accion as string | null) ?? null,
    noContactar: Boolean(c.no_contactar),
  }));
}

/** clave → día en que vuelve. Sin la tabla todavía, se sigue sin posponer (no se cae la pantalla). */
async function leerPospuestos(sb: SB, email: string, hoy: string): Promise<{ mapa: Map<string, string>; falta: boolean }> {
  const r: Respuesta = await sb.from("radar_pospuestos").select("clave, hasta").eq("email", email).gt("hasta", hoy);
  if (esTablaFaltante(r.error)) return { mapa: new Map(), falta: true };
  return { mapa: new Map(filas(r, "avisos pospuestos").map((x) => [x.clave as string, x.hasta as string])), falta: false };
}

// ─── Todo junto ──────────────────────────────────────────────────────────────

const vacio = async <T,>(): Promise<T[]> => [];
const primerNombre = (n: unknown): string => String(n ?? "").trim().split(" ")[0] || "—";

export async function getDatosHoy(email: string, role: Role, modulos: string[]): Promise<DatosHoy> {
  const sb = supabaseAdmin();
  const hoy = hoyEnMexico();
  const manana = sumarDias(hoy, 1);
  // Medianoche de hoy en CDMX, en UTC (México ya no cambia de horario: UTC−6).
  const inicioHoyUTC = new Date(`${hoy}T06:00:00Z`).toISOString();
  const puede = permisos(role, modulos);
  const fallas: string[] = [];
  const t = <T,>(nombre: string, p: Promise<T>, v: T) => tolerar(nombre, p, v, fallas);

  const [equipoFilas, tareas, proyectosBase, avances, deuda, pagos, cots, contactos, posp] = await Promise.all([
    t("el equipo", (async () => filas(await sb.from("equipo").select("id, nombre, email").eq("activo", true), "equipo"))(), [] as Fila[]),
    t("las tareas", (async () => {
      // Los pasos de los temas aparte: si fallan, las tareas normales siguen saliendo.
      const [ts, pasos] = await Promise.all([leerTareas(sb, inicioHoyUTC), t("los pasos de los temas", leerPasosDeTemas(sb, inicioHoyUTC), [] as TareaDia[])]);
      return [...ts, ...pasos];
    })(), [] as TareaDia[]),
    t("los proyectos", leerProyectos(sb), [] as ProyectoConGente[]),
    t("los avances de los proyectos", leerAvances(sb, hoy), null as Map<string, string> | null),
    puede.cobrar ? t("la cobranza", leerDeudores(sb), [] as DeudorLite[]) : vacio<DeudorLite>(),
    puede.musicos ? t("los pagos a músicos", leerPagosMusico(sb), [] as PagoMusicoLite[]) : vacio<PagoMusicoLite>(),
    puede.cotizaciones ? t("las cotizaciones", leerCotizaciones(sb, hoy), [] as CotizacionLite[]) : vacio<CotizacionLite>(),
    puede.contactos ? t("los contactos", leerContactos(sb, hoy), [] as ContactoLite[]) : vacio<ContactoLite>(),
    t("los avisos pospuestos", leerPospuestos(sb, email, hoy), { mapa: new Map<string, string>(), falta: false }),
  ]);

  const equipo: Persona[] = equipoFilas.map((e) => ({ id: e.id as string, nombre: primerNombre(e.nombre) }));
  const miFila = equipoFilas.find((e) => String(e.email ?? "").trim().toLowerCase() === email.toLowerCase());
  const yo = miFila ? { id: miFila.id as string, nombre: primerNombre(miFila.nombre) } : null;

  const proyectos = proyectosBase.map((p) => ({ ...p, ultimoAvance: avances?.get(p.id) ?? null }));
  const equipoDia = equipo
    .map((p) => ({ ...p, dia: armarDia(tareas, hoy, manana, p.id) }))
    .filter((p) => p.dia.hoy.length || p.dia.hechasHoy.length);

  const comun: EntradaRadar = {
    cobrar: senalesCobrar(deuda),
    musicos: senalesMusicos(pagos, hoy),
    cotizaciones: senalesCotizaciones(cots, hoy),
    seguimientos: senalesSeguimientos(contactos, hoy),
    leads: senalesLeads(contactos, hoy),
  };
  const mios = yo ? proyectos.filter((p) => p.gente.includes(yo.id)) : [];
  const radarDe = (ps: ProyectoLite[]) => armarRadar({
    ...comun,
    atrasados: senalesAtrasados(ps, hoy, estaAtrasado),
    // Sin los avances, TODO proyecto parecería quieto: mejor no avisar que avisar en falso.
    quietos: avances ? senalesQuietos(ps, hoy) : [],
  }, posp.mapa, hoy);

  return {
    hoy, manana, yo, equipo,
    miDia: yo ? armarDia(tareas, hoy, manana, yo.id) : null,
    equipoDia,
    radarYo: radarDe(mios),
    radarEquipo: radarDe(proyectos),
    sinTablaPospuestos: posp.falta,
    fallas,
  };
}
