"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";
import { agruparPorProyecto, type Dia, type TareaDia, type TareaDeHoy } from "@/lib/hoy-dia";
import { palomear, ponerDia } from "./hoy-acciones";

/** Grupos de "sin día" que se enseñan antes de "ver todos": elegir no es revisar el backlog. */
const GRUPOS_VISIBLES = 4;

const diasEntre = (a: string, b: string) =>
  Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);

export const diaLargo = (iso: string): string =>
  new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(iso + "T12:00:00Z")).replace(",", "");

function arrastreTexto(d: number): string {
  return d === 1 ? "viene de ayer" : `viene de hace ${d} días`;
}

/** Sólo cuando la entrega del proyecto aprieta; con 14 de 20 sin fecha, decirlo siempre sería ruido. */
function chipEntrega(entrega: string | null, hoy: string): string | null {
  if (!entrega) return null;
  const d = diasEntre(hoy, entrega);
  if (d < 0) return "entrega vencida";
  if (d === 0) return "se entrega hoy";
  if (d === 1) return "se entrega mañana";
  if (d <= 3) return `se entrega en ${d} días`;
  return null;
}

const Chip = ({ texto, ambar }: { texto: string; ambar?: boolean }) => (
  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${ambar ? "border-amber-300/30 text-amber-300" : "border-white/10 text-white/50"}`}>
    {texto}
  </span>
);

function Renglon({ t, hoy, onHecha, onManana }: {
  t: TareaDeHoy; hoy: string; onHecha: () => void; onManana: () => void;
}) {
  const entrega = chipEntrega(t.proyectoEntrega, hoy);
  return (
    <div className="flex items-center gap-3.5 border-b border-white/5 px-4 py-3.5 last:border-b-0">
      {t.esCancion ? (
        // Palomear una canción de un clic marcaría todas sus subtareas: eso se hace en el tablero.
        <span aria-hidden className="h-[22px] w-[22px] shrink-0 rounded-full border-2 border-dashed border-white/15" />
      ) : (
        <button
          type="button"
          onClick={onHecha}
          aria-label={`Marcar hecha: ${t.titulo}`}
          className="h-[22px] w-[22px] shrink-0 cursor-pointer rounded-full border-2 border-white/30 transition-colors hover:border-green-400 hover:bg-green-400/10"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">{t.titulo}</p>
        <p className="truncate text-[13px] text-white/45">
          <Link href={`/admin/produccion?destacar=${t.id}`} className="hover:text-white/70">{t.proyecto}</Link>
          {/* En el celular no caben los chips: lo que se arrastra va en la misma línea. */}
          {t.arrastre > 0 && <span className="text-amber-300 sm:hidden"> · {arrastreTexto(t.arrastre)}</span>}
        </p>
      </div>
      <div className="hidden flex-wrap justify-end gap-1.5 sm:flex">
        {t.arrastre > 0 && <Chip texto={arrastreTexto(t.arrastre)} ambar />}
        {entrega && <Chip texto={entrega} ambar={entrega === "entrega vencida"} />}
      </div>
      <button
        type="button"
        onClick={onManana}
        aria-label={`Pasar a mañana: ${t.titulo}`}
        className="shrink-0 cursor-pointer rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-white/60 transition-colors hover:border-white/25 hover:text-white"
      >
        Mañana
      </button>
    </div>
  );
}

/** "Elegir para hoy": las tareas sin día, por proyecto, con un botón para traerlas. */
function Elegir({ tareas, onElegir }: { tareas: TareaDia[]; onElegir: (t: TareaDia, cuando: "hoy" | "manana") => void }) {
  const [todos, setTodos] = useState(false);
  const grupos = agruparPorProyecto(tareas);
  const visibles = todos ? grupos : grupos.slice(0, GRUPOS_VISIBLES);
  return (
    <div className="flex flex-col gap-3 border-t border-dashed border-white/10 px-4 pb-4 pt-3">
      {visibles.map((g) => (
        <div key={g.proyectoId}>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-white/40">{g.proyecto}</p>
          {g.tareas.map((t) => (
            <div key={t.id} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-sm">{t.titulo}</span>
              <button type="button" onClick={() => onElegir(t, "hoy")}
                className="cursor-pointer rounded-full border border-white/15 px-3 py-1 text-xs font-semibold hover:border-white/40">
                Hoy
              </button>
              <button type="button" onClick={() => onElegir(t, "manana")}
                className="cursor-pointer rounded-full px-2 py-1 text-xs text-white/50 hover:text-white">
                Mañana
              </button>
            </div>
          ))}
        </div>
      ))}
      {grupos.length > GRUPOS_VISIBLES && (
        <button type="button" onClick={() => setTodos(!todos)} className="self-start cursor-pointer text-xs text-white/50 underline-offset-2 hover:text-white hover:underline">
          {todos ? "Ver menos" : `Ver los ${grupos.length} proyectos`}
        </button>
      )}
    </div>
  );
}

export function TuDia({ dia, hoy, manana }: { dia: Dia; hoy: string; manana: string }) {
  const router = useRouter();
  // Optimista: lo palomeado o movido sale al instante; la recarga trae lo real.
  const [fuera, setFuera] = useState<Record<string, "hecha" | "movida">>({});
  const [eligiendo, setEligiendo] = useState(false);
  // Las que se acaban de traer de "sin día" a hoy: se ven arriba sin esperar la recarga.
  const [traidas, setTraidas] = useState<TareaDeHoy[]>([]);
  // Llegó lo real del servidor (recarga o un cambio del equipo): lo optimista ya sobra.
  // Si no se limpia, una tarea que otro reabre o reagenda seguiría escondida o fuera de lugar.
  const [visto, setVisto] = useState(dia);
  if (visto !== dia) {
    setVisto(dia);
    setFuera({});
    setTraidas([]);
  }

  const marcar = (id: string, v: "hecha" | "movida" | null) =>
    setFuera((f) => {
      const { [id]: _quitar, ...resto } = f;
      void _quitar;
      return v ? { ...resto, [id]: v } : resto;
    });

  const accion = async (id: string, v: "hecha" | "movida", llamada: () => Promise<boolean>) => {
    marcar(id, v);
    if (await llamada()) router.refresh();
    else marcar(id, null);
  };

  const deHoy = [...dia.hoy, ...traidas.filter((t) => !dia.hoy.some((h) => h.id === t.id))];
  const pendientes = deHoy.filter((t) => !fuera[t.id]);
  const hechasLocal = deHoy.filter((t) => fuera[t.id] === "hecha");
  const hechas = [...dia.hechasHoy, ...hechasLocal.filter((t) => !dia.hechasHoy.some((h) => h.id === t.id))];
  const sinDia = dia.sinDia.filter((t) => !fuera[t.id] && !traidas.some((x) => x.id === t.id));
  // Lo que se acaba de pasar a mañana se ve ya en mañana, sin esperar la recarga.
  const movidas = [...deHoy, ...dia.sinDia].filter((t) => fuera[t.id] === "movida" && !dia.manana.some((m) => m.id === t.id));
  const deManana = [...dia.manana, ...movidas];

  const elegir = async (t: TareaDia, cuando: "hoy" | "manana") => {
    if (cuando === "manana") return accion(t.id, "movida", () => ponerDia(t.id, manana));
    setTraidas((xs) => [...xs, { ...t, fecha: hoy, arrastre: 0 }]);
    if (await ponerDia(t.id, hoy)) router.refresh();
    else setTraidas((xs) => xs.filter((x) => x.id !== t.id));
  };

  return (
    <section aria-labelledby="tu-dia" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="tu-dia" className="text-lg font-semibold">Tu día</h2>
        <span className="text-[13px] text-white/40">
          {pendientes.length} por hacer{hechas.length ? ` · ${hechas.length} ${hechas.length === 1 ? "hecha" : "hechas"}` : ""}
        </span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/10 bg-lgb-surface">
        {pendientes.length === 0 && (
          <p className="px-4 py-5 text-sm text-white/50">
            {hechas.length ? "Terminaste lo de hoy." : "No tienes nada con día de hoy."}
          </p>
        )}
        {pendientes.map((t) => (
          <Renglon key={t.id} t={t} hoy={hoy}
            onHecha={() => accion(t.id, "hecha", () => palomear(t.id))}
            onManana={() => accion(t.id, "movida", () => ponerDia(t.id, manana))} />
        ))}
        {hechas.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/5 px-4 py-3 text-[13px] text-white/40">
            <Check size={16} strokeWidth={2.6} className="shrink-0 text-green-400" aria-hidden />
            {hechas.map((t) => (
              <span key={t.id} className="line-through">{t.titulo} · {t.proyecto.split(" · ")[0]}</span>
            ))}
          </div>
        )}
      </div>

      {sinDia.length > 0 && (
        <div className="rounded-2xl border border-dashed border-white/15">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{sinDia.length} {sinDia.length === 1 ? "tarea tuya sin día" : "tareas tuyas sin día"}</span>
              <span className="text-[13px] text-white/45">Sin día no aparecen aquí ni avisan. Escoge las de hoy.</span>
            </div>
            <button type="button" onClick={() => setEligiendo(!eligiendo)} aria-expanded={eligiendo}
              className="flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-[13px] font-semibold hover:border-white/40">
              Elegir para hoy
              <ChevronDown size={14} className={`transition-transform ${eligiendo ? "rotate-180" : ""}`} aria-hidden />
            </button>
          </div>
          {eligiendo && <Elegir tareas={sinDia} onElegir={elegir} />}
        </div>
      )}

      {deManana.length > 0 && (
        <div className="px-1">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/40">Mañana · {diaLargo(manana)}</p>
          {deManana.map((t) => (
            <p key={t.id} className="truncate py-0.5 text-[13px] text-white/60">{t.titulo} · {t.proyecto}</p>
          ))}
        </div>
      )}
    </section>
  );
}
