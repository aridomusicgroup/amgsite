"use client";
import { fmt, SIN_PAQUETE } from "@/lib/cotizador";
import { useLang } from "@/lib/i18n";
import type { Catalogo, Paquete } from "@/lib/servicios";
import { CAMPO, SUBTITULO } from "@/components/studios/estilos";
import { Encabezado } from "@/components/studios/Marco";
import { ORILLA } from "@/components/studios/textos";
import { Casilla } from "./Casilla";
import { BarraPago, Resumen } from "./Resumen";
import { TEXTOS_COTIZADOR } from "./textos";
import { NOTA_MAX, useCotizacion } from "./useCotizacion";

const LEYENDA = `${SUBTITULO} mb-5 sm:mb-6`;

/** "Producción tumbada. Armonía, requinto, mezcla y master." */
function detalleDe(b: Paquete, lang: "es" | "en"): string {
  const [primero, ...resto] = b.includes[lang];
  const minuscula = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  const tagline = b.tagline[lang].replace(/([^.…])$/, "$1.");
  if (!primero) return tagline;
  return `${tagline} ${[primero, ...resto.map(minuscula)].join(", ")}.`;
}

export function Cotizador({ catalogo }: { catalogo: Catalogo }) {
  const { lang } = useLang();
  const t = TEXTOS_COTIZADOR[lang];
  const c = useCotizacion(catalogo, lang, t);
  const { sel, base } = c;

  return (
    <>
      <Encabezado titulo={t.titulo} texto={t.intro} />
      <div className={`${ORILLA} relative pb-0 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,26vw)] lg:items-start lg:gap-x-[6vw] lg:pb-28`}>
        <div className="flex min-w-0 flex-col gap-16 sm:gap-20">
          <fieldset>
            <legend className={LEYENDA}>{t.paquetes}</legend>
            <div className="grid gap-1.5">
              {catalogo.bases.map((b) => (
                <Casilla key={b.id} tipo="radio" nombre="paquete" marcada={sel.baseId === b.id} onChange={() => c.elegirBase(b.id)} className="flex-col py-5 sm:flex-row sm:items-start sm:px-7 sm:py-7">
                  <span>
                    <span className="block text-3xl leading-none tracking-[-0.03em] sm:text-[2.75rem]">{b.name[lang]}</span>
                    <span className="mt-2.5 block max-w-[46ch] text-base leading-snug opacity-75 sm:mt-3 sm:text-lg">{detalleDe(b, lang)}</span>
                  </span>
                  <span className="precio shrink-0 text-2xl leading-none sm:pt-2.5 sm:text-3xl">{b.price > 0 ? fmt(b.price) : t.tuDecides}</span>
                </Casilla>
              ))}
            </div>
          </fieldset>

          {base?.choices.map((ch) => (
            <fieldset key={ch.id}>
              <legend className={LEYENDA}>{ch.label[lang]}</legend>
              <div className="grid grid-cols-2 gap-1.5">
                {ch.options.map((o, i) => (
                  <Casilla key={o.id} tipo="radio" nombre={ch.id} marcada={sel.choices[ch.id] ? sel.choices[ch.id] === o.id : i === 0} onChange={() => c.elegirOpcion(ch.id, o.id)} className="min-h-16 items-center py-3 text-lg leading-tight">
                    {o.label[lang]}
                  </Casilla>
                ))}
              </div>
            </fieldset>
          ))}

          {base && base.id !== SIN_PAQUETE && (
            <fieldset>
              <legend className={LEYENDA}>{t.extras}</legend>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {catalogo.extras.map((e) => {
                  const incluido = base.includedExtras.includes(e.id);
                  return (
                    <Casilla key={e.id} tipo="checkbox" nombre="extras" marcada={!incluido && sel.extras.has(e.id)} deshabilitada={incluido} onChange={() => c.alternarExtra(e.id)} className="min-h-16 items-center py-3 text-lg leading-tight">
                      <span>{e.label[lang]}</span>
                      <span className="precio shrink-0">{incluido ? t.incluido : fmt(e.price)}</span>
                    </Casilla>
                  );
                })}
              </div>
            </fieldset>
          )}

          <fieldset>
            <legend className={SUBTITULO}>{t.estudio}</legend>
            <p className="mt-2 mb-5 text-lg text-st-crema/65 sm:mb-6">{t.estudioAyuda}</p>
            <div className="grid gap-1.5">
              {catalogo.studio.map((s) => (
                <Casilla key={s.id} tipo="checkbox" nombre="estudio" marcada={sel.studio.has(s.id)} onChange={() => c.alternarEstudio(s.id)} className="items-start py-4 text-lg leading-tight">
                  <span>
                    {s.label[lang]}
                    <span className="mt-1 block text-base leading-snug opacity-75">{s.description[lang]}</span>
                  </span>
                  <span className="precio shrink-0">{fmt(s.price)}</span>
                </Casilla>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="nota" className={`${SUBTITULO} mb-5 block`}>{t.nota}</label>
            <textarea id="nota" value={c.nota} onChange={(e) => c.setNota(e.target.value)} placeholder={t.notaEjemplo} rows={3} maxLength={NOTA_MAX} className={`${CAMPO} resize-none`} />
          </div>
        </div>

        <Resumen c={c} t={t} />
        <BarraPago c={c} t={t} />
      </div>
    </>
  );
}
