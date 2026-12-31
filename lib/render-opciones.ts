import type { OpcionesRender } from "@/lib/render-jobs";

/** Tope de pistas por render: más que esto es que algo va mal, no una elección. */
const MAX_PISTAS = 200;

/** El GUID con que REAPER identifica una pista: `{E9F2C49E-24E1-…}`. */
const RE_GUID_PISTA = /^\{[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\}$/i;
const MAX_NOMBRE_PISTA = 120;

/**
 * Pistas por instrumento sin canales fijos en el proyecto para grabar. El tope es
 * el de `MAX_PISTAS` en `subida-confirmada` (el portal acepta hasta 4 por
 * instrumento) y el de `PISTAS_MAX` en reaper-sync/proyecto-musico.js.
 */
export const PISTAS_LIBRES_MIN = 1;
export const PISTAS_LIBRES_MAX = 4;
/** Lo que se propone: el trombonista "a veces graba dos", y una pista vacía no estorba. */
export const PISTAS_LIBRES_DEFAULT = 2;

export type CadenaStems = NonNullable<OpcionesRender["cadena"]>;

/**
 * Niveles de "stems con cadena de bus". Deben coincidir con `CADENAS` de
 * reaper-sync/render.js: un valor que el script no conoce lo deja pasar como si
 * no se hubiera pedido nada, y el cliente recibiría stems sin la cadena.
 */
export const CADENAS_STEMS: readonly CadenaStems[] = ["color", "completa"];

export function esCadenaStems(v: unknown): v is CadenaStems {
  return typeof v === "string" && (CADENAS_STEMS as readonly string[]).includes(v);
}

export type FormatoEntregable = NonNullable<OpcionesRender["formato"]>;

/** Los entregables que se pueden pedir sueltos; sin elegir ninguno salen los dos. */
export const FORMATOS_ENTREGABLE: readonly FormatoEntregable[] = ["mp3", "wav"];

export function esFormatoEntregable(v: unknown): v is FormatoEntregable {
  return typeof v === "string" && (FORMATOS_ENTREGABLE as readonly string[]).includes(v);
}

/**
 * Cuánto tarda un stem con cadena de bus. Medido el 2026-11-20 en un proyecto real
 * (SIN MIEDO, 212 s, 11 stems, sin doble): con esta fuente REAPER hace UNA PASADA
 * COMPLETA por stem, ~2.7 min cada una (los stems de siempre salen todos juntos, 12
 * en 139 s). Redondeado a 3; el render doble lo duplica.
 *
 * Deben coincidir con `MIN_POR_STEM_CADENA` y `LIMITE_CADENA_MIN` de
 * reaper-sync/render.js. El límite existe porque reaper-sync cierra su proceso a los
 * 28 min, justo después del render y antes de marcar el job como terminado: uno más
 * largo termina en error aunque los archivos ya estén en disco (ver el comentario
 * en render.js).
 */
export const MIN_POR_STEM_CADENA = 3;
export const LIMITE_CADENA_MIN = 24;

/** Minutos estimados de unos stems con cadena. */
export function minutosCadena(nStems: number, doble: boolean): number {
  return nStems * MIN_POR_STEM_CADENA * (doble ? 2 : 1);
}

/**
 * Lo que se le agrega al nombre de la carpeta de stems según la variante. Es el
 * mismo que `sufijoStems` de reaper-sync/render.js: el script renderiza en
 * "<TEMA> STEMS<sufijo>" y Drive debe subir a la carpeta del mismo nombre. Cada
 * variante tiene la suya porque los archivos se llaman igual y Drive REEMPLAZA
 * por nombre dentro de una carpeta: sin esto un juego pisaría al que el cliente
 * ya tiene.
 */
export function sufijoCarpetaStems({ sinFx, cadena }: { sinFx?: boolean; cadena?: string | null }): string {
  if (sinFx) return " SIN FX";
  if (cadena === "color") return " BUS";
  if (cadena === "completa") return " BUS COMPLETO";
  return "";
}

/**
 * Las pistas que de verdad salen como stem. Con cadena, los retornos de FX
 * (reverbs, delays) no se exportan aparte: cada fuente ya lleva su propio envío
 * dentro de su stem y entregarlos también los contaría dos veces.
 *
 * Un nombre que también lleva una pista que NO es retorno se conserva: el script
 * elige por nombre, así que de todos modos saldrían las dos.
 */
export function pistasEfectivas(
  pistas: readonly { nombre: string; retorno?: boolean }[],
  marcadas: ReadonlySet<string>,
  cadena: string | null | undefined,
): string[] {
  if (!cadena) return [...marcadas];
  const soloRetorno = nombresSoloRetorno(pistas);
  return [...marcadas].filter((n) => !soloRetorno.has(n));
}

/** Los nombres que llevan únicamente pistas de retorno de FX (ver `pistasEfectivas`). */
export function nombresSoloRetorno(pistas: readonly { nombre: string; retorno?: boolean }[]): Set<string> {
  const conOtras = new Set(pistas.filter((p) => !p.retorno).map((p) => p.nombre));
  return new Set(pistas.filter((p) => p.retorno && !conOtras.has(p.nombre)).map((p) => p.nombre));
}

/**
 * Valida lo que eligió el usuario en el cuadro de opciones.
 *
 * Se revisa aunque la ruta ya esté cerrada al desarrollador: estos valores
 * terminan armando una ruta de archivo y modificando un .rpp en el disco local,
 * así que no pueden pasar tal cual desde el navegador.
 *
 * Vive fuera de la ruta porque ahora la usan dos: el render suelto
 * (`/api/admin/render`) y la entrega (`/api/admin/entrega`), que encola
 * Entregables y Stems de un golpe con las mismas reglas.
 */
export function leerOpciones(raw: unknown): { ok: true; op: OpcionesRender | null } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: true, op: null };
  const b = raw as Record<string, unknown>;
  const op: OpcionesRender = {};

  if (b.rpp !== undefined && b.rpp !== null) {
    const rpp = String(b.rpp).trim();
    // Un nombre de archivo suelto, nada de rutas: el script lo va a unir con la
    // carpeta del proyecto y no debe poder salirse de ahí.
    if (!rpp || rpp.length > 260 || /[\\/]/.test(rpp) || rpp.includes("..") || !rpp.toLowerCase().endsWith(".rpp")) {
      return { ok: false, error: "El proyecto base elegido no es válido." };
    }
    op.rpp = rpp;
  }

  if (b.rango !== undefined && b.rango !== null) {
    const r = b.rango as Record<string, unknown>;
    const inicio = Number(r.inicio);
    const fin = Number(r.fin);
    if (!Number.isFinite(inicio) || !Number.isFinite(fin) || inicio < 0) {
      return { ok: false, error: "El rango de tiempo no es válido." };
    }
    // Con margen: la UI trabaja a centésimas y (inicio + 1) - inicio a veces da
    // 0.9999999999999999, que no es un tramo corto sino un error de redondeo.
    if (fin - inicio < 1 - 1e-6) return { ok: false, error: "El rango tiene que durar al menos un segundo." };
    op.rango = { inicio, fin };
  }

  if (b.avisar !== undefined) op.avisar = b.avisar === true;
  if (b.trabajo === true) op.trabajo = true;
  // `doble` se guarda también en false: es la diferencia entre "no lo quiso" y
  // "no se eligió" (que en stems significa sí, como siempre).
  if (typeof b.doble === "boolean") op.doble = b.doble;
  if (b.sinFx === true) op.sinFx = true;
  // Estricto a propósito: un valor que el script no reconoce no falla, lo ignora,
  // y se entregarían stems sin la cadena pidiéndolos con ella.
  if (b.cadena !== undefined && b.cadena !== null) {
    if (!esCadenaStems(b.cadena)) return { ok: false, error: "La cadena de bus elegida no es válida." };
    op.cadena = b.cadena;
  }
  if (op.cadena && op.sinFx) {
    return { ok: false, error: "Stems sin FX y stems con cadena de bus se contradicen: sin FX apaga justo la cadena. Elige una." };
  }

  // Estricto por lo mismo: con un valor raro el script saca los dos archivos.
  if (b.formato !== undefined && b.formato !== null) {
    if (!esFormatoEntregable(b.formato)) return { ok: false, error: "El formato elegido no es válido." };
    op.formato = b.formato;
  }

  if (b.musicoId) op.musicoId = String(b.musicoId).trim();
  if (b.bpm !== undefined && b.bpm !== null && b.bpm !== "") op.bpm = Number(b.bpm);
  if (b.tonalidad) op.tonalidad = String(b.tonalidad).trim();

  // Estos dos NO son opciones del render: no cambian ni un byte del mp3. Van
  // aquí porque el cuadro los manda en el mismo cuerpo, y omitirlos de esta
  // lista blanca es exactamente lo que los tuvo muertos: la casilla salía
  // palomeada, el navegador la mandaba y el servidor la tiraba, así que
  // `asignarEnPortal()` nunca corrió y el músico recibía el correo con el
  // previo y encontraba su portal vacío.
  if (b.asignar !== undefined) op.asignar = b.asignar === true;
  if (b.instrumento !== undefined && b.instrumento !== null) {
    const inst = String(b.instrumento).trim();
    // Se guarda tal cual en la asignación y se le muestra al músico; el largo
    // es el mismo del campo del formulario.
    if (inst.length > 40) return { ok: false, error: "El instrumento es demasiado largo." };
    if (inst) op.instrumento = inst;
  }

  // "A todos los de la venta": los demás músicos a quienes se reenvía el previo.
  if (b.musicosExtra !== undefined && b.musicosExtra !== null) {
    if (!Array.isArray(b.musicosExtra) || b.musicosExtra.length > 20) {
      return { ok: false, error: "La lista de músicos no es válida." };
    }
    const extras = (b.musicosExtra as { musicoId?: unknown; instrumento?: unknown }[])
      .map((e) => ({ musicoId: String(e?.musicoId ?? "").trim(), instrumento: String(e?.instrumento ?? "").trim().slice(0, 40) }))
      .filter((e) => /^[0-9a-f-]{36}$/i.test(e.musicoId));
    if (extras.length) op.musicosExtra = extras;
  }

  // Proyecto de REAPER para grabar. Estricto con `=== true`: reaper-sync arma un
  // zip por instrumento y sube archivos de decenas de MB; un valor raro no debe
  // encenderlo por accidente.
  if (b.paquete === true) {
    op.paquete = true;
    if (b.pistasLibres !== undefined && b.pistasLibres !== null && b.pistasLibres !== "") {
      const n = Number(b.pistasLibres);
      if (!Number.isInteger(n) || n < PISTAS_LIBRES_MIN || n > PISTAS_LIBRES_MAX) {
        return { ok: false, error: `Las pistas por instrumento van de ${PISTAS_LIBRES_MIN} a ${PISTAS_LIBRES_MAX}.` };
      }
      op.pistasLibres = n;
    }
  }

  if (b.pistas !== undefined && b.pistas !== null) {
    if (!Array.isArray(b.pistas)) return { ok: false, error: "La lista de pistas no es válida." };
    const pistas = b.pistas.map((p) => String(p).trim()).filter(Boolean);
    if (!pistas.length) return { ok: false, error: "Hay que elegir al menos una pista." };
    if (pistas.length > MAX_PISTAS) return { ok: false, error: "Demasiadas pistas." };
    op.pistas = pistas;
  }

  // Canales a silenciar en la mezcla. Cada uno se señala por el GUID de REAPER y
  // no por nombre: la plantilla repite C414/TLM103/LINE en varias carpetas.
  // El script escribe esto en un .rpp, así que el formato se exige aquí.
  if (b.silenciar !== undefined && b.silenciar !== null) {
    if (!Array.isArray(b.silenciar) || b.silenciar.length > MAX_PISTAS) {
      return { ok: false, error: "La lista de canales a silenciar no es válida." };
    }
    const vistos = new Set<string>();
    const silenciar: { id: string; nombre: string }[] = [];
    for (const raw of b.silenciar as { id?: unknown; nombre?: unknown }[]) {
      const id = String(raw?.id ?? "").trim();
      if (!RE_GUID_PISTA.test(id)) return { ok: false, error: "Uno de los canales a silenciar no es válido." };
      if (vistos.has(id.toUpperCase())) continue;
      vistos.add(id.toUpperCase());
      const nombre = String(raw?.nombre ?? "").trim().slice(0, MAX_NOMBRE_PISTA);
      silenciar.push({ id, nombre: nombre || id });
    }
    if (silenciar.length) op.silenciar = silenciar;
  }

  // Con cadena cada stem es una pasada de REAPER: lo que no cabe en el tiempo se
  // niega aquí, no a mitad del render. En stems, sin `doble` explícito el script lo
  // prende solo, así que cuenta como doble.
  if (op.cadena && op.pistas) {
    const doble = op.doble ?? true;
    const min = minutosCadena(op.pistas.length, doble);
    if (min > LIMITE_CADENA_MIN) {
      return {
        ok: false,
        error:
          `Con cadena cada stem es una pasada completa de REAPER (~${MIN_POR_STEM_CADENA} min${doble ? ", el render doble lo duplica" : ""}): ` +
          `${op.pistas.length} stems ≈ ${min} min, y un render no debe pasar de ${LIMITE_CADENA_MIN}. ` +
          `${doble ? "Quita el render doble o elige menos pistas." : "Elige menos pistas."}`,
      };
    }
  }

  // `entrega` NUNCA se lee del navegador: la pone el servidor al armar el lote.
  // Si viniera de fuera, alguien podría inventar un lote y hacer que el panel
  // palomeara "Subir a Drive" de otro proyecto.
  return { ok: true, op: Object.keys(op).length ? op : null };
}
