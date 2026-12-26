"use client";
import type { ReactNode } from "react";
import Image from "next/image";
import { ahorroPaquete, type EjemploDiseno, type ServicioDisenoPublico } from "@/lib/diseno";
import { useLang } from "@/lib/i18n";
import { SOCIALS } from "@/lib/site";
import { track } from "@/lib/track";
import { Accion } from "@/components/studios/Accion";
import { SUBTITULO, TEXTO, TITULO } from "@/components/studios/estilos";
import { Encabezado } from "@/components/studios/Marco";
import { Plegable } from "@/components/studios/Plegable";
import { ORILLA } from "@/components/studios/textos";
import { TEXTOS_DISENO } from "./textos";

type Lang = "es" | "en";
type Servicio = ServicioDisenoPublico;

const pesos = (n: number) => `$${n.toLocaleString("es-MX")}`;
const wa = (texto: string) => `${SOCIALS.whatsapp}?text=${encodeURIComponent(texto)}`;

/** "$450 MXN", "desde $150 MXN por pieza". */
function precioDe(s: Servicio, lang: Lang): string {
  const unidad = s.unidad ? ` ${lang === "es" ? "por" : "per"} ${s.unidad[lang]}` : "";
  return `${s.desde ? `${TEXTOS_DISENO[lang].desde} ` : ""}${pesos(s.precio)} MXN${unidad}`;
}

const mensajeDe = (s: Servicio, lang: Lang): string =>
  lang === "es"
    ? `Hola, me interesa ${s.nombre.es} (${precioDe(s, "es")}) para mi lanzamiento.`
    : `Hi, I'm interested in ${s.nombre.en} (${precioDe(s, "en")}) for my release.`;

/** Abre WhatsApp con el mensaje armado; cuenta el clic en PostHog. */
function Pedir({ id, precio = null, mensaje, nombre, className, children }: {
  id: string; precio?: number | null; mensaje: string; nombre?: string; className?: string; children: ReactNode;
}) {
  return (
    <Accion href={wa(mensaje)} className={className} aria-label={nombre}
      onClick={() => track("diseno_whatsapp", { servicio: id, precio })}>{children}</Accion>
  );
}

function Paquete({ p, catalogo, lang }: { p: Servicio; catalogo: Servicio[]; lang: Lang }) {
  const t = TEXTOS_DISENO[lang];
  const ahorro = ahorroPaquete(p, catalogo);
  return (
    <li className={`grid gap-x-[5vw] gap-y-6 px-6 py-9 sm:px-9 sm:py-11 lg:grid-cols-[1.25fr_1fr_auto] ${p.destacado ? "bg-st-borgona" : "bg-st-crema/5"}`}>
      <div>
        <h3 className="max-w-[14ch] text-4xl leading-none tracking-[-0.03em] sm:text-5xl">{p.nombre[lang]}</h3>
        {p.destacado && <p className="mt-3 text-lg text-st-crema/80">{t.destacado}</p>}
      </div>
      <ul className="grid content-start gap-1.5 text-lg leading-snug text-st-crema/80">
        {p.incluye[lang].map((x) => <li key={x}>{x}</li>)}
      </ul>
      <div className="lg:w-56">
        <p className="precio text-4xl leading-none sm:text-5xl">{pesos(p.precio)} <span className="text-base tracking-normal text-st-crema/80">MXN</span></p>
        {ahorro && <p className="precio mt-3 text-base leading-snug text-st-crema/80">
          <span className="block">{t.separado} {pesos(ahorro.separado)}</span>
          <span className="block">{t.ahorras} {pesos(ahorro.ahorro)}</span>
        </p>}
        <Pedir id={p.id} precio={p.precio} mensaje={mensajeDe(p, lang)} nombre={`${t.pedir}: ${p.nombre[lang]}`} className="mt-3">{t.pedir}</Pedir>
      </div>
    </li>
  );
}

function Suelto({ s, lang }: { s: Servicio; lang: Lang }) {
  const t = TEXTOS_DISENO[lang];
  return (
    <li>
      <h3 className={SUBTITULO}>{s.nombre[lang]}</h3>
      <p className="precio mt-1.5 text-lg">{precioDe(s, lang)}</p>
      <p className="mt-2.5 max-w-[44ch] text-base leading-snug text-st-crema/65">{s.incluye[lang].join(". ")}.</p>
      <Pedir id={s.id} precio={s.precio} mensaje={mensajeDe(s, lang)} nombre={`${t.pedir}: ${s.nombre[lang]}`}>{t.pedir}</Pedir>
    </li>
  );
}

export function DisenoLanding({ servicios, ejemplos }: { servicios: Servicio[]; ejemplos: EjemploDiseno[] }) {
  const { lang } = useLang();
  const t = TEXTOS_DISENO[lang];
  const de = (grupo: Servicio["grupo"]) => servicios.filter((s) => s.grupo === grupo);
  const extras = de("adicional");

  return (
    <>
      <Encabezado titulo={t.titulo} texto={t.intro}>
        <Pedir id="general" mensaje={t.mensajeGeneral}>{t.cotizar}</Pedir>
      </Encabezado>

      <section id="paquetes" className={`${ORILLA} pb-24 sm:pb-32`}>
        <h2 className={TITULO}>{t.paquetes}</h2>
        <ul className="mt-10 grid gap-1.5 sm:mt-14">
          {de("paquete").map((p) => <Paquete key={p.id} p={p} catalogo={servicios} lang={lang} />)}
        </ul>
      </section>

      <section className={`${ORILLA} pb-24 sm:pb-32`}>
        <h2 className={TITULO}>{t.sueltos}</h2>
        <ul className="mt-10 grid gap-x-[6vw] gap-y-10 sm:mt-14 sm:gap-y-14 md:grid-cols-2">
          {de("servicio").map((s) => <Suelto key={s.id} s={s} lang={lang} />)}
        </ul>
        {extras.length > 0 && (
          <div className="mt-16 border-t border-st-crema/25 pt-10 md:grid md:grid-cols-2 md:gap-x-[6vw]">
            <h3 className={SUBTITULO}>{t.extras}</h3>
            <ul className="mt-5 grid gap-2.5 text-lg leading-snug md:mt-1">
              {extras.map((x) => (
                <li key={x.id} className="flex justify-between gap-5">
                  <span className="text-st-crema/65">{x.nombre[lang]}</span>
                  <span className="precio whitespace-nowrap">{pesos(x.precio)} MXN</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {ejemplos.length > 0 && (
        <section className="grid grid-cols-2 gap-1.5 pb-24 sm:pb-32 lg:grid-cols-4">
          {ejemplos.map((e) => (
            <div key={e.src} className="relative aspect-square">
              <Image src={e.src} alt={e.alt} fill className="object-cover" sizes="(max-width: 1024px) 50vw, 25vw" />
            </div>
          ))}
        </section>
      )}

      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="absolute right-0 bottom-0 aspect-[860/1440] h-full opacity-70 md:opacity-100">
          <Image src="/studios/desierto.webp" alt="" fill unoptimized className="object-cover object-bottom" />
          <div className="absolute inset-0 bg-linear-to-r from-st-noche to-transparent to-60%" />
          <div className="absolute inset-0 bg-linear-to-b from-st-noche to-transparent to-40%" />
          <div className="absolute inset-0 bg-linear-to-t from-st-noche to-transparent to-25%" />
        </div>
        <div className={`${ORILLA} relative py-28 sm:py-44`}>
          <h2 className="max-w-[14ch] font-gotica text-[clamp(3.25rem,14vw,4.5rem)] leading-[0.95] sm:text-[clamp(4.5rem,6vw,6.5rem)]">{t.cliente.titulo}</h2>
          <p className={`${TEXTO} mt-6 max-w-[40ch] sm:mt-8`}>{t.cliente.texto}</p>
          <Pedir id="cliente_arido" mensaje={t.cliente.mensaje} className="mt-5">{t.cliente.accion}</Pedir>
        </div>
      </section>

      <section className={`${ORILLA} grid gap-20 py-24 sm:py-32 lg:grid-cols-2 lg:gap-[6vw]`}>
        <div>
          <h2 className={TITULO}>{t.comoFunciona}</h2>
          <ol className="mt-8 grid gap-7 sm:mt-10">
            {t.pasos.map((p) => (
              <li key={p.t}>
                <h3 className="text-xl leading-tight sm:text-2xl">{p.t}</h3>
                <p className="mt-1.5 max-w-[42ch] text-lg leading-snug text-st-crema/65">{p.d}</p>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h2 className={TITULO}>{t.preguntas}</h2>
          <div className="mt-6 sm:mt-8">
            {t.faqs.map((f) => <Plegable key={f.q} titulo={f.q}>{f.a}</Plegable>)}
          </div>
        </div>
      </section>
    </>
  );
}
