import type { Metadata } from "next";
import { Cotizador } from "@/components/cotizador/Cotizador";
import { StudiosMarco } from "@/components/studios/Marco";
import { getCatalogo } from "@/lib/servicios-catalogo";
import { catalogoPublico } from "@/lib/servicios";
import { metaStudios } from "@/lib/studios-meta";

export const metadata: Metadata = metaStudios({
  titulo: "Cotizador: arma tu producción",
  descripcion:
    "Arma tu paquete de producción de regional mexicano: beat personalizado, instrumentos extra, mezcla y master. Cotiza al instante y paga en línea.",
  ruta: "/cotizador",
});

// La caché del catálogo dura 60 s; sin esto la página quedaría congelada desde el build.
export const revalidate = 60;

export default async function CotizadorPage() {
  const catalogo = catalogoPublico(await getCatalogo());
  return (
    <StudiosMarco>
      <Cotizador catalogo={catalogo} />
    </StudiosMarco>
  );
}
