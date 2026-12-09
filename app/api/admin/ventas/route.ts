import { NextRequest, NextResponse } from "next/server";
import { proyectoNaceBloqueado } from "@/lib/acuerdos/produccion-server";
import { getFullAdminEmail } from "@/lib/supabase/auth-server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { crearTareasDeProyecto, parseInstrumentos } from "@/lib/produccion-tareas";
import { crearPedidoDeProyecto } from "@/lib/pedido-sync";
import { avisarProyectoCreado } from "@/lib/proyecto-aviso";
import { crearContratosDeRolas } from "@/lib/contrato-borrador-server";
import { crearPagosMusicoPendientes } from "@/lib/musicos-sync";
import { habilitarPortal as habilitarPortalDe } from "@/lib/musico-asignar";
import { registrarActividad, nombreDeActor } from "@/lib/actividad";
import { seguimientoDeCobranza } from "@/lib/seguimiento-auto";
import { propagarNombre } from "@/lib/nombre-sync";
import { esPagoDeContado, pagoAlRegistrar, NOTA_PAGO_AL_REGISTRAR } from "@/lib/fidelidad";
import { registrarPagoDeContado, revertirFidelidadDeVenta, sincronizarFidelidadVenta } from "@/lib/fidelidad-server";
import { normalizarMedio } from "@/lib/medios-pago";
import { armarTemas, temasDeLaCotizacion, type TemaPlan } from "@/lib/armar-proyecto";
import { limpiarTemas } from "@/lib/temas";
import { limpiarCompas } from "@/lib/compas";
import { papeleraCarpeta } from "@/lib/drive-oauth";
import { normalizarOrigen } from "@/lib/origenes";
import { fijarOrigenContacto } from "@/lib/origen-contacto";
import { disenoDeCotizacion, registrarPagoDiseno, temaDeOrigen } from "@/lib/diseno-sync";
import { tituloConTema } from "@/lib/diseno";
import { esMezclaDeVoces, TIPO_PROYECTO_MEZCLA_VOCES } from "@/lib/mezcla-voces";
import { herenciaReaperDeOrigen } from "@/lib/mezcla-voces-sync";

const peso = (n: unknown) => `$${(Number(n) || 0).toLocaleString("es-MX")}`;

export const dynamic = "force-dynamic";

const norm = (s: string) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();
const tel10 = (s: string) => String(s || "").replace(/\D/g, "").slice(-10);

// Recalcula LTV (y etapa, sin degradar) del contacto a partir de sus ventas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function recalcContacto(sb: any, contactoId: string | null) {
  if (!contactoId) return;
  const { data: vts } = await sb.from("ventas").select("total_mxn").eq("contacto_id", contactoId);
  const sum = (vts ?? []).reduce((a: number, v: { total_mxn: number }) => a + (Number(v.total_mxn) || 0), 0);
  const n = (vts ?? []).length;
  const patch: Record<string, unknown> = { ltv: sum, updated_at: new Date().toISOString() };
  if (n >= 1) patch.etapa = n > 1 ? "recurrente" : "cliente"; // con 0 ventas no toca la etapa
  await sb.from("contactos").update(patch).eq("id", contactoId);
}

// Registra una venta nueva desde el panel (reemplaza la captura en el sheet).
// Une o crea el contacto (cliente) y recalcula su LTV/etapa.
export async function POST(req: NextRequest) {
  if (!(await getFullAdminEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const total = Number(b.total_mxn);
  if (!b.fecha || !(total > 0)) {
    return NextResponse.json({ error: "Faltan datos (fecha o total en MXN)." }, { status: 400 });
  }

  const sb = supabaseAdmin();

  // ── Contacto: une por email → teléfono → nombre; crea si no existe ──
  let contactoId: string | null = null;
  const cliente = (b.cliente || "").trim();
  const email = (b.email || "").trim().toLowerCase();
  const telefono = (b.telefono || "").trim();
  const t10 = tel10(telefono);
  // Elegido de la lista en "Nueva venta": ése es, sin adivinar por nombre.
  if (b.contacto_id && /^[0-9a-f-]{36}$/i.test(String(b.contacto_id))) {
    const { data: elegido } = await sb.from("contactos").select("id, email, telefono").eq("id", b.contacto_id).is("merged_into", null).maybeSingle();
    if (elegido) {
      contactoId = elegido.id as string;
      const patch: Record<string, string> = {};
      if (email && !elegido.email) patch.email = email;
      if (telefono && !elegido.telefono) patch.telefono = telefono;
      if (Object.keys(patch).length) await sb.from("contactos").update(patch).eq("id", contactoId);
    }
  }
  if (!contactoId && (cliente || email || telefono)) {
    const { data: existentes } = await sb.from("contactos").select("id, nombre, email, telefono").is("merged_into", null);
    const list = existentes ?? [];
    const match =
      (email && list.find((c) => c.email && c.email.toLowerCase() === email)) ||
      (t10.length === 10 && list.find((c) => c.telefono && tel10(c.telefono) === t10)) ||
      (cliente && list.find((c) => c.nombre && norm(c.nombre) === norm(cliente))) ||
      null;
    if (match) {
      contactoId = match.id;
      // completa los datos que la ficha no tuviera (sin pisar lo bueno)
      const patch: Record<string, string> = {};
      if (email && !match.email) patch.email = email;
      if (telefono && !match.telefono) patch.telefono = telefono;
      if (Object.keys(patch).length) await sb.from("contactos").update(patch).eq("id", match.id);
    } else {
      const { data: nuevo } = await sb
        .from("contactos")
        .insert({ nombre: cliente || null, email: email || null, telefono: telefono || null, etapa: "cliente", origen: normalizarOrigen(b.origen) ?? (b.canal || null) })
        .select("id")
        .single();
      contactoId = nuevo?.id ?? null;
    }
  }

  // ── Folio: continúa la serie I#### del sheet ──
  const { data: ult } = await sb
    .from("ventas")
    .select("folio")
    .like("folio", "I%")
    .order("folio", { ascending: false })
    .limit(1);
  let folio = "I0001";
  const prev = ult?.[0]?.folio;
  if (prev) {
    const n = parseInt(prev.replace(/\D/g, ""), 10);
    if (!isNaN(n)) folio = "I" + String(n + 1).padStart(4, "0");
  }

  const { data: ventaRow, error } = await sb.from("ventas").insert({
    folio,
    fecha: b.fecha,
    contacto_id: contactoId,
    cotizacion_id: b.cotizacion_id || null,
    tipo: b.tipo || null,
    beat_nombre: b.beat_nombre || null,
    inventario_beat_id: b.inventario_beat_id || null,
    canal: b.canal || null,
    moneda: (b.moneda || "MXN").toUpperCase(),
    monto_cobrado: Number(b.monto_cobrado) || null,
    tipo_cambio: Number(b.tipo_cambio) || null,
    total_mxn: total,
    medio_pago: normalizarMedio(b.medio_pago),
    costo_extra: Number(b.costo_extra) || 0,
    extras: b.extras || null,
    canciones: b.canciones || null,
    quien_cerro: b.quien_cerro || null,
  }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Quién toca cada instrumento, elegido en el formulario. Sin esto, un
  // instrumento con dos candidatos (tololoche, trombón) generaba un pago
  // pendiente para CADA uno e inflaba `costo_extra`, que alimenta el reparto.
  const elegidos = Array.isArray(b.musicos_elegidos)
    ? (b.musicos_elegidos as { instrumento?: unknown; musico_id?: unknown }[])
        .map((e) => ({ instrumento: String(e?.instrumento ?? "").trim(), musico_id: String(e?.musico_id ?? "").trim() }))
        .filter((e) => e.musico_id)
    : [];

  // Pagos a músicos EN PENDIENTE según los instrumentos de la venta + el catálogo.
  if (ventaRow?.id) await crearPagosMusicoPendientes(sb, ventaRow.id as string, b.extras, elegidos);

  // Diseño visual: el pago al diseñador sale de la COTIZACIÓN (nunca del
  // navegador) y queda pendiente, sumado al costo de la venta.
  const diseno = await disenoDeCotizacion(sb, b.cotizacion_id);
  if (ventaRow?.id) await registrarPagoDiseno(sb, ventaRow.id as string, diseno);

  // Bitácora: venta registrada
  try {
    const actor = await getFullAdminEmail();
    const quien = await nombreDeActor(sb, actor);
    await registrarActividad(sb, {
      tipo: "venta_creada",
      titulo: `${quien} registró la venta ${folio} — ${b.beat_nombre || b.tipo || "venta"} · ${peso(b.total_mxn)}${cliente ? ` (${cliente})` : ""}`,
      actor, entidad: "venta", entidad_id: ventaRow.id as string, entidad_nombre: folio,
      meta: { total_mxn: b.total_mxn, tipo: b.tipo ?? null, canal: b.canal ?? null },
    });
  } catch { /* bitácora best-effort */ }

  // ── Cotización de origen: marca aceptada y hereda el contacto si le faltaba ──
  if (b.cotizacion_id) {
    const patchCot: Record<string, unknown> = { estado: "aceptada", updated_at: new Date().toISOString() };
    if (contactoId) {
      const { data: cot } = await sb.from("cotizaciones").select("contacto_id").eq("id", b.cotizacion_id).single();
      if (cot && !cot.contacto_id) patchCot.contacto_id = contactoId;
    }
    await sb.from("cotizaciones").update(patchCot).eq("id", b.cotizacion_id);
  }

  // ── Cómo llegó el cliente: llena lo que su ficha no tuviera (reel, link) ──
  let contactoOrigen = contactoId;
  if (!contactoOrigen && b.cotizacion_id) {
    const { data: cot } = await sb.from("cotizaciones").select("contacto_id").eq("id", b.cotizacion_id).maybeSingle();
    contactoOrigen = (cot?.contacto_id as string | null) ?? null;
  }
  await fijarOrigenContacto(sb, contactoOrigen, b);

  // ── El pago que nace con la venta: lo que se da por pagado queda ESCRITO ──
  // Anticipo parcial → ese pago, y el resto es saldo. Sin anticipo (o anticipo ≥
  // total) el cliente pagó todo: un pago "completo" por el total. Antes esto
  // último no escribía nada y la venta quedaba "cobrada" sólo por no tener pagos;
  // la entrega, que pide un pago real, le decía a un cliente que ya había pagado
  // que debía todo (I0138). Ver `pagoAlRegistrar`.
  const anticipo = Number(b.anticipo) || 0;
  let saldoPendiente = 0;
  const pago = pagoAlRegistrar({ anticipo, total, fecha: b.fecha, medio: normalizarMedio(b.medio_pago) });
  if (ventaRow?.id && pago) {
    const { error: pErr } = await sb.from("pagos").insert({ venta_id: ventaRow.id, ...pago });
    // La venta no truena por esto (si la tabla `pagos` no existe aún), pero tampoco
    // se calla: una venta sin pago escrito es justo lo que esto evita.
    if (pErr) console.error(`venta ${folio}: no se escribió su pago:`, pErr.message);
    else if (pago.tipo === "anticipo") saldoPendiente = total - anticipo;
  }

  // ── El seguimiento del CRM, ahora que YA se sabe si quedó saldo ──
  // Va aquí y no antes del anticipo a propósito: estaba arriba, cerrando el
  // seguimiento con `accion: null` justo en el momento en que nacía el saldo.
  // Liquidada se cierra igual que siempre; con saldo, queda "cobrar".
  await seguimientoDeCobranza(sb, {
    contactoId, folio, saldo: saldoPendiente, actor: await getFullAdminEmail(),
  });

  // ── Fidelidad: esta venta se pagó de una sola vez (sin anticipo, o el
  //    anticipo cubrió todo) → suma un escalón permanente. Las ventas de
  //    WhatsApp/Instagram no llevan descuento propio (eso solo aplica a
  //    cotizaciones "de contado"), así que no generan crédito, solo nivel.
  if (esPagoDeContado(anticipo, total)) {
    await registrarPagoDeContado(sb, contactoId, total, { ventaId: ventaRow?.id ?? null });
  }

  // ── Recalcula LTV/etapa del contacto ──
  if (contactoId) {
    const { data: vts } = await sb.from("ventas").select("total_mxn").eq("contacto_id", contactoId);
    const sum = (vts ?? []).reduce((a, v) => a + (Number(v.total_mxn) || 0), 0);
    const n = (vts ?? []).length;
    await sb.from("contactos")
      .update({ ltv: sum, etapa: n > 1 ? "recurrente" : "cliente", updated_at: new Date().toISOString() })
      .eq("id", contactoId);
  }

  // ── Proyecto de producción automático (SOLO servicios; los beats de catálogo NO) ──
  //    Toma la info de la venta y arma las tareas: grabación de cada músico/instrumento
  //    (campo "extras") + Mezcla + Masterización.
  let proyectoFolio: string | null = null;
  if (b.crear_proyecto && ventaRow?.id) {
    try {
      // Responsables: los que se eligieron al convertir la cotización. Si no
      // vino ninguno se cae al comportamiento viejo (casar "quién cerró" con un
      // miembro del equipo por nombre).
      const responsables: string[] = Array.isArray(b.responsables)
        ? b.responsables.filter((x: unknown): x is string => typeof x === "string" && x.length > 0)
        : [];
      let responsableId: string | null = responsables[0] ?? null;
      if (!responsableId && b.quien_cerro && String(b.quien_cerro).trim()) {
        const { data: eq } = await sb.from("equipo").select("id").ilike("nombre", `%${String(b.quien_cerro).trim()}%`).limit(1);
        responsableId = (eq?.[0]?.id as string | undefined) ?? null;
      }
      // Folio P####
      const { data: ultP } = await sb.from("proyectos").select("folio").like("folio", "P%").order("folio", { ascending: false }).limit(1);
      let pn = 0;
      const pv = ultP?.[0]?.folio as string | undefined;
      if (pv) { const m = parseInt(pv.replace(/\D/g, ""), 10); if (!isNaN(m)) pn = m; }
      proyectoFolio = "P" + String(pn + 1).padStart(4, "0");
      // Tipo del proyecto a partir del tipo de la venta (EP/Álbum tienen prioridad)
      const tv = String(b.tipo || "");
      const canciones = String(b.canciones || "").split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
      const tproy = /álbum|album/i.test(tv) ? "album" : /\bep\b/i.test(tv) ? "ep"
        : /personaliz/i.test(tv) ? "beat_personalizado" : /letra/i.test(tv) ? "bp_letra"
        : esMezclaDeVoces([{ label: tv }]) ? TIPO_PROYECTO_MEZCLA_VOCES
        : /mezcla|master/i.test(tv) ? "mezcla_master" : /grabaci/i.test(tv) ? "grabacion"
        : /exclusiv/i.test(tv) ? "exclusividad" : /diseñ|disen/i.test(tv) ? "diseno" : "beat_personalizado";
      // Diseño de un tema que produjimos: el proyecto recuerda de cuál.
      const tema = await temaDeOrigen(sb, diseno?.origenId);
      // Mezcla de voces: se hace en la sesión de REAPER del tema original, así
      // que nace "creada" y apuntando a su carpeta (el script no le copia plantilla).
      const sesion = tproy === TIPO_PROYECTO_MEZCLA_VOCES ? await herenciaReaperDeOrigen(sb, tema?.id, contactoId) : null;
      const filaProy = {
        folio: proyectoFolio, clase: "produccion",
        titulo: tituloConTema(b.beat_nombre || tv || "Producción", tema?.titulo), tipo: tproy, estado: "cola", prioridad: "media",
        ...(tema ? { proyecto_origen_id: tema.id } : {}),
        ...(sesion ?? {}),
        contacto_id: contactoId, venta_id: ventaRow.id, cotizacion_id: b.cotizacion_id || null,
        responsable_id: responsableId, responsables: responsables.length ? responsables : null,
        // Los toma el previo para músico, y el script los pone en el .rpp
        // (BPM y compás) mientras nadie lo haya guardado en REAPER.
        tonalidad: (b.tonalidad || "").trim() || null,
        bpm: Number(b.bpm) || null,
        compas: limpiarCompas(b.compas),
        creado_por: "ventas",
        // Convertida desde una cotización con acuerdo individual sin firmar: nace esperando firma.
        ...((await proyectoNaceBloqueado(sb, b.cotizacion_id)) ? { acuerdo_pendiente: true } : {}),
      };
      let fila: Record<string, unknown> = filaProy;
      let { data: proy, error: eProy } = await sb.from("proyectos").insert(fila).select("id").single();
      // Sin supabase-diseno.sql (liga al tema) o supabase-compas.sql, el proyecto
      // nace igual: se suelta SÓLO la columna que falta (Supabase la nombra).
      for (const col of ["proyecto_origen_id", "compas", "reaper_carpeta"]) {
        if (!eProy || !new RegExp(col, "i").test(eProy.message)) continue;
        // Sin el ancla de carpeta tampoco se marca "creado": nacería sin sesión
        // en lugar de con su propia carpeta.
        const fuera = col === "reaper_carpeta" ? ["reaper_carpeta", "reaper_creado"] : [col];
        fila = Object.fromEntries(Object.entries(fila).filter(([k]) => !fuera.includes(k)));
        ({ data: proy, error: eProy } = await sb.from("proyectos").insert(fila).select("id").single());
      }
      // Tareas del proyecto, en orden de prioridad:
      //  1. EP/Álbum → una tarea por tema, con lo que lleva ESE tema.
      //  2. `tareas_libres` → conceptos fuera de catálogo ("+ Libre"): se crean tal
      //     cual, SIN plantilla (no aplica maqueta/mezcla/master a algo a la medida).
      //  3. Si no → mismo motor de plantillas que Producción.
      const libres = String(b.tareas_libres || "").split(/[\n;]+/).map((s) => s.trim()).filter(Boolean);
      const esDisco = tproy === "ep" || tproy === "album";
      if (proy?.id) {
        // Qué tarea quedó para cada instrumento, para colgar ahí la asignación
        // del músico sin tener que volver a buscarla por su título.
        let tareaDeInstrumento = new Map<string, string>();
        if (esDisco) {
          // Los temas, en orden de confianza: los que mandó la pantalla de
          // convertir, la lista de canciones escrita a mano, los guardados en la
          // cotización. Nunca cero: TRiP MX nació sin tareas porque "Convertir"
          // no mandaba canciones y no existe plantilla de tareas para `ep`.
          const generales = parseInstrumentos(b.instrumentos || b.extras);
          const temas: TemaPlan[] =
            limpiarTemas(b.temas)
            ?? (canciones.length ? canciones.map((nombre) => ({ nombre, conceptos: [], instrumentos: generales })) : null)
            ?? (b.cotizacion_id ? await temasDeLaCotizacion(sb, String(b.cotizacion_id)) : null)
            ?? [{ nombre: "", conceptos: [], instrumentos: generales }];
          // Aquí mismo cuelga a cada músico del tema donde toca.
          await armarTemas(sb, { proyectoId: proy.id as string, tipo: tproy, temas, elegidos, responsableId, actor: "venta" });
        } else if (libres.length) {
          const rows = libres.map((titulo, i) => ({ proyecto_id: proy.id, titulo, responsable_id: responsableId, orden: i }));
          await sb.from("proyecto_tareas").insert(rows);
        } else {
          // `instrumentos` viene del selector; `extras` queda como respaldo histórico.
          tareaDeInstrumento = await crearTareasDeProyecto(sb, proy.id, tproy, parseInstrumentos(b.instrumentos || b.extras));
        }
        // A quien tenga portal, se le habilita el proyecto en /musico. Va aquí,
        // después de las tareas, para poder colgar cada asignación de su tarea
        // "Grabar {instrumento}" y que el músico vea la fecha límite.
        if (elegidos.length && !esDisco) await habilitarPortal(sb, proy.id as string, elegidos, tareaDeInstrumento);

        // Dispara el pedido del sitio ligado → el cliente ve el avance en su panel.
        try { await crearPedidoDeProyecto(sb, proy.id); } catch (e) { console.error("pedido-sync:", e); }
        // Y se le avisa por correo que ya puede agregar sus detalles (nunca lanza).
        await avisarProyectoCreado(sb, proy.id as string);
        // Un EP/álbum nace con un contrato en borrador por rola (nunca lanza).
        await crearContratosDeRolas(sb, proy.id as string, "venta");
      }
    } catch (e) {
      console.error("Auto proyecto desde venta falló:", e);
    }
  }

  return NextResponse.json({ ok: true, folio, saldo: saldoPendiente, proyecto: proyectoFolio });
}

// ── Editar una venta (solo admin total) ──
export async function PATCH(req: NextRequest) {
  if (!(await getFullAdminEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const id = String(b.id || "").trim();
  if (!id) return NextResponse.json({ error: "Falta el id de la venta." }, { status: 400 });

  const patch: Record<string, unknown> = {};
  if (b.fecha) patch.fecha = b.fecha;
  for (const k of ["tipo", "beat_nombre", "canal", "medio_pago", "extras", "quien_cerro"]) {
    if (k in b) patch[k] = b[k] ? b[k] : null;
  }
  if ("medio_pago" in patch) patch.medio_pago = normalizarMedio(patch.medio_pago as string | null);
  if (b.moneda) patch.moneda = String(b.moneda).toUpperCase();
  if (b.total_mxn !== undefined && b.total_mxn !== "") patch.total_mxn = Number(b.total_mxn) || 0;
  // costo_extra ya NO se edita a mano: lo mantiene la API de pagos-musico como la
  // suma itemizada (evita sobrescribir esa suma al editar otros campos de la venta).
  if (b.monto_cobrado !== undefined) patch.monto_cobrado = b.monto_cobrado === "" ? null : Number(b.monto_cobrado) || null;
  if (b.tipo_cambio !== undefined) patch.tipo_cambio = b.tipo_cambio === "" ? null : Number(b.tipo_cambio) || null;

  if (Object.keys(patch).length === 0) return NextResponse.json({ error: "Nada que actualizar." }, { status: 400 });

  const sb = supabaseAdmin();
  // El nombre de antes, para saber si de verdad cambió (el formulario lo manda siempre).
  const { data: antes } = await sb.from("ventas").select("beat_nombre").eq("id", id).maybeSingle();
  const { data: updated, error } = await sb.from("ventas").update(patch).eq("id", id).select("contacto_id, folio").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Renombrar la venta renombra su proyecto y el pedido que ve el cliente.
  const nombre = patch.beat_nombre && String(patch.beat_nombre).trim() !== String(antes?.beat_nombre ?? "").trim()
    ? await propagarNombre(sb, "venta", id, String(patch.beat_nombre), await getFullAdminEmail())
    : { en: [], carpeta: null };

  // El pago "completo" que escribió el alta sólo dice "pagó todo": si el precio se
  // corrige, sigue siendo todo. Sin esto una corrección de $1,500 a $1,800 dejaba
  // un saldo fantasma de $300 (cobranza lo listaría y la fidelidad se revertiría).
  // Sólo toca ESE pago (por su nota fija): uno capturado a mano no se mueve.
  if ("total_mxn" in patch && Number(patch.total_mxn) > 0) {
    const { error: eAjuste } = await sb.from("pagos").update({ monto_mxn: patch.total_mxn })
      .eq("venta_id", id).eq("tipo", "completo").eq("notas", NOTA_PAGO_AL_REGISTRAR);
    if (eAjuste) console.error(`venta ${id}: no se ajustó su pago automático al nuevo total:`, eAjuste.message);
  }

  // Si cambió el total, puede que lo ya cobrado ahora sí (o ya no) lo cubra
  // por completo — revisa si hay que sumar o revertir fidelidad.
  if ("total_mxn" in patch) await sincronizarFidelidadVenta(sb, id);

  try {
    const actor = await getFullAdminEmail();
    const quien = await nombreDeActor(sb, actor);
    const campos = Object.keys(patch).join(", ");
    await registrarActividad(sb, {
      tipo: "venta_editada",
      titulo: `${quien} editó la venta ${updated?.folio ?? ""} (${campos})`,
      actor, entidad: "venta", entidad_id: id, entidad_nombre: (updated?.folio as string) ?? null,
      meta: patch,
    });
  } catch { /* bitácora best-effort */ }

  await recalcContacto(sb, (updated?.contacto_id as string) ?? null);
  return NextResponse.json({ ok: true, sincronizado: nombre.en, carpeta: nombre.carpeta });
}

// ── Eliminar una venta (solo admin total) ──
// Borra sus pagos (cascade), su comisión BeatStars si aplica, libera las
// interacciones que la referencien y recalcula el LTV del cliente.
export async function DELETE(req: NextRequest) {
  if (!(await getFullAdminEmail())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const id = String(b.id || new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "Falta el id de la venta." }, { status: 400 });

  const sb = supabaseAdmin();
  // `fidelidad_contada` es columna nueva: si todavía no se corrió el SQL, se
  // reintenta sin ella — nunca puede tumbar el borrado de una venta, que ya
  // funcionaba antes de que existiera este campo.
  let venta: { folio: string | null; contacto_id: string | null; total_mxn?: number; fidelidad_contada?: boolean } | null = null;
  {
    const r = await sb.from("ventas").select("folio, contacto_id, total_mxn, fidelidad_contada").eq("id", id).single();
    venta = r.error ? (await sb.from("ventas").select("folio, contacto_id").eq("id", id).single()).data : r.data;
  }
  if (!venta) return NextResponse.json({ error: "Venta no encontrada." }, { status: 404 });

  // Si esta venta ya había sumado su escalón de fidelidad, bájalo ANTES de
  // borrarla — sin esto, borrar una venta contada dejaba el nivel del cliente
  // inflado para siempre.
  if (venta.fidelidad_contada) {
    await revertirFidelidadDeVenta(sb, venta.contacto_id, id, Number(venta.total_mxn) || 0);
  }

  // Lo que cuelga de la venta, según lo que se haya palomeado en el diálogo.
  // Antes esto NO existía: borrar una venta dejaba su proyecto sin venta, el
  // contrato colgando y el pedido vivo en el panel del cliente.
  const { data: proys } = await sb.from("proyectos")
    .select("id, drive_folder_id, order_id").eq("venta_id", id);
  const proyectos = proys ?? [];

  if (b.eliminarDrive) {
    for (const p of proyectos) {
      if (p.drive_folder_id) await papeleraCarpeta(p.drive_folder_id as string).catch(() => false);
    }
  }
  if (b.eliminarContrato) {
    await sb.from("contratos").delete().eq("venta_id", id);
    if (proyectos.length) await sb.from("contratos").delete().in("proyecto_id", proyectos.map((p) => p.id as string));
  }
  if (b.eliminarPedido) {
    const pedidos = [...new Set(proyectos.map((p) => p.order_id as string | null).filter(Boolean))] as string[];
    for (const pedidoId of pedidos) {
      // `expenses` no tiene cascade sobre order_id: se suelta antes de borrar.
      await sb.from("expenses").update({ order_id: null }).eq("order_id", pedidoId);
      await sb.from("orders").delete().eq("id", pedidoId); // order_items por cascade
    }
  }
  if (b.eliminarProyecto && proyectos.length) {
    // Tareas, subtareas, recordatorios, renders y asignaciones van por cascade.
    const { error: errProy } = await sb.from("proyectos").delete().in("id", proyectos.map((p) => p.id as string));
    if (errProy) return NextResponse.json({ error: `No se pudo borrar el proyecto: ${errProy.message}` }, { status: 500 });
  }

  // Libera referencias en interacciones (la FK no tiene cascade → evita el bloqueo).
  await sb.from("interacciones").update({ venta_id: null }).eq("venta_id", id);
  // Comisión asociada (egreso BSC-…) de ventas de BeatStars.
  const folio = venta.folio as string | null;
  if (folio && folio.startsWith("BS-")) await sb.from("egresos").delete().eq("folio", "BSC-" + folio.slice(3));

  const { error } = await sb.from("ventas").delete().eq("id", id); // pagos se borran por cascade
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  try {
    const actor = await getFullAdminEmail();
    const quien = await nombreDeActor(sb, actor);
    await registrarActividad(sb, {
      tipo: "venta_eliminada",
      titulo: `${quien} eliminó la venta ${venta.folio ?? ""}`,
      actor, entidad: "venta", entidad_id: id, entidad_nombre: (venta.folio as string) ?? null,
      meta: {
        eliminarProyecto: !!b.eliminarProyecto, eliminarContrato: !!b.eliminarContrato,
        eliminarPedido: !!b.eliminarPedido, eliminarDrive: !!b.eliminarDrive,
      },
    });
  } catch { /* bitácora best-effort */ }

  await recalcContacto(sb, (venta.contacto_id as string) ?? null);
  return NextResponse.json({ ok: true });
}

/**
 * Le deja el proyecto en el portal a los músicos elegidos que lo tengan prendido.
 *
 * NO se les manda correo aquí: el aviso sale cuando se les manda su previo
 * desde REAPER, que es cuando ya tienen sobre qué grabar. Avisarles al crear la
 * venta los mandaría a un portal sin pista de referencia.
 *
 * Best-effort: si algo falla, la venta y el proyecto ya quedaron, y la
 * asignación se puede hacer a mano desde la tarea.
 */
async function habilitarPortal(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
  proyectoId: string,
  elegidos: { instrumento: string; musico_id: string }[],
  /** Qué tarea quedó para cada instrumento, tal como las acaba de crear `crearTareasDeProyecto`. */
  tareaDeInstrumento?: Map<string, string>,
): Promise<void> {
  // Vive en lib/musico-asignar: la venta automática de Stripe hace lo mismo.
  await habilitarPortalDe(sb, proyectoId, elegidos, tareaDeInstrumento, "venta");
}
