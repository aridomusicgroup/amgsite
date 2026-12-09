import { Sk, SkRaiz, SkEncabezado, SkKpis, SkFilas } from "@/components/shared/Skeleton";

/**
 * Pantalla de carga genérica del panel: la que se ve en cualquier módulo que
 * no tenga la suya (Ventas, Pedidos, Beats, Ajustes…). Las pantallas pesadas
 * —Dashboard, Finanzas, Clientes y Producción— traen un `loading.tsx` propio
 * con su forma real; ese gana por estar más cerca de la página.
 *
 * Next la mete en un <Suspense> alrededor de la página, dentro del layout: el
 * menú no se mueve y sólo el contenido pasa a esqueleto.
 */
export default function PanelLoading() {
  return (
    <SkRaiz>
      <SkEncabezado />
      <div className="mb-6">
        <SkKpis cantidad={4} columnas="grid-cols-2 sm:grid-cols-4" />
      </div>
      <Sk className="h-9 w-full max-w-sm rounded-lg mb-4" />
      <SkFilas cantidad={6} />
    </SkRaiz>
  );
}
