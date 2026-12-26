import type { Metadata } from "next";
import { StudiosMarco } from "@/components/studios/Marco";
import { StudiosHero } from "@/components/studios/Hero";
import { StudiosEstudio } from "@/components/studios/Estudio";
import { StudiosCanciones } from "@/components/studios/Canciones";
import { StudiosCierre } from "@/components/studios/Cierre";

const DESCRIPCION =
  "Estudio de producción y grabación de regional mexicano en San Luis Potosí. Producimos, grabamos, mezclamos y masterizamos corridos tumbados, bélicos y sierreño.";

export const metadata: Metadata = {
  title: "Arido Studios | Producción de regional mexicano",
  description: DESCRIPCION,
  keywords: [
    "arido studios",
    "arido music group",
    "casa productora regional mexicano",
    "producción de corridos",
    "corridos tumbados",
    "productor musical méxico",
    "latino gang beats",
    "mezcla y masterización",
  ],
  alternates: { canonical: "https://aridomusicgroup.com" },
  icons: { icon: "/icon-studios.png", apple: "/apple-icon-studios.png" },
  openGraph: {
    title: "Arido Studios | Producción de regional mexicano",
    description: DESCRIPCION,
    url: "https://aridomusicgroup.com",
    siteName: "Arido Studios",
    images: [{ url: "/og-studios.jpg", width: 1200, height: 630 }],
    locale: "es_MX",
    type: "website",
  },
};

const orgJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Arido Studios",
  alternateName: ["Árido Music Group", "Arido Music Group"],
  parentOrganization: { "@type": "Organization", name: "Arido Music Group" },
  url: "https://aridomusicgroup.com",
  logo: "https://aridomusicgroup.com/icon-studios.png",
  description: DESCRIPCION,
  email: "latinogangbeats@gmail.com",
  telephone: "+52-488-178-0213",
  address: { "@type": "PostalAddress", addressRegion: "San Luis Potosí", addressCountry: "MX" },
  sameAs: [
    "https://www.instagram.com/aridomusicgroup/",
    "https://www.instagram.com/latinogangbeats/",
    "https://www.youtube.com/@LatinoGangBeats",
    "https://www.beatstars.com/latinogangbeats",
  ],
};

export default function Home() {
  return (
    <StudiosMarco>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd).replace(/</g, "\\u003c") }}
      />
      <StudiosHero />
      <StudiosEstudio />
      <StudiosCanciones />
      <StudiosCierre />
    </StudiosMarco>
  );
}
