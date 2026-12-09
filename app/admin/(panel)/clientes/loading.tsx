import { Sk, SkRaiz, SkEncabezado, SkKpis, SkChips, SkTarjeta, SkFilas } from "@/components/shared/Skeleton";

/** Esqueleto de Clientes / CRM: 4 indicadores, los paneles plegados y la lista con su buscador. */
export default function ClientesLoading() {
  return (
    <SkRaiz>
      <SkEncabezado
        titulo="Clientes / CRM"
        subtitulo="Todos los contactos de todos los canales, con su etapa y cuánto han comprado."
        acciones={<Sk className="h-9 w-9 rounded-xl" />}
      />

      <div className="mb-6">
        <SkKpis cantidad={4} columnas="grid-cols-2 sm:grid-cols-4" />
      </div>

      {/* Cartera, Cobranza y Recompra: tarjetas de un solo renglón. */}
      <div className="flex flex-col gap-3 mb-6">
        {Array.from({ length: 3 }, (_, i) => (
          <SkTarjeta key={i} className="px-4 py-3.5">
            <div className="flex items-center gap-3">
              <Sk className="h-5 w-5 rounded" />
              <Sk className="h-4 w-44" />
              <Sk className="h-4 w-16 ml-auto" />
            </div>
          </SkTarjeta>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Sk className="h-9 flex-1 min-w-[180px] rounded-lg" />
        <Sk className="h-9 w-36 rounded-lg" />
      </div>
      <div className="mb-4">
        <SkChips cantidad={7} clase="h-7 rounded-full" />
      </div>
      <SkFilas cantidad={8} conBoton={false} />
    </SkRaiz>
  );
}
