"use client";
import { getImageProps } from "next/image";
import { useLang } from "@/lib/i18n";
import { Solicitar } from "./Solicitar";
import { ORILLA, TEXTOS } from "./textos";

/** En celular, el cactus solo; de tableta en adelante, el paisaje completo con la sierra. */
const { props: CACTUS } = getImageProps({
  src: "/studios/desierto.webp", alt: "", width: 1075, height: 1800, unoptimized: true, loading: "eager", fetchPriority: "high",
});

/** Noche cerrada: el cactus aparece despacio, como cuando los ojos se acostumbran a la oscuridad. */
export function StudiosHero() {
  const { lang } = useLang();
  const { hero } = TEXTOS[lang];
  return (
    <section id="inicio" className="relative flex min-h-dvh flex-col justify-end overflow-hidden">
      <div aria-hidden="true" className="absolute right-0 bottom-[20%] aspect-[860/1440] h-4/5 motion-safe:animate-[amanece_2.6s_ease-out_both] md:bottom-0 md:aspect-video md:h-full">
        <picture>
          <source media="(min-width: 48rem)" srcSet="/studios/desierto-ancho.webp" />
          <img {...CACTUS} alt="" className="absolute inset-0 h-full w-full object-cover object-bottom" />
        </picture>
        <div className="absolute inset-0 bg-linear-to-r from-st-noche to-transparent to-45% md:from-15% md:to-65%" />
        <div className="absolute inset-0 bg-linear-to-b from-st-noche to-transparent to-30%" />
        <div className="absolute inset-0 bg-linear-to-t from-st-noche to-transparent to-50% md:hidden" />
      </div>

      <div className={`${ORILLA} relative pt-32 pb-8 sm:pb-11`}>
        <h1 className="font-gotica text-[clamp(4rem,18.5vw,4.75rem)] leading-[0.92] sm:text-[clamp(4.75rem,7.5vw,8rem)]">
          <span className="block">{hero.linea1}</span>
          <span className="block">{hero.linea2}</span>
        </h1>
        <p className="mt-5 text-lg text-st-crema/65 sm:mt-7 sm:text-xl">{hero.texto}</p>
        <div className="mt-6 sm:mt-8"><Solicitar /></div>
      </div>
    </section>
  );
}
