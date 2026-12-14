import type { ReactNode } from "react";
import { Check, Clock } from "lucide-react";
import { ETIQUETA, type TipoSenal } from "@/lib/radar";

/**
 * Los pasos del tutorial de Hoy. Cada uno trae un dibujito de la parte que
 * explica, hecho con las mismas piezas que la pantalla (no capturas: así no se
 * desactualiza el día que cambie un color, y se ve bien en modo claro).
 */
export interface PasoTutorial {
  titulo: string;
  texto: ReactNode;
  dibujo: ReactNode;
  /** El dibujo ES contenido (no adorno) y el lector de pantalla debe leerlo. */
  dibujoSeLee?: boolean;
}

// Énfasis con color y no con peso: el 600 de Coolvetica es la versión comprimida y en un párrafo se lee mal.
const B = ({ children }: { children: ReactNode }) => <span className="text-white">{children}</span>;

const Caja = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`rounded-xl border border-white/10 bg-lgb-surface ${className}`}>{children}</div>
);

const Circulo = () => <span className="h-4 w-4 shrink-0 rounded-full border-2 border-white/30" />;

const ChipAmbar = ({ texto }: { texto: string }) => (
  <span className="shrink-0 rounded-full border border-amber-300/30 px-2 py-0.5 text-[11px] font-semibold text-amber-300">{texto}</span>
);

const Etiqueta = ({ texto }: { texto: string }) => (
  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">{texto}</span>
);

function TareaMini({ titulo, proyecto, arrastre }: { titulo: string; proyecto: string; arrastre?: string }) {
  return (
    <div className="flex items-center gap-2.5 border-b border-white/5 px-3 py-2.5 last:border-b-0">
      <Circulo />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium">{titulo}</p>
        <p className="truncate text-[11px] text-white/45">{proyecto}</p>
      </div>
      {arrastre && <ChipAmbar texto={arrastre} />}
      <span className="shrink-0 rounded-md border border-white/10 px-2 py-1 text-[11px] text-white/60">Mañana</span>
    </div>
  );
}

/** Qué avisa cada tarjeta, en una línea. El nombre sale de ETIQUETA: si cambia allá, cambia aquí. */
const QUE_ES: [TipoSenal, string][] = [
  ["atrasados", "la fecha de entrega de un proyecto ya pasó"],
  ["cobrar", "un cliente con saldo al que ya toca escribirle"],
  ["musicos", "un músico que ya grabó y falta pagarle"],
  ["cotizaciones", "se mandó hace días y nadie le ha dado seguimiento"],
  ["seguimientos", "llegó el día de la próxima acción con un cliente"],
  ["leads", "alguien nuevo escribió y no tiene siguiente paso"],
  ["quietos", "un proyecto lleva días sin avanzar"],
];

export const PASOS: PasoTutorial[] = [
  {
    titulo: "Hoy, de un vistazo",
    texto: (
      <>
        Es lo primero que ves al entrar. Tiene dos partes: <B>Tu día</B>, lo que te toca hoy, y <B>Se nos está
        pasando</B>, lo que alguien debería atender. Arriba cambias entre <B>Yo</B> y <B>Equipo</B>, que es el día
        de todos para la junta.
      </>
    ),
    dibujo: (
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="font-coolvetica text-xl">Hoy</span>
          <span className="flex rounded-full border border-white/10 p-0.5 text-[11px] font-semibold">
            <span className="rounded-full bg-white/10 px-2.5 py-1">Yo</span>
            <span className="px-2.5 py-1 text-white/50">Equipo</span>
          </span>
        </div>
        <div className="grid grid-cols-[1.35fr_1fr] gap-2.5">
          <Caja className="flex flex-col gap-1.5 p-2.5">
            <span className="text-[13px] font-semibold">Tu día</span>
            <span className="h-2 w-4/5 rounded-full bg-white/10" />
            <span className="h-2 w-3/5 rounded-full bg-white/10" />
            <span className="h-2 w-2/3 rounded-full bg-white/10" />
          </Caja>
          <Caja className="flex flex-col gap-1.5 p-2.5">
            <span className="text-[13px] font-semibold leading-tight">Se nos está pasando</span>
            <span className="h-2 w-3/4 rounded-full bg-amber-300/40" />
            <span className="h-2 w-1/2 rounded-full bg-white/10" />
          </Caja>
        </div>
      </div>
    ),
  },
  {
    titulo: "Tu día",
    texto: (
      <>
        Tus tareas con día de hoy. Toca el <B>círculo</B> cuando la termines y <B>Mañana</B> si hoy no sale. La raya
        de la izquierda es el <B>estado del proyecto</B>, con los colores del tablero. A una semana de la entrega sale un
        aviso <span className="text-red-300">rojo</span>; a 3 días o menos el renglón se tiñe y sube hasta arriba. Lo que
        viene arrastrándose de días anteriores se marca en <span className="text-amber-300">ámbar</span>.
      </>
    ),
    dibujo: (
      <Caja className="overflow-hidden">
        <TareaMini titulo="Mezclar" proyecto="El de la troca" arrastre="viene de ayer" />
        <TareaMini titulo="Masterizar" proyecto="Pa' la plebe" />
        <div className="flex items-center gap-2 px-3 py-2 text-[11px] text-white/40">
          <Check size={13} strokeWidth={2.6} className="text-green-400" />
          <span className="line-through">Subir a Drive · Morena</span>
        </div>
      </Caja>
    ),
  },
  {
    titulo: "Tareas sin día",
    texto: (
      <>
        Una tarea sin día no aparece en Tu día ni te avisa. Abre <B>Elegir para hoy</B> y trae las que sí vas a
        hacer, o mándalas a mañana.
      </>
    ),
    dibujo: (
      <div className="rounded-xl border border-dashed border-white/15">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <span className="text-[13px] font-medium">12 tareas tuyas sin día</span>
          <span className="rounded-full border border-white/20 px-2.5 py-1 text-[11px] font-semibold">Elegir para hoy</span>
        </div>
        <div className="border-t border-dashed border-white/10 px-3 py-2">
          <Etiqueta texto="Pa' la plebe" />
          <div className="flex items-center gap-2 pt-1">
            <span className="min-w-0 flex-1 truncate text-[13px]">Grabar charchetas</span>
            <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] font-semibold">Hoy</span>
            <span className="text-[11px] text-white/50">Mañana</span>
          </div>
        </div>
      </div>
    ),
  },
  {
    titulo: "Se nos está pasando",
    texto: (
      <>
        Cada tarjeta junta un tipo de pendiente y sólo sale si tiene algo. Los días en{" "}
        <span className="text-amber-300">ámbar</span> son los que ya urgen. En el celular las tarjetas
        llegan cerradas: tócalas para abrirlas.
      </>
    ),
    dibujo: (
      <Caja className="flex flex-col gap-2 p-3">
        <div className="flex items-center justify-between">
          <Etiqueta texto={ETIQUETA.cobrar} />
          <span className="text-[11px] font-semibold text-amber-300">1</span>
        </div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px]"><b className="font-semibold">$3,250 · </b>Botellas de tequila</p>
            <p className="truncate text-[11px] text-white/45">Saldo de la venta · sin escribirle</p>
          </div>
          <span className="text-[11px] font-semibold text-amber-300">23 d</span>
        </div>
        <span className="self-start rounded-full border border-white/20 px-3 py-1 text-[11px] font-semibold">Ir a cobranza</span>
      </Caja>
    ),
  },
  {
    titulo: "Qué avisa cada tarjeta",
    dibujoSeLee: true,
    texto: (
      <>
        Según tu puesto ves algunas o todas. En <B>Yo</B>, las entregas y los proyectos quietos son sólo de tus
        proyectos; en <B>Equipo</B>, de todos.
      </>
    ),
    dibujo: (
      <ul className="flex flex-col gap-1.5">
        {QUE_ES.map(([tipo, que]) => (
          <li key={tipo} className="text-[13px] leading-snug">
            <span className="text-white">{ETIQUETA[tipo]}</span>
            <span className="text-white/55"> · {que}</span>
          </li>
        ))}
      </ul>
    ),
  },
  {
    titulo: "Abrir o posponer",
    texto: (
      <>
        Toca un renglón para abrir la cosa exacta. El <B>reloj</B> lo pospone 3 días o una semana: en seguimientos
        la fecha se mueve de verdad en el CRM, y en lo demás sólo se esconde para ti. Para volver a ver esta guía,
        toca <B>Cómo se usa</B> arriba.
      </>
    ),
    dibujo: (
      <Caja className="flex flex-col gap-2 p-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px]">Mandarle el previo</p>
            <p className="truncate text-[11px] text-white/45">Seguimiento con un cliente</p>
          </div>
          <span className="text-[11px] font-semibold text-white/40">hoy</span>
          <span className="rounded-md bg-white/10 p-1 text-white"><Clock size={13} /></span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["Ya lo hice", "En 3 días", "En una semana"].map((x) => (
            <span key={x} className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-white/60">{x}</span>
          ))}
        </div>
      </Caja>
    ),
  },
];
