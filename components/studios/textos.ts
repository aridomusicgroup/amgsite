import { DOMAINS, SOCIALS } from "@/lib/site";

const whatsapp = (mensaje: string) => `${SOCIALS.whatsapp}?text=${encodeURIComponent(mensaje)}`;

/** Todo el texto de la portada de Arido Studios, junto, para corregirlo sin buscar en componentes. */
export const TEXTOS = {
  es: {
    // Los #ancla son los mismos de siempre: las demás páginas enlazan a ellos.
    menu: [
      { label: "Estudio", href: "/#servicios" },
      { label: "Canciones", href: "/#trabajo" },
      { label: "Beats", href: DOMAINS.beats },
      { label: "Cursos", href: "/cursos" },
      { label: "Cotizador", href: "/cotizador" },
      { label: "Diseño visual", href: "/diseno" },
      { label: "Mi cuenta", href: "/cuenta" },
    ],
    abrirMenu: "Menú",
    cerrarMenu: "Cerrar",
    idioma: "View in English",
    solicitar: { label: "Solicitar una sesión", href: whatsapp("Hola, quiero solicitar una sesión en Arido Studios.") },
    hero: { linea1: "Regional", linea2: "mexicano", texto: "Estudio de producción y grabación" },
    estudio: {
      titulo: "Corridos tumbados, bélicos y sierreño.",
      texto: "Producimos, grabamos, mezclamos y masterizamos tu canción hasta dejarla lista para publicar.",
      alt: "Músico grabando una docerola frente al micrófono, con la cabeza inclinada sobre la guitarra",
      pausar: "Pausar video",
      reproducir: "Reproducir video",
    },
    canciones: { titulo: "Ya salieron de aquí", texto: "Producciones y beats nuestros que ya puedes escuchar." },
    cierre: { titulo: "¿Qué vas a grabar?", texto: "Escríbenos por WhatsApp y cuéntanos de tu canción." },
    privacidad: "Privacidad",
  },
  en: {
    menu: [
      { label: "Studio", href: "/#servicios" },
      { label: "Songs", href: "/#trabajo" },
      { label: "Beats", href: DOMAINS.beats },
      { label: "Courses", href: "/cursos" },
      { label: "Pricing", href: "/cotizador" },
      { label: "Visual design", href: "/diseno" },
      { label: "My account", href: "/cuenta" },
    ],
    abrirMenu: "Menu",
    cerrarMenu: "Close",
    idioma: "Ver en español",
    solicitar: { label: "Request a session", href: whatsapp("Hi, I'd like to request a session at Arido Studios.") },
    hero: { linea1: "Regional", linea2: "Mexican", texto: "Production and recording studio" },
    estudio: {
      titulo: "Corridos tumbados, bélicos and sierreño.",
      texto: "We produce, record, mix and master your song until it is ready to release.",
      alt: "Musician recording a twelve-string guitar at the microphone, head bent over the guitar",
      pausar: "Pause video",
      reproducir: "Play video",
    },
    canciones: { titulo: "Made here, out now", texto: "Our productions and beats, ready to listen to." },
    cierre: { titulo: "What are you recording?", texto: "Message us on WhatsApp and tell us about your song." },
    privacidad: "Privacy",
  },
};

export const REDES = [
  { label: "Instagram", href: SOCIALS.instagramArido },
  { label: "YouTube", href: SOCIALS.youtube },
  { label: "TikTok", href: SOCIALS.tiktok },
];

/** Margen lateral de toda la portada. */
export const ORILLA = "px-6 sm:px-12";
