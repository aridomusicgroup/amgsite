import Link from "next/link";
import type { CursoPublico } from "@/lib/cursos-publico";
import { ETIQUETA_DE, esRellenar, formatoTiempo, parseFaqs, renglones } from "@/lib/cursos-tipos";
import { SOCIALS } from "@/lib/site";
import { Accion } from "@/components/studios/Accion";
import { SUBTITULO, TEXTO, TITULO } from "@/components/studios/estilos";
import { Encabezado, StudiosMarco } from "@/components/studios/Marco";
import { Plegable } from "@/components/studios/Plegable";
import { ORILLA } from "@/components/studios/textos";
import { AvisameForm } from "./AvisameForm";
import { BotonComprar } from "./BotonComprar";
import { conteoTexto } from "./conteo";
import { PrecioCurso } from "./PrecioCurso";
import { PreventaInfo } from "./PreventaInfo";

/*
 * La página de venta de un curso, separada de su ruta para poder revisarla en
 * el banco de pruebas (/dev/curso) con datos de ejemplo. Sin hooks: sirve tanto
 * desde el servidor como dentro de un componente de cliente.
 */

const PASOS = [
  { t: "Lo mínimo", d: "Sólo la teoría que necesitas para tocar lo de hoy. Nada de clases eternas de pizarrón." },
  { t: "Manos a la obra", d: "Lo tocas de inmediato: lento, a 0.5x y a tempo real, con pistas para tocar encima." },
  { t: "Criterio", d: "El porqué: cuándo sí, cuándo no y por qué suena a corrido. Así dejas de depender de tutoriales." },
];

const HERRAMIENTAS = [
  "Reproductor de práctica: 0.5x sin cambiar el tono, repetir un pedazo y modo espejo",
  "Tablaturas que suenan: bájales el tempo, repite compases y silencia instrumentos",
  "Cómo sacar rolas con IA (Moises, LALAL.ai) y con el capo, paso a paso",
  "Bitácora de práctica con racha diaria para crear el hábito",
];

const SECCION = `${ORILLA} pb-24 sm:pb-32`;
const LISTA = "mt-5 grid max-w-[52ch] gap-2.5 text-lg leading-snug text-st-crema/65";

const CIERRE = {
  preventa: { titulo: "Aparta tu lugar", texto: "El precio sube el día del lanzamiento." },
  preventa_cerrada: { titulo: "Te avisamos cuando abra", texto: "Deja tu correo y eres de los primeros en saber." },
  venta: { titulo: "Empieza hoy", texto: "En 20 minutos ya estás rasgueando tu primer tumbado." },
};

/** Página de venta pública: qué es, clase gratis, método, temario, para quién, garantía y preguntas. */
export function VentaCurso({ c }: { c: CursoPublico }) {
  const L = c.config.landing;
  const promesa = esRellenar(L.promesa) ? null : L.promesa;
  const garantia = esRellenar(L.garantia) ? null : L.garantia;
  const faqs = parseFaqs(L.faqs);
  const v = c.venta;
  const cierre = CIERRE[v.estado === "oculto" ? "venta" : v.estado];

  return (
    <StudiosMarco>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,30vw)]">
        <Encabezado titulo={c.titulo} texto={c.descripcion} />
        <div className={`${ORILLA} pb-20 lg:pt-36 lg:pl-0`}>
          <Compra c={c} conAviso />
          <Link href="/cuenta/login" className="mt-4 inline-flex min-h-11 items-center text-lg text-st-crema/65 transition-colors hover:text-st-crema">Ya soy alumno</Link>
        </div>
      </div>

      <ClaseGratis c={c} />

      {/* Cerrada ya no vende: explicar cómo apartar sólo confundiría. */}
      {v.estado === "preventa" && <PreventaInfo venta={v} bonos={c.bonos} />}

      <section className={SECCION}>
        <h2 className={TITULO}>Así vas a aprender</h2>
        <p className={`${TEXTO} mt-6 max-w-[46ch]`}>{promesa ?? "Tocas desde el primer día y entiendes lo que tocas."}</p>
        <dl className="mt-12 grid gap-y-8 sm:mt-16">
          {PASOS.map((p) => (
            <div key={p.t} className="md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-x-[4vw]">
              <dt className="text-3xl leading-none tracking-[-0.03em] sm:text-4xl">{p.t}</dt>
              <dd className="mt-2.5 max-w-[46ch] text-lg leading-snug text-st-crema/65 md:mt-1">{p.d}</dd>
            </div>
          ))}
        </dl>
        <ul className={`${LISTA} mt-14!`}>{HERRAMIENTAS.map((h) => <li key={h}>{h}.</li>)}</ul>
      </section>

      <Temario c={c} />
      <ParaQuien si={renglones(L.para_quien)} no={renglones(L.no_para_quien)} />

      {garantia && (
        <section className={SECCION}>
          <h2 className={TITULO}>Garantía</h2>
          <p className={`${TEXTO} mt-6 max-w-[56ch] whitespace-pre-line`}>{garantia}</p>
        </section>
      )}

      {faqs.length > 0 && (
        <section className={SECCION}>
          <h2 className={TITULO}>Preguntas frecuentes</h2>
          <div className="mt-6 max-w-4xl sm:mt-8">
            {faqs.map((f) => <Plegable key={f.p} titulo={f.p}><p className="whitespace-pre-line">{f.r}</p></Plegable>)}
          </div>
        </section>
      )}

      <section className={`${SECCION} lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,30vw)] lg:items-end lg:gap-x-[4vw]`}>
        <div>
          <h2 className="max-w-[12ch] font-gotica text-[clamp(3.25rem,14vw,4.5rem)] leading-[0.95] sm:text-[clamp(4.5rem,6vw,6.5rem)]">{cierre.titulo}</h2>
          <p className={`${TEXTO} mt-6`}>{cierre.texto}</p>
        </div>
        <Compra c={c} className="mt-10 lg:mt-0" />
      </section>
    </StudiosMarco>
  );
}

function ClaseGratis({ c }: { c: CursoPublico }) {
  const [primera, ...mas] = c.modulos.flatMap((m) => m.lecciones).filter((l) => l.gratis);
  if (!primera) return null;
  return (
    <section className={SECCION}>
      <video src={`/api/curso-preview/${primera.id}`} controls playsInline preload="metadata" className="aspect-video w-full bg-st-carbon" />
      <p className="mt-4 text-lg text-st-crema/65">Clase gratis: {primera.titulo}</p>
      {mas.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-8">
          {mas.map((l) => (
            <li key={l.id}>
              <a href={`/api/curso-preview/${l.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-lg underline decoration-st-crema/45 underline-offset-4 hover:decoration-st-crema">{l.titulo}</a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Temario({ c }: { c: CursoPublico }) {
  const conteo = conteoTexto(c.conteo, c.revisionesIncluidas);
  return (
    <section id="temario" className={SECCION}>
      <h2 className={TITULO}>El temario completo</h2>
      <p className={`${TEXTO} mt-6 max-w-[52ch]`}>
        {conteo && `${conteo}. `}Hay una ruta principal para tocar y rutas opcionales para ir a fondo y demostrar lo aprendido.
      </p>
      <div className="mt-8 max-w-4xl sm:mt-10">
        {c.modulos.map((m) => (
          <Plegable key={m.titulo} titulo={m.titulo}>
            {m.descripcion && <p className="mb-4">{m.descripcion}</p>}
            <ul className="grid gap-2.5">
              {m.lecciones.map((l) => (
                <li key={l.id} className="flex justify-between gap-6">
                  <span className="text-st-crema">{l.titulo}</span>
                  <span className="shrink-0 text-base">
                    {l.gratis ? "Gratis" : l.etiqueta !== "nucleo" ? ETIQUETA_DE[l.etiqueta]?.label : l.duracionSeg ? formatoTiempo(l.duracionSeg) : null}
                  </span>
                </li>
              ))}
            </ul>
          </Plegable>
        ))}
      </div>
    </section>
  );
}

function ParaQuien({ si, no }: { si: string[]; no: string[] }) {
  if (!si.length && !no.length) return null;
  return (
    <section className={`${SECCION} grid gap-14 md:grid-cols-2 md:gap-x-[6vw]`}>
      {si.length > 0 && <div><h2 className={SUBTITULO}>Es para ti si</h2><ul className={LISTA}>{si.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      {no.length > 0 && <div><h2 className={SUBTITULO}>No es para ti si</h2><ul className={LISTA}>{no.map((x) => <li key={x}>{x}</li>)}</ul></div>}
    </section>
  );
}

/** Precio + botón según el estado de venta. `conAviso`: en preventa, también el "Avísame" para los que aún no compran. */
function Compra({ c, className = "", conAviso = false }: { c: CursoPublico; className?: string; conAviso?: boolean }) {
  const v = c.venta;
  if (v.estado === "preventa_cerrada") {
    return (
      <div className={className}>
        <PrecioCurso venta={v} className="mb-6" />
        <AvisameForm cursoId={c.id} texto="Déjanos tu correo y te avisamos el día que abra." />
      </div>
    );
  }
  if (v.estado === "preventa" && v.precio) {
    return (
      <div className={className}>
        <PrecioCurso venta={v} className="mb-6" />
        <BotonComprar cursoId={c.id} precio={v.precio} preventa />
        {conAviso && <AvisameForm cursoId={c.id} texto="¿Todavía no? Te avisamos antes de que cierre la preventa." className="mt-10" />}
      </div>
    );
  }
  if (v.precio) return <BotonComprar cursoId={c.id} precio={v.precio} className={className} />;
  return (
    <div className={className}>
      <Accion href={`${SOCIALS.whatsapp}?text=${encodeURIComponent(`Hola, me interesa el curso ${c.titulo}.`)}`}>Quiero entrar</Accion>
      <p className="mt-2 text-base text-st-crema/65">Te atendemos por WhatsApp.</p>
    </div>
  );
}
