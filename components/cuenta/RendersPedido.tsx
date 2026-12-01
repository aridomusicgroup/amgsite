"use client";
import { useRef } from "react";
import { Music4, Package, Layers, Download, History } from "lucide-react";
import type { RenderDelPedido } from "@/lib/cuenta-cliente";
import type { ComentarioDelCliente } from "@/lib/previo-comentarios";
import { DescargarTodo } from "./DescargarTodo";
import { ComentariosPrevio } from "./ComentariosPrevio";
import { RendersEnCursoLista, useRendersEnCurso } from "./RendersEnCurso";
import type { RenderEnCurso } from "@/lib/render-en-curso";

/**
 * Lo que el estudio le compartió al cliente: previos para escuchar y archivos
 * finales para descargar.
 *
 * El audio se reproduce con el <audio> nativo apuntando al proxy del sitio, no
 * a Drive: el archivo nunca sale de su sesión y el navegador se encarga solo de
 * la barra de progreso y el volumen.
 *
 * Reproducir embebido es SÓLO para el previo (WAV 16-bit, ~35 MB, o MP3 los
 * viejos); el proxy reenvía `Range`, así que no se baja completo. Los entregables en
 * WAV y los stems se descargan: cada reproducción pasa por una función
 * serverless, y mover decenas de MB por ahí cada vez que alguien arrastra la
 * barra no tiene sentido. Quién puede oírse lo decide el servidor, no esto.
 *
 * De los previos se ve sólo el ÚLTIMO de cada tema; los anteriores quedan
 * plegados. Con cinco versiones apiladas, el cliente escuchaba la vieja y nos
 * pedía cambios que ya estaban hechos.
 */

const ICONO = {
  previo: Music4,
  entregables: Package,
  stems: Layers,
} as const;

const TITULO = {
  previo: "Previo",
  entregables: "Archivos finales",
  stems: "Stems",
} as const;

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "long" });

function Tarjeta({ pedidoId, r, tenue, concepto, comentarios, puedeComentar }: {
  pedidoId: string; r: RenderDelPedido; tenue?: boolean; concepto?: string;
  /** Sólo en un previo, y sólo si la tabla de comentarios ya existe. null = sin caja. */
  comentarios?: ComentarioDelCliente[] | null;
  puedeComentar?: boolean;
}) {
  const Icono = ICONO[r.tipo];
  const caja = useRef<HTMLDivElement>(null);
  /** En qué segundo va el reproductor de este previo (null = no le ha dado play). */
  const leerSegundo = (): number | null => {
    const audios = Array.from(caja.current?.querySelectorAll("audio") ?? []);
    const a = audios.find((x) => !x.paused) ?? audios.find((x) => x.currentTime > 0);
    return a && a.currentTime > 0 ? Math.floor(a.currentTime) : null;
  };
  const titulo = r.tipo === "previo" && r.previoNum && r.previoNum > 1
    ? `Previo ${r.previoNum}`
    : TITULO[r.tipo];
  const base = (idx: number) => `/api/cuenta/pedido/${pedidoId}/archivo?job=${r.jobId}&i=${idx}`;
  // Stems son una docena de WAV: bajarlos de uno en uno era el reclamo.
  const enLote = r.tipo !== "previo" && r.archivos.length > 1;

  return (
    <div ref={caja} className={`border rounded-2xl p-4 ${tenue ? "bg-white/[0.02] border-white/5" : "bg-white/5 border-white/10"}`}>
      <div className="flex items-center gap-2 mb-3">
        <Icono size={15} className={`${tenue ? "text-white/30" : "text-lgb-red"} shrink-0`} />
        <p className={`text-sm font-medium ${tenue ? "text-white/60" : ""}`}>{titulo}</p>
        <span className="text-white/30 text-xs ml-auto shrink-0">{fecha(r.fecha)}</span>
      </div>

      {enLote && (
        <DescargarTodo
          archivos={r.archivos.map((a) => ({ nombre: a.nombre, url: base(a.idx) }))}
          nombreZip={[r.tema ?? concepto, TITULO[r.tipo]].filter(Boolean).join(" - ")}
        />
      )}

      <div className="flex flex-col gap-3">
        {r.archivos.map((a) => {
          const src = base(a.idx);
          // Sólo el previo se oye aquí; los archivos pesados se bajan.
          return a.audio ? (
            <div key={a.idx}>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-xs text-white/60 truncate min-w-0">{a.nombre}</span>
                <a
                  href={`${src}&d=1`}
                  download={a.nombre}
                  className="ml-auto shrink-0 text-white/40 hover:text-white transition-colors"
                  aria-label={`Descargar ${a.nombre}`}
                  title="Descargar"
                >
                  <Download size={14} />
                </a>
              </div>
              <audio controls preload="none" src={src} className="w-full h-9">
                Tu navegador no puede reproducir este audio.
              </audio>
            </div>
          ) : (
            <a
              key={a.idx}
              href={`${src}&d=1`}
              download={a.nombre}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 transition-colors group"
            >
              <Download size={14} className="text-white/40 group-hover:text-lgb-red shrink-0 transition-colors" />
              <span className="text-xs text-white/70 truncate min-w-0">{a.nombre}</span>
              <span className="ml-auto shrink-0 text-[11px] text-white/30">Descargar</span>
            </a>
          );
        })}
      </div>

      {r.tipo === "previo" && comentarios && (
        <ComentariosPrevio
          pedidoId={pedidoId}
          jobId={r.jobId}
          comentarios={comentarios.filter((c) => c.jobId === r.jobId)}
          puedeComentar={Boolean(puedeComentar) && !tenue}
          leerSegundo={leerSegundo}
        />
      )}
    </div>
  );
}

export function RendersPedido({ pedidoId, renders, concepto, comentarios, enCurso }: {
  pedidoId: string; renders: RenderDelPedido[]; concepto?: string;
  /** null = la tabla de comentarios todavía no existe: no se muestra la caja. */
  comentarios: ComentarioDelCliente[] | null;
  /** Lo que se le está preparando ahora mismo (con su "loading"). */
  enCurso: RenderEnCurso[];
}) {
  // Se llama ANTES del retorno temprano: aunque ahora no haya nada, sigue
  // preguntando para enterarse si el estudio le manda algo con la página abierta.
  const vivos = useRendersEnCurso(pedidoId, enCurso);
  if (!renders.length && !vivos.length) return null;

  // Lo final primero: es lo que vino a buscar.
  const finales = renders.filter((r) => r.tipo !== "previo");

  // Previos agrupados por tema (en una producción normal hay un solo grupo).
  // Ya vienen del más nuevo al más viejo, así que el primero es el vigente.
  const grupos = new Map<string, RenderDelPedido[]>();
  for (const r of renders.filter((x) => x.tipo === "previo")) {
    const k = r.tareaId ?? "";
    grupos.set(k, [...(grupos.get(k) ?? []), r]);
  }
  const varios = grupos.size > 1;

  return (
    <section className="mt-8">
      <h3 className="text-white/40 text-xs uppercase tracking-wide mb-3">Tu material</h3>
      <div className="flex flex-col gap-3">
        {/* Lo que se está haciendo ahora va hasta arriba: es lo que acaba de pedirse. */}
        <RendersEnCursoLista jobs={vivos} />

        {finales.map((r) => <Tarjeta key={r.jobId} pedidoId={pedidoId} r={r} concepto={concepto} />)}

        {[...grupos.entries()].map(([k, lista]) => {
          const [ultimo, ...anteriores] = lista;
          return (
            <div key={k || "previos"} className="flex flex-col gap-2">
              {varios && ultimo.tema && <p className="text-white/50 text-xs mt-1">{ultimo.tema}</p>}
              <Tarjeta pedidoId={pedidoId} r={ultimo} comentarios={comentarios} puedeComentar />
              {anteriores.length > 0 && (
                <details className="group">
                  <summary className="flex items-center gap-1.5 text-xs text-white/40 hover:text-white/70 cursor-pointer select-none list-none px-1 py-1">
                    <History size={12} />
                    <span className="group-open:hidden">Ver previos anteriores ({anteriores.length})</span>
                    <span className="hidden group-open:inline">Ocultar previos anteriores</span>
                  </summary>
                  <div className="flex flex-col gap-2 mt-2">
                    {anteriores.map((r) => <Tarjeta key={r.jobId} pedidoId={pedidoId} r={r} tenue comentarios={comentarios} />)}
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
