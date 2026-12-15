import { Sk, SkRaiz } from "@/components/shared/Skeleton";

/**
 * Esqueleto de Hoy: copia la forma de `HoyPanel` (mismas tarjetas, bordes y
 * columnas) para que al llegar los datos nada brinque. Si cambia el diseño de
 * Hoy (TuDia, RadarHoy), ajustar esto también.
 *
 * Igual que la real: en el celular primero el radar (tarjetas cerradas, una
 * línea cada una) y luego el día; en escritorio el día a la izquierda.
 */

// Renglones de "Tu día": anchos del título y del proyecto, y si trae el aviso de entrega.
const RENGLONES = [
  { titulo: "w-3/5", proyecto: "w-2/5", aviso: true },
  { titulo: "w-2/3", proyecto: "w-1/3", aviso: false },
  { titulo: "w-1/2", proyecto: "w-2/5", aviso: false },
];

// Tarjetas del radar: cuántos avisos trae cada una y el ancho de su etiqueta.
const TARJETAS = [
  { renglones: 2, etiqueta: "w-20", accion: "w-32" },
  { renglones: 1, etiqueta: "w-28", accion: "w-36" },
  { renglones: 3, etiqueta: "w-24", accion: "w-28" },
  { renglones: 2, etiqueta: "w-16", accion: "w-32" },
];

const ANCHOS_AVISO = ["w-3/4", "w-2/3", "w-4/5"];

const TARJETA = "rounded-2xl border border-white/10 bg-lgb-surface";

/** Título de sección ("Tu día", "Se nos está pasando") con su contador a la derecha. */
function Titulo({ ancho }: { ancho: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Sk className={`h-5 my-1 ${ancho}`} />
      <Sk className="h-3 w-16" />
    </div>
  );
}

function RenglonDia({ titulo, proyecto, aviso }: (typeof RENGLONES)[number]) {
  return (
    <div className="border-b border-l-4 border-white/5 border-l-white/10 px-4 py-3.5 last:border-b-0">
      <div className="flex items-center gap-3.5">
        <Sk className="h-[22px] w-[22px] shrink-0 rounded-full" />
        <div className="min-w-0 flex-1">
          <Sk className={`h-4 my-[3px] max-w-xs ${titulo}`} />
          <Sk className={`h-3 mt-2 max-w-[12rem] ${proyecto}`} />
        </div>
        <Sk className="h-[30px] w-[68px] shrink-0 rounded-lg" />
      </div>
      <div className="mt-2 flex items-center gap-1.5 pl-9">
        <Sk className="h-[22px] w-20 rounded-full" />
        {aviso && <Sk className="h-[22px] w-36 rounded-full" />}
      </div>
    </div>
  );
}

function TuDiaSk() {
  return (
    <div className="flex flex-col gap-3">
      <Titulo ancho="w-20" />

      <div className={`overflow-hidden ${TARJETA}`}>
        {RENGLONES.map((r, i) => <RenglonDia key={i} {...r} />)}
      </div>

      {/* "N tareas tuyas sin día" + "Elegir para hoy" */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-white/15 px-4 py-4">
        <div className="flex flex-col gap-2">
          <Sk className="h-4 w-40" />
          <Sk className="h-3 w-64 max-w-full" />
        </div>
        <Sk className="h-9 w-36 rounded-full" />
      </div>

      {/* Mañana */}
      <div className="flex flex-col gap-2 px-1">
        <Sk className="h-3 w-44" />
        {["w-3/5", "w-2/5"].map((ancho) => (
          <div key={ancho} className="flex items-center gap-2">
            <Sk className="h-2 w-2 shrink-0 rounded-full" />
            <Sk className={`h-3 ${ancho}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

function RadarSk() {
  return (
    <div className="flex flex-col gap-3">
      <Titulo ancho="w-44" />
      {TARJETAS.map((t, i) => (
        <div key={i} className={TARJETA}>
          {/* Cabecera: etiqueta y cuántos. En el celular es lo único que se ve. */}
          <div className="flex items-center justify-between gap-3 px-4 pb-3.5 pt-3.5 md:pb-1">
            <Sk className={`h-3 my-0.5 ${t.etiqueta}`} />
            <Sk className="h-3 w-6" />
          </div>
          <div className="hidden flex-col gap-1 px-4 pb-4 md:flex">
            {Array.from({ length: t.renglones }, (_, k) => (
              <div key={k} className="flex items-start gap-2.5 py-1">
                <div className="min-w-0 flex-1">
                  <Sk className={`h-4 my-0.5 ${ANCHOS_AVISO[(i + k) % ANCHOS_AVISO.length]}`} />
                  <Sk className="h-3 w-1/2 mt-2" />
                </div>
                <Sk className="h-3 w-8 mt-1 shrink-0" />
                <Sk className="h-[23px] w-[23px] shrink-0 rounded-md" />
              </div>
            ))}
            <Sk className={`mt-2 h-[34px] rounded-full ${t.accion}`} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function HoyLoading() {
  return (
    <SkRaiz etiqueta="Cargando tu día">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            {/* La fecha y tu nombre */}
            <Sk className="h-3 w-48 my-1" />
            <h1 className="font-coolvetica text-3xl">Hoy</h1>
          </div>
          <div className="flex items-center gap-2">
            <Sk className="h-[30px] w-28 rounded-full" />
            {/* Selector Yo / Equipo: el marco es el real, los botones laten */}
            <div className="flex gap-1 rounded-full border border-white/10 p-0.5">
              <Sk className="h-[30px] w-11 rounded-full" />
              <Sk className="h-[30px] w-[72px] rounded-full" />
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:items-start">
          <div className="order-2 min-w-0 md:order-1"><TuDiaSk /></div>
          <div className="order-1 min-w-0 md:order-2"><RadarSk /></div>
        </div>
      </div>
    </SkRaiz>
  );
}
