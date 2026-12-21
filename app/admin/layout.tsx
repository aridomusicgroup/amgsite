import type { Metadata, Viewport } from "next";

/**
 * Todo /admin (login incluido) se anuncia como app instalable: manifest, ícono
 * de iPhone y modo "app web". Si sólo lo tuvieran las pantallas de adentro, al
 * agregar al inicio desde el login (lo normal en iPhone: Safari no comparte la
 * sesión con la app) el teléfono pone una LETRA y lo guarda como marcador del
 * navegador, y las notificaciones se abren en el navegador en vez de la app.
 */
export const metadata: Metadata = {
  title: "Panel ARIDO",
  robots: { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ARIDO", statusBarStyle: "black-translucent" },
  // `icons` aquí reemplaza COMPLETO al del layout raíz: repetir el de iPhone.
  icons: { icon: "/icon-arido.png", apple: "/apple-icon-arido.png" },
};
export const viewport: Viewport = { themeColor: "#0a0a0a" };

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
