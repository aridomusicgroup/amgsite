import type { Metadata } from "next";
import { DisenoLanding } from "@/components/diseno/DisenoLanding";
import { StudiosMarco } from "@/components/studios/Marco";
import { catalogoDisenoPublico, ejemplosDiseno } from "@/lib/diseno-catalogo";
import { metaStudios } from "@/lib/studios-meta";

export const metadata: Metadata = metaStudios({
  titulo: "Diseño visual para artistas: portada, canvas y video",
  descripcion:
    "Portada (cover art), canvas de Spotify, visualizer para YouTube, lyric video, logo y branding para tu lanzamiento. Paquetes desde $1,050 MXN.",
  ruta: "/diseno",
});

// La caché del catálogo dura 60 s; sin esto la página quedaría congelada desde el build.
export const revalidate = 60;

export default async function DisenoPage() {
  // Sin el costo del diseñador: esto viaja al navegador.
  const servicios = await catalogoDisenoPublico();
  const catalogoJsonLd = {
    "@context": "https://schema.org",
    "@type": "OfferCatalog",
    name: "Diseño visual para artistas",
    url: "https://aridomusicgroup.com/diseno",
    itemListElement: servicios.map((s) => ({
      "@type": "Offer",
      price: s.precio,
      priceCurrency: "MXN",
      itemOffered: { "@type": "Service", name: s.nombre.es, provider: { "@type": "Organization", name: "Arido Studios" } },
    })),
  };

  return (
    <StudiosMarco>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(catalogoJsonLd).replace(/</g, "\\u003c") }}
      />
      <DisenoLanding servicios={servicios} ejemplos={ejemplosDiseno()} />
    </StudiosMarco>
  );
}
