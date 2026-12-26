"use client";
import { useLang } from "@/lib/i18n";
import { Rendija } from "./Rendija";
import { ORILLA, TEXTOS } from "./textos";

export function StudiosEstudio() {
  const { lang } = useLang();
  const { titulo, texto, ...video } = TEXTOS[lang].estudio;
  return (
    <section id="servicios" className="md:grid md:min-h-dvh md:grid-cols-[1fr_minmax(200px,17vw)_minmax(0,46vw)]">
      <div className="mx-auto h-[72dvh] w-[42vw] md:col-start-2 md:mx-0 md:h-auto md:w-auto">
        <Rendija {...video} />
      </div>
      <div className={`${ORILLA} pt-16 md:self-center md:pt-0 md:pl-[max(4.5rem,6vw)]`}>
        <h2 className="text-[2.5rem] leading-[1.04] tracking-[-0.03em] text-balance sm:text-6xl xl:text-7xl">{titulo}</h2>
        <p className="mt-6 max-w-[34ch] text-lg leading-snug text-st-crema/65 sm:mt-8 sm:text-xl">{texto}</p>
      </div>
    </section>
  );
}
