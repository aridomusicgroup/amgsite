"use client";
import { useEffect, useMemo, useState } from "react";
import { X, Loader2, FolderOpen, AlertTriangle, Send, Mic, Layers, VolumeX, GitMerge, Package } from "lucide-react";
import type {
  ArchivoRpp,
  ProblemaRpp,
  Renderizable,
  TipoRender,
  OpcionesRender,
  MusicoLite,
} from "@/lib/render-jobs";
import {
  LIMITE_CADENA_MIN, MIN_POR_STEM_CADENA, minutosCadena, nombresSoloRetorno, pistasEfectivas, type CadenaStems,
  PISTAS_LIBRES_DEFAULT, PISTAS_LIBRES_MAX, PISTAS_LIBRES_MIN, type FormatoEntregable,
} from "@/lib/render-opciones";
import { SilenciarPistas } from "@/components/admin/SilenciarPistas";
import { OndaRango, TOPE_SIN_ONDA, ejeDe } from "@/components/admin/OndaRango";
import {
  decodificarPicos, detectarSonido, formatearTiempo, normalizarRango, rangoMuyCorto, type OndaDatos, type Rango,
} from "@/lib/onda-rango";

/**
 * Cuadro de opciones antes de encolar un render.
 *
 * Todo llega prellenado con lo que el script haría por su cuenta, así que
 * aceptar sin tocar nada equivale al comportamiento de siempre. Lo que se puede
 * cambiar: cuál .rpp usar de base, qué tramo renderizar y —en stems— qué pistas.
 */

const TITULO: Record<TipoRender, string> = {
  previo: "Previo",
  entregables: "Entregables",
  stems: "Stems",
  musico: "Previo para músico",
  cuantizar: "Cuadrar a la rejilla",
};

const FORMATO: Record<TipoRender, string> = {
  previo: "WAV 16-bit · 44.1 kHz",
  entregables: "MP3 320 kbps · 48 kHz + WAV 32-bit float",
  stems: "WAV 24-bit por pista, con mezcla y máster",
  musico: "WAV 16-bit · 44.1 kHz · con BPM y tonalidad en el nombre",
  cuantizar: "Proyecto nuevo “… AUTO.rpp” al lado. El tuyo no se toca.",
};

/** Lo que puede salir en los entregables. null = los dos, lo de siempre. */
const ELECCION_FORMATO: { valor: FormatoEntregable | null; nombre: string; detalle: string }[] = [
  { valor: null, nombre: "MP3 y WAV", detalle: FORMATO.entregables },
  { valor: "mp3", nombre: "Sólo MP3", detalle: "MP3 320 kbps · 48 kHz" },
  { valor: "wav", nombre: "Sólo WAV", detalle: "WAV 32-bit float · 48 kHz" },
];

type ModoRango = "todo" | "seleccion" | "marcadores" | "manual";

/** La onda de una versión del .rpp, o null si todavía no se calcula (ver /api/admin/render/onda). */
async function cargarOndaDeApi(clave: string, archivo: string): Promise<OndaDatos | null> {
  const r = await fetch(
    `/api/admin/render/onda?clave=${encodeURIComponent(clave)}&archivo=${encodeURIComponent(archivo)}`,
    { cache: "no-store" },
  );
  if (!r.ok) return null;
  return ((await r.json()) as { onda?: OndaDatos | null }).onda ?? null;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** "hoy 14:32", "ayer", "hace 3 días" — para distinguir versiones de un vistazo. */
function cuando(ms: number): string {
  const d = new Date(ms);
  const dias = Math.floor((Date.now() - ms) / 86400000);
  if (dias <= 0) return `hoy ${d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}`;
  if (dias === 1) return "ayer";
  if (dias < 30) return `hace ${dias} días`;
  return d.toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" });
}

export function RenderOpciones({
  p, tipo, musicos, enviando, onCerrar, onConfirmar,
  encabezado, etiquetaConfirmar, ocultarAviso, onSaltar, etiquetaSaltar,
  avisarInicial = false,
  cargarOnda = cargarOndaDeApi,
}: {
  p: Renderizable;
  tipo: TipoRender;
  musicos: MusicoLite[];
  enviando: boolean;
  onCerrar: () => void;
  onConfirmar: (op: OpcionesRender) => void;
  /**
   * Lo demás es para cuando el cuadro va dentro de la ENTREGA (Entregables →
   * Stems → aviso): el mismo cuadro, con su renglón de "paso 1 de 3", el botón
   * diciendo a dónde sigue, y sin la casilla de avisar — ese aviso lo decide
   * el paso 3, según si el cliente ya liquidó.
   */
  encabezado?: string;
  etiquetaConfirmar?: string;
  ocultarAviso?: boolean;
  onSaltar?: () => void;
  etiquetaSaltar?: string;
  /**
   * Abrir con "mandárselo al cliente" ya marcado. Sólo lo pone quien YA decidió
   * mandarlo (contestó "sí" a la pregunta tras Mezclar/Masterizar): en cualquier
   * otro camino la casilla sigue desmarcada, a propósito (ver más abajo).
   */
  avisarInicial?: boolean;
  /** De dónde sale la forma de onda. Sólo el banco de pruebas pone otra. */
  cargarOnda?: (clave: string, archivo: string) => Promise<OndaDatos | null>;
}) {
  const esMusico = tipo === "musico";
  // Sólo se puede mandar a quien tenga correo registrado.
  const conCorreo = musicos.filter((m) => m.email);
  const archivos = useMemo(() => p.inventario?.proyectos ?? [], [p.inventario]);
  const [rpp, setRpp] = useState(archivos[0]?.archivo ?? "");
  const actual: ArchivoRpp | undefined = archivos.find((a) => a.archivo === rpp) ?? archivos[0];

  /**
   * Quién se contrató para ESTE proyecto, según su venta.
   *
   * El catálogo no puede responder "¿quién toca el tololoche?" — hay dos
   * registrados, igual que dos trombones. La venta sí: en EL NECIO son Martín
   * en charchetas y Adal en tololoche. Se piden aquí y se preseleccionan.
   */
  const [deVenta, setDeVenta] = useState<{ id: string; nombre: string; instrumento: string; tienePortal: boolean; tieneCorreo: boolean }[]>([]);
  const [musicoId, setMusicoId] = useState("");
  // Dejarle además el trabajo en su portal. Prendido por default: mandarle el
  // previo sin asignarle nada lo deja con un correo y un portal vacío.
  const [asignar, setAsignar] = useState(true);
  // Mandarle además el proyecto de REAPER listo para grabar. Prendido: es lo que
  // le ahorra armarse su propia sesión, y quitarlo es un clic.
  const [paquete, setPaquete] = useState(true);
  const [pistasLibres, setPistasLibres] = useState(PISTAS_LIBRES_DEFAULT);
  const [instrumento, setInstrumento] = useState("");
  // Mandárselo a TODOS los de la venta: se renderiza una vez y se les reenvía.
  const [todos, setTodos] = useState(false);

  useEffect(() => {
    if (!esMusico) return;
    let vivo = true;
    fetch(`/api/admin/musicos-de-venta?proyecto_id=${p.proyectoId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { musicos: [] }))
      .then((d) => {
        if (!vivo) return;
        const lista = (d.musicos ?? []).filter((m: { tieneCorreo: boolean }) => m.tieneCorreo);
        setDeVenta(lista);
        // Si sólo se contrató a uno, ya está: es ese. Con varios se elige.
        if (lista.length === 1) { setMusicoId(lista[0].id); setInstrumento(lista[0].instrumento); }
        // Con varios, lo normal es que todos necesiten el mismo previo.
        else if (lista.length > 1) setTodos(true);
      })
      .catch(() => { /* se sigue con el catálogo completo */ });
    return () => { vivo = false; };
  }, [esMusico, p.proyectoId]);

  /** Lo que dice la venta manda sobre el catálogo. */
  const instrumentoSugerido = (id: string) =>
    deVenta.find((x) => x.id === id)?.instrumento
    ?? conCorreo.find((x) => x.id === id)?.instrumentos[0]
    ?? "";
  /**
   * De dónde salen BPM y tonalidad, en orden:
   *  1. Lo capturado al crear la venta/proyecto — es el dato bueno.
   *  2. Si no hay: el BPM de la línea TEMPO del .rpp, y la tonalidad adivinada
   *     de cómo están nombrados los archivos (REAPER no la guarda).
   * Lo que se confirme aquí se guarda en el proyecto para la próxima vez.
   */
  const [bpm, setBpm] = useState(() => String(p.bpm ?? archivos[0]?.bpm ?? ""));
  const [tonalidad, setTonalidad] = useState(() => p.tonalidad ?? archivos[0]?.tonalidad ?? "");
  // Sólo se marca como "sugerida" si NO viene del proyecto: ese sí es dato duro.
  const tonoSugerido = !p.tonalidad && Boolean(actual?.tonalidad) && tonalidad === actual?.tonalidad;

  const marcadores = actual?.marcadores ?? [];
  const seleccion = actual?.seleccion?.valida ? actual.seleccion : null;
  const pistas = actual?.pistas ?? [];

  // DESMARCADO por defecto, a propósito.
  //
  // Antes venía palomeado, y con eso la decisión de mandarle el render al
  // cliente se tomaba de pasada al lanzarlo: cuando REAPER terminaba, subía y
  // mandaba el correo sin volver a preguntar. Un previo que no acabó de
  // convencerte se iba solo. Mandarlo tiene que ser un acto, no un descuido;
  // olvidar marcarlo solo deja el archivo listo para compartirlo después.
  // La excepción: si ya se contestó "sí, mándalo" (avisarInicial), llega marcada,
  // y sólo si el cliente tiene a dónde recibirlo.
  const [avisar, setAvisar] = useState(avisarInicial && p.puedeAvisar);
  // Stems para que el cliente grabe encima (sus voces): los ve aunque deba.
  // Sin marcar, los stems son la entrega final y esperan a que liquide.
  const [trabajo, setTrabajo] = useState(false);
  // Renderizado Doble de REAPER. En stems arranca marcado porque así han salido
  // siempre (el script lo prendía solo); en lo demás, apagado como siempre.
  const [doble, setDoble] = useState(tipo === "stems");
  const [sinFx, setSinFx] = useState(false);
  // Entregables: cuál archivo sacar. Arranca en los dos, como siempre.
  const [formato, setFormato] = useState<FormatoEntregable | null>(null);
  // Cadena de bus (sólo stems): que pasen por sub-bus → VCA → MIXBUS en vez de salir
  // antes de ella. null = como siempre. No se combina con "sin FX" (apagaría justo
  // la cadena), así que cada una deshabilita a la otra.
  const [cadena, setCadena] = useState<CadenaStems | null>(null);
  const [modo, setModo] = useState<ModoRango>("todo");
  // El tramo "a la medida": lo que se arrastra en la onda o se escribe en los campos.
  const [manual, setManual] = useState<Rango>({ inicio: 0, fin: 0 });

  // La onda de la versión elegida. Se guarda con el nombre del archivo para saber
  // si la respuesta que llegó todavía corresponde a lo que se ve (cambiar de .rpp
  // a media carga no debe pintar la onda del anterior).
  const archivoActual = actual?.archivo;
  const [onda, setOnda] = useState<{ archivo: string; datos: OndaDatos | null } | null>(null);
  useEffect(() => {
    if (!archivoActual) return;
    let vivo = true;
    cargarOnda(p.key, archivoActual)
      .then((datos) => { if (vivo) setOnda({ archivo: archivoActual, datos }); })
      .catch(() => { if (vivo) setOnda({ archivo: archivoActual, datos: null }); });
    return () => { vivo = false; };
  }, [archivoActual, p.key, cargarOnda]);
  const cargandoOnda = Boolean(archivoActual) && onda?.archivo !== archivoActual;
  const datosOnda = onda && onda.archivo === archivoActual ? onda.datos : null;
  const picos = useMemo(() => (datosOnda ? decodificarPicos(datosOnda.picos) : new Uint8Array(0)), [datosOnda]);
  const sonido = useMemo(() => (datosOnda ? detectarSonido(picos, datosOnda.duracion) : null), [datosOnda, picos]);
  // Se calculó con otra versión del archivo (se guardó el proyecto desde entonces).
  const ondaVieja = Boolean(datosOnda && actual && datosOnda.mtime !== actual.mtime);
  const topeOnda = datosOnda ? ejeDe(datosOnda.duracion) : TOPE_SIN_ONDA;

  const [desde, setDesde] = useState(0);
  const [hasta, setHasta] = useState(Math.max(0, marcadores.length - 1));
  // Elegidas: arranca con lo que el script propondría solo.
  const [marcadas, setMarcadas] = useState<Set<string>>(
    () => new Set(pistas.filter((t) => t.esStem).map((t) => t.nombre)),
  );
  // Canales que salen en silencio (por GUID de REAPER). Sólo en las mezclas: en
  // stems ya se elige qué pistas salen, y cuadrar a la rejilla no renderiza.
  const puedeSilenciar = tipo === "previo" || tipo === "entregables" || tipo === "musico";
  const [silenciadas, setSilenciadas] = useState<ReadonlySet<string>>(() => new Set());

  // Con cadena, los retornos de FX (reverbs, delays) no salen aparte: cada fuente ya
  // lleva su envío dentro de su stem y entregarlos también los contaría dos veces.
  // `marcadas` guarda lo que el usuario eligió; lo efectivo se deriva, así que
  // quitar la cadena devuelve la lista tal como estaba.
  const cadenaActiva = tipo === "stems" ? cadena : null;
  const soloRetorno = useMemo(() => nombresSoloRetorno(actual?.pistas ?? []), [actual]);
  const efectivas = useMemo(
    () => new Set(pistasEfectivas(actual?.pistas ?? [], marcadas, cadenaActiva)),
    [actual, marcadas, cadenaActiva],
  );

  /** Cambiar de .rpp reinicia lo que dependía del anterior: sus marcadores y
   *  pistas son otros, y arrastrar la elección vieja daría un render
   *  silenciosamente distinto al que se ve en pantalla. */
  const cambiarRpp = (nombre: string) => {
    const a = archivos.find((x) => x.archivo === nombre);
    setRpp(nombre);
    setModo("todo");
    setDesde(0);
    setHasta(Math.max(0, (a?.marcadores.length ?? 1) - 1));
    setMarcadas(new Set((a?.pistas ?? []).filter((t) => t.esStem).map((t) => t.nombre)));
    setSilenciadas(new Set());
    // Lo del proyecto manda sobre lo que traiga el .rpp.
    setBpm(String(p.bpm ?? a?.bpm ?? ""));
    setTonalidad(p.tonalidad ?? a?.tonalidad ?? "");
  };

  const alternar = (nombre: string) =>
    setMarcadas((s) => {
      const n = new Set(s);
      if (n.has(nombre)) n.delete(nombre);
      else n.add(nombre);
      return n;
    });

  const rango: Rango | null =
    modo === "manual"
      ? manual
      : modo === "seleccion" && seleccion
        ? { inicio: seleccion.inicio, fin: seleccion.fin }
        : modo === "marcadores" && marcadores[desde] && marcadores[hasta]
          ? { inicio: marcadores[desde].seg, fin: marcadores[hasta].seg }
          : null;

  /** "A la medida" arranca donde ya estaba el tramo; si era todo, donde se oye el tema. */
  const activarManual = () => {
    if (modo !== "manual") {
      const base = rango ?? sonido ?? { inicio: 0, fin: Math.max(60, ...marcadores.map((m) => m.seg)) };
      setManual(normalizarRango(base, topeOnda));
    }
    setModo("manual");
  };
  /** Arrastrar o escribir en la onda, venga el tramo de donde venga, lo vuelve "a la medida". */
  const elegirDesdeOnda = (r: Rango) => { setManual(r); setModo("manual"); };

  // Proyecto que sigue siendo la plantilla sin tocar: REAPER no produce nada y
  // el render falla diez minutos después. Mejor no dejar encolarlo.
  const vacio = actual?.items === 0;
  const rangoMalo = (modo === "marcadores" || modo === "manual") && (!rango || rangoMuyCorto(rango));
  const sinPistas = tipo === "stems" && efectivas.size === 0;
  // Con cadena cada stem es una pasada completa de REAPER (~3 min; el doble la
  // duplica): lo que no cabe en el límite no se deja encolar, se rompería a medias.
  const minCadena = cadenaActiva ? minutosCadena(efectivas.size, doble) : 0;
  const noCabe = cadenaActiva !== null && minCadena > LIMITE_CADENA_MIN;
  /**
   * Elegir un nivel de cadena apaga el render doble: duplicaría un tiempo que ya es
   * largo (se puede volver a prender). Quitar la cadena lo devuelve a su default en
   * stems, que es prendido: el cuadro no debe dejar los stems de siempre sin doble
   * sólo porque se estuvo mirando la otra opción.
   */
  const elegirCadena = (c: CadenaStems | null) => {
    if (c) setDoble(false);
    else if (cadena !== null) setDoble(true);
    setCadena(c);
  };
  // BPM y tonalidad son obligatorios: van en el nombre del archivo y son lo que
  // el músico necesita para ensayar. Sin eso el botón no se habilita.
  const bpmNum = Number(bpm);
  const enGrupo = esMusico && todos && deVenta.length > 1;
  const musicoIncompleto =
    esMusico && ((!enGrupo && !musicoId) || !bpm || !Number.isFinite(bpmNum) || bpmNum < 20 || bpmNum > 400 || !tonalidad.trim()
      || ((asignar || paquete) && !enGrupo && !instrumento.trim())
      // En grupo, el proyecto nombra las pistas con el instrumento de cada quien:
      // si ninguno lo trae, no hay qué armar.
      || (paquete && enGrupo && !deVenta.some((m) => m.instrumento.trim())));
  const listo = !!actual && !vacio && !rangoMalo && !sinPistas && !noCabe && !musicoIncompleto && !enviando;

  const confirmar = () => {
    if (!listo || !actual) return;
    const op: OpcionesRender = { rpp: actual.archivo };
    if (rango) op.rango = rango;
    if (tipo === "stems") op.pistas = [...efectivas];
    if (tipo !== "cuantizar") op.doble = doble;
    if (tipo === "stems" && sinFx) op.sinFx = true;
    if (tipo === "entregables" && formato) op.formato = formato;
    if (cadenaActiva) op.cadena = cadenaActiva;
    if (puedeSilenciar && silenciadas.size) {
      op.silenciar = pistas.flatMap((t) => (t.id && silenciadas.has(t.id) ? [{ id: t.id, nombre: t.nombre }] : []));
    }
    if (esMusico) {
      op.bpm = bpmNum;
      op.tonalidad = tonalidad.trim();
      op.asignar = asignar;
      if (paquete) { op.paquete = true; op.pistasLibres = pistasLibres; }
      if (enGrupo) {
        // Se renderiza para el primero y al terminar se les reenvía a los demás.
        op.musicoId = deVenta[0].id;
        op.instrumento = deVenta[0].instrumento;
        op.musicosExtra = deVenta.slice(1).map((m) => ({ musicoId: m.id, instrumento: m.instrumento }));
      } else {
        op.musicoId = musicoId;
        if (asignar || paquete) op.instrumento = instrumento.trim();
      }
    } else {
      op.avisar = avisar && p.puedeAvisar;
      if (tipo === "stems" && op.avisar && trabajo) op.trabajo = true;
    }
    onConfirmar(op);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onCerrar}>
      <div
        className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl bg-lgb-dark border border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 p-5 pb-3">
          <div className="min-w-0">
            {encabezado && <p className="text-[10px] uppercase tracking-wider text-lgb-red/80 mb-0.5">{encabezado}</p>}
            <p className="font-coolvetica text-lg truncate">
              {TITULO[tipo]} · {p.titulo}
            </p>
            <p className="text-white/40 text-xs mt-0.5">
              {tipo === "entregables" ? ELECCION_FORMATO.find((f) => f.valor === formato)?.detalle : FORMATO[tipo]}
            </p>
          </div>
          <button onClick={onCerrar} className="text-white/40 hover:text-white cursor-pointer shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-2 flex flex-col gap-5">
          {!p.inventario ? (
            <Aviso>
              El script local todavía no ha revisado esta carpeta. Corre cada 2 minutos; en cuanto
              pase, aquí van a aparecer los proyectos disponibles.
            </Aviso>
          ) : p.inventario.error ? (
            <Aviso>{p.inventario.error}</Aviso>
          ) : (
            <>
              {tipo === "entregables" && (
                <Seccion titulo="Qué archivos salen">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1">
                    {ELECCION_FORMATO.map((f) => (
                      <Opcion key={f.nombre} activo={formato === f.valor} onClick={() => setFormato(f.valor)}>
                        {f.nombre}
                      </Opcion>
                    ))}
                  </div>
                </Seccion>
              )}

              <Seccion titulo="Proyecto base" nota={`${archivos.length} archivo(s) en la carpeta`}>
                <div className="flex flex-col gap-1">
                  {archivos.map((a, i) => (
                    <label
                      key={a.archivo}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl cursor-pointer border transition-colors ${
                        a.archivo === actual?.archivo
                          ? "bg-lgb-red/10 border-lgb-red/40"
                          : "bg-white/5 border-transparent hover:bg-white/10"
                      }`}
                    >
                      <input
                        type="radio"
                        checked={a.archivo === actual?.archivo}
                        onChange={() => cambiarRpp(a.archivo)}
                        className="accent-lgb-red"
                      />
                      <span className="text-sm truncate flex-1">{a.archivo}</span>
                      <span className="text-[11px] text-white/40 shrink-0">{cuando(a.mtime)}</span>
                      {i === 0 && <span className="text-[10px] text-lgb-red shrink-0">más reciente</span>}
                    </label>
                  ))}
                </div>
                {actual?.error && <p className="text-[11px] text-amber-300 mt-2">⚠ {actual.error}</p>}
                {vacio && (
                  <div className="mt-2">
                    <Aviso>
                      Este proyecto no tiene ni un audio adentro — sigue siendo la plantilla tal
                      como se creó. Ábrelo en REAPER, mete las pistas y guarda; en cuanto lo hagas
                      el botón se habilita solo.
                    </Aviso>
                  </div>
                )}
                {/* El proyecto vacío ya tiene su propio aviso arriba, con mejores
                    instrucciones: repetirlo aquí sería decir lo mismo dos veces. */}
                <Diagnostico problemas={(actual?.problemas ?? []).filter((p) => p.clave !== "vacio")} />
              </Seccion>

              <Seccion titulo="Rango">
                <div className="flex flex-col gap-1">
                  <Opcion activo={modo === "todo"} onClick={() => setModo("todo")}>
                    Todo el proyecto
                  </Opcion>

                  <Opcion
                    activo={modo === "seleccion"}
                    onClick={() => seleccion && setModo("seleccion")}
                    inhabil={!seleccion}
                  >
                    Selección guardada
                    {seleccion ? (
                      <span className="text-white/40 ml-2">
                        {mmss(seleccion.inicio)} – {mmss(seleccion.fin)}
                      </span>
                    ) : (
                      <span className="text-white/30 ml-2">— este proyecto no tiene una válida</span>
                    )}
                  </Opcion>

                  <Opcion
                    activo={modo === "marcadores"}
                    onClick={() => marcadores.length >= 2 && setModo("marcadores")}
                    inhabil={marcadores.length < 2}
                  >
                    Entre marcadores
                    {marcadores.length < 2 && (
                      <span className="text-white/30 ml-2">— este proyecto no tiene marcadores</span>
                    )}
                  </Opcion>

                  {modo === "marcadores" && marcadores.length >= 2 && (
                    <div className="flex items-center gap-2 pl-8 pt-1">
                      <SelectMarcador valor={desde} onChange={setDesde} marcadores={marcadores} />
                      <span className="text-white/30 text-xs">→</span>
                      <SelectMarcador valor={hasta} onChange={setHasta} marcadores={marcadores} />
                    </div>
                  )}

                  <Opcion activo={modo === "manual"} onClick={activarManual}>
                    A la medida
                    {modo === "manual" ? (
                      <span className="text-white/40 ml-2">
                        {formatearTiempo(manual.inicio)} – {formatearTiempo(manual.fin)}
                      </span>
                    ) : (
                      <span className="text-white/30 ml-2">— arrastra en la onda o escribe los tiempos</span>
                    )}
                  </Opcion>

                  {rangoMalo && (
                    <p className="text-[11px] text-red-300 pl-8 pt-1">
                      {modo === "manual"
                        ? "El tramo tiene que durar al menos un segundo."
                        : "El segundo marcador tiene que ir después del primero."}
                    </p>
                  )}
                </div>

                <OndaRango
                  cargando={cargandoOnda}
                  datos={datosOnda}
                  picos={picos}
                  vieja={ondaVieja}
                  marcadores={marcadores}
                  sonido={sonido}
                  rango={rango}
                  onElegir={elegirDesdeOnda}
                  onTodo={() => setModo("todo")}
                />
              </Seccion>

              {puedeSilenciar && (
                <SilenciarPistas
                  pistas={pistas}
                  elegidas={silenciadas}
                  onChange={setSilenciadas}
                  ayuda={!esMusico
                    ? "El render sale sin estos canales."
                    : enGrupo
                      // Es UN archivo que se reenvía a todos: lo que se silencie lo pierden todos.
                      ? "Es un solo archivo para todos los músicos: todos lo reciben sin estos canales. Si a cada quien le toca quedar sin su propio instrumento, desmarca «A todos» y manda un previo por músico."
                      : "Útil para quitar lo que va a grabar el músico: el previo le llega sin su propio instrumento."}
                />
              )}

              {tipo === "stems" && (
                <Seccion
                  titulo="Pistas a exportar"
                  nota={`${efectivas.size} de ${pistas.filter((t) => !t.silenciada).length}`}
                >
                  {pistas.length === 0 ? (
                    <p className="text-white/40 text-sm">No se encontraron pistas en este proyecto.</p>
                  ) : (
                    <>
                      {!pistas.some((t) => t.esStem) && (
                        <p className="text-[11px] text-amber-300 mb-2">
                          Este proyecto no usa la estructura de MIXBUS, así que no hay ninguna
                          propuesta automática — elige tú cuáles exportar.
                        </p>
                      )}
                      <div className="flex flex-col gap-0.5 max-h-64 overflow-y-auto">
                        {pistas.map((t, i) => {
                          // Con cadena los retornos de FX no salen aparte: ya van dentro de cada stem.
                          const dentro = cadenaActiva !== null && soloRetorno.has(t.nombre);
                          const apagada = t.silenciada || dentro;
                          return (
                            <label
                              key={`${t.nombre}-${i}`}
                              className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-sm ${
                                apagada ? "opacity-40" : "hover:bg-white/5 cursor-pointer"
                              }`}
                              style={{ paddingLeft: `${8 + Math.min(t.profundidad, 3) * 16}px` }}
                            >
                              <input
                                type="checkbox"
                                disabled={apagada}
                                checked={efectivas.has(t.nombre)}
                                onChange={() => alternar(t.nombre)}
                                className="accent-lgb-red"
                              />
                              <span className="truncate">{t.nombre}</span>
                              {t.silenciada && <span className="text-[10px] text-white/40 shrink-0">silenciada</span>}
                              {dentro && !t.silenciada && (
                                <span className="text-[10px] text-white/40 shrink-0">ya va dentro de cada stem</span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </>
                  )}
                </Seccion>
              )}

              {tipo !== "cuantizar" && (
                <Seccion titulo="Opciones de render">
                  <div className="flex flex-col gap-2">
                    <Casilla
                      activo={doble}
                      onClick={() => setDoble((v) => !v)}
                      icono={<Layers size={13} />}
                      titulo="Renderizado doble"
                      nota="La casilla de REAPER que da dos pasadas al render. Tarda más, pero los plugins que necesitan “calentar” (reverbs, limitadores, emulaciones) salen mejor."
                    />
                    {tipo === "stems" && (
                      <Casilla
                        activo={sinFx}
                        inhabil={cadena !== null}
                        onClick={() => setSinFx((v) => !v)}
                        icono={<VolumeX size={13} />}
                        titulo="Stems sin FX"
                        nota={cadena !== null
                          ? "No se combina con la cadena de bus: apagaría justo la cadena que pediste."
                          : "Todos los plugins de efectos apagados, en pista y en master; los instrumentos virtuales se respetan. Salen en su propia carpeta “… STEMS SIN FX”, sin pisar los procesados."}
                      />
                    )}
                    {tipo === "stems" && (
                      <div className="flex flex-col gap-1.5">
                        <p className="flex items-center gap-1.5 text-xs text-white/50 mt-1"><GitMerge size={13} /> Cadena de bus</p>
                        <Opcion activo={cadena === null} onClick={() => elegirCadena(null)}>
                          <span className="block text-sm">Sin cadena</span>
                          <span className="block text-[11px] text-white/40 leading-relaxed">
                            Como siempre: cada stem con los efectos de su pista, antes de los buses y del MIXBUS.
                          </span>
                        </Opcion>
                        <Opcion activo={cadena === "color"} inhabil={sinFx} onClick={() => elegirCadena("color")}>
                          <span className="block text-sm">Con color de bus</span>
                          <span className="block text-[11px] text-white/40 leading-relaxed">
                            Pasan por sub-bus, VCA y MIXBUS con el compresor y el limitador apagados. Siguen sumando casi la mezcla.
                          </span>
                        </Opcion>
                        <Opcion activo={cadena === "completa"} inhabil={sinFx} onClick={() => elegirCadena("completa")}>
                          <span className="block text-sm">Con toda la cadena</span>
                          <span className="block text-[11px] text-white/40 leading-relaxed">
                            Pasan por todo, limitador incluido. Cada stem se limita solo: <span className="text-amber-300/80">ya no suman la mezcla final</span>.
                          </span>
                        </Opcion>
                        {sinFx && (
                          <p className="text-[11px] text-white/40">No se combina con “Stems sin FX”.</p>
                        )}
                        {cadena !== null && (
                          <p className="text-[11px] text-white/40 leading-relaxed">
                            Salen en su propia carpeta “… STEMS BUS”, sin pisar los de siempre. Las reverbs y delays
                            (carpeta FX) ya van dentro de cada stem, por eso no se exportan aparte.
                          </p>
                        )}
                        {cadena !== null && (
                          <p className={`text-[11px] leading-relaxed ${noCabe ? "text-amber-300" : "text-white/40"}`}>
                            Cada stem es una pasada completa de REAPER (~{MIN_POR_STEM_CADENA} min; el render doble la duplica):{" "}
                            {efectivas.size} stems ≈ {minCadena} min.
                            {noCabe && ` Un render no debe pasar de ${LIMITE_CADENA_MIN} min: ${doble ? "quita el render doble o " : ""}elige menos pistas.`}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </Seccion>
              )}

              {esMusico ? (
                <Seccion titulo="Para quién es" nota="obligatorio">
                  {conCorreo.length === 0 ? (
                    <Aviso>
                      Ningún músico tiene correo registrado. Agrégaselo en Ajustes → Músicos y
                      vuelve aquí.
                    </Aviso>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {deVenta.length > 1 && (
                        <label
                          className={`flex items-start gap-3 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                            todos ? "bg-lgb-red/10 border-lgb-red/40" : "bg-white/5 border-transparent hover:bg-white/10"
                          }`}
                        >
                          <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)}
                            className="mt-0.5 accent-lgb-red" />
                          <span className="min-w-0">
                            <span className="block text-sm text-white">A todos los de la venta ({deVenta.length})</span>
                            <span className="block text-[11px] text-white/40 leading-relaxed mt-0.5">
                              {deVenta.map((m) => `${m.nombre}${m.instrumento ? ` (${m.instrumento})` : ""}`).join(" · ")}.
                              {" "}Se renderiza una sola vez y a cada uno le llega su correo.
                            </span>
                          </span>
                        </label>
                      )}
                      {!enGrupo && (
                      <select
                        value={musicoId}
                        onChange={(e) => {
                          setMusicoId(e.target.value);
                          setInstrumento(instrumentoSugerido(e.target.value));
                        }}
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-lgb-red cursor-pointer"
                      >
                        <option value="" className="bg-lgb-dark">Elige al músico…</option>
                        {deVenta.length > 0 && (
                          <optgroup label="Contratados en esta venta" className="bg-lgb-dark">
                            {deVenta.map((m) => (
                              <option key={m.id} value={m.id} className="bg-lgb-dark">
                                {m.nombre}{m.instrumento ? ` — ${m.instrumento}` : ""}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label={deVenta.length ? "Todos los músicos" : ""} className="bg-lgb-dark">
                          {conCorreo
                            .filter((m) => !deVenta.some((x) => x.id === m.id))
                            .map((m) => (
                              <option key={m.id} value={m.id} className="bg-lgb-dark">
                                {m.nombre}{m.instrumentos.length ? ` — ${m.instrumentos.join(", ")}` : ""}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="block text-[11px] text-white/40 mb-1">BPM</span>
                          <input
                            type="number" min={20} max={400} value={bpm} placeholder="154"
                            onChange={(e) => setBpm(e.target.value)}
                            className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-white/25 focus:outline-none focus:border-lgb-red"
                          />
                        </label>
                        <label className="block">
                          <span className="block text-[11px] text-white/40 mb-1">
                            Tonalidad
                            {tonoSugerido && <span className="text-amber-300/70"> · sugerida, confírmala</span>}
                          </span>
                          <input
                            type="text" maxLength={12} value={tonalidad} placeholder="Am"
                            onChange={(e) => setTonalidad(e.target.value)}
                            className={`w-full bg-white/5 border rounded-xl px-3 py-2 text-sm text-white placeholder-white/25 focus:outline-none focus:border-lgb-red ${
                              tonoSugerido ? "border-amber-400/40" : "border-white/10"
                            }`}
                          />
                        </label>
                      </div>

                      <label
                        className={`flex items-start gap-3 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                          asignar ? "bg-lgb-red/10 border-lgb-red/40" : "bg-white/5 border-transparent hover:bg-white/10"
                        }`}
                      >
                        <input type="checkbox" checked={asignar} onChange={(e) => setAsignar(e.target.checked)}
                          className="mt-0.5 accent-lgb-red" />
                        <span className="min-w-0">
                          <span className="block text-sm text-white">Habilitárselo en su portal</span>
                          <span className="block text-[11px] text-white/40 leading-relaxed mt-0.5">
                            Para que pueda subirte sus pistas desde /musico. Sin esto solo recibe el
                            previo por correo y su portal se queda vacío.
                          </span>
                        </span>
                      </label>

                      <label
                        className={`flex items-start gap-3 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                          paquete ? "bg-lgb-red/10 border-lgb-red/40" : "bg-white/5 border-transparent hover:bg-white/10"
                        }`}
                      >
                        <input type="checkbox" checked={paquete} onChange={(e) => setPaquete(e.target.checked)}
                          className="mt-0.5 accent-lgb-red" />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 text-sm text-white">
                            <Package size={13} /> Incluir proyecto de REAPER para grabar
                          </span>
                          <span className="block text-[11px] text-white/40 leading-relaxed mt-0.5">
                            Un .zip por instrumento con el previo de referencia y las pistas ya armadas
                            (charchetas: L y R). Le llega por correo y lo ve en su portal. Tarda un
                            poco más en subir.
                          </span>
                        </span>
                      </label>

                      {paquete && (
                        <label className="flex items-center justify-between gap-3 px-3">
                          <span className="text-[11px] text-white/40 leading-relaxed">
                            Pistas para un instrumento sin canales fijos (trombón y demás)
                          </span>
                          <select
                            value={pistasLibres}
                            onChange={(e) => setPistasLibres(Number(e.target.value))}
                            className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-sm text-white focus:outline-none focus:border-lgb-red cursor-pointer shrink-0"
                          >
                            {Array.from({ length: PISTAS_LIBRES_MAX - PISTAS_LIBRES_MIN + 1 }, (_, i) => PISTAS_LIBRES_MIN + i).map((n) => (
                              <option key={n} value={n} className="bg-lgb-dark">{n}</option>
                            ))}
                          </select>
                        </label>
                      )}

                      {(asignar || paquete) && !enGrupo && (
                        <label className="block">
                          <span className="block text-[11px] text-white/40 mb-1">
                            Qué va a grabar{" "}
                            {deVenta.some((x) => x.id === musicoId)
                              ? <span className="text-green-300/60">· lo que dice la venta</span>
                              : <span className="text-white/25">(en esta canción)</span>}
                          </span>
                          <input
                            type="text" maxLength={40} value={instrumento} placeholder="Charchetas"
                            onChange={(e) => setInstrumento(e.target.value)}
                            className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-white/25 focus:outline-none focus:border-lgb-red"
                          />
                        </label>
                      )}

                      <p className="text-[11px] text-white/30 leading-relaxed">
                        Van en el nombre del archivo:{" "}
                        <span className="text-white/50">
                          {p.titulo.toUpperCase()} {bpm || "___"}bpm {tonalidad || "__"}.wav
                        </span>
                        <br />
                        Se le manda por correo un enlace de Drive. Ese enlace lo puede abrir
                        cualquiera que lo tenga, así que no lo reenvíes de más.
                      </p>
                    </div>
                  )}
                </Seccion>
              ) : ocultarAviso ? null : (
              <Seccion titulo="Cliente">
                <label
                  className={`flex items-start gap-3 px-3 py-2.5 rounded-xl border transition-colors ${
                    avisar ? "bg-lgb-red/10 border-lgb-red/40" : "bg-white/5 border-transparent"
                  } ${p.puedeAvisar ? "cursor-pointer hover:bg-white/10" : "opacity-40 cursor-not-allowed"}`}
                >
                  <input
                    type="checkbox"
                    checked={avisar}
                    disabled={!p.puedeAvisar}
                    onChange={(e) => setAvisar(e.target.checked)}
                    className="accent-lgb-red mt-0.5"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm">
                      <Send size={13} /> Avisar a {p.cliente}
                    </span>
                    <span className="block text-[11px] text-white/40 mt-0.5 leading-relaxed">
                      {p.puedeAvisar
                        ? "Le llega un correo y el archivo aparece en su cuenta para escucharlo. Sin marcar, el render queda solo para uso interno."
                        : "Este proyecto no tiene pedido ligado o el cliente no tiene correo, así que no se le puede avisar."}
                    </span>
                  </span>
                </label>
                {tipo === "stems" && (
                  <label
                    className={`mt-2 flex items-start gap-3 px-3 py-2.5 rounded-xl border transition-colors ${
                      trabajo && avisar ? "bg-lgb-red/10 border-lgb-red/40" : "bg-white/5 border-transparent"
                    } ${avisar ? "cursor-pointer hover:bg-white/10" : "opacity-40 cursor-not-allowed"}`}
                  >
                    <input
                      type="checkbox"
                      checked={trabajo && avisar}
                      disabled={!avisar}
                      onChange={(e) => setTrabajo(e.target.checked)}
                      className="accent-lgb-red mt-0.5"
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm">
                        <Mic size={13} /> Son para que grabe (stems de trabajo)
                      </span>
                      <span className="block text-[11px] text-white/40 mt-0.5 leading-relaxed">
                        Los ve en su cuenta aunque todavía deba saldo. Sin marcar, los stems cuentan
                        como entrega final y se le muestran hasta que liquide.
                      </span>
                    </span>
                  </label>
                )}
              </Seccion>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 p-5 pt-3 border-t border-white/5">
          {/* La carpeta y cuándo se revisó: si acabas de guardar en REAPER y
              todavía no aparece el .rpp nuevo, esto explica por qué. */}
          <p className="text-[11px] text-white/30 truncate flex items-center gap-1.5 min-w-0">
            <FolderOpen size={12} className="shrink-0" />
            <span className="truncate">{p.inventario?.carpeta ?? "—"}</span>
            {p.inventario && (
              <span className="shrink-0 text-white/20">· revisado {cuando(new Date(p.inventario.escaneadoEn).getTime())}</span>
            )}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={onCerrar} className="px-4 py-2 rounded-xl text-sm text-white/60 hover:text-white cursor-pointer">
              Cancelar
            </button>
            {onSaltar && (
              <button onClick={onSaltar} className="px-3 py-2 rounded-xl text-sm text-white/70 hover:text-white border border-white/10 hover:border-white/25 cursor-pointer">
                {etiquetaSaltar ?? "Saltar"}
              </button>
            )}
            <button
              onClick={confirmar}
              disabled={!listo}
              className="flex items-center gap-2 bg-lgb-red hover:bg-lgb-red/85 text-white px-4 py-2 rounded-xl text-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {enviando && <Loader2 size={14} className="animate-spin" />}
              {etiquetaConfirmar ?? "Renderizar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Seccion({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-2">
        <p className="text-xs text-white/50">{titulo}</p>
        {nota && <p className="text-[11px] text-white/30">{nota}</p>}
      </div>
      {children}
    </div>
  );
}

function Casilla({ activo, onClick, icono, titulo, nota, inhabil = false }: {
  activo: boolean; onClick: () => void; icono: React.ReactNode; titulo: string; nota: string; inhabil?: boolean;
}) {
  return (
    <label
      className={`flex items-start gap-3 px-3 py-2.5 rounded-xl border transition-colors ${
        activo ? "bg-lgb-red/10 border-lgb-red/40" : "bg-white/5 border-transparent"
      } ${inhabil ? "opacity-40 cursor-not-allowed" : "cursor-pointer hover:bg-white/10"}`}
    >
      <input type="checkbox" checked={activo} disabled={inhabil} onChange={onClick} className="accent-lgb-red mt-0.5" />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-sm">{icono} {titulo}</span>
        <span className="block text-[11px] text-white/40 mt-0.5 leading-relaxed">{nota}</span>
      </span>
    </label>
  );
}

function Opcion({ activo, inhabil, onClick, children }: {
  activo: boolean; inhabil?: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={inhabil}
      className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-left border transition-colors ${
        activo ? "bg-lgb-red/10 border-lgb-red/40" : "bg-white/5 border-transparent"
      } ${inhabil ? "opacity-40 cursor-not-allowed" : "cursor-pointer hover:bg-white/10"}`}
    >
      <span
        className={`w-3.5 h-3.5 rounded-full border shrink-0 ${
          activo ? "border-lgb-red bg-lgb-red" : "border-white/30"
        }`}
      />
      <span className="min-w-0">{children}</span>
    </button>
  );
}

function SelectMarcador({ valor, onChange, marcadores }: {
  valor: number; onChange: (n: number) => void; marcadores: { nombre: string; seg: number }[];
}) {
  return (
    <select
      value={valor}
      onChange={(e) => onChange(Number(e.target.value))}
      className="flex-1 min-w-0 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-lgb-red cursor-pointer"
    >
      {marcadores.map((m, i) => (
        <option key={i} value={i} className="bg-lgb-dark">
          {m.nombre || `Marcador ${i + 1}`} · {mmss(m.seg)}
        </option>
      ))}
    </select>
  );
}

/**
 * Lo que el diagnóstico encontró roto en el .rpp elegido.
 *
 * Va aquí, en el cuadro de opciones, y no en una pantalla aparte: el momento en
 * que a alguien le sirve saber que la selección de tiempo está en cero es
 * JUSTO antes de lanzar el render, no en un tablero que hay que acordarse de
 * abrir. Los `alto` van primero porque son los que producen un entregable vacío.
 *
 * Nunca bloquea el botón. Un aviso puede equivocarse y el dueño del proyecto
 * sabe más que la heurística; lo que no puede pasar es que se entere después.
 */
function Diagnostico({ problemas }: { problemas: ProblemaRpp[] }) {
  if (!problemas.length) return null;
  const altos = problemas.filter((p) => p.sev === "alto");
  const resto = problemas.filter((p) => p.sev !== "alto");
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {altos.map((p, i) => (
        <div
          key={`alto-${i}`}
          className="flex items-start gap-2.5 bg-lgb-red/10 border border-lgb-red/25 rounded-xl p-3"
        >
          <AlertTriangle size={15} className="text-lgb-red shrink-0 mt-0.5" />
          <p className="text-white/75 text-xs leading-relaxed">{p.msg}</p>
        </div>
      ))}
      {resto.map((p, i) => (
        <p key={`resto-${i}`} className="text-[11px] text-white/40 leading-relaxed pl-1">
          {p.msg}
        </p>
      ))}
    </div>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 bg-amber-400/10 border border-amber-400/20 rounded-xl p-3">
      <AlertTriangle size={15} className="text-amber-300 shrink-0 mt-0.5" />
      <p className="text-amber-100/80 text-xs leading-relaxed">{children}</p>
    </div>
  );
}
