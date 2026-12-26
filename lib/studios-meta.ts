import type { Metadata } from "next";

const SITIO = "https://aridomusicgroup.com";

/**
 * Título, iconos y tarjeta para compartir de las páginas de Arido Studios.
 * El título va `absolute` para no heredar la plantilla del layout raíz, que
 * también cubre la tienda de beats y el panel.
 */
export function metaStudios({ titulo, descripcion, ruta, indexar = true }: {
  titulo: string; descripcion?: string; ruta?: string; indexar?: boolean;
}): Metadata {
  const completo = `${titulo} | Arido Studios`;
  const base: Metadata = {
    title: { absolute: completo },
    description: descripcion,
    icons: { icon: "/icon-studios.png", apple: "/apple-icon-studios.png" },
  };
  if (!indexar || !ruta) return { ...base, robots: { index: false } };
  const url = `${SITIO}${ruta}`;
  return {
    ...base,
    alternates: { canonical: url },
    openGraph: {
      title: completo,
      description: descripcion,
      url,
      siteName: "Arido Studios",
      images: [{ url: "/og-studios.jpg", width: 1200, height: 630 }],
      locale: "es_MX",
      type: "website",
    },
  };
}
