"use client";
import Image from "next/image";
import { useState } from "react";
import { useLang } from "@/lib/i18n";
import { works } from "@/lib/works";
import { ORILLA, TEXTOS } from "./textos";

const CUANTAS = 5;
/** Las más escuchadas (works.json ya viene en ese orden) que se puedan abrir y tengan portada. */
const canciones = works.filter((w) => w.cover && w.youtube).slice(0, CUANTAS);

/** Las miniaturas de YouTube traen franjas negras arriba y abajo: se acercan para taparlas. */
const recorte = (cover: string) => (cover.includes("ytimg.com") ? "scale-[1.34]" : "");

export function StudiosCanciones() {
  const { lang } = useLang();
  const t = TEXTOS[lang].canciones;
  const [activa, setActiva] = useState(0);
  return (
    <section id="trabajo" className={`${ORILLA} py-32 sm:py-40`}>
      <h2 className="text-lg sm:text-xl">{t.titulo}</h2>
      <p className="mt-1 text-lg text-st-crema/65 sm:text-xl">{t.texto}</p>

      <div className="mt-12 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26vw)] lg:items-start lg:gap-16">
        <ul className="group/lista -my-3">
          {canciones.map((w, i) => (
            <li key={w.youtube}>
              <a
                href={w.youtube}
                target="_blank"
                rel="noopener noreferrer"
                onMouseEnter={() => setActiva(i)}
                onFocus={() => setActiva(i)}
                className="block py-3 transition-opacity lg:py-2.5 duration-300 group-hover/lista:opacity-40 hover:opacity-100!"
              >
                <span className="block text-[2.125rem] leading-[1.05] tracking-[-0.03em] sm:text-6xl">{w.title}</span>
                <span className="mt-1 block text-lg text-st-crema/65">{w.artist}</span>
              </a>
            </li>
          ))}
        </ul>

        {/* La portada de la canción señalada; en celular basta la lista. */}
        <div aria-hidden="true" className="relative hidden aspect-square overflow-hidden lg:block">
          {canciones.map((w, i) => (
            <Image
              key={w.youtube}
              src={w.cover}
              alt=""
              fill
              unoptimized
              className={`object-cover grayscale brightness-75 transition-opacity duration-500 ${recorte(w.cover)} ${i === activa ? "" : "opacity-0"}`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
