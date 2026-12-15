"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleHelp } from "lucide-react";
import type { DatosHoy, DiaPersona } from "@/lib/hoy-data";
import { TuDia, diaLargo } from "./TuDia";
import { RadarHoy } from "./RadarHoy";
import { TutorialHoy, useTutorialHoy } from "./TutorialHoy";
import { EstadoPunto } from "./marcas-tarea";
import { urgenciaEntrega } from "@/lib/hoy-dia";

type Vista = "yo" | "equipo";

/** El día de cada quien, de un vistazo y sin botones: para la junta, no para trabajar. */
function DiaEquipo({ gente, hoy }: { gente: DiaPersona[]; hoy: string }) {
  return (
    <section aria-labelledby="dia-equipo" className="flex flex-col gap-3">
      <h2 id="dia-equipo" className="text-lg font-semibold">El día del equipo</h2>
      {gente.length === 0 && (
        <p className="rounded-2xl border border-white/10 bg-lgb-surface px-4 py-5 text-sm text-white/50">
          Nadie tiene tareas con día de hoy.
        </p>
      )}
      {gente.map((p) => (
        <article key={p.id} className="rounded-2xl border border-white/10 bg-lgb-surface px-4 py-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-semibold">{p.nombre}</span>
            <span className="text-[13px] text-white/40">
              {p.dia.hoy.length} por hacer{p.dia.hechasHoy.length ? ` · ${p.dia.hechasHoy.length} hechas` : ""}
            </span>
          </div>
          {p.dia.hoy.map((t) => {
            const u = urgenciaEntrega(t.proyectoEntrega, hoy);
            const aprieta = u !== null && u.nivel !== "cerca";
            return (
              <Link key={t.id} href={`/admin/produccion?destacar=${t.tema?.id ?? t.id}`} className="mt-1.5 flex items-center gap-2 text-[13px] hover:underline underline-offset-2">
                <EstadoPunto estado={t.proyectoEstado} />
                <span className="min-w-0 flex-1 truncate text-white/70">{t.titulo}{t.tema ? ` · ${t.tema.titulo}` : ""} · {t.proyecto}</span>
                {aprieta && <span className="shrink-0 text-xs font-semibold text-red-300">{u.nivel === "vencida" ? "vencida" : "entrega encima"}</span>}
                {t.arrastre > 0 && <span className="shrink-0 text-xs font-semibold text-amber-300">{t.arrastre} d</span>}
              </Link>
            );
          })}
        </article>
      ))}
    </section>
  );
}

/** ["a", "b", "c"] → "a, b y c" */
function unirConY(xs: string[]): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}`;
}

export function HoyPanel({ datos }: { datos: DatosHoy }) {
  // Sin ficha en el equipo no hay "mi día": se abre directo en Equipo.
  const [vista, setVista] = useState<Vista>(datos.yo ? "yo" : "equipo");
  const tutorial = useTutorialHoy();
  const fecha = diaLargo(datos.hoy);
  const titulo = fecha.charAt(0).toUpperCase() + fecha.slice(1);

  const boton = (v: Vista, label: string, deshabilitado = false) => (
    <button
      type="button"
      onClick={() => setVista(v)}
      disabled={deshabilitado}
      aria-pressed={vista === v}
      className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        vista === v ? "bg-white/10 text-white" : "text-white/50 hover:text-white"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-white/45">{titulo}{datos.yo ? ` · ${datos.yo.nombre}` : ""}</p>
          <h1 className="font-coolvetica text-3xl">Hoy</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={tutorial.abrir}
            className="flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] text-white/50 hover:text-white"
          >
            <CircleHelp size={15} aria-hidden />
            Cómo se usa
          </button>
          <div className="flex rounded-full border border-white/10 p-0.5" role="group" aria-label="Ver mi día o el del equipo">
            {boton("yo", "Yo", !datos.yo)}
            {boton("equipo", "Equipo")}
          </div>
        </div>
      </header>

      {tutorial.abierto && <TutorialHoy onCerrar={tutorial.cerrar} />}

      {datos.fallas.length > 0 && (
        <p role="status" className="mb-5 rounded-xl border border-amber-300/25 bg-amber-300/[0.06] px-4 py-3 text-[13px] text-amber-300">
          No se pudo leer {unirConY(datos.fallas)}: lo de abajo puede estar incompleto. Recarga en un momento.
        </p>
      )}

      {/* Celular: primero el radar (compacto, una línea por tarjeta) y luego el día.
          Escritorio: el día a la izquierda, el radar a la derecha. */}
      {/* grid-cols-1 = minmax(0,1fr) y min-w-0: sin eso, un texto largo de un aviso
          abierto (un seguimiento) estiraba la columna y la caja se salía del celular. */}
      <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:items-start">
        <div className="order-2 min-w-0 md:order-1">
          {vista === "yo" && datos.miDia
            ? <TuDia dia={datos.miDia} hoy={datos.hoy} manana={datos.manana} />
            : <DiaEquipo gente={datos.equipoDia} hoy={datos.hoy} />}
        </div>
        <div className="order-1 min-w-0 md:order-2">
          <RadarHoy
            key={vista}
            tarjetas={vista === "yo" ? datos.radarYo : datos.radarEquipo}
            hoy={datos.hoy}
            sinTabla={datos.sinTablaPospuestos}
          />
        </div>
      </div>
    </div>
  );
}
