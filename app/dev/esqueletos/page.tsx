import { notFound } from "next/navigation";
import PanelLoading from "@/app/admin/(panel)/loading";
import HoyLoading from "@/app/admin/(panel)/hoy/loading";
import DashboardLoading from "@/app/admin/(panel)/(inicio)/loading";
import FinanzasLoading from "@/app/admin/(panel)/finanzas/loading";
import ClientesLoading from "@/app/admin/(panel)/clientes/loading";
import ProduccionLoading from "@/app/admin/(panel)/produccion/loading";
import CuentaLoading from "@/app/cuenta/(inicio)/loading";
import PedidoLoading from "@/app/cuenta/pedido/[id]/loading";

/**
 * Banco de pruebas de las pantallas de carga (`loading.tsx`): sin sesión ni
 * datos, para revisarlas en escritorio, a 375px y en modo claro.
 * `?ver=hoy|dashboard|panel|finanzas|clientes|produccion|cuenta|pedido` y `&claro=1`.
 * En producción no existe.
 */
const VISTAS = {
  hoy: { label: "Hoy", Vista: HoyLoading, panel: true },
  dashboard: { label: "Dashboard", Vista: DashboardLoading, panel: true },
  panel: { label: "Genérica del panel", Vista: PanelLoading, panel: true },
  finanzas: { label: "Finanzas", Vista: FinanzasLoading, panel: true },
  clientes: { label: "Clientes", Vista: ClientesLoading, panel: true },
  produccion: { label: "Producción", Vista: ProduccionLoading, panel: true },
  cuenta: { label: "Mi cuenta", Vista: CuentaLoading, panel: false },
  pedido: { label: "Pedido", Vista: PedidoLoading, panel: false },
} as const;
type VistaId = keyof typeof VISTAS;

export default async function Page({ searchParams }: { searchParams: Promise<{ ver?: string; claro?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const sp = await searchParams;
  const ver: VistaId = sp.ver && sp.ver in VISTAS ? (sp.ver as VistaId) : "dashboard";
  const claro = sp.claro === "1";
  const { Vista, panel } = VISTAS[ver];

  return (
    <div className={`min-h-screen bg-lgb-black text-white ${claro ? "panel-light" : ""}`}>
      <nav className="flex flex-wrap items-center gap-1.5 border-b border-white/10 p-3 text-xs">
        {(Object.keys(VISTAS) as VistaId[]).map((id) => (
          <a key={id} href={`?ver=${id}${claro ? "&claro=1" : ""}`}
            className={`rounded-full px-3 py-1 ${id === ver ? "bg-lgb-red text-white" : "bg-white/5 text-white/60"}`}>
            {VISTAS[id].label}
          </a>
        ))}
        <a href={`?ver=${ver}${claro ? "" : "&claro=1"}`} className="ml-auto rounded-full bg-white/5 px-3 py-1 text-white/60">
          {claro ? "Modo oscuro" : "Modo claro"}
        </a>
      </nav>
      {/* El panel real lleva el menú a la izquierda (md:ml-60): se respeta para que el ancho sea el verdadero. */}
      {panel ? <div className="p-5 sm:p-8 md:ml-60"><Vista /></div> : <Vista />}
    </div>
  );
}
