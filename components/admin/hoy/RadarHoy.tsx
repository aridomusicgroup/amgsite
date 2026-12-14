"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Clock } from "lucide-react";
import { MAX_RENGLONES, sumarDias, type Senal, type Tarjeta } from "@/lib/radar";
import { moverSeguimiento, posponerAviso } from "./hoy-acciones";

const peso = (n: number): string =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);

/** Posponer un aviso. Un seguimiento se mueve de verdad en el CRM; lo demás sólo se esconde para mí. */
function Posponer({ s, hoy, onListo }: { s: Senal; hoy: string; onListo: (ok: Promise<boolean>) => void }) {
  const seguimiento = s.tipo === "seguimientos" && s.contactoId;
  const a = (dias: 3 | 7) =>
    onListo(seguimiento
      ? moverSeguimiento(s.contactoId as string, s.detalle ?? "Seguimiento", sumarDias(hoy, dias))
      : posponerAviso(s.clave, dias));
  const boton = "cursor-pointer rounded-full border border-white/10 px-2.5 py-1 text-xs text-white/60 hover:border-white/30 hover:text-white";
  return (
    <div className="flex flex-wrap gap-1.5 pt-1.5">
      {seguimiento && (
        <button type="button" className={boton} onClick={() => onListo(moverSeguimiento(s.contactoId as string, null, null))}>
          Ya lo hice
        </button>
      )}
      <button type="button" className={boton} onClick={() => a(3)}>En 3 días</button>
      <button type="button" className={boton} onClick={() => a(7)}>En una semana</button>
    </div>
  );
}

function Renglon({ s, hoy, onFuera }: { s: Senal; hoy: string; onFuera: (clave: string, ok: Promise<boolean>) => void }) {
  const [opciones, setOpciones] = useState(false);
  return (
    <div className="py-1">
      <div className="flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <Link href={s.href} className="block truncate text-[15px] hover:underline underline-offset-2">
            {s.monto ? <strong className="font-semibold">{peso(s.monto)} · </strong> : null}
            {s.titulo}
          </Link>
          {s.detalle && <p className="truncate text-[13px] text-white/45">{s.detalle}</p>}
        </div>
        <span className={`shrink-0 pt-0.5 text-xs font-semibold ${s.ambar ? "text-amber-300" : "text-white/40"}`}>{s.diasTexto}</span>
        <button
          type="button"
          onClick={() => setOpciones(!opciones)}
          aria-expanded={opciones}
          aria-label={`Posponer: ${s.titulo}`}
          title="Posponer"
          className="shrink-0 cursor-pointer rounded-md p-1 text-white/35 hover:bg-white/5 hover:text-white"
        >
          <Clock size={15} aria-hidden />
        </button>
      </div>
      {opciones && <Posponer s={s} hoy={hoy} onListo={(ok) => onFuera(s.clave, ok)} />}
    </div>
  );
}

function TarjetaRadar({ t, hoy, ocultas, onFuera }: {
  t: Tarjeta; hoy: string; ocultas: Set<string>; onFuera: (clave: string, ok: Promise<boolean>) => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const [todas, setTodas] = useState(false);
  const senales = t.senales.filter((s) => !ocultas.has(s.clave));
  if (!senales.length) return null;
  const visibles = todas ? senales : senales.slice(0, MAX_RENGLONES);
  const ambar = senales.some((s) => s.ambar);
  const resumen = senales.length === t.senales.length ? t.resumen : String(senales.length);

  return (
    <article className="rounded-2xl border border-white/10 bg-lgb-surface">
      {/* En el celular la tarjeta llega cerrada (una línea); en escritorio siempre abierta. */}
      <button
        type="button"
        onClick={() => setAbierta(!abierta)}
        aria-expanded={abierta}
        className={`flex w-full cursor-pointer items-center justify-between gap-3 px-4 pt-3.5 text-left md:cursor-default md:pb-1 ${abierta ? "pb-1" : "pb-3.5"}`}
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">{t.etiqueta}</span>
        <span className="flex items-center gap-1.5">
          <span className={`text-xs font-semibold ${ambar ? "text-amber-300" : "text-white/60"}`}>{resumen}</span>
          <ChevronDown size={14} className={`text-white/30 transition-transform md:hidden ${abierta ? "rotate-180" : ""}`} aria-hidden />
        </span>
      </button>
      <div className={`${abierta ? "flex" : "hidden"} flex-col gap-1 px-4 pb-4 md:flex`}>
        {visibles.map((s) => <Renglon key={s.clave} s={s} hoy={hoy} onFuera={onFuera} />)}
        {senales.length > MAX_RENGLONES && (
          <button type="button" onClick={() => setTodas(!todas)}
            className="self-start cursor-pointer text-xs text-white/45 underline-offset-2 hover:text-white hover:underline">
            {todas ? "Ver menos" : `y ${senales.length - MAX_RENGLONES} más`}
          </button>
        )}
        <Link href={t.accion.href}
          className="mt-2 self-start rounded-full border border-white/20 px-3.5 py-2 text-[13px] font-semibold hover:border-white/40">
          {t.accion.label}
        </Link>
      </div>
    </article>
  );
}

export function RadarHoy({ tarjetas, hoy, sinTabla }: { tarjetas: Tarjeta[]; hoy: string; sinTabla: boolean }) {
  const router = useRouter();
  // Optimista: lo pospuesto sale al instante; si el servidor dice que no, regresa.
  const [ocultas, setOcultas] = useState<Set<string>>(new Set());
  const onFuera = async (clave: string, ok: Promise<boolean>) => {
    setOcultas((o) => new Set([...o, clave]));
    if (await ok) { router.refresh(); return; }
    setOcultas((o) => new Set([...o].filter((c) => c !== clave)));
  };

  const total = tarjetas.reduce((n, t) => n + t.senales.filter((s) => !ocultas.has(s.clave)).length, 0);

  return (
    <section aria-labelledby="radar" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="radar" className="text-lg font-semibold">Se nos está pasando</h2>
        <span className="text-[13px] text-white/40">{total ? `${total} ${total === 1 ? "aviso" : "avisos"}` : ""}</span>
      </div>
      {total === 0 ? (
        <p className="rounded-2xl border border-white/10 bg-lgb-surface px-4 py-5 text-sm text-white/50">
          Nada se nos está pasando. Todo lo que tiene fecha va a tiempo.
        </p>
      ) : (
        tarjetas.map((t) => <TarjetaRadar key={t.tipo} t={t} hoy={hoy} ocultas={ocultas} onFuera={onFuera} />)
      )}
      {sinTabla && (
        <p className="px-1 text-xs text-white/35">Para posponer avisos falta correr supabase-radar-pospuestos.sql.</p>
      )}
    </section>
  );
}
