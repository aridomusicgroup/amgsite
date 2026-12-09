import { Sk, SkRaiz, SkKpi, SkChips, SkTarjeta, SkGrafica } from "@/components/shared/Skeleton";

/**
 * Esqueleto del Dashboard. Vive en el grupo `(inicio)` y no junto al
 * `loading.tsx` del panel para no taparle la suya a los demás módulos: un
 * `loading.tsx` cubre también las rutas hijas que no tengan una propia.
 *
 * Replica el orden de `Dashboard.tsx`: periodo, filtros, indicadores, la barra
 * de "Cubres el mes", pestañas y las gráficas del Resumen.
 */
export default function DashboardLoading() {
  return (
    <SkRaiz>
      <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <h1 className="font-coolvetica text-3xl">Dashboard</h1>
          <p className="text-white/40 text-sm mt-1">Inteligencia del negocio · MXN</p>
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          <SkChips cantidad={5} clase="h-8 rounded-full" />
          <Sk className="h-8 w-36 rounded-lg" />
        </div>
      </div>

      <div className="flex gap-2 items-center flex-wrap mb-5">
        <Sk className="h-8 w-40 rounded-lg" />
        <Sk className="h-8 w-36 rounded-lg" />
        <Sk className="h-8 w-40 rounded-lg" />
        <Sk className="h-8 w-28 rounded-lg" />
        <Sk className="h-4 w-28" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 mb-6">
        {/* Sueltas (no con SkKpis) para que la barra ancha de "Cubres el mes"
            comparta la misma rejilla, como en Dashboard.tsx. */}
        {Array.from({ length: 6 }, (_, i) => <SkKpi key={i} grande />)}
        <div className="col-span-2 lg:col-span-6 flex items-center gap-4 rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-3">
          <Sk className="h-3 w-24" />
          <Sk className="h-6 w-20" />
          <Sk className="h-3 w-40 hidden sm:block" />
        </div>
      </div>

      <div className="mb-4">
        <SkChips cantidad={7} clase="h-8 rounded-full" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2"><SkGrafica alto="h-56" /></div>
        <SkTarjeta>
          <Sk className="h-5 w-40 mb-4" />
          <Sk className="h-56 w-full rounded-xl" />
        </SkTarjeta>
        <div className="lg:col-span-2">
          <SkTarjeta>
            <Sk className="h-5 w-36 mb-4" />
            <div className="flex flex-col gap-3">
              {["w-full", "w-4/5", "w-3/5", "w-2/5"].map((w) => <Sk key={w} className={`h-4 ${w}`} />)}
            </div>
          </SkTarjeta>
        </div>
        <SkTarjeta>
          <Sk className="h-5 w-44 mb-4" />
          <Sk className="h-28 w-full rounded-xl" />
        </SkTarjeta>
      </div>
    </SkRaiz>
  );
}
