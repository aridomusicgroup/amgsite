"use client";
import Image from "next/image";
import Link from "next/link";
import { useLang } from "@/lib/i18n";
import { Solicitar } from "./Solicitar";
import { ORILLA, REDES, TEXTOS } from "./textos";

const ENLACE = "inline-flex min-h-11 items-center transition-colors hover:text-st-crema";

/** Cierra donde empezó: el mismo desierto, ahora del otro lado. */
export function StudiosCierre() {
  const { lang } = useLang();
  const t = TEXTOS[lang].cierre;
  return (
    <section id="contacto" className="relative flex min-h-[92dvh] flex-col overflow-hidden md:justify-center">
      <div aria-hidden="true" className="absolute bottom-0 left-0 aspect-[1080/1125] h-[52%] md:h-full">
        <Image src="/studios/desierto-cierre.webp" alt="" fill unoptimized className="object-cover object-bottom" />
        <div className="absolute inset-0 bg-linear-to-l from-st-noche to-transparent to-50%" />
        <div className="absolute inset-0 bg-linear-to-b from-st-noche to-transparent to-40%" />
        <div className="absolute inset-0 bg-linear-to-t from-st-noche to-transparent to-25%" />
      </div>
      <div className={`${ORILLA} relative py-20 md:ml-auto md:py-24 md:w-[56vw] md:pl-0`}>
        <h2 className="font-gotica text-[clamp(3.5rem,15.5vw,4.5rem)] leading-[0.95] text-balance sm:text-[clamp(4.5rem,7vw,7.5rem)]">{t.titulo}</h2>
        <p className="mt-6 max-w-[34ch] text-lg leading-snug text-st-crema/65 sm:mt-8 sm:text-xl">{t.texto}</p>
        <div className="mt-6 sm:mt-8"><Solicitar /></div>
      </div>
    </section>
  );
}

export function StudiosPie() {
  const { lang } = useLang();
  return (
    <footer className={`${ORILLA} flex flex-col gap-x-10 gap-y-4 pt-10 pb-8 text-st-crema/65 md:flex-row md:items-center md:justify-between`}>
      <p>by. Arido Music Group, San Luis Potosí</p>
      <ul className="flex flex-wrap gap-x-7">
        {REDES.map((r) => (
          <li key={r.label}><a href={r.href} target="_blank" rel="noopener noreferrer" className={ENLACE}>{r.label}</a></li>
        ))}
        <li><Link href="/privacidad" className={ENLACE}>{TEXTOS[lang].privacidad}</Link></li>
      </ul>
    </footer>
  );
}
