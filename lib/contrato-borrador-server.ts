import "server-only";
import {
  contratoAlNacer, contratosDeRolas, esConceptoDeRola, nombreDeRola, type TemaCotizado,
} from "@/lib/contrato-borrador";
import { registrarActividad } from "@/lib/actividad";
import { pushAEmails, pushAResponsables } from "@/lib/push";
import { nextFolio } from "@/lib/folio";
import { adminEmails, crmEmails } from "@/lib/supabase/auth-server";

/**
 * Al nacer un EP o álbum, deja un contrato en BORRADOR por cada rola (ver
 * `contrato-borrador.ts` para el porqué). Lo llaman los dos caminos que crean el
 * proyecto desde una cotización: "Convertir en venta" y el pago por Stripe.
 *
 * - Los temas salen del proyecto ya armado (sus tareas-tema), así que el contrato
 *   lista las mismas canciones que el tablero, vengan de donde vengan.
 * - Idempotente por rola: no repite una que ya tiene contrato vigente, ni en el
 *   mismo proyecto ni en otro de la misma cotización (venta duplicada). La llave
 *   es el NOMBRE de la rola, no el título del disco, que cambia con los renombres.
 * - Todos los borradores van en UN solo insert: o nacen todos o ninguno.
 * - Best-effort: NUNCA lanza. El proyecto ya nació y no se deshace porque falle
 *   un contrato; en el peor caso se genera a mano, como antes.
 * - Sólo los deja en borrador: alguien los revisa (la dirección es obligatoria
 *   hasta enviarlos) y los manda a firmar desde Cotizaciones → Contratos.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

type FilaRola = ReturnType<typeof contratosDeRolas>[number];
type FilaConFolio = FilaRola & { folio: string };

const MAX_INTENTOS = 3;

const sinEspejoEnPesos = ({ monto_mxn: _m, tipo_cambio: _t, ...resto }: FilaConFolio) => {
  void _m; void _t;
  return resto;
};

const folioNumero = (n: number) => `CONT-${String(n).padStart(4, "0")}`;

/** El primer número de folio libre (el siguiente al más alto). */
async function primerNumeroLibre(sb: SB): Promise<number> {
  const siguiente = await nextFolio(sb, "contratos", "CONT-");
  return parseInt(siguiente.replace(/\D/g, ""), 10) || 1;
}

/**
 * Inserta todos los borradores de una vez, con folios consecutivos. Se acomoda a
 * dos tropiezos conocidos: el SQL de moneda sin correr (nacen sin el espejo en
 * pesos) y un choque de folio con otro contrato creado al mismo tiempo (se piden
 * folios nuevos).
 */
async function insertarContratos(sb: SB, filas: FilaRola[]): Promise<string[] | { error: string }> {
  let sinEspejo = false;
  let error = "";
  for (let intento = 0; intento < MAX_INTENTOS; intento++) {
    const desde = await primerNumeroLibre(sb);
    const rows = filas.map((f, i) => {
      const r = { ...f, folio: folioNumero(desde + i) };
      return sinEspejo ? sinEspejoEnPesos(r) : r;
    });
    const { error: e } = await sb.from("contratos").insert(rows);
    if (!e) return rows.map((r) => r.folio);
    error = String(e.message ?? e);
    if (!sinEspejo && /monto_mxn|tipo_cambio/i.test(error)) { sinEspejo = true; continue; }
    if (!/duplicate|unique|23505/i.test(error)) break;
  }
  return { error };
}

/** Los temas del proyecto tal como quedaron armados (una tarea-tema por canción). null si no se pudieron leer. */
async function temasDelProyecto(sb: SB, proyectoId: string): Promise<TemaCotizado[] | null> {
  const leer = (cols: string) =>
    sb.from("proyecto_tareas").select(cols).eq("proyecto_id", proyectoId).eq("es_cancion", true).order("orden", { ascending: true });
  let r = await leer("titulo, conceptos, orden");
  // Sólo la columna `conceptos` puede faltar (SQL de temas sin correr): sin ella el reparto sale parejo.
  if (r.error && /conceptos/i.test(r.error.message)) r = await leer("titulo, orden");
  if (r.error) {
    console.error("Contratos de rolas: no se pudieron leer los temas:", r.error.message);
    return null;
  }
  return ((r.data ?? []) as { titulo: string | null; conceptos?: unknown }[]).map((t) => ({
    nombre: String(t.titulo ?? ""),
    conceptos: Array.isArray(t.conceptos) ? t.conceptos.map((c) => String(c)) : [],
  }));
}

/** Nombres de las rolas que ya tienen contrato vigente en este proyecto o en esta cotización. null si no se pudo saber. */
async function rolasYaContratadas(sb: SB, proyectoId: string, cotizacionId: string | null): Promise<Set<string> | null> {
  const filtro = cotizacionId ? `proyecto_id.eq.${proyectoId},cotizacion_id.eq.${cotizacionId}` : `proyecto_id.eq.${proyectoId}`;
  const { data, error } = await sb.from("contratos").select("concepto").or(filtro).neq("estado", "cancelado");
  if (error) {
    // Sin saber qué hay, crear arriesga duplicar: mejor no crear nada.
    console.error("Contratos de rolas: no se pudieron revisar los existentes:", error.message);
    return null;
  }
  return new Set(
    ((data ?? []) as { concepto: string | null }[])
      .filter((c) => esConceptoDeRola(c.concepto))
      .map((c) => nombreDeRola(c.concepto).toLowerCase()),
  );
}

interface ProyectoAviso { id: string; titulo?: string | null; responsable_id?: string | null; responsables?: string[] | null }

/** Push + bitácora de los borradores recién creados. Best-effort. */
async function avisarContratos(sb: SB, p: ProyectoAviso, folios: string[], actor: string): Promise<void> {
  try {
    const nombre = p.titulo ?? "el EP/álbum";
    const msg = {
      titulo: folios.length === 1 ? "Contrato de rola listo para revisar" : `${folios.length} contratos de rolas listos para revisar`,
      cuerpo: `Se generaron en borrador (${folios.join(", ")}) para “${nombre}”. Revisa montos y dirección, y mándalos a firmar.`,
      url: "/admin/cotizaciones",
    };
    const responsables = [p.responsable_id, ...(p.responsables ?? [])].filter(Boolean);
    // El proyecto que nace por Stripe no trae responsables: sin este respaldo los
    // borradores quedarían sin que nadie se enterara. Crear/editar contratos es
    // de admin y CRM.
    if (responsables.length) await pushAResponsables(sb, responsables, msg);
    else await pushAEmails(sb, [...new Set([...adminEmails(), ...crmEmails()])], msg);

    await registrarActividad(sb, {
      tipo: "contrato_auto",
      titulo: `Se generaron ${folios.length} contrato(s) en borrador al nacer “${nombre}”: ${folios.join(", ")}`,
      actor, proyecto_id: p.id, meta: { folios, momento: "al_nacer" },
    });
  } catch { /* aviso y bitácora best-effort */ }
}

/** Las lecturas que el contrato necesita, en paralelo. */
const leerUno = (sb: SB, tabla: string, cols: string, id: string | null) =>
  id ? sb.from(tabla).select(cols).eq("id", id).maybeSingle().then((r: { data: unknown }) => r.data) : null;

/** @returns los folios de los contratos creados (vacío si no había nada que crear). */
export async function crearContratosDeRolas(sb: SB, proyectoId: string, actor: string): Promise<string[]> {
  try {
    const { data: p } = await sb.from("proyectos")
      .select("id, titulo, tipo, contacto_id, venta_id, cotizacion_id, responsable_id, responsables")
      .eq("id", proyectoId).maybeSingle();
    if (!p || !contratoAlNacer(p.tipo as string | null)) return [];

    const temas = await temasDelProyecto(sb, proyectoId);
    if (!temas) return [];
    if (!temas.length) {
      console.warn("Contratos de rolas: el proyecto", proyectoId, "no tiene temas; no se crea ninguno.");
      return [];
    }

    const [contacto, venta, cotizacion, yaContratadas] = await Promise.all([
      leerUno(sb, "contactos", "nombre, email, telefono, direccion", p.contacto_id ?? null),
      leerUno(sb, "ventas", "moneda, monto_cobrado, total_mxn", p.venta_id ?? null),
      leerUno(sb, "cotizaciones", "id, moneda, total, tipo_cambio, total_mxn, items, cliente_nombre, cliente_email, cliente_telefono", p.cotizacion_id ?? null),
      rolasYaContratadas(sb, proyectoId, (p.cotizacion_id as string | null) ?? null),
    ]);
    if (!yaContratadas) return [];

    const filas = contratosDeRolas({
      proyecto: p, contacto: contacto ?? null, venta: venta ?? null, cotizacion: cotizacion ?? null, temas,
    }).filter((f) => !yaContratadas.has(nombreDeRola(f.concepto).toLowerCase()));
    if (!filas.length) return [];

    const r = await insertarContratos(sb, filas);
    if (!Array.isArray(r)) {
      console.error("Contratos de rolas: no se pudieron crear:", r.error);
      return [];
    }
    await avisarContratos(sb, p, r, actor);
    return r;
  } catch (e) {
    console.error("Contratos de rolas fallaron:", e);
    return [];
  }
}
