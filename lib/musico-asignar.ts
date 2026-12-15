import "server-only";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

const clave = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/**
 * La tarea "Grabar {instrumento}" de un proyecto normal (no los temas de un EP).
 *
 * Es el respaldo cuando quien asigna no sabe la tarea: el previo para músico de
 * una producción normal se manda al proyecto entero, sin tarea, y la
 * asignación nacía suelta — el músico sin fecha límite y la tarea sin decir
 * quién la graba (pasó en Alto Nivel).
 */
export async function tareaDeInstrumento(sb: SB, proyectoId: string, instrumento: string): Promise<string | null> {
  if (!instrumento.trim()) return null;
  try {
    const { data } = await sb.from("proyecto_tareas").select("id, titulo, es_cancion").eq("proyecto_id", proyectoId);
    const buscado = clave(`Grabar ${instrumento}`);
    const t = (data ?? []).find((x: { titulo: string; es_cancion?: boolean }) => !x.es_cancion && clave(String(x.titulo)) === buscado);
    return (t?.id as string | undefined) ?? null;
  } catch {
    return null;
  }
}

/**
 * Le deja el trabajo en `/musico`, además del correo con el previo.
 *
 * Mandarle el previo y darle el trabajo en el portal son dos escrituras en dos
 * tablas distintas —`render_jobs` y `musico_asignaciones`— y cuando se
 * desincronizan no se rompe nada visible: el músico recibe su correo, entra al
 * portal y no encuentra nada. Por eso las dos formas de mandarle un previo
 * (renderizar uno nuevo, o reenviarle uno que ya existe) llaman a esto mismo.
 *
 * Sin `tareaId` (producción normal) se busca su tarea "Grabar {instrumento}",
 * y si ya tenía una asignación suelta en el proyecto se cuelga de ella en vez
 * de duplicarla.
 *
 * No usa `upsert` sobre el índice único porque ese índice es
 * `(musico_id, tarea_id)` y Postgres trata cada NULL como distinto.
 *
 * Es best-effort a propósito y devuelve un booleano en vez de lanzar: quien lo
 * llama ya mandó el previo, y eso no se deshace. Pero el resultado **hay que
 * decirlo en pantalla** — que un `false` pasara callado es justo lo que dejó
 * esta mitad rota durante semanas sin que nadie lo notara.
 */
export async function asignarEnPortal(
  sb: SB,
  proyectoId: string,
  tareaId: string | null,
  musicoId: string,
  instrumento: string,
  actor: string,
  nota: string | null = null,
): Promise<boolean> {
  try {
    const tarea = tareaId ?? (await tareaDeInstrumento(sb, proyectoId, instrumento));
    const r = await asignarUno(sb, proyectoId, tarea, musicoId, instrumento, actor, nota);
    if (r === "error") return false;
    // A Charly lo graba Diego: donde va Charly, va Diego (best-effort).
    await asignarGrabador(sb, { proyectoId, tareas: [tarea], musicoId, instrumento, actor });
    return true;
  } catch {
    return false;
  }
}

/** Una asignación, sin duplicar. "ya" = ya la tenía (o se colgó una suelta que tenía). */
async function asignarUno(
  sb: SB, proyectoId: string, tarea: string | null, musicoId: string,
  instrumento: string, actor: string, nota: string | null,
): Promise<"nueva" | "ya" | "error"> {
  const base = () => sb.from("musico_asignaciones").select("id")
    .eq("musico_id", musicoId).eq("proyecto_id", proyectoId);

  const { data: ya } = await (tarea ? base().eq("tarea_id", tarea) : base().is("tarea_id", null)).maybeSingle();
  if (ya) return "ya";   // ya lo tenía: no es error

  if (tarea) {
    const { data: suelta } = await base().is("tarea_id", null).maybeSingle();
    if (suelta) {
      const { error } = await sb.from("musico_asignaciones").update({ tarea_id: tarea }).eq("id", suelta.id);
      return error ? "error" : "ya";
    }
  }

  const { error } = await sb.from("musico_asignaciones").insert({
    musico_id: musicoId, proyecto_id: proyectoId, tarea_id: tarea,
    instrumento, nota, creado_por: actor,
  });
  return error ? "error" : "nueva";
}

export interface Grabador {
  id: string;
  nombre: string;
  email: string | null;
  portalActivo: boolean;
}

/**
 * Quién graba a este músico (`musicos.grabado_por`), si sigue activo.
 *
 * A Charly —toca el trombón— lo graba y lo sube Diego guerra, que es productor.
 * null si nadie lo graba, o si la columna todavía no existe.
 */
export async function grabadorDe(sb: SB, musicoId: string): Promise<Grabador | null> {
  try {
    const { data: m, error } = await sb.from("musicos").select("grabado_por").eq("id", musicoId).maybeSingle();
    if (error || !m?.grabado_por || m.grabado_por === musicoId) return null;
    const { data: g } = await sb.from("musicos")
      .select("id, nombre, email, activo, portal_activo").eq("id", m.grabado_por).maybeSingle();
    if (!g || !g.activo) return null;
    return {
      id: g.id as string,
      nombre: String(g.nombre ?? ""),
      email: (g.email as string | null) ?? null,
      portalActivo: Boolean(g.portal_activo),
    };
  } catch {
    return null;
  }
}

/**
 * Donde se asigna a un músico que graba otro, se asigna también a quien lo graba,
 * en las mismas tareas y con el mismo instrumento (es lo que sube: así casa con
 * "Grabar Trombón", sus canales y la subtarea del tema).
 *
 * Antes a Diego se le agregaba a mano en cada trombón de Charly. No sigue la
 * cadena (sólo un nivel) y nunca lanza: la asignación de Charly ya quedó.
 * Devuelve al grabador y en cuántas tareas quedó NUEVO, para avisarle sólo de eso.
 */
export async function asignarGrabador(
  sb: SB,
  d: { proyectoId: string; tareas: (string | null)[]; musicoId: string; instrumento: string; actor: string },
): Promise<{ grabador: Grabador; nuevas: number } | null> {
  try {
    const g = await grabadorDe(sb, d.musicoId);
    if (!g) return null;
    let nuevas = 0;
    for (const t of new Set(d.tareas)) {
      if ((await asignarUno(sb, d.proyectoId, t, g.id, d.instrumento, d.actor, null)) === "nueva") nuevas++;
    }
    return { grabador: g, nuevas };
  } catch {
    return null;
  }
}

/**
 * Al crear la venta, liga a cada músico con su tarea "Grabar {instrumento}".
 *
 * A TODOS, tengan o no portal: la asignación es lo que dice en la tarea quién
 * la graba. El portal sólo decide si además lo ve en línea, y eso lo comprueba
 * `musico-data` en cada lectura (`portal_activo`), así que la fila de alguien
 * sin portal no le abre nada. Antes sólo se ligaba a quien tenía portal y en
 * Alto Nivel "Grabar Tololoche" se quedó sin decir que era de Adal.
 *
 * NO se les manda correo aquí: el aviso sale cuando se les manda su previo
 * desde REAPER, que es cuando ya tienen sobre qué grabar.
 *
 * `porInstrumento` es el mapa que devuelve `crearTareasDeProyecto` (la vía
 * buena); sin él se busca la tarea por su título.
 */
export async function habilitarPortal(
  sb: SB,
  proyectoId: string,
  elegidos: { instrumento: string; musico_id: string }[],
  porInstrumento?: Map<string, string>,
  actor = "venta",
): Promise<void> {
  try {
    for (const e of elegidos) {
      await asignarEnPortal(sb, proyectoId, porInstrumento?.get(e.instrumento) ?? null, e.musico_id, e.instrumento, actor);
    }
  } catch {
    /* best-effort: la venta y el proyecto ya quedaron; se asigna a mano desde la tarea */
  }
}

/**
 * Cambiaron al músico de un instrumento en la venta: se lleva a sus tareas.
 *
 * En cada proyecto de la venta, las asignaciones del anterior (para ese
 * instrumento) pasan al nuevo. Si el anterior ya mandó su pista no se toca —
 * eso ya se grabó y moverlo perdería el rastro — y se cuenta para decirlo. Si
 * no había asignación, se crea la del nuevo en su "Grabar {instrumento}".
 */
export async function cambiarMusicoDeVenta(
  sb: SB,
  ventaId: string,
  anteriorId: string | null,
  nuevoId: string,
  instrumento: string,
  actor: string,
): Promise<{ movidas: number; yaGrabadas: number }> {
  const out = { movidas: 0, yaGrabadas: 0 };
  try {
    const { data: proys } = await sb.from("proyectos").select("id").eq("venta_id", ventaId);
    const inst = clave(instrumento);
    for (const p of proys ?? []) {
      const { data: rows } = await sb.from("musico_asignaciones")
        .select("id, musico_id, tarea_id, estado, instrumento").eq("proyecto_id", p.id);
      const todas = (rows ?? []) as { id: string; musico_id: string; tarea_id: string | null; estado: string | null; instrumento: string | null }[];
      const mismoInst = (r: { instrumento: string | null }) => !inst || clave(String(r.instrumento ?? "")) === inst;
      const suyas = todas.filter((r) => r.musico_id !== nuevoId && mismoInst(r) && (anteriorId ? r.musico_id === anteriorId : !!inst));

      if (!suyas.length) {
        if (instrumento.trim() && (await asignarEnPortal(sb, p.id, null, nuevoId, instrumento, actor))) out.movidas++;
        continue;
      }
      for (const r of suyas) {
        if (r.estado && r.estado !== "pendiente") { out.yaGrabadas++; continue; }
        const dup = todas.some((x) => x.musico_id === nuevoId && x.tarea_id === r.tarea_id);
        const { error } = dup
          ? await sb.from("musico_asignaciones").delete().eq("id", r.id)
          : await sb.from("musico_asignaciones").update({ musico_id: nuevoId, instrumento: instrumento || r.instrumento }).eq("id", r.id);
        if (!error) {
          out.movidas++;
          // Si al nuevo lo graba alguien (Charly → Diego), ese alguien va también.
          await asignarGrabador(sb, {
            proyectoId: p.id, tareas: [r.tarea_id], musicoId: nuevoId,
            instrumento: instrumento || String(r.instrumento ?? ""), actor,
          });
        }
      }
    }
  } catch {
    /* best-effort: el pago ya cambió; la tarea se corrige a mano si hiciera falta */
  }
  return out;
}
