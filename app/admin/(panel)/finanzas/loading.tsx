import { Sk, SkRaiz, SkEncabezado, SkKpis, SkTarjeta } from "@/components/shared/Skeleton";

/** Esqueleto de Finanzas: título real, las tres pestañas, los 4 totales, las bolsas y el reparto. */
export default function FinanzasLoading() {
  return (
    <SkRaiz>
      <SkEncabezado
        titulo="Finanzas"
        subtitulo="Ingresos, costos, nómina y reparto · todo en MXN"
        acciones={
          <div className="flex items-center gap-2">
            <Sk className="h-9 w-40 rounded-xl" />
            <Sk className="h-9 w-9 rounded-xl" />
          </div>
        }
      />

      <div className="flex gap-1.5 mb-3">
        <Sk className="h-9 w-28 rounded-xl" />
        <Sk className="h-9 w-24 rounded-xl" />
        <Sk className="h-9 w-32 rounded-xl" />
      </div>
      <Sk className="h-4 w-80 max-w-full mb-6" />

      <div className="space-y-6">
        <div>
          <SkKpis cantidad={4} columnas="grid-cols-2 lg:grid-cols-4" separacion="gap-4" grande />
          <Sk className="h-3 w-3/4 max-w-xl mt-3" />
        </div>

        <SkTarjeta>
          <Sk className="h-5 w-40 mb-4" />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="rounded-xl border border-white/8 p-3">
                <Sk className="h-3 w-16" />
                <Sk className="h-5 w-20 mt-2" />
                <Sk className="h-1.5 w-full mt-3 rounded-full" />
              </div>
            ))}
          </div>
        </SkTarjeta>

        <SkTarjeta>
          <Sk className="h-5 w-48 mb-4" />
          <div className="flex flex-col gap-3">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Sk className="h-4 w-28" />
                <Sk className="h-4 flex-1" />
                <Sk className="h-4 w-20" />
              </div>
            ))}
          </div>
        </SkTarjeta>
      </div>
    </SkRaiz>
  );
}
