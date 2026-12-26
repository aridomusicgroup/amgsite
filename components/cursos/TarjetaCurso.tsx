import Link from "next/link";
import type { CursoTarjeta } from "@/lib/cursos-tarjeta";
import { TITULO } from "@/components/studios/estilos";
import { conteoTexto } from "./conteo";
import { PrecioCurso } from "./PrecioCurso";

const CTA: Record<"es" | "en", Record<CursoTarjeta["venta"]["estado"], string>> = {
  es: { preventa: "Apartar mi lugar", preventa_cerrada: "Avísame cuando abra", venta: "Ver el curso", oculto: "Ver el curso" },
  en: { preventa: "Reserve my spot", preventa_cerrada: "Notify me", venta: "See the course", oculto: "See the course" },
};

/** Un curso en /cursos. El contenido del curso va en español. */
export function TarjetaCurso({ c, lang = "es" }: { c: CursoTarjeta; lang?: "es" | "en" }) {
  const conteo = conteoTexto(c.conteo);
  return (
    <article>
      <h2 className={TITULO}>{c.titulo}</h2>
      {c.descripcion && <p className="mt-5 max-w-[46ch] text-lg leading-snug text-st-crema/65 sm:text-xl">{c.descripcion}</p>}
      {conteo && <p className="mt-3 text-lg text-st-crema/65">{conteo}.</p>}
      <PrecioCurso venta={c.venta} className="mt-8" />
      <Link href={`/cursos/${c.slug}`} className="group mt-4 inline-flex min-h-12 items-center text-lg active:translate-y-px sm:text-xl">
        <span className="border-b border-st-crema/45 pb-1.5 transition-colors duration-300 group-hover:border-st-crema">{CTA[lang][c.venta.estado]}</span>
      </Link>
    </article>
  );
}
