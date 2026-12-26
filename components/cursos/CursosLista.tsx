"use client";
import Image from "next/image";
import type { CursoTarjeta } from "@/lib/cursos-tarjeta";
import { useLang } from "@/lib/i18n";
import { TEXTO } from "@/components/studios/estilos";
import { Encabezado } from "@/components/studios/Marco";
import { ORILLA } from "@/components/studios/textos";
import { TarjetaCurso } from "./TarjetaCurso";

const TEXTOS = {
  es: {
    titulo: "Aprende con nosotros",
    texto: "Cursos en línea hechos por el equipo de Arido: lo mismo que usamos en el estudio para grabar regional mexicano.",
    vacio: "Muy pronto. Síguenos en redes para enterarte del primero.",
  },
  en: {
    titulo: "Learn with us",
    texto: "Online courses by the Arido team: the same things we use in the studio to record regional Mexican music.",
    vacio: "Coming soon. Follow us to hear about the first one.",
  },
};

/** /cursos. Sin cursos visibles dice "muy pronto". */
export function CursosLista({ cursos }: { cursos: CursoTarjeta[] }) {
  const { lang } = useLang();
  const t = TEXTOS[lang];
  return (
    <div id="cursos" className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(200px,22vw)]">
      <div>
        <Encabezado titulo={t.titulo} texto={t.texto} />
        <div className={`${ORILLA} grid gap-24 pb-24 sm:pb-32`}>
          {cursos.length ? cursos.map((c) => <TarjetaCurso key={c.id} c={c} lang={lang} />) : <p className={TEXTO}>{t.vacio}</p>}
        </div>
      </div>
      <div aria-hidden="true" className="relative mx-auto h-[60dvh] w-[42vw] md:sticky md:top-0 md:mx-0 md:h-dvh md:w-auto">
        <Image src="/studios/rendija.webp" alt="" fill unoptimized loading="eager" className="object-cover" />
        <div className="absolute inset-0 bg-linear-to-t from-st-noche to-transparent to-30%" />
      </div>
    </div>
  );
}
