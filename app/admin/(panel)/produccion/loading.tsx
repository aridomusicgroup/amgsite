import { Sk, SkRaiz, SkEncabezado, SkKpis, SkChips } from "@/components/shared/Skeleton";

// Cuántas tarjetas lleva cada columna del tablero (cola, producción, revisión, entregado).
const TARJETAS_POR_COLUMNA = [3, 2, 2, 1];

/**
 * Esqueleto de Producción: título real, indicadores, la barra de filtros y las
 * cuatro columnas base del tablero (mismo ancho `w-72` que las de verdad, con
 * scroll horizontal, para que no salte al llegar los datos).
 */
export default function ProduccionLoading() {
  return (
    <SkRaiz>
      <SkEncabezado
        titulo="Producción"
        subtitulo="Producciones y tareas del equipo · muévelas por etapa"
        acciones={
          <div className="flex items-center gap-2">
            <Sk className="h-9 w-9 rounded-xl" />
            <Sk className="h-9 w-9 rounded-xl" />
          </div>
        }
      />

      <div className="mb-5">
        <SkKpis cantidad={6} columnas="grid-cols-2 lg:grid-cols-6" />
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Sk className="h-9 flex-1 min-w-[160px] rounded-lg" />
        <SkChips cantidad={5} clase="h-8 rounded-full" />
        <Sk className="h-9 w-44 rounded-lg" />
        <Sk className="h-9 w-32 rounded-lg" />
        <Sk className="h-8 w-40 rounded-full ml-auto" />
        <Sk className="h-8 w-20 rounded-full" />
      </div>

      <div className="flex gap-3 overflow-x-auto pb-3">
        {TARJETAS_POR_COLUMNA.map((tarjetas, col) => (
          <div key={col} className="shrink-0 w-72 rounded-xl p-1">
            <div className="flex items-center justify-between mb-2 px-1">
              <Sk className="h-5 w-24 rounded-full" />
              <Sk className="h-3 w-4" />
            </div>
            <div className="flex flex-col gap-2">
              {Array.from({ length: tarjetas }, (_, i) => (
                <div key={i} className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
                  <Sk className="h-4 w-4/5" />
                  <Sk className="h-3 w-1/2 mt-2" />
                  <div className="flex items-center gap-2 mt-4">
                    <Sk className="h-5 w-16 rounded-full" />
                    <Sk className="h-5 w-12 rounded-full" />
                    <Sk className="h-6 w-6 rounded-full ml-auto" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </SkRaiz>
  );
}
