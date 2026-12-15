"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, ChevronRight } from "lucide-react";
import type { ProyectoTarea, SubTarea } from "@/lib/erp-data";
import { toast } from "@/lib/toast";
import { atenderRespuesta } from "@/lib/entrega-cliente";
import { siguientePaso, tonoFecha, type TonoFecha } from "@/lib/subtareas-tema";

const S = "/api/admin/proyecto-subtareas";
const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const fechaPaso = (iso: string) =>
  new Date(iso + "T12:00:00").toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" })
    .replace(/\./g, "").replace(",", "").replace(" de ", " ");

const COLOR_FECHA: Record<TonoFecha, string> = {
  pasada: "text-red-300",
  hoy: "text-amber-300",
  normal: "text-white/40",
};

/** El día de un paso, pintado como en el resto del panel (rojo = ya pasó sin hacerse). */
export function FechaPaso({ fecha, hecho, className = "" }: { fecha: string | null; hecho: boolean; className?: string }) {
  const tono = tonoFecha(fecha, hecho, hoyLocal());
  if (!fecha || !tono) return null;
  return (
    <span className={`shrink-0 tabular-nums ${COLOR_FECHA[tono]} ${className}`}
      title={tono === "pasada" ? "Ese día ya pasó y no se ha hecho" : tono === "hoy" ? "Es para hoy" : "Día en que se hace"}>
      {tono === "hoy" ? "hoy" : fechaPaso(fecha)}
    </span>
  );
}

/**
 * Los pasos de un tema de EP/álbum, fuera de su ventana: cerrado enseña sólo
 * el siguiente que falta (quién y qué día); abierto, todos, y se palomean aquí
 * mismo. Tocar un paso abre la ventana del tema (ahí se cambia el día y el
 * responsable).
 *
 * Palomear va por la MISMA API que la ventana, así que se dispara igual la
 * pregunta de pago al músico, el previo al cliente y la entrega.
 */
export function PasosDelTema({ tarea, onAbrir, chico = false, abiertoAlInicio = false }: {
  tarea: ProyectoTarea;
  onAbrir: () => void;
  /** Tarjeta del tablero (texto más chico). */
  chico?: boolean;
  abiertoAlInicio?: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(abiertoAlInicio);
  // Optimista: la palomita se voltea al instante; lo real llega con la recarga.
  const [opt, setOpt] = useState<Record<string, boolean>>({});
  // Llegó lo real del servidor: lo optimista ya sobra (si no, taparía lo que cambie otro).
  const [vistos, setVistos] = useState(tarea.subtareas);
  if (vistos !== tarea.subtareas) { setVistos(tarea.subtareas); setOpt({}); }
  const recarga = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (recarga.current) clearTimeout(recarga.current); }, []);

  const pasos = tarea.subtareas;
  if (pasos.length === 0) return null;
  const hecho = (s: SubTarea) => (s.id in opt ? opt[s.id] : s.hecho);
  const conOpt = pasos.map((s) => ({ ...s, hecho: hecho(s) }));
  const sigue = siguientePaso(conOpt);
  const listos = conOpt.filter((s) => s.hecho).length;

  const palomear = (s: SubTarea) => {
    const nuevo = !hecho(s);
    setOpt((o) => ({ ...o, [s.id]: nuevo }));
    fetch(S, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, hecho: nuevo }) })
      .then((r) => {
        if (!r.ok) throw new Error();
        void atenderRespuesta(r);
        if (recarga.current) clearTimeout(recarga.current);
        recarga.current = setTimeout(() => router.refresh(), 900); // varios clics seguidos, una sola recarga
      })
      .catch(() => { setOpt((o) => ({ ...o, [s.id]: !nuevo })); toast("⚠️ No se pudo guardar"); });
  };

  const txt = chico ? "text-[11px]" : "text-[13px]";
  const caja = chico ? "w-3.5 h-3.5" : "w-4 h-4";
  const etiqueta = abierto ? `Esconder los pasos de ${tarea.titulo}` : `Ver los ${pasos.length} pasos de ${tarea.titulo}`;

  return (
    <div className={chico ? "ml-5 mt-0.5" : "ml-7 mt-1"}>
      <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} aria-label={etiqueta} title={etiqueta}
        className={`flex w-full min-w-0 items-center gap-1 text-left ${txt} text-white/45 hover:text-white/75 focus:outline-none focus-visible:underline`}>
        <ChevronRight size={chico ? 11 : 13} className={`shrink-0 transition-transform ${abierto ? "rotate-90" : ""}`} aria-hidden />
        {sigue ? (
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="shrink-0 text-white/30">Sigue:</span>
            <span className="truncate text-white/70">{sigue.titulo}</span>
            {sigue.responsable && <span className="shrink-0 text-white/35">· {sigue.responsable.split(" ")[0]}</span>}
            <FechaPaso fecha={sigue.fecha} hecho={false} />
          </span>
        ) : (
          <span className="flex-1 text-green-300/70">Todos los pasos listos</span>
        )}
        <span className="shrink-0 tabular-nums text-white/30">{listos}/{pasos.length}</span>
      </button>

      {abierto && (
        <ul className={`mt-1 space-y-0.5 border-l border-white/10 ${chico ? "pl-2" : "pl-3"}`}>
          {pasos.map((s) => {
            const h = hecho(s);
            return (
              <li key={s.id} className={`flex min-w-0 items-center gap-1.5 ${txt}`}>
                <button type="button" onClick={() => palomear(s)} aria-label={h ? `Marcar pendiente: ${s.titulo}` : `Completar: ${s.titulo}`}
                  className={`${caja} rounded border flex items-center justify-center shrink-0 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40 ${h ? "bg-green-500/30 border-green-400/50" : "border-white/20 hover:border-white/45"}`}>
                  {h && <Check size={chico ? 9 : 11} className="text-green-300" />}
                </button>
                <button type="button" onClick={onAbrir} title="Abrir el tema (día, responsable, músico)"
                  className={`min-w-0 flex-1 truncate text-left py-0.5 hover:text-white focus:outline-none focus-visible:underline ${h ? "text-white/30 line-through" : "text-white/65"}`}>
                  {s.titulo}
                </button>
                <FechaPaso fecha={s.fecha} hecho={h} />
                {s.responsable
                  ? <span className="shrink-0 text-white/35">{s.responsable.split(" ")[0]}</span>
                  : !h && <span className="shrink-0 text-white/25" title="Nadie tiene este paso">—</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * El día de un paso dentro de la ventana del tema: chiquito para que quepa en
 * el renglón a 375px. Sin día es un calendario tenue; con día, la fecha. El
 * selector nativo trae "Borrar" para quitarlo.
 *
 * El campo de fecha VA ENCIMA del dibujito (transparente), así el clic cae
 * directo en él: abrirlo desde un botón con showPicker() no funcionaba en
 * todos lados (15-dic, en el panel no abría). Su flechita de calendario se
 * estira a todo el recuadro para que cualquier punto lo abra en Chrome/Edge.
 */
export function DiaDelPaso({ fecha, hecho, titulo, onCambiar }: {
  fecha: string | null; hecho: boolean; titulo: string; onCambiar: (fecha: string | null) => void;
}) {
  const tono = tonoFecha(fecha, hecho, hoyLocal());
  const corto = fecha ? new Date(fecha + "T12:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short" }).replace(".", "") : null;
  const color = fecha ? `border-white/15 ${tono === "normal" ? "text-white/70" : tono ? COLOR_FECHA[tono] : ""}` : "border-dashed border-white/15 text-white/30 group-hover/dia:text-white/60";
  return (
    <span className="group/dia relative inline-flex shrink-0 rounded-md focus-within:ring-1 focus-within:ring-white/40"
      title={fecha ? "Cambiar el día (sale en Hoy y en el calendario)" : "Ponerle día (sale en Hoy y en el calendario)"}>
      <span aria-hidden className={`flex h-[26px] items-center gap-1 rounded-md border px-1.5 text-xs tabular-nums transition-colors ${color}`}>
        <CalendarDays size={12} />
        {corto && <span>{corto}</span>}
      </span>
      <input type="date" value={fecha ?? ""}
        aria-label={fecha ? `Día de ${titulo}: ${fechaPaso(fecha)}` : `Ponerle día a ${titulo}`}
        onChange={(e) => onCambiar(e.target.value || null)}
        // Por si el navegador no lo abre solo al tocar el campo (Firefox de escritorio).
        onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* ya abierto o no se puede: el nativo se encarga */ } }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer" />
    </span>
  );
}
