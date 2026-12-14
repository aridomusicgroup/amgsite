// "Detalles de tu proyecto": lo que el cliente ve y puede escribir sobre su producción.
// Módulo puro (sin base de datos): lo usan la ruta del cliente, la del equipo y las pruebas.
//
// Reglas, en una línea cada una:
//  · Tonalidad, BPM y compás los puede llenar el cliente SOLO si el estudio no los puso.
//    Si el estudio los puso, el cliente los ve pero no los toca.
//  · Lo que llenó el cliente lo puede corregir mientras el proyecto siga en cola. Al
//    arrancar la producción el tempo se congela: ya vive en la sesión de REAPER y el
//    script del estudio no lo vuelve a tocar (ver reaper-sync/tempo.js).
//  · Los comentarios (referencias, ideas) son del cliente y siguen abiertos mientras el
//    proyecto esté vivo; un proyecto entregado, cerrado o cancelado ya no recibe nada.
//  · En un EP/álbum cada canción lleva los suyos (proyecto_tareas); el proyecto solo
//    lleva los comentarios generales del disco.

// Sin imports a otros módulos (como el resto de los que se prueban con `npm test`):
// por eso el compás se valida con una copia de `limpiarCompas` (lib/compas.ts), y la
// prueba "el compás se valida igual que lib/compas" vigila que no se desvíen.
const DENOMINADORES = [1, 2, 4, 8, 16, 32];

function limpiarCompas(v: string): string | null {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(v);
  if (!m) return null;
  const num = Number(m[1]);
  const den = Number(m[2]);
  return num >= 1 && DENOMINADORES.includes(den) ? `${num}/${den}` : null;
}

export const CAMPOS_MUSICA = ["tonalidad", "bpm", "compas"] as const;
export type CampoMusica = (typeof CAMPOS_MUSICA)[number];

export const MAX_NOTAS_PROYECTO = 1500;
export const MAX_NOTAS_TEMA = 600;
export const MAX_TONALIDAD = 12;
export const BPM_MIN = 20;
export const BPM_MAX = 400;

/** Mientras el proyecto está en alguno de estos estados el cliente puede dejar comentarios. */
export const ESTADOS_CON_COMENTARIOS = ["cola", "produccion", "revision", "pausado"];
/** El tempo solo se puede cambiar antes de que arranque la producción (después manda REAPER). */
export const ESTADOS_CON_TEMPO_ABIERTO = ["cola"];

/** Los tipos que NO llevan tonalidad/BPM/compás: espejo de `llevaFicha` del tablero del equipo. */
export const TIPOS_SIN_FICHA_MUSICAL = ["ep", "album", "creacion_contenido", "contenido", "diseno", "mezcla_voces"];

export const tipoLlevaMusica = (tipo: string | null | undefined): boolean =>
  !TIPOS_SIN_FICHA_MUSICAL.includes(String(tipo ?? ""));

export type EstadoCampo =
  /** El cliente lo puede escribir o corregir. */
  | "editable"
  /** Lo puso el estudio: se ve, no se toca. */
  | "del_estudio"
  /** Ya no se puede cambiar desde aquí (la producción arrancó o el proyecto terminó). */
  | "cerrado";

export type ResultadoLimpieza<T> = { ok: true; valor: T | null } | { ok: false };

/** Normaliza lo que escribió el cliente en un campo de música. Vacío = sin dato (null). */
export function limpiarDetalle(campo: string, crudo: unknown): ResultadoLimpieza<string | number> {
  const texto = String(crudo ?? "").trim();
  if (!texto) return { ok: true, valor: null };

  if (campo === "bpm") {
    const n = Math.round(Number(texto.replace(",", ".")));
    return Number.isFinite(n) && n >= BPM_MIN && n <= BPM_MAX ? { ok: true, valor: n } : { ok: false };
  }
  if (campo === "compas") {
    const c = limpiarCompas(texto);
    return c ? { ok: true, valor: c } : { ok: false };
  }
  if (campo === "tonalidad") {
    // Letras (con acento), números, # ♯ ♭ y poco más: "F#m", "Si bemol", "Re mayor".
    const limpio = texto.replace(/[^\p{L}\p{N}#♯♭ .\-/]/gu, "").replace(/\s+/g, " ").trim().slice(0, MAX_TONALIDAD).trim();
    return { ok: true, valor: limpio || null };
  }
  return { ok: false };
}

/** Quién manda sobre un campo ahora mismo. */
export function estadoDeCampo(d: {
  campo: string;
  valor: string | number | null | undefined;
  camposCliente: readonly string[];
  estado: string;
}): EstadoCampo {
  const hayValor = d.valor !== null && d.valor !== undefined && d.valor !== "";
  // Con valor y sin firma del cliente: lo puso el estudio (o ya venía de antes).
  if (hayValor && !d.camposCliente.includes(d.campo)) return "del_estudio";
  return ESTADOS_CON_TEMPO_ABIERTO.includes(d.estado) ? "editable" : "cerrado";
}

/** Cuántos datos le faltan por llenar al cliente (solo cuenta los que sí puede llenar). */
export function camposQueFaltan(
  campos: { campo: string; valor: string | number | null | undefined; camposCliente: readonly string[]; estado: string }[],
): number {
  return campos.filter((c) => estadoDeCampo(c) === "editable" && (c.valor === null || c.valor === undefined || c.valor === "")).length;
}

export type DetalleActual = {
  tonalidad: string | null;
  bpm: number | null;
  compas: string | null;
  notas: string | null;
  camposCliente: readonly string[];
};

export type Rechazo = { campo: string; motivo: "estudio" | "cerrado" | "invalido" };
export type CambioAplicado = { campo: string; antes: string | number | null; despues: string | number | null };

export type EdicionDelCliente = {
  /** Columnas a escribir (en el nombre de la columna de la tabla). */
  patch: Record<string, string | number | null>;
  /** Cómo queda `campos_cliente` después de aplicar el patch. */
  camposCliente: string[];
  rechazados: Rechazo[];
  cambios: CambioAplicado[];
};

/**
 * Lo que el cliente mandó → lo que sí se puede guardar.
 *
 * Solo se miran los campos conocidos (el cuerpo viene del navegador). Un campo
 * que no puede tocar se rechaza SIN tumbar el resto, y mandar el mismo valor que
 * ya hay no cuenta como cambio: el formulario manda todo en cada guardado.
 */
export function aplicarEdicionCliente(d: {
  actual: DetalleActual;
  estado: string;
  cambios: Record<string, unknown>;
  maxNotas: number;
}): EdicionDelCliente {
  const patch: Record<string, string | number | null> = {};
  const rechazados: Rechazo[] = [];
  const cambios: CambioAplicado[] = [];
  const firmados = new Set(d.actual.camposCliente);

  for (const campo of CAMPOS_MUSICA) {
    if (!(campo in d.cambios)) continue;
    const limpio = limpiarDetalle(campo, d.cambios[campo]);
    if (!limpio.ok) { rechazados.push({ campo, motivo: "invalido" }); continue; }

    const antes = d.actual[campo];
    if ((antes ?? null) === limpio.valor) continue; // sin cambio

    const estado = estadoDeCampo({ campo, valor: antes, camposCliente: d.actual.camposCliente, estado: d.estado });
    if (estado !== "editable") { rechazados.push({ campo, motivo: estado === "del_estudio" ? "estudio" : "cerrado" }); continue; }

    patch[campo] = limpio.valor;
    cambios.push({ campo, antes: antes ?? null, despues: limpio.valor });
    if (limpio.valor === null) firmados.delete(campo);
    else firmados.add(campo);
  }

  if ("notas" in d.cambios) {
    const texto = String(d.cambios.notas ?? "").trim().slice(0, d.maxNotas).trim() || null;
    if ((d.actual.notas ?? null) !== texto) {
      if (ESTADOS_CON_COMENTARIOS.includes(d.estado)) {
        patch.notas = texto;
        cambios.push({ campo: "notas", antes: d.actual.notas ?? null, despues: texto });
      } else {
        rechazados.push({ campo: "notas", motivo: "cerrado" });
      }
    }
  }

  return { patch, camposCliente: [...firmados], rechazados, cambios };
}

/**
 * Cuando el EQUIPO edita tonalidad/BPM/compás: lo que cambie de valor deja de ser
 * "del cliente" (ahora es del estudio y el cliente ya no lo puede pisar). Guardar
 * el formulario sin tocar un valor no cambia nada. null = no hay que actualizar.
 */
export function camposTrasCambioDelEquipo(d: {
  camposCliente: readonly string[];
  actual: { tonalidad: string | null; bpm: number | null; compas: string | null };
  patch: Record<string, unknown>;
}): string[] | null {
  let cambio = false;
  const sigue = d.camposCliente.filter((campo) => {
    if (!(CAMPOS_MUSICA as readonly string[]).includes(campo) || !(campo in d.patch)) return true;
    const antes = d.actual[campo as CampoMusica] ?? null;
    const despues = d.patch[campo] ?? null;
    // Se compara como texto: el formulario manda el BPM como número o como "128".
    const igual = antes === null || despues === null ? antes === despues : String(antes) === String(despues);
    if (igual) return true;
    cambio = true;
    return false;
  });
  return cambio ? sigue : null;
}

// ── Lo que ve el cliente ─────────────────────────────────────────────────────

export const ETIQUETA_CAMPO: Record<CampoMusica, string> = { tonalidad: "Tonalidad", bpm: "BPM", compas: "Compás" };

export interface CampoVista {
  campo: CampoMusica;
  etiqueta: string;
  valor: string | number | null;
  estado: EstadoCampo;
  /** Lo escribió el propio cliente (la pantalla le dice "lo pusiste tú"). */
  deCliente: boolean;
}

export interface UnidadVista {
  /** null = el proyecto; si no, el id del tema (tarea) de un EP/álbum. */
  id: string | null;
  titulo: string;
  /** Vacío cuando esta unidad no lleva tonalidad/BPM/compás. */
  campos: CampoVista[];
  notas: string | null;
  notasAbiertas: boolean;
  maxNotas: number;
}

export interface DetallesVista {
  tipo: string | null;
  estado: string;
  esAlbum: boolean;
  /** El equipo palomeó "El cliente ve la fecha". Si no, el renglón de la entrega ni se pinta. */
  mostrarEntrega: boolean;
  /** La entrega estimada; null si no hay o si no se le enseña (entonces ni viaja al navegador). */
  fechaEntrega: string | null;
  /** Lo del proyecto entero (en un EP/álbum, solo los comentarios generales del disco). */
  proyecto: UnidadVista;
  /** Una por canción; vacío si no es EP/álbum. */
  temas: UnidadVista[];
  /** Datos que el cliente todavía puede llenar y no ha llenado. */
  faltan: number;
  actualizadoAt: string | null;
  /** El SQL de detalles aún no corrió: se muestra todo, pero no se puede escribir. */
  soloLectura: boolean;
}

export interface FilaProyectoDetalles {
  titulo: string | null;
  tipo: string | null;
  estado: string;
  tonalidad: string | null;
  bpm: number | string | null;
  compas: string | null;
  brief_cliente: string | null;
  campos_cliente: string[] | null;
  fecha_entrega: string | null;
  /** supabase-entrega-visible-cliente.sql. Sin la columna (o sin palomear) la fecha queda oculta. */
  entrega_visible_cliente?: boolean | null;
  detalles_cliente_at: string | null;
}

export interface FilaTemaDetalles {
  id: string;
  titulo: string;
  tonalidad: string | null;
  bpm: number | string | null;
  compas: string | null;
  notas_cliente: string | null;
  campos_cliente: string[] | null;
}

const numeroOnull = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function camposDe(
  fila: { tonalidad: string | null; bpm: number | string | null; compas: string | null; campos_cliente: string[] | null },
  estado: string,
): CampoVista[] {
  const firmados = fila.campos_cliente ?? [];
  const valores: Record<CampoMusica, string | number | null> = {
    tonalidad: fila.tonalidad ?? null, bpm: numeroOnull(fila.bpm), compas: fila.compas ?? null,
  };
  return CAMPOS_MUSICA.map((campo) => ({
    campo,
    etiqueta: ETIQUETA_CAMPO[campo],
    valor: valores[campo],
    estado: estadoDeCampo({ campo, valor: valores[campo], camposCliente: firmados, estado }),
    deCliente: valores[campo] !== null && firmados.includes(campo),
  }));
}

/** Las filas de la base → lo que pinta (y valida) la tarjeta "Detalles de tu proyecto". */
export function armarVista(d: {
  proyecto: FilaProyectoDetalles;
  temas: FilaTemaDetalles[];
  /** false = las columnas nuevas no existen todavía (SQL sin correr). */
  disponible: boolean;
}): DetallesVista {
  const p = d.proyecto;
  const esAlbum = p.tipo === "ep" || p.tipo === "album";
  // La fecha de entrega sólo se le enseña al cliente si el equipo lo decidió.
  const mostrarEntrega = p.entrega_visible_cliente === true;
  // Sin el SQL no se puede guardar nada: ningún campo queda abierto.
  const estadoCampos = d.disponible ? p.estado : "cerrado";
  const notasAbiertas = d.disponible && ESTADOS_CON_COMENTARIOS.includes(p.estado);

  const proyecto: UnidadVista = {
    id: null,
    titulo: p.titulo ?? "Tu producción",
    campos: !esAlbum && tipoLlevaMusica(p.tipo) ? camposDe(p, estadoCampos) : [],
    notas: p.brief_cliente ?? null,
    notasAbiertas,
    maxNotas: MAX_NOTAS_PROYECTO,
  };
  const temas: UnidadVista[] = esAlbum
    ? d.temas.map((t) => ({
        id: t.id, titulo: t.titulo, campos: camposDe(t, estadoCampos),
        notas: t.notas_cliente ?? null, notasAbiertas, maxNotas: MAX_NOTAS_TEMA,
      }))
    : [];

  const todos = [...proyecto.campos, ...temas.flatMap((t) => t.campos)];
  return {
    tipo: p.tipo ?? null,
    estado: p.estado,
    esAlbum,
    mostrarEntrega,
    fechaEntrega: mostrarEntrega ? p.fecha_entrega ?? null : null,
    proyecto,
    temas,
    faltan: todos.filter((c) => c.estado === "editable" && c.valor === null).length,
    actualizadoAt: p.detalles_cliente_at ?? null,
    soloLectura: !d.disponible,
  };
}

// ── Avisos al equipo ─────────────────────────────────────────────────────────

export interface CambiosDeUnidad {
  /** null = el proyecto; si no, el título de la canción. */
  titulo: string | null;
  cambios: CambioAplicado[];
}

const ETIQUETA_CAMBIO: Record<string, string> = { ...ETIQUETA_CAMPO, notas: "comentarios" };

/** "BPM 128 · compás 6/8 · comentarios" (y, por canción, “Canción 1”: BPM 120). Para el push y la bitácora. */
export function resumirCambios(unidades: CambiosDeUnidad[]): string {
  const partes = unidades
    .filter((u) => u.cambios.length > 0)
    .map((u) => {
      const texto = u.cambios
        .map((c) => {
          const nombre = c.campo === "bpm" ? "BPM" : (ETIQUETA_CAMBIO[c.campo] ?? c.campo).toLowerCase();
          if (c.campo === "notas") return c.despues === null ? "borró sus comentarios" : "comentarios";
          return c.despues === null ? `quitó ${nombre}` : `${nombre} ${c.despues}`;
        })
        .join(" · ");
      return u.titulo ? `“${u.titulo}”: ${texto}` : texto;
    });
  return partes.join("; ");
}

/** ¿Alguno de los cambios mueve el tempo? Entonces el equipo debe revisar REAPER. */
export const tocoTempo = (unidades: CambiosDeUnidad[]): boolean =>
  unidades.some((u) => u.cambios.some((c) => c.campo === "bpm" || c.campo === "compas"));
