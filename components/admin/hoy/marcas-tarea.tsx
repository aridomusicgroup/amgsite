import { AlertTriangle, CalendarClock } from "lucide-react";
import { ESTADO_PROY_BORDE, ESTADO_PROY_COLOR, ESTADO_PROY_LABEL, ESTADO_PROY_PUNTO } from "@/lib/erp-data";
import type { NivelUrgencia, UrgenciaEntrega } from "@/lib/hoy-dia";

// Cómo se marca una tarea en Hoy. Dos señales que no se mezclan:
//  · el COLOR del estado de su proyecto (los mismos que el tablero de Producción),
//  · el ROJO de la entrega: a una semana sale el aviso; a 3 días o menos el renglón
//    se tiñe, y entre más encima (hoy, vencida) más fuerte.

/** Borde izquierdo del renglón con el color del estado del proyecto. */
export const bordeEstado = (estado: string): string => ESTADO_PROY_BORDE[estado] ?? "border-l-white/15";

/** Tinte rojo del renglón: más fuerte entre más encima está la entrega. */
const FONDO: Record<NivelUrgencia, string> = {
  vencida: "bg-red-500/[0.08]",
  hoy: "bg-red-500/[0.05]",
  pronto: "bg-red-500/[0.035]",
  cerca: "",
};
export const fondoUrgencia = (u: UrgenciaEntrega | null): string => (u ? FONDO[u.nivel] : "");

/** "Producción", "Revisión"… en su color. */
export function EstadoPill({ estado }: { estado: string }) {
  const label = ESTADO_PROY_LABEL[estado];
  if (!label) return null;
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${ESTADO_PROY_COLOR[estado] ?? "bg-white/10 text-white/60"}`}>
      {label}
    </span>
  );
}

/** Punto del color del estado, para listas de una línea. */
export function EstadoPunto({ estado }: { estado: string }) {
  return (
    <span
      role="img"
      aria-label={ESTADO_PROY_LABEL[estado] ?? estado}
      title={ESTADO_PROY_LABEL[estado] ?? estado}
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${ESTADO_PROY_PUNTO[estado] ?? "bg-white/30"}`}
    />
  );
}

const BADGE: Record<NivelUrgencia, string> = {
  vencida: "border-red-400/50 bg-red-500/15 text-red-300",
  hoy: "border-red-400/40 bg-red-500/10 text-red-300",
  pronto: "border-red-400/30 bg-red-500/10 text-red-300",
  cerca: "border-red-400/20 text-red-300/80",
};

/** El aviso de la entrega: "Entrega vencida hace 2 días", "Se entrega mañana · dale prioridad"… */
export function UrgenciaBadge({ u }: { u: UrgenciaEntrega | null }) {
  if (!u) return null;
  const Icono = u.nivel === "cerca" ? CalendarClock : AlertTriangle;
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${BADGE[u.nivel]}`}>
      <Icono size={12} strokeWidth={2.4} className="shrink-0" aria-hidden />
      <span className="truncate">{u.texto}</span>
    </span>
  );
}
