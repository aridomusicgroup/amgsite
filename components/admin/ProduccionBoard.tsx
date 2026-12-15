"use client";
import { useState, useMemo, useEffect, useRef, type ReactNode, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, X, Loader2, ChevronDown, GripVertical, Eye, EyeOff, Check, Trash2, Pencil, CalendarClock, CircleDollarSign, CalendarDays, LayoutGrid, ChevronLeft, ChevronRight, MoreHorizontal, Hourglass, Bell, BellOff, FileSignature } from "lucide-react";
import { DndContext, closestCenter, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from "@dnd-kit/sortable";
import { SortableTarea } from "@/components/admin/tareas/SortableTarea";
import { AutoOrdenToggle } from "@/components/admin/tareas/AutoOrdenToggle";
import { useAutoOrden, acomodarPendientesPrimero } from "@/components/admin/tareas/auto-orden";
import { PasosDelTema } from "@/components/admin/tareas/PasosDelTema";
import { TareaModal } from "@/components/admin/tareas/TareaModal";
import { inp, lblS, type Equipo, type VentaLite } from "@/components/admin/tareas/estilos";
import {
  ESTADOS_PROY, ESTADO_PROY_LABEL, ESTADO_PROY_COLOR as ESTADO_COLOR, TIPO_PROY_LABEL, PRIORIDAD_LABEL,
  type Proyecto, type ProyectoTarea,
} from "@/lib/erp-data";
import { toast } from "@/lib/toast";
import { AbrirReaper } from "@/components/admin/AbrirReaper";
import { InstrumentosPicker } from "@/components/admin/InstrumentosPicker";
import { ConfirmCascadeDialog } from "@/components/admin/ui/ConfirmCascadeDialog";
import { CompasSelect } from "@/components/admin/CompasSelect";
import { fechaLarga, soloHora, paraInput, sugerenciaInicial, estaVencido, type MiRecordatorio } from "@/lib/recordatorios";
import { estaAtrasado } from "@/lib/vencimientos";
import { tipoLlevaMusica } from "@/lib/detalles-cliente";
import { useDestacar } from "@/lib/useDestacar";
import { diag } from "@/lib/diag";
import { atenderRespuesta } from "@/lib/entrega-cliente";
import { EntregaEstado } from "@/components/admin/entrega/EntregaEstado";
import { useAlturaColumnaActiva } from "@/components/admin/useAlturaColumnaActiva";

const peso = (n: number) => `$${Math.round(n).toLocaleString("es-MX")}`;
const hoy = () => new Date().toISOString().slice(0, 10);
const fechaCorta = (s: string | null) =>
  s ? new Date(s + "T12:00:00").toLocaleDateString("es-MX", { day: "2-digit", month: "short" }) : null;

export const PRIOR_DOT: Record<string, string> = { alta: "bg-red-400", media: "bg-amber-400", baja: "bg-white/30" };
const PRIOR_ORDER: Record<string, number> = { alta: 0, media: 1, baja: 2 };

// Antigüedad de un proyecto abierto: días desde que arrancó el reloj. El reloj
// del cliente arranca con la VENTA; si el proyecto no tiene venta ligada (tareas
// internas, contenido) se usa su fecha de creación. Mismo criterio que la
// pestaña Entregas del Dashboard (lib/entregas.ts).
export const EDAD_ALERTA = 21;   // rojo: más de 3 semanas abierto
export const EDAD_AVISO = 14;    // ámbar: más de 2 semanas
export function edadDe(p: { fechaVenta: string | null; creado: string }): number | null {
  const inicio = p.fechaVenta || p.creado;
  if (!inicio) return null;
  const d = Math.round((Date.now() - new Date(inicio + "T12:00:00").getTime()) / 86400000);
  return Math.max(0, d);
}
const COLS_BASE = ["cola", "produccion", "revision", "entregado"];
const COLS_FIN = ["cerrado", "pausado", "cancelado"];
export const TIPOS_PROD = ["beat_personalizado", "bp_letra", "grabacion", "mezcla_master", "mezcla_voces", "ep", "album", "diseno", "beat", "creacion_contenido"];
export const TIPOS_INT = ["contenido", "creacion_contenido", "distribucion", "admin"];
const TIPOS_CONTENIDO = ["creacion_contenido", "contenido", "beat"];
export const esContenido = (tipo: string | null) => !!tipo && TIPOS_CONTENIDO.includes(tipo);
// Campos de publicación (plataforma / fecha de publicación / link del post) SOLO para Creación de contenido (no Beat).
export const esContenidoPub = (tipo: string | null) => tipo === "creacion_contenido" || tipo === "contenido";
/**
 * ¿Este proyecto lleva tonalidad, BPM y compás?
 *
 * En un EP/álbum NO: cada canción tiene los suyos y se ponen al abrir el tema
 * (proyecto_tareas). Tampoco una tarea interna ni creación de contenido, que no
 * pasan por REAPER. Sí un beat de catálogo: ese sí es un proyecto de verdad.
 * Tampoco una mezcla de voces: trabaja en la sesión de un tema que ya tiene su
 * tempo, y capturarlo aquí de nuevo solo daría pie a que no coincidan.
 */
export const llevaFicha = (clase: string | null, tipo: string | null) =>
  clase === "produccion" && tipoLlevaMusica(tipo); // misma regla que ve el cliente en /cuenta
export const PLATAFORMAS = ["Instagram", "TikTok", "YouTube", "Facebook", "Spotify", "Otro"];

// Se mudaron a ./tareas/estilos; se re-exportan para no tocar a quien ya los importaba de aquí.
export { inp, lblS };
export type { Equipo, VentaLite };
type Cliente = { nombre: string; email: string | null; telefono: string | null };

const norm = (s: string) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();

export function ProduccionBoard({ proyectos, equipo, clientes, ventas, isAdmin, defaultResp = "todos", recordatorios = {}, miId = null, conReaper = [] }: {
  proyectos: Proyecto[]; equipo: Equipo[]; clientes: Cliente[]; ventas: VentaLite[]; isAdmin: boolean; defaultResp?: string;
  /** MIS recordatorios (los de quien tiene la sesión abierta), por tarea. */
  recordatorios?: Record<string, MiRecordatorio>;
  /** Mi ficha del equipo: sirve para saber si una tarea ya es mía. */
  miId?: string | null;
  /** Proyectos con .rpp en disco (último escaneo): llevan el botón "Abrir en REAPER". */
  conReaper?: string[];
}) {
  const [q, setQ] = useState("");
  const [clase, setClase] = useState("todos");
  const [resp, setResp] = useState(defaultResp);
  const [tipoF, setTipoF] = useState("todos");
  const [verFin, setVerFin] = useState(false);
  const [creando, setCreando] = useState(false);
  const [vista, setVista] = useState<"tablero" | "calendario">("tablero");
  const [foco, setFoco] = useState<"todos" | "atrasados" | "semana">("todos");
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  // Si llegas desde una notificación, el tablero nace filtrado: ?buscar=FOLIO
  // abre ese proyecto, ?foco=atrasados|semana abre la lista que te avisó.
  const destacado = useDestacar();
  useEffect(() => {
    diag("tablero MONTADO (hidratacion lista)");
    const sp = new URLSearchParams(window.location.search);
    const b = sp.get("buscar");
    if (b) setQ(b);
    const f = sp.get("foco");
    if (f === "atrasados" || f === "semana") setFoco(f);
  }, []);

  // Estado optimista al arrastrar un proyecto entre columnas: se mueve al
  // instante y se guarda en segundo plano. Se reconcilia cuando el server
  // confirma (o si otro usuario lo movió por tiempo real).
  const [estadoLocal, setEstadoLocal] = useState<Record<string, string>>({});
  const router = useRouter();

  // Al llegar datos frescos, suelta los overrides que el server ya refleja
  // (mantiene los que aún no aterció para no "regresar" la tarjeta).
  useEffect(() => {
    setEstadoLocal((prev) => {
      const next: Record<string, string> = {};
      for (const id of Object.keys(prev)) {
        const p = proyectos.find((x) => x.id === id);
        if (p && p.estado !== prev[id]) next[id] = prev[id];
      }
      return next;
    });
  }, [proyectos]);

  const proyectosView = useMemo(
    () => proyectos.map((p) => (p.id in estadoLocal ? { ...p, estado: estadoLocal[p.id] } : p)),
    [proyectos, estadoLocal],
  );

  // El tiempo real del tablero lo cubre la suscripción global en AdminNav
  // (rt-panel), presente en todas las páginas del admin.

  // Mover un proyecto de etapa (drag & drop entre columnas). Optimista: la
  // tarjeta salta de columna al instante y se guarda en segundo plano.
  const moverProyecto = async (id: string, estado: string) => {
    const pr = proyectosView.find((x) => x.id === id);
    if (!pr || pr.estado === estado) return;
    setEstadoLocal((s) => ({ ...s, [id]: estado })); // instantáneo
    toast(`→ ${ESTADO_PROY_LABEL[estado]}`);
    try {
      const r = await fetch("/api/admin/proyectos", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, estado }),
      });
      if (!r.ok) throw new Error();
      router.refresh(); // reconcilia (el override se libera al llegar los datos)
    } catch {
      setEstadoLocal((s) => { const n = { ...s }; delete n[id]; return n; }); // revierte
      toast("⚠️ No se pudo mover el proyecto");
    }
  };

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return proyectosView.filter((p) => {
      if (clase !== "todos" && p.clase !== clase) return false;
      if (tipoF !== "todos" && p.tipo !== tipoF) return false;
      if (resp !== "todos" && !p.responsables.includes(resp) && p.responsable_id !== resp && !p.tareas.some((t) => t.responsable_id === resp)) return false;
      if (!term) return true;
      return (
        p.titulo.toLowerCase().includes(term) ||
        (p.contacto ?? "").toLowerCase().includes(term) ||
        (p.responsable ?? "").toLowerCase().includes(term) ||
        (p.folio ?? "").toLowerCase().includes(term)
      );
    });
  }, [proyectosView, q, clase, resp, tipoF]);

  const tiposDisponibles = useMemo(() => {
    const set = new Set<string>();
    for (const p of proyectos) if (p.tipo) set.add(p.tipo);
    return [...set].sort((a, b) => (TIPO_PROY_LABEL[a] ?? a).localeCompare(TIPO_PROY_LABEL[b] ?? b));
  }, [proyectos]);

  const cols = verFin ? [...COLS_BASE, ...COLS_FIN] : COLS_BASE;

  // KPIs
  const activos = list.filter((p) => !["cerrado", "cancelado"].includes(p.estado));
  // Misma regla que el aviso push de las mañanas (lib/vencimientos.ts): si el
  // tablero dijera 8 y la notificación 6, nadie sabría a cuál hacerle caso.
  const overdue = (p: Proyecto) => estaAtrasado(p.fecha_entrega, p.estado);
  const enSemana = (p: Proyecto) => {
    if (!p.fecha_entrega || ["entregado", "cerrado", "cancelado"].includes(p.estado)) return false;
    const d = (new Date(p.fecha_entrega + "T12:00:00").getTime() - Date.now()) / 86400000;
    return d >= 0 && d <= 7;
  };
  // Antigüedad: días desde que arrancó el reloj (la venta si hay, si no la creación).
  const masViejo = activos
    .filter((p) => p.estado !== "entregado")   // ya entregado = el reloj paró
    .reduce<{ p: Proyecto; edad: number } | null>((acc, p) => {
      const e = edadDe(p);
      return e !== null && (!acc || e > acc.edad) ? { p, edad: e } : acc;
    }, null);

  const kpis = [
    { label: "Activos", value: String(activos.length) },
    { label: "En producción", value: String(list.filter((p) => p.estado === "produccion").length) },
    { label: "Por entregar (7d)", value: String(activos.filter(enSemana).length) },
    { label: "Atrasados", value: String(activos.filter(overdue).length), amber: activos.some(overdue) },
    {
      label: masViejo ? `Más viejo: ${masViejo.p.titulo.slice(0, 18)}` : "Más viejo en curso",
      value: masViejo ? `${masViejo.edad}d` : "—",
      amber: !!masViejo && masViejo.edad >= EDAD_ALERTA,
    },
    ...(isAdmin ? [{ label: "Por cobrar", value: peso(list.reduce((a, p) => a + p.ventaSaldo, 0)) }] : []),
  ];

  // Foco rápido (atrasados / esta semana) aplicado a lo que se muestra
  const listaVista = foco === "atrasados" ? list.filter(overdue) : foco === "semana" ? list.filter(enSemana) : list;

  // Llegando con ?destacar=, los filtros se tocan SOLO si hace falta.
  //
  // Antes se abrían de par en par siempre, y eso te tiraba tu filtro de "mis
  // proyectos" cada vez que llegaba una notificación — perder tu vista de
  // trabajo es peor que el problema que resolvía. Ahora primero se mira: si lo
  // que te avisaron ya se ve con TUS filtros, no se toca nada. Solo cuando está
  // escondido (es de otra persona, o ya está entregado y esas columnas no se
  // muestran) se abren, porque si no aterrizas en una lista vacía.
  //
  // `listaVista` a propósito NO va en las dependencias: la decisión se toma una
  // vez, en el momento en que llega el aviso.
  useEffect(() => {
    if (!destacado) return;
    const seVe = listaVista.some(
      (p) => p.id === destacado || p.tareas.some((t) => t.id === destacado),
    );
    diag(`filtros: el destacado ${seVe ? "YA se ve (no se tocan)" : "estaba escondido (se abren)"}`);
    if (seVe) return;
    setResp("todos"); setClase("todos"); setTipoF("todos"); setFoco("todos"); setVerFin(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destacado]);
  const ordenarCol = (arr: Proyecto[]) =>
    [...arr].sort((a, b) =>
      (PRIOR_ORDER[a.prioridad] ?? 1) - (PRIOR_ORDER[b.prioridad] ?? 1) ||
      (a.fecha_entrega ?? "9999").localeCompare(b.fecha_entrega ?? "9999"));

  // Con el dedo, el tablero mide lo que la columna que tienes enfrente: no se
  // puede bajar por el hueco que deja una columna más larga de al lado.
  const boardRef = useRef<HTMLDivElement>(null);
  const alturaTablero = useAlturaColumnaActiva(boardRef, `${vista}|${cols.join()}|${listaVista.map((p) => p.id + p.estado).join()}`);

  const chip = (active: boolean) =>
    `px-3 py-1.5 rounded-full text-xs transition-colors ${active ? "bg-lgb-red text-white" : "bg-white/5 text-white/50 hover:text-white"}`;

  return (
    <div>
      {/* Datalist compartido para ligar una venta existente a un proyecto */}
      <datalist id="ventas-link-list">
        {ventas.map((v) => <option key={v.id} value={v.label} />)}
      </datalist>
      <datalist id="plataformas-list">{PLATAFORMAS.map((p) => <option key={p} value={p} />)}</datalist>

      {/* KPIs */}
      <div className={`grid grid-cols-2 gap-3 mb-5 ${isAdmin ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
        {kpis.map((k) => (
          <div key={k.label} className="bg-white/[0.03] border border-white/10 rounded-xl p-3.5">
            <p className={`text-xl font-coolvetica ${k.amber ? "text-amber-300" : ""}`}>{k.value}</p>
            <p className="text-white/40 text-[11px] mt-0.5 truncate" title={k.label}>{k.label}</p>
          </div>
        ))}
      </div>

      {/* Filtros + Nuevo */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…"
          className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-lgb-red flex-1 min-w-[160px]" />
        <button onClick={() => setClase("todos")} className={chip(clase === "todos")}>Todo</button>
        <button onClick={() => setClase("produccion")} className={chip(clase === "produccion")}>Producciones</button>
        <button onClick={() => setClase("interna")} className={chip(clase === "interna")}>Tareas</button>
        <button onClick={() => setFoco((v) => (v === "atrasados" ? "todos" : "atrasados"))} className={chip(foco === "atrasados")}>Atrasados</button>
        <button onClick={() => setFoco((v) => (v === "semana" ? "todos" : "semana"))} className={chip(foco === "semana")}>Esta semana</button>
        <select value={resp} onChange={(e) => setResp(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-lgb-red">
          <option value="todos" className="bg-lgb-dark">Todos los responsables</option>
          {equipo.map((e) => <option key={e.id} value={e.id} className="bg-lgb-dark">{e.nombre}</option>)}
        </select>
        <select value={tipoF} onChange={(e) => setTipoF(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-lgb-red">
          <option value="todos" className="bg-lgb-dark">Todos los tipos</option>
          {tiposDisponibles.map((t) => <option key={t} value={t} className="bg-lgb-dark">{TIPO_PROY_LABEL[t] ?? t}</option>)}
        </select>
        <button onClick={() => setVerFin((v) => !v)} className={chip(verFin)}>Ver terminados</button>
        <div className="flex items-center gap-0.5 bg-white/5 rounded-full p-0.5 ml-auto">
          <button onClick={() => setVista("tablero")} className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs ${vista === "tablero" ? "bg-lgb-red text-white" : "text-white/50 hover:text-white"}`}><LayoutGrid size={13} /> Tablero</button>
          <button onClick={() => setVista("calendario")} className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs ${vista === "calendario" ? "bg-lgb-red text-white" : "text-white/50 hover:text-white"}`}><CalendarDays size={13} /> Calendario</button>
        </div>
        <button onClick={() => setCreando((v) => !v)}
          className="flex items-center gap-1.5 bg-lgb-red text-white px-4 py-1.5 rounded-full text-sm font-medium hover:bg-red-700">
          <Plus size={15} /> Nuevo
        </button>
      </div>

      {creando && <NuevoProyecto equipo={equipo} clientes={clientes} onClose={() => setCreando(false)} />}

      {vista === "calendario" ? (
        <CalendarioProduccion proyectos={listaVista} resp={resp} />
      ) : (
        // Con el dedo (celular / iPad) las columnas van imantadas: un deslizón
        // = un estado, y snap-always evita que un deslizón fuerte se brinque
        // varias. Con ratón se deja libre, porque ahí se arrastran tarjetas
        // entre columnas y el imán pelearía con el auto-scroll del arrastre.
        // Y el alto sigue a la columna imantada (useAlturaColumnaActiva): las
        // columnas miden su propio contenido (items-start) y lo que sobre de
        // las vecinas se recorta. Sin transición de alto: animarlo mientras el
        // imán acomoda la columna hacía que la página se moviera raro.
        <div ref={boardRef} style={alturaTablero ? { height: alturaTablero } : undefined}
          className="flex gap-3 overflow-x-auto pb-3 overscroll-x-contain pointer-coarse:snap-x pointer-coarse:snap-mandatory pointer-coarse:items-start pointer-coarse:overflow-y-hidden">
          {cols.map((estado) => {
            const items = ordenarCol(listaVista.filter((p) => p.estado === estado));
            return (
              <div key={estado}
                onDragOver={(e) => { e.preventDefault(); if (dragOverCol !== estado) setDragOverCol(estado); }}
                onDragLeave={() => setDragOverCol((c) => (c === estado ? null : c))}
                onDrop={(e) => { e.preventDefault(); setDragOverCol(null); const id = e.dataTransfer.getData("text/plain"); if (id) moverProyecto(id, estado); }}
                className={`shrink-0 w-72 max-sm:pointer-coarse:w-full rounded-xl p-1 transition-colors pointer-coarse:snap-start pointer-coarse:snap-always ${dragOverCol === estado ? "bg-lgb-red/5 ring-1 ring-lgb-red/30" : ""}`}>
                <div className="flex items-center justify-between mb-2 px-1">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${ESTADO_COLOR[estado]}`}>{ESTADO_PROY_LABEL[estado]}</span>
                  <span className="text-white/30 text-xs">{items.length}</span>
                </div>
                <div className="flex flex-col gap-2">
                  {items.map((p) => (
                    <ProyectoCard key={p.id} p={p} equipo={equipo} ventas={ventas} isAdmin={isAdmin} overdue={overdue(p)} recordatorios={recordatorios} destacado={destacado} miId={miId} reaper={conReaper.includes(p.id)} />
                  ))}
                  {items.length === 0 && <p className="text-white/20 text-xs text-center py-6 border border-dashed border-white/8 rounded-xl">—</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {listaVista.length === 0 && (
        <p className="text-white/40 text-sm text-center py-10">
          {foco === "atrasados" ? "🎉 Nada atrasado, todo al día." : foco === "semana" ? "Nada por entregar esta semana." : "Aún no hay proyectos. Crea el primero con “Nuevo” ↗"}
        </p>
      )}
    </div>
  );
}

// ── Vista de calendario (proyectos y tareas por fecha) ────────────────────────
type CalEv = {
  key: string; fecha: string; titulo: string; tarea: boolean; hecho?: boolean; responsable: string | null; tipo: string | null; plataforma: string | null;
  /** De qué proyecto es: en las tareas y pasos es lo que se lee abajo del título; todo abre su proyecto. */
  proyectoId: string; proyecto: string; folio: string | null;
};

/** Lo que sale al dejar el mouse encima: qué es, de qué proyecto y quién. */
function tituloCompleto(e: CalEv): string {
  const pro = e.tarea ? ` · ${e.folio ? e.folio + " " : ""}${e.proyecto}` : "";
  return `${e.titulo}${pro}${e.responsable ? " · " + e.responsable : ""}`;
}

function CalendarioProduccion({ proyectos, resp }: { proyectos: Proyecto[]; resp: string }) {
  const hoyD = new Date();
  const [ref, setRef] = useState({ y: hoyD.getFullYear(), m: hoyD.getMonth() });
  const [diaSel, setDiaSel] = useState<string | null>(null);
  const dateOf = (p: Proyecto) => (esContenidoPub(p.tipo) ? p.fecha_publicacion : p.fecha_entrega);

  const eventos = useMemo(() => {
    const out: CalEv[] = [];
    for (const p of proyectos) {
      const pd = dateOf(p);
      const dePro = { proyectoId: p.id, proyecto: p.titulo, folio: p.folio };
      if (pd && (resp === "todos" || p.responsables.includes(resp) || p.responsable_id === resp)) {
        out.push({ key: "p" + p.id, fecha: pd, titulo: p.titulo, tarea: false, responsable: p.responsable, tipo: p.tipo, plataforma: p.plataforma, ...dePro });
      }
      for (const t of p.tareas) {
        if (t.fecha && (resp === "todos" || t.responsable_id === resp)) {
          out.push({ key: "t" + t.id, fecha: t.fecha, titulo: t.titulo, tarea: true, hecho: t.hecho, responsable: t.responsable, tipo: p.tipo, plataforma: null, ...dePro });
        }
        // Pasos de un tema de EP/álbum con día: "Mezclar · LA KHABALAH".
        if (!t.es_cancion) continue;
        for (const st of t.subtareas) {
          if (st.fecha && (resp === "todos" || st.responsable_id === resp)) {
            out.push({ key: "s" + st.id, fecha: st.fecha, titulo: `${st.titulo} · ${t.titulo}`, tarea: true, hecho: st.hecho, responsable: st.responsable, tipo: p.tipo, plataforma: null, ...dePro });
          }
        }
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyectos, resp]);

  const porFecha = useMemo(() => {
    const map = new Map<string, CalEv[]>();
    for (const e of eventos) { const arr = map.get(e.fecha) ?? []; arr.push(e); map.set(e.fecha, arr); }
    return map;
  }, [eventos]);

  const hoyStr = hoyD.toISOString().slice(0, 10);
  const en7 = new Date(hoyD.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const semana = eventos.filter((e) => e.fecha >= hoyStr && e.fecha <= en7).sort((a, b) => a.fecha.localeCompare(b.fecha));

  const first = new Date(ref.y, ref.m, 1);
  const daysInMonth = new Date(ref.y, ref.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const iso = (day: number) => `${ref.y}-${String(ref.m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const mesNombre = first.toLocaleDateString("es-MX", { month: "long", year: "numeric" });
  const prev = () => setRef((r) => { const d = new Date(r.y, r.m - 1, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const next = () => setRef((r) => { const d = new Date(r.y, r.m + 1, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const dow = ["D", "L", "M", "M", "J", "V", "S"];
  const chipCls = (e: CalEv) => e.tarea
    ? (e.hecho ? "bg-white/5 text-white/30 line-through" : "bg-white/10 text-white/70")
    : (esContenido(e.tipo) ? "bg-pink-500/15 text-pink-200" : "bg-lgb-red/15 text-red-200");

  return (
    <div>
      {semana.length > 0 && (
        <div className="mb-4 rounded-xl border border-white/8 bg-white/[0.03] p-4">
          <p className="text-[10px] text-white/30 uppercase tracking-wider mb-2">Esta semana · {semana.length}</p>
          <div className="flex flex-col gap-1.5">
            {semana.slice(0, 10).map((e) => (
              <Link key={e.key} href={`/admin/proyectos/${e.proyectoId}`} title={tituloCompleto(e)}
                className="-mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-0.5 text-xs transition-colors hover:bg-white/[0.05]">
                <span className="text-white/40 w-12 shrink-0">{fechaCorta(e.fecha)}</span>
                {/* En celular el proyecto va abajo (si no, se corta); en pantalla grande, al lado. */}
                <span className="min-w-0 flex-1 sm:truncate">
                  <span className={`block truncate sm:inline ${e.hecho ? "text-white/30 line-through" : "text-white/80"}`}>{e.tarea ? "• " : ""}{e.titulo}</span>
                  {e.tarea && <span className="block truncate pl-2.5 text-[11px] text-white/40 sm:inline sm:pl-0 sm:text-xs"><span className="hidden sm:inline"> · </span>{e.proyecto}</span>}
                </span>
                {e.plataforma && <span className="px-1.5 rounded-full bg-pink-500/15 text-pink-300 text-[10px] shrink-0">{e.plataforma}</span>}
                {e.responsable && <span className="text-white/30 text-[10px] shrink-0">{e.responsable.split(" ")[0]}</span>}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between mb-3">
        <button onClick={prev} className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/5"><ChevronLeft size={18} /></button>
        <span className="font-coolvetica text-lg capitalize">{mesNombre}</span>
        <button onClick={next} className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/5"><ChevronRight size={18} /></button>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {dow.map((d, i) => <div key={i} className="text-center text-[10px] text-white/30 py-1">{d}</div>)}
        {cells.map((day, i) => {
          if (day === null) return <div key={i} />;
          const ds = iso(day);
          const items = porFecha.get(ds) ?? [];
          const esHoy = ds === hoyStr;
          return (
            <div key={i} onClick={() => setDiaSel((d) => (d === ds ? null : ds))}
              className={`min-h-[74px] rounded-lg border p-1 cursor-pointer transition-colors ${diaSel === ds ? "border-lgb-red ring-1 ring-lgb-red/40" : esHoy ? "border-lgb-red/50 bg-lgb-red/5" : "border-white/8 bg-white/[0.02] hover:border-white/20"}`}>
              <p className={`text-[10px] mb-0.5 ${esHoy ? "text-lgb-red font-medium" : "text-white/40"}`}>{day}</p>
              <div className="flex flex-col gap-0.5">
                {items.slice(0, 3).map((e) => (
                  <span key={e.key} title={tituloCompleto(e)}
                    className={`flex min-w-0 flex-col text-[9px] leading-tight px-1 py-0.5 rounded ${chipCls(e)}`}>
                    <span className="truncate">{e.tarea ? "• " : ""}{e.titulo}</span>
                    {e.tarea && <span className="truncate text-[8px] opacity-60">{e.proyecto}</span>}
                  </span>
                ))}
                {items.length > 3 && <span className="text-[9px] text-white/30 pl-1">+{items.length - 3}</span>}
              </div>
            </div>
          );
        })}
      </div>

      {diaSel && (
        <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium capitalize">{new Date(diaSel + "T12:00:00").toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })}</p>
            <button onClick={() => setDiaSel(null)} className="text-white/40 hover:text-white"><X size={16} /></button>
          </div>
          {(porFecha.get(diaSel) ?? []).length === 0 ? (
            <p className="text-white/30 text-sm">Nada agendado este día.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {(porFecha.get(diaSel) ?? []).map((e) => (
                <Link key={e.key} href={`/admin/proyectos/${e.proyectoId}`} title={`Abrir ${e.folio ? e.folio + " · " : ""}${e.proyecto}`}
                  className="-mx-2 flex items-center gap-2 rounded-lg px-2 py-1 text-sm transition-colors hover:bg-white/[0.05]">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${e.tarea ? "bg-white/40" : esContenido(e.tipo) ? "bg-pink-400" : "bg-lgb-red"}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate ${e.hecho ? "text-white/30 line-through" : "text-white/80"}`}>{e.titulo}</span>
                    {e.tarea && (
                      <span className="block truncate text-[11px] text-white/40">
                        {e.folio && <span className="tabular-nums text-white/30">{e.folio} · </span>}{e.proyecto}
                      </span>
                    )}
                  </span>
                  <span className="text-white/30 text-[11px] shrink-0">{e.tarea ? "tarea" : "proyecto"}</span>
                  {e.plataforma && <span className="px-1.5 rounded-full bg-pink-500/15 text-pink-300 text-[11px] shrink-0">{e.plataforma}</span>}
                  {e.responsable && <span className="text-white/40 text-xs shrink-0">{e.responsable.split(" ")[0]}</span>}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="text-white/30 text-[11px] mt-3">📅 Proyectos (por publicación/entrega) y tareas (•) con fecha, también los pasos de cada tema de un EP o álbum. Abajo de cada tarea va su proyecto. Toca un día para ver el detalle y toca un renglón para abrir su proyecto.</p>
    </div>
  );
}

// ── Tarjeta de proyecto ───────────────────────────────────────────────────────
function ProyectoCard({ p, equipo, ventas, isAdmin, overdue, recordatorios, destacado, miId, reaper }: {
  p: Proyecto; equipo: Equipo[]; ventas: VentaLite[]; isAdmin: boolean; overdue: boolean;
  recordatorios: Record<string, MiRecordatorio>;
  miId: string | null;
  /** Id (de proyecto o de tarea) al que hay que llevar a la persona, si llegó desde un aviso. */
  destacado: string | null;
  /** Tiene .rpp en disco: lleva el botón para abrirlo en REAPER. */
  reaper: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nuevaTarea, setNuevaTarea] = useState("");
  const [nuevaTareaResp, setNuevaTareaResp] = useState("");
  const [modalTareaId, setModalTareaId] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [pf, setPf] = useState({ fecha: hoy(), monto: "", medio: "" });
  const [ef, setEf] = useState({
    titulo: p.titulo, clase: p.clase, tipo: p.tipo ?? "", responsable_id: p.responsable_id ?? "", responsables: p.responsables ?? [],
    prioridad: p.prioridad, fecha_entrega: p.fecha_entrega ?? "", brief: p.brief ?? "",
    entregable_url: p.entregable_url ?? "", notas: p.notas ?? "", venta_id: p.venta_id ?? "",
    tonalidad: p.tonalidad ?? "", bpm: p.bpm != null ? String(p.bpm) : "", compas: p.compas ?? "",
    plataforma: p.plataforma ?? "", fecha_publicacion: p.fecha_publicacion ?? "", link_post: p.link_post ?? "",
  });
  const [ventaInput, setVentaInput] = useState(ventas.find((v) => v.id === p.venta_id)?.label ?? "");
  const onVenta = (val: string) => {
    setVentaInput(val);
    const m = ventas.find((v) => v.label === val);
    setEf((s) => ({ ...s, venta_id: m ? m.id : "" }));
  };

  const [optDone, setOptDone] = useState<Record<string, boolean>>({});
  const [optVisible, setOptVisible] = useState<Record<string, boolean>>({});
  useEffect(() => { setOptVisible({}); }, [p.tareas]); // reconcilia con datos frescos
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const taskDone = (t: ProyectoTarea) => (t.id in optDone ? optDone[t.id] : t.hecho);
  const visibleOf = (t: ProyectoTarea) => (t.id in optVisible ? optVisible[t.id] : t.visible_cliente);
  const hechas = p.tareas.filter(taskDone).length;
  const fEntrega = fechaCorta(p.fecha_entrega);
  // Solo tiene sentido para lo que sigue abierto: lo entregado ya paró el reloj.
  const edad = ["entregado", "cerrado", "cancelado"].includes(p.estado) ? null : edadDe(p);

  // Orden optimista de tareas: al arrastrar se refleja al instante y se guarda en
  // segundo plano; cuando el server vuelve a mandar datos, se reconcilia.
  const [ordenLocal, setOrdenLocal] = useState<string[] | null>(null);
  useEffect(() => { setOrdenLocal(null); }, [p.tareas]);
  const manuales = ordenLocal
    ? (ordenLocal.map((id) => p.tareas.find((t) => t.id === id)).filter(Boolean) as ProyectoTarea[])
    : p.tareas;

  // Acomodo automatico: lo palomeado se va al final (ver tareas/auto-orden.ts).
  // Usa taskDone, el valor optimista, para que la tarea baje al instante.
  const [autoOrden, setAutoOrden] = useAutoOrden();
  const tareas = autoOrden ? acomodarPendientesPrimero(manuales, taskDone) : manuales;

  // Arrastre de tareas (dnd-kit). Mientras se arrastra una tarea, se desactiva el
  // arrastre nativo de la tarjeta para que no se muevan las dos cosas a la vez.
  // Ratón: arranca al mover 5px. Táctil (iPad): mantén presionado ~180ms y
  // arrastra (así el scroll normal sigue funcionando). Estilo Notion móvil.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  );
  const onDragEndTarea = (e: DragEndEvent) => {
    const activeId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : null;
    if (!overId || activeId === overId) return;
    // Sobre el orden MANUAL, que es el que se guarda y el que ve el cliente.
    const ids = manuales.map((t) => t.id);
    const from = ids.indexOf(activeId);
    const to = ids.indexOf(overId);
    if (from < 0 || to < 0) return;
    const nuevo = arrayMove(ids, from, to);
    setOrdenLocal(nuevo); // instantáneo
    fetch("/api/admin/proyecto-tareas", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orden_ids: nuevo }) })
      .catch(() => toast("⚠️ No se pudo guardar el orden"));
  };

  const api = async (method: string, body: Record<string, unknown>, url = "/api/admin/proyectos") => {
    setBusy(true);
    try {
      const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (r.ok) {
        // Al editar: dice si el nombre se propagó y pregunta por la carpeta de REAPER.
        void atenderRespuesta(r);
        router.refresh();
      }
      return r.ok;
    } catch { return false; }
    finally { setBusy(false); }
  };

  const mover = (estado: string) => api("PATCH", { id: p.id, estado });
  const nuevaRonda = async () => {
    if (await api("PATCH", { id: p.id, nueva_ronda: true })) toast(`🔄 Ronda de revisión ${p.revisionActual + 1}`);
  };
  const guardarEdit = async () => { if (await api("PATCH", { id: p.id, ...ef })) { setEditing(false); toast("✓ Guardado"); } };
  // El borrado vive en ConfirmCascadeDialog (abajo): la misma ventana que la
  // página del proyecto, que dice qué se va con él y deja elegir venta,
  // contrato y Drive. Antes aquí sólo se preguntaba "¿Eliminar?" y todo eso
  // quedaba suelto.
  const toggleTarea = (t: ProyectoTarea) => {
    const nuevo = !taskDone(t);
    setOptDone((o) => ({ ...o, [t.id]: nuevo })); // UI optimista: se voltea al instante
    fetch("/api/admin/proyecto-tareas", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: t.id, hecho: nuevo }) })
      .then((r) => {
        if (!r.ok) throw new Error();
        // Si con esto ya sólo falta subir a Drive, se abre el cuadro de entrega.
        void atenderRespuesta(r);
        if (refreshTimer.current) clearTimeout(refreshTimer.current);
        refreshTimer.current = setTimeout(() => router.refresh(), 900); // reconcilia progreso sin bloquear los clics rápidos
      })
      .catch(() => { setOptDone((o) => ({ ...o, [t.id]: !nuevo })); toast("⚠️ No se pudo guardar"); });
  };
  const borrarTarea = (t: ProyectoTarea) => api("DELETE", { id: t.id }, "/api/admin/proyecto-tareas");
  const toggleVisible = (t: ProyectoTarea) => {
    const nuevo = !visibleOf(t);
    setOptVisible((o) => ({ ...o, [t.id]: nuevo })); // el ojito cambia al instante
    toast(nuevo ? "Visible al cliente" : "Oculta al cliente");
    fetch("/api/admin/proyecto-tareas", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: t.id, visible_cliente: nuevo }) })
      .then((r) => { if (!r.ok) throw new Error(); })
      .catch(() => { setOptVisible((o) => ({ ...o, [t.id]: !nuevo })); toast("⚠️ No se pudo guardar"); });
  };
  const addTarea = async () => {
    const titulo = nuevaTarea.trim();
    if (!titulo) return;
    if (await api("POST", { proyecto_id: p.id, titulo, responsable_id: nuevaTareaResp || null }, "/api/admin/proyecto-tareas")) setNuevaTarea("");
  };
  const modalTarea = modalTareaId ? p.tareas.find((t) => t.id === modalTareaId) ?? null : null;
  // La entrega que va corriendo, a la vista sin desplegar la tarjeta.
  const entregaEnCurso = p.tareas.find((t) => t.entrega?.jobs.length)?.entrega ?? null;

  // Llegaste aquí desde un aviso: la tarjeta se despliega sola para que la tarea
  // quede a la vista, resaltada y EN SU CONTEXTO.
  //
  // A propósito NO se abre su ventana: llegar de una notificación y aterrizar
  // dentro de un modal te tapa el proyecto y no te deja ver de qué venía. Se te
  // ubica dónde está; abrirla es tu decisión, a un toque.
  const esteProyecto = destacado === p.id;
  const tareaDestacada = destacado && p.tareas.some((t) => t.id === destacado) ? destacado : null;
  useEffect(() => {
    if (!esteProyecto && !tareaDestacada) return;
    setOpen(true);
  }, [esteProyecto, tareaDestacada]);
  const registrarPago = async () => {
    if (!(Number(pf.monto) > 0)) return;
    if (await api("POST", { venta_id: p.venta_id, fecha: pf.fecha, monto_mxn: pf.monto, medio_pago: pf.medio }, "/api/admin/pagos")) setPaying(false);
  };

  return (
    <div
      data-destacar-id={p.id}
      className={`rounded-xl border bg-white/[0.03] ${open || editing || confirming ? "border-lgb-red/40" : "border-white/8"} ${esteProyecto ? "arido-destacado" : ""}`}>
      <div className="p-3 cursor-grab active:cursor-grabbing"
        draggable
        onDragStart={(e) => { e.dataTransfer.setData("text/plain", p.id); e.dataTransfer.effectAllowed = "move"; }}>
        <div className="flex items-start gap-2">
          <span className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${PRIOR_DOT[p.prioridad] ?? "bg-white/30"}`} title={`Prioridad ${PRIORIDAD_LABEL[p.prioridad]}`} />
          <div className="min-w-0 flex-1">
            <Link
              href={`/admin/proyectos/${p.id}`}
              onClick={(e) => e.stopPropagation()}
              className="text-sm font-medium leading-tight hover:text-lgb-red hover:underline underline-offset-2 transition-colors block truncate"
            >
              {p.titulo}
            </Link>
            <div className="flex items-center gap-2 mt-1 flex-wrap text-[10px] text-white/40">
              {p.clase === "interna"
                ? <span className="px-1.5 py-0.5 rounded-full bg-white/5 text-white/50">{p.tipo ? (TIPO_PROY_LABEL[p.tipo] ?? p.tipo) : "Tarea"}</span>
                : p.tipo && <span className="px-1.5 py-0.5 rounded-full bg-white/5 text-white/50">{TIPO_PROY_LABEL[p.tipo] ?? p.tipo}</span>}
              {p.contacto && <span>· {p.contacto}</span>}
            </div>
          </div>
          {reaper && <AbrirReaper proyectoId={p.id} />}
          <button onClick={() => setOpen((o) => !o)} className="text-white/30 hover:text-white shrink-0">
            <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </div>

        {p.acuerdo_pendiente && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-2.5 py-1.5 text-[11px] text-amber-200">
            <FileSignature size={12} className="shrink-0" />
            <span className="flex-1 leading-snug">Esperando la firma del acuerdo. El anticipo puede estar pagado, pero la producción no arranca hasta que firme.</span>
            {isAdmin && (
              <button
                disabled={busy}
                onClick={() => { if (confirm("¿Arrancar SIN que el cliente haya firmado el acuerdo? Queda registrado en la bitácora.")) void api("PATCH", { id: p.id, liberar_sin_firma: true }); }}
                className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-[10px] text-white/80 hover:bg-white/20 cursor-pointer disabled:opacity-50"
              >
                Liberar sin firma
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 mt-2 flex-wrap text-[10px]">
          {p.responsablesNombres.length > 0 && <span className="text-white/50">{p.responsablesNombres.map((n) => n.split(" ")[0]).join(" · ")}</span>}
          {isAdmin && p.ventaSaldo > 0.5 && <span className="text-amber-300 flex items-center gap-0.5"><CircleDollarSign size={11} /> {peso(p.ventaSaldo)}</span>}
          {fEntrega && <span className={`flex items-center gap-0.5 ${overdue ? "text-red-400" : "text-white/40"}`}><CalendarClock size={11} /> {fEntrega}</span>}
          {edad !== null && (
            <span
              className={`flex items-center gap-0.5 ${edad >= EDAD_ALERTA ? "text-red-400" : edad >= EDAD_AVISO ? "text-amber-300" : "text-white/40"}`}
              title={`Lleva ${edad} días abierto ${p.fechaVenta ? "desde la venta" : "desde que se creó"}`}
            >
              <Hourglass size={11} /> {edad}d
            </span>
          )}
          {p.tareas.length > 0 && <span className="text-white/40">✓ {hechas}/{p.tareas.length}</span>}
          {entregaEnCurso && !open && <EntregaEstado e={entregaEnCurso} saldo={isAdmin ? p.ventaSaldo : null} />}
          {p.revisionActual > 0 && (
            <span className="text-amber-300 flex items-center gap-0.5" title={`Ronda de revisión ${p.revisionActual}`}>
              🔄 Rev {p.revisionActual} · {p.tareas.filter((t) => t.revision === p.revisionActual).length} cambios
            </span>
          )}
        </div>

        {p.tareas.length > 0 && (
          <div className="flex items-center gap-2 mt-1.5" title={`Avance: ${p.progreso}%`}>
            <div className="h-1.5 flex-1 rounded-full bg-white/8 overflow-hidden">
              <div className={`h-full rounded-full transition-all ${p.progreso === 100 ? "bg-green-400" : "bg-lgb-red"}`} style={{ width: `${p.progreso}%` }} />
            </div>
            <span className="text-[10px] text-white/50 shrink-0 tabular-nums">{p.progreso}%</span>
          </div>
        )}

        <select value={p.estado} disabled={busy} onChange={(e) => mover(e.target.value)}
          className={`mt-2 w-full text-[11px] rounded-lg border-0 px-2 py-1 cursor-pointer focus:outline-none ${ESTADO_COLOR[p.estado]}`}>
          {ESTADOS_PROY.map((s) => <option key={s} value={s} className="bg-lgb-dark text-white">{ESTADO_PROY_LABEL[s]}</option>)}
        </select>
      </div>

      {open && !editing && (
        <div className="border-t border-white/8 px-3 py-3 space-y-2.5">
          {p.clase === "produccion" && !esContenido(p.tipo) && p.estado === "revision" && (
            <button onClick={nuevaRonda} disabled={busy}
              className="flex items-center gap-1.5 text-[11px] text-amber-300/90 hover:text-amber-200 border border-amber-400/25 hover:border-amber-400/50 rounded-lg px-2.5 py-1 disabled:opacity-50">
              🔄 {p.revisionActual === 0 ? "Abrir ronda de revisión" : `Nueva ronda de revisión (R${p.revisionActual + 1})`}
            </button>
          )}
          {p.brief && (
            <p className="text-xs text-white/60 break-words">
              <span className="text-white/30">Brief:</span>{" "}
              {/^https?:\/\//i.test(p.brief) ? (
                <a href={p.brief} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:underline break-all">{p.brief}</a>
              ) : p.brief}
            </p>
          )}
          {isAdmin && p.ventaTotal > 0 && (
            <p className="text-xs text-white/60">
              <span className="text-white/30">Dinero:</span> {peso(p.ventaTotal)}
              {p.ventaSinPagos
                ? <span className="text-amber-300" title="No hay ningún pago registrado. El panel lo da por cobrado, pero la entrega al cliente lo cuenta como que falta todo."> · sin pago registrado</span>
                : p.ventaSaldo > 0.5 ? <span className="text-amber-300"> · saldo {peso(p.ventaSaldo)}</span> : <span className="text-green-300"> · pagado</span>}
            </p>
          )}
          {isAdmin && p.venta_id && (p.ventaSaldo > 0.5 || p.ventaSinPagos) && (
            paying ? (
              <div className="flex flex-wrap items-end gap-1.5">
                <input type="date" value={pf.fecha} onChange={(e) => setPf((s) => ({ ...s, fecha: e.target.value }))} className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-lgb-red" />
                <input type="number" step="any" value={pf.monto} onChange={(e) => setPf((s) => ({ ...s, monto: e.target.value }))} placeholder="monto" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white w-20 focus:outline-none focus:ring-1 focus:ring-lgb-red" />
                <input value={pf.medio} onChange={(e) => setPf((s) => ({ ...s, medio: e.target.value }))} placeholder="medio" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white w-20 focus:outline-none focus:ring-1 focus:ring-lgb-red" />
                <button onClick={registrarPago} disabled={busy} className="bg-lgb-red text-white px-2.5 py-1 rounded-lg text-xs font-medium disabled:opacity-50">Guardar</button>
                <button onClick={() => setPaying(false)} className="text-white/40 text-xs px-1">✕</button>
              </div>
            ) : (
              <button onClick={() => { setPaying(true); setPf({ fecha: hoy(), monto: String(Math.round(p.ventaSinPagos ? p.ventaTotal : p.ventaSaldo)), medio: "" }); }}
                className="flex items-center gap-1 text-[11px] text-lgb-red hover:underline">
                <CircleDollarSign size={12} /> Registrar pago
              </button>
            )
          )}
          {p.entregable_url && (
            <a href={p.entregable_url} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-300 hover:underline break-all">📁 Entregables</a>
          )}
          {p.drive_folder_id && (
            <a href={`https://drive.google.com/drive/folders/${p.drive_folder_id}`} target="_blank" rel="noopener noreferrer" className="block text-xs text-blue-300 hover:underline break-all">📂 Archivos del cliente (Drive)</a>
          )}
          {esContenidoPub(p.tipo) && (p.plataforma || p.fecha_publicacion || p.link_post) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {p.plataforma && <span className="px-1.5 py-0.5 rounded-full bg-pink-500/15 text-pink-300">{p.plataforma}</span>}
              {p.fecha_publicacion && <span className="text-white/50">📅 publica {fechaCorta(p.fecha_publicacion)}</span>}
              {p.link_post && <a href={p.link_post} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:underline">🔗 ver post</a>}
            </div>
          )}
          {p.metricas && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-white/55 bg-white/[0.03] border border-white/8 rounded-lg px-2.5 py-1.5">
              <span className="text-white/35">Métricas reales:</span>
              {p.metricas.reproducciones > 0 && <span title="Reproducciones">▶️ {p.metricas.reproducciones.toLocaleString("es-MX")}</span>}
              <span title="Me gusta">❤️ {p.metricas.likes.toLocaleString("es-MX")}</span>
              <span title="Comentarios">💬 {p.metricas.comentarios.toLocaleString("es-MX")}</span>
              {p.metricas.compartidos > 0 && <span title="Compartidos">🔁 {p.metricas.compartidos.toLocaleString("es-MX")}</span>}
              {p.metricas.guardados > 0 && <span title="Guardados">🔖 {p.metricas.guardados.toLocaleString("es-MX")}</span>}
            </div>
          )}
          {esContenidoPub(p.tipo) && p.link_post && !p.metricas && (
            <p className="text-[10px] text-white/25">Métricas: se ligan solas tras la sincronización de Analítica.</p>
          )}

          {/* Checklist */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <p className="text-[10px] text-white/30 uppercase tracking-wider">Tareas</p>
              <AutoOrdenToggle activo={autoOrden} onChange={setAutoOrden} />
            </div>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEndTarea}>
              <SortableContext items={tareas.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                <div className="space-y-1">
                  {tareas.map((t) => {
                    const subDone = t.subtareas.filter((s) => s.hecho).length;
                    const esRev = t.revision > 0;
                    return (
                      <SortableTarea key={t.id} id={t.id} disabled={autoOrden}>
                        {(h) => (
                          <>
                          <div data-destacar-id={t.id}
                            className={`flex items-center gap-1.5 group ${destacado === t.id ? "arido-destacado" : ""}`}>
                            {/* Gripcito: arrastra para reordenar (el orden que ve el cliente).
                                Con el acomodo automatico no hay nada que arrastrar. */}
                            {!autoOrden && (
                              <span ref={h.setActivatorNodeRef} {...h.attributes} {...h.listeners}
                                title="Arrastra para reordenar"
                                className="touch-none cursor-grab active:cursor-grabbing text-white/25 hover:text-white/60 shrink-0 -ml-1 py-1 pr-1">
                                <GripVertical size={14} />
                              </span>
                            )}
                            <button onClick={() => toggleTarea(t)}
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${taskDone(t) ? "bg-green-500/30 border-green-400/50" : "border-white/20"}`}>
                              {taskDone(t) && <Check size={11} className="text-green-300" />}
                            </button>
                            <button onClick={() => setModalTareaId(t.id)} className={`text-xs flex-1 text-left hover:text-white truncate ${taskDone(t) ? "text-white/30 line-through" : esRev ? "text-amber-300/90" : "text-white/70"}`}>
                              {esRev && <span className="text-[9px] font-bold text-amber-400 bg-amber-400/15 border border-amber-400/30 rounded-full px-1.5 mr-1 align-middle">R{t.revision}</span>}
                              {t.titulo}
                              {t.subtareas.length > 0 && <span className="text-white/30 ml-1">({subDone}/{t.subtareas.length})</span>}
                              {t.notas && <span className="text-white/25 ml-1">📝</span>}
                            </button>
                            {t.entrega && <EntregaEstado e={t.entrega} titulo={t.titulo} saldo={isAdmin ? p.ventaSaldo : null} />}
                            {/* Mi campanita: solo la ve quien puso el recordatorio. */}
                            {recordatorios[t.id] && (
                              <span
                                title={`Te recuerdo el ${fechaLarga(recordatorios[t.id].recordar_at)}`}
                                className={`shrink-0 flex items-center gap-0.5 text-[9px] ${
                                  recordatorios[t.id].enviado_at ? "text-white/25" : estaVencido(recordatorios[t.id]) ? "text-red-300" : "text-amber-300"
                                }`}>
                                <Bell size={10} /> {soloHora(recordatorios[t.id].recordar_at)}
                              </span>
                            )}
                            {t.metricas && t.metricas.reproducciones > 0 && <span className="text-[9px] text-white/40 shrink-0" title="Reproducciones">▶️{t.metricas.reproducciones.toLocaleString("es-MX")}</span>}
                            {t.fecha && <span className={`text-[9px] shrink-0 ${!t.hecho && t.fecha < hoy() ? "text-red-300" : "text-white/30"}`}>{fechaCorta(t.fecha)}</span>}
                            {t.responsable && <span className="text-[9px] text-white/30 shrink-0">{t.responsable.split(" ")[0]}</span>}
                            {/* Visible al cliente (solo producciones reales, no beats de catálogo ni contenido) */}
                            {p.clase === "produccion" && !esContenido(p.tipo) && (
                              <button onClick={() => toggleVisible(t)} title={visibleOf(t) ? "Visible al cliente — clic para ocultar" : "Oculta al cliente — clic para mostrar"}
                                className={`shrink-0 ${visibleOf(t) ? "text-lgb-red/70 hover:text-lgb-red" : "text-white/20 hover:text-white/50"}`}>
                                {visibleOf(t) ? <Eye size={12} /> : <EyeOff size={12} />}
                              </button>
                            )}
                            <button onClick={() => borrarTarea(t)} className="text-white/20 hover:text-red-300 opacity-0 group-hover:opacity-100 shrink-0"><X size={12} /></button>
                          </div>
                          {/* Tema de EP/álbum: el siguiente paso a la vista; los demás, desplegando. */}
                          {t.es_cancion && <PasosDelTema tarea={t} onAbrir={() => setModalTareaId(t.id)} chico />}
                          </>
                        )}
                      </SortableTarea>
                    );
                  })}
                </div>
              </SortableContext>
            </DndContext>
            <div className="flex gap-1.5 mt-2">
              <input value={nuevaTarea} onChange={(e) => setNuevaTarea(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTarea()}
                placeholder="+ agregar tarea" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white placeholder-white/25 focus:outline-none focus:ring-1 focus:ring-lgb-red flex-1 min-w-0" />
              <select value={nuevaTareaResp} onChange={(e) => setNuevaTareaResp(e.target.value)} title="Asignar a"
                className="bg-white/5 border border-white/10 rounded-lg px-1.5 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-lgb-red max-w-[80px]">
                <option value="" className="bg-lgb-dark">—</option>
                {equipo.map((m) => <option key={m.id} value={m.id} className="bg-lgb-dark">{m.nombre.split(" ")[0]}</option>)}
              </select>
              <button onClick={addTarea} disabled={busy || !nuevaTarea.trim()} className="bg-white/10 hover:bg-white/15 text-white px-2.5 rounded-lg text-xs disabled:opacity-40 shrink-0">Add</button>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button onClick={() => setEditing(true)} className="flex items-center gap-1 text-white/50 hover:text-white text-xs"><Pencil size={12} /> Editar</button>
            {isAdmin && <button onClick={() => setConfirming(true)} className="flex items-center gap-1 text-red-300/70 hover:text-red-300 text-xs ml-auto"><Trash2 size={12} /> Eliminar</button>}
          </div>

          <ConfirmCascadeDialog
            open={confirming} tipo="proyecto" id={p.id} titulo={p.titulo}
            onClose={() => setConfirming(false)}
            onConfirmed={() => { setConfirming(false); toast("✓ Proyecto eliminado"); router.refresh(); }}
          />
        </div>
      )}

      {/* Edición */}
      {editing && (
        <div className="border-t border-white/8 px-3 py-3 space-y-2">
          <div>
            <label className={lblS}>Título</label>
            <input value={ef.titulo} onChange={(e) => setEf((p) => ({ ...p, titulo: e.target.value }))} className={inp} />
          </div>
          {/* min-w-0 en cada celda: sin él, el input date impone su ancho
              intrínseco y se desborda de la columna del grid. */}
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2 min-w-0">
              <label className={lblS}>Responsables</label>
              <ResponsablesPicker equipo={equipo} value={ef.responsables} onChange={(v) => setEf((p) => ({ ...p, responsables: v }))} />
            </div>
            {/* Producción = tiene cliente (venta/contacto pueden ligarse); interna =
                trabajo del equipo, sin cliente. Cambiarla no borra venta/contacto ya
                ligados — si un proyecto interno no debe tener ninguno, quítalo aparte. */}
            <div className="col-span-2 min-w-0">
              <label className={lblS}>Clase</label>
              <select value={ef.clase} onChange={(e) => setEf((p) => ({ ...p, clase: e.target.value as "produccion" | "interna" }))} className={inp}>
                <option value="produccion" className="bg-lgb-dark">Producción (cliente)</option>
                <option value="interna" className="bg-lgb-dark">Tarea interna</option>
              </select>
            </div>
            {/* El tipo define qué ve el cliente: EP/Álbum cambia su vista de
                avance a "canciones" (ver lib/cuenta-cliente). Antes solo se
                podía elegir al crear el proyecto. */}
            <div className="col-span-2 min-w-0">
              <label className={lblS}>Tipo</label>
              <select value={ef.tipo} onChange={(e) => setEf((p) => ({ ...p, tipo: e.target.value }))} className={inp}>
                <option value="" className="bg-lgb-dark">Sin tipo</option>
                {(ef.clase === "produccion" ? TIPOS_PROD : TIPOS_INT).map((t) => (
                  <option key={t} value={t} className="bg-lgb-dark">{TIPO_PROY_LABEL[t] ?? t}</option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className={lblS}>Prioridad</label>
              <select value={ef.prioridad} onChange={(e) => setEf((p) => ({ ...p, prioridad: e.target.value }))} className={inp}>
                {["baja", "media", "alta"].map((x) => <option key={x} value={x} className="bg-lgb-dark">{PRIORIDAD_LABEL[x]}</option>)}
              </select>
            </div>
            <div className="min-w-0">
              <label className={lblS}>Entrega</label>
              <input type="date" value={ef.fecha_entrega} onChange={(e) => setEf((p) => ({ ...p, fecha_entrega: e.target.value }))} className={inp} />
            </div>
            <div className="col-span-2 min-w-0">
              <label className={lblS}>Link entregables</label>
              <input value={ef.entregable_url} onChange={(e) => setEf((p) => ({ ...p, entregable_url: e.target.value }))} placeholder="Drive…" className={inp} />
            </div>
            {llevaFicha(ef.clase, ef.tipo) && (
              <>
                <div>
                  <label className={lblS}>Tonalidad</label>
                  <input value={ef.tonalidad} onChange={(e) => setEf((p) => ({ ...p, tonalidad: e.target.value }))} placeholder="Am" maxLength={12} className={inp} />
                </div>
                <div>
                  <label className={lblS}>BPM</label>
                  <input type="number" min={20} max={400} value={ef.bpm} onChange={(e) => setEf((p) => ({ ...p, bpm: e.target.value }))} placeholder="154" className={inp} />
                </div>
                <div>
                  <label className={lblS}>Compás</label>
                  <CompasSelect value={ef.compas} onChange={(v) => setEf((p) => ({ ...p, compas: v }))} className={inp} />
                </div>
              </>
            )}
            {(ef.tipo === "ep" || ef.tipo === "album") && (
              <p className="col-span-2 text-[11px] text-white/35">
                Tonalidad, BPM y compás van en cada canción: ábrela en la lista de tareas.
              </p>
            )}
          </div>
          {isAdmin && (
            <div>
              <label className={lblS}>Venta ligada <span className="text-white/25">(busca folio · beat · cliente)</span></label>
              <input list="ventas-link-list" value={ventaInput} onChange={(e) => onVenta(e.target.value)} placeholder="Sin venta ligada" className={inp} />
            </div>
          )}
          <div>
            <label className={lblS}>Brief / notas</label>
            <input value={ef.brief} onChange={(e) => setEf((p) => ({ ...p, brief: e.target.value }))} className={inp} />
          </div>
          {esContenidoPub(p.tipo) && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={lblS}>Plataforma</label>
                <input list="plataformas-list" value={ef.plataforma} onChange={(e) => setEf((x) => ({ ...x, plataforma: e.target.value }))} placeholder="Instagram" className={inp} />
              </div>
              <div>
                <label className={lblS}>Fecha publicación</label>
                <input type="date" value={ef.fecha_publicacion} onChange={(e) => setEf((x) => ({ ...x, fecha_publicacion: e.target.value }))} className={inp} />
              </div>
              <div className="col-span-2">
                <label className={lblS}>Link del post</label>
                <input value={ef.link_post} onChange={(e) => setEf((x) => ({ ...x, link_post: e.target.value }))} placeholder="https://…" className={inp} />
              </div>
            </div>
          )}
          <div className="flex items-center gap-2 pt-1">
            <button onClick={guardarEdit} disabled={busy} className="flex items-center gap-1.5 bg-lgb-red text-white px-4 py-1.5 rounded-lg text-xs font-medium hover:bg-red-700 disabled:opacity-50">
              {busy ? <Loader2 size={13} className="animate-spin" /> : null} Guardar
            </button>
            <button onClick={() => setEditing(false)} className="text-white/40 hover:text-white text-xs px-2">Cancelar</button>
          </div>
        </div>
      )}

      {modalTarea && (
        <TareaModal tarea={modalTarea} equipo={equipo} busy={busy} contenido={esContenidoPub(p.tipo)}
          recordatorio={recordatorios[modalTarea.id] ?? null} miId={miId}
          onClose={() => setModalTareaId(null)}
          onAction={(method, body, url) => api(method, body, url)} />
      )}
    </div>
  );
}

export function ResponsablesPicker({ equipo, value, onChange }: { equipo: Equipo[]; value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="flex flex-wrap gap-1.5">
      {equipo.map((m) => (
        <button key={m.id} type="button" onClick={() => toggle(m.id)}
          className={`px-2.5 py-1 rounded-full text-xs transition-colors ${value.includes(m.id) ? "bg-lgb-red text-white" : "bg-white/5 text-white/50 hover:text-white"}`}>{m.nombre}</button>
      ))}
      {equipo.length === 0 && <span className="text-white/30 text-xs">Sin equipo configurado</span>}
    </div>
  );
}

// ── Formulario Nuevo (producción o tarea interna) ─────────────────────────────
function NuevoProyecto({ equipo, clientes, onClose }: { equipo: Equipo[]; clientes: Cliente[]; onClose: () => void }) {
  const router = useRouter();
  const [clase, setClase] = useState<"produccion" | "interna">("produccion");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({
    titulo: "", tipo: "beat_personalizado", responsable_id: "", prioridad: "media",
    fecha_entrega: "", brief: "", notas: "", tonalidad: "", bpm: "", compas: "",
    cliente: "", email: "", telefono: "", canal: "whatsapp",
    plataforma: "", fecha_publicacion: "", link_post: "", canciones: "", instrumentos: "",
  });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const [responsables, setResponsables] = useState<string[]>([]);

  // Al escribir/elegir un cliente ya registrado, trae su email y teléfono.
  const onCliente = (v: string) => {
    const match = clientes.find((c) => norm(c.nombre) === norm(v));
    setF((p) => ({ ...p, cliente: v, ...(match ? { email: match.email ?? "", telefono: match.telefono ?? "" } : {}) }));
  };

  const tipos = clase === "produccion" ? TIPOS_PROD : TIPOS_INT;

  const submit = async () => {
    if (!f.titulo.trim()) { setError("Falta el título."); return; }
    setSaving(true); setError(null);
    try {
      const r = await fetch("/api/admin/proyectos", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, responsables, clase, tipo: clase === "produccion" ? f.tipo : f.tipo }),
      });
      const d = await r.json();
      if (!r.ok) setError(d.error || "No se pudo crear.");
      else { onClose(); router.refresh(); toast(clase === "produccion" ? "✓ Producción creada" : "✓ Tarea creada"); }
    } catch { setError("Error de conexión."); }
    finally { setSaving(false); }
  };

  return (
    <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-5 mb-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex gap-1.5">
          <button onClick={() => { setClase("produccion"); set("tipo", "beat_personalizado"); }}
            className={`px-3 py-1.5 rounded-full text-xs ${clase === "produccion" ? "bg-lgb-red text-white" : "bg-white/5 text-white/50"}`}>Producción</button>
          <button onClick={() => { setClase("interna"); set("tipo", "contenido"); }}
            className={`px-3 py-1.5 rounded-full text-xs ${clase === "interna" ? "bg-lgb-red text-white" : "bg-white/5 text-white/50"}`}>Tarea interna</button>
        </div>
        <button onClick={onClose} className="text-white/40 hover:text-white"><X size={18} /></button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="col-span-2">
          <label className={lblS}>{clase === "produccion" ? "Título / proyecto *" : "Tarea *"}</label>
          <input value={f.titulo} onChange={(e) => set("titulo", e.target.value)} placeholder={clase === "produccion" ? "Beat para Axel Ardón" : "Subir reel semanal"} className={inp} />
        </div>
        <div>
          <label className={lblS}>Tipo</label>
          <select value={f.tipo} onChange={(e) => set("tipo", e.target.value)} className={inp}>
            {tipos.map((t) => <option key={t} value={t} className="bg-lgb-dark">{TIPO_PROY_LABEL[t] ?? t}</option>)}
          </select>
        </div>
        <div className="col-span-2 sm:col-span-4">
          <label className={lblS}>Responsables <span className="text-white/25">(uno o varios)</span></label>
          <ResponsablesPicker equipo={equipo} value={responsables} onChange={setResponsables} />
        </div>
        <div>
          <label className={lblS}>Prioridad</label>
          <select value={f.prioridad} onChange={(e) => set("prioridad", e.target.value)} className={inp}>
            {["baja", "media", "alta"].map((x) => <option key={x} value={x} className="bg-lgb-dark">{PRIORIDAD_LABEL[x]}</option>)}
          </select>
        </div>
        <div>
          <label className={lblS}>Entrega</label>
          <input type="date" value={f.fecha_entrega} onChange={(e) => set("fecha_entrega", e.target.value)} className={inp} />
        </div>

        {clase === "produccion" && !esContenido(f.tipo) && (
          <>
            <div>
              <label className={lblS}>Cliente <span className="text-white/25">(sugerencias)</span></label>
              <input list="clientes-prod" value={f.cliente} onChange={(e) => onCliente(e.target.value)} placeholder="Nombre" className={inp} />
              <datalist id="clientes-prod">
                {clientes.slice(0, 800).map((c, i) => <option key={i} value={c.nombre} />)}
              </datalist>
            </div>
            <div>
              <label className={lblS}>WhatsApp</label>
              <input value={f.telefono} onChange={(e) => set("telefono", e.target.value)} placeholder="477…" className={inp} />
            </div>
            <div>
              <label className={lblS}>Email</label>
              <input value={f.email} onChange={(e) => set("email", e.target.value)} placeholder="correo" className={inp} />
            </div>
          </>
        )}

        <div className={clase === "produccion" ? "col-span-2 sm:col-span-4" : "col-span-2 sm:col-span-3"}>
          <label className={lblS}>{clase === "produccion" ? "Brief (lo que pidió)" : "Notas"}</label>
          <input value={clase === "produccion" ? f.brief : f.notas} onChange={(e) => set(clase === "produccion" ? "brief" : "notas", e.target.value)} className={inp} />
        </div>

        {/* Tonalidad, BPM y compás: el previo para músico los toma de aquí, y el
            script pone BPM y compás en el .rpp mientras nadie lo haya guardado. */}
        {(f.tipo === "ep" || f.tipo === "album") && (
          <p className="col-span-2 sm:col-span-4 text-[11px] text-white/35">
            En un EP/álbum, la tonalidad, el BPM y el compás son de cada canción: se ponen al abrir el tema en Tareas.
          </p>
        )}
        {llevaFicha(clase, f.tipo) && (
          <>
            <div>
              <label className={lblS}>Tonalidad <span className="text-white/25">(opcional)</span></label>
              <input value={f.tonalidad} onChange={(e) => set("tonalidad", e.target.value)} placeholder="Am" maxLength={12} className={inp} />
            </div>
            <div>
              <label className={lblS}>BPM <span className="text-white/25">(opcional)</span></label>
              <input type="number" min={20} max={400} value={f.bpm} onChange={(e) => set("bpm", e.target.value)} placeholder="154" className={inp} />
            </div>
            <div>
              <label className={lblS}>Compás <span className="text-white/25">(opcional)</span></label>
              <CompasSelect value={f.compas} onChange={(v) => set("compas", v)} className={inp} />
            </div>
          </>
        )}

        {(f.tipo === "ep" || f.tipo === "album") && (
          <div className="col-span-2 sm:col-span-4">
            <label className={lblS}>Canciones del EP/Álbum <span className="text-white/25">(una por línea → se vuelven tareas)</span></label>
            <textarea value={f.canciones} onChange={(e) => setF((p) => ({ ...p, canciones: e.target.value }))} rows={4} placeholder={"Intro\nLa vida que elegí\nSin miedo\n…"} className={inp} />
          </div>
        )}

        {(f.tipo === "grabacion" || f.tipo === "beat_personalizado") && (
          <div className="col-span-2 sm:col-span-4">
            <label className={lblS}>Instrumentos a grabar <span className="text-white/25">(cada uno → tarea &quot;Grabar…&quot;)</span></label>
            <InstrumentosPicker value={f.instrumentos} onChange={(v) => set("instrumentos", v)} />
          </div>
        )}

        {esContenidoPub(f.tipo) && (
          <>
            <div>
              <label className={lblS}>Plataforma</label>
              <input list="plataformas-list" value={f.plataforma} onChange={(e) => set("plataforma", e.target.value)} placeholder="Instagram" className={inp} />
            </div>
            <div>
              <label className={lblS}>Fecha de publicación</label>
              <input type="date" value={f.fecha_publicacion} onChange={(e) => set("fecha_publicacion", e.target.value)} className={inp} />
            </div>
            <div className="col-span-2">
              <label className={lblS}>Link del post <span className="text-white/25">(cuando se publique)</span></label>
              <input value={f.link_post} onChange={(e) => set("link_post", e.target.value)} placeholder="https://…" className={inp} />
            </div>
          </>
        )}
      </div>

      {error && <p className="text-red-400 text-sm mt-3">{error}</p>}
      <button onClick={submit} disabled={saving}
        className="flex items-center gap-2 bg-lgb-red text-white px-5 py-2.5 rounded-full text-sm font-medium hover:bg-red-700 disabled:opacity-50 mt-4">
        {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
        {saving ? "Creando…" : clase === "produccion" ? "Crear producción" : "Crear tarea"}
      </button>
    </div>
  );
}
