"use client";
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { ASPECTO_MAXIMO, LOGO_COOKIE, LOGO_VERSIONES, rutaLogo } from "@/lib/logo-versiones";

/**
 * Logo del menú lateral con un easter egg: a 5 clics rápidos el logo "despierta"
 * (halo, rayos de sol) y a partir de ahí cada clic lo cambia a otra versión de
 * Arido. Sin clics por un rato se vuelve a dormir y queda la versión elegida
 * (cookie de este navegador; el layout la lee para no pintar primero la de siempre).
 *
 * Oculto a propósito: ni cursor de mano ni hover hasta que despierta. Uno o dos
 * clics distraídos no hacen nada; al 3.º seguido empieza a calentarse un brillo.
 * Los efectos van en logo-arido.css.
 */

/** Separación máxima entre dos clics para que cuenten como ráfaga. */
const RAFAGA_MS = 450;
const CLICS_PARA_DESPERTAR = 5;
/** Desde este clic de la ráfaga se calienta el brillo y se precargan las demás versiones. */
const CLIC_DE_CARGA = 3;
const DORMIR_MS = 6000;
/** El destello de cada cambio: sube rápido y se apaga despacio. */
const PULSO_MS = 140;
/** Lo que vive en pantalla el halo/barrido de un clic (el más largo dura ~800 ms). */
const VIDA_EFECTO_MS = 1000;
const MAX_EFECTOS = 8;
const CHISPAS = 8;
/**
 * Alto del logo en rem (h-9). Va en rem y no en px porque el tamaño de letra del
 * panel cambia la raíz: con el ancho fijo en px el logo salía aplastado.
 */
const ALTO_REM = 2.25;
const UN_ANIO_S = 60 * 60 * 24 * 365;

type Efecto = { id: number; version: number; despertar: boolean };

const anchoDe = (i: number) => `${ALTO_REM * LOGO_VERSIONES[i].aspecto}rem`;
const menosMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function guardar(i: number) {
  document.cookie = `${LOGO_COOKIE}=${i}; path=/admin; max-age=${UN_ANIO_S}; samesite=lax`;
}

/** Qué tan encendido está el brillo de atrás, según el momento del truco. */
function brilloDe(pulso: boolean, despierto: boolean, carga: number) {
  if (pulso) return { opacidad: 1, escala: 1.15 };
  if (despierto) return { opacidad: 0.45, escala: 1 };
  return { opacidad: 0.6 * carga, escala: 0.8 + 0.2 * carga };
}

export function LogoArido({ inicial }: { inicial: number }) {
  const [idx, setIdx] = useState(inicial);
  const [despierto, setDespierto] = useState(false);
  const [carga, setCarga] = useState(0);
  const [pulso, setPulso] = useState(false);
  // Antes del truco sólo existe la versión puesta: nadie baja 11 PNG que no va a ver.
  const [todas, setTodas] = useState(false);
  const [efectos, setEfectos] = useState<Efecto[]>([]);

  const ultimoClic = useRef(0);
  const racha = useRef(0);
  const sigId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const dormir = useRef<ReturnType<typeof setTimeout>>(undefined);
  const apagarCarga = useRef<ReturnType<typeof setTimeout>>(undefined);
  const apagarPulso = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const pendientes = timers.current;
    return () => {
      pendientes.forEach(clearTimeout);
      [dormir, apagarCarga, apagarPulso].forEach((t) => clearTimeout(t.current));
    };
  }, []);

  const despues = (ms: number, fn: () => void) => {
    const t = setTimeout(() => { timers.current.delete(t); fn(); }, ms);
    timers.current.add(t);
  };

  const cambiar = (despertar: boolean) => {
    const sig = (idx + 1) % LOGO_VERSIONES.length;
    setIdx(sig);
    guardar(sig);

    setPulso(true);
    clearTimeout(apagarPulso.current);
    apagarPulso.current = setTimeout(() => setPulso(false), PULSO_MS);

    // Con menos movimiento queda el cambio (fundido) y el brillo; sin halo ni rayos.
    if (menosMovimiento()) return;
    const id = ++sigId.current;
    setEfectos((prev) => [...prev.slice(-(MAX_EFECTOS - 1)), { id, version: sig, despertar }]);
    despues(VIDA_EFECTO_MS, () => setEfectos((prev) => prev.filter((e) => e.id !== id)));
  };

  const alClic = () => {
    const ahora = performance.now();
    racha.current = ahora - ultimoClic.current < RAFAGA_MS ? racha.current + 1 : 1;
    ultimoClic.current = ahora;

    clearTimeout(dormir.current);
    dormir.current = setTimeout(() => { setDespierto(false); racha.current = 0; }, DORMIR_MS);

    if (despierto) return cambiar(false);
    if (racha.current < CLIC_DE_CARGA) return;

    setTodas(true);
    clearTimeout(apagarCarga.current);
    if (racha.current >= CLICS_PARA_DESPERTAR) {
      setDespierto(true);
      setCarga(0);
      return cambiar(true);
    }
    setCarga((racha.current - CLIC_DE_CARGA + 1) / (CLICS_PARA_DESPERTAR - CLIC_DE_CARGA + 1));
    apagarCarga.current = setTimeout(() => setCarga(0), RAFAGA_MS);
  };

  // Un doble clic seleccionaría "Panel de control"; uno largo arrastraría el PNG.
  const sinSeleccion = (e: MouseEvent) => { if (e.detail > 1) e.preventDefault(); };

  const brillo = brilloDe(pulso, despierto, carga);
  const centro = `calc(${anchoDe(idx)} / 2)`;

  return (
    <div
      onClick={alClic}
      onMouseDown={sinSeleccion}
      data-despierto={despierto}
      className="logo-arido relative h-9 select-none touch-manipulation"
      style={{ width: `${ALTO_REM * ASPECTO_MAXIMO}rem` }}
    >
      <span
        aria-hidden
        className="logo-brillo"
        data-pulso={pulso}
        style={{
          opacity: brillo.opacidad,
          transform: `translate(${centro}, -50%) translateX(-50%) scale(${brillo.escala})`,
        }}
      />

      {LOGO_VERSIONES.map((v, i) => {
        if (!todas && i !== idx) return null;
        const activa = i === idx;
        return (
          <span key={v.oscuro} className="logo-version" data-activa={activa} style={{ width: anchoDe(i) }}>
            {/* <img> y no next/image: son PNG de 4 a 14 KB y el barrido usa el MISMO archivo de máscara. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={rutaLogo(v.oscuro)} alt={activa ? "Arido Studios" : ""} draggable={false} loading="lazy" className="h-full w-full light:hidden" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={rutaLogo(v.claro)} alt={activa ? "Arido Studios" : ""} draggable={false} loading="lazy" className="h-full w-full hidden light:block" />
          </span>
        );
      })}

      {efectos.map((ef) => <EfectoClic key={ef.id} efecto={ef} />)}
    </div>
  );
}

/** Lo que deja cada cambio: el halo y una luz que barre la versión nueva; al despertar, doble halo y rayos. */
function EfectoClic({ efecto }: { efecto: Efecto }) {
  const v = LOGO_VERSIONES[efecto.version];
  const ancho = anchoDe(efecto.version);
  const mascara = `url(${rutaLogo(v.oscuro)})`;
  const enCentro: CSSProperties = { left: `calc(${ancho} / 2)` };

  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      <span className="logo-barrido" style={{ width: ancho, maskImage: mascara, WebkitMaskImage: mascara }}>
        <span className="logo-barrido-luz" />
      </span>
      <span className="logo-halo" style={enCentro} />
      {efecto.despertar && (
        <>
          <span className="logo-halo logo-halo-2" style={enCentro} />
          {Array.from({ length: CHISPAS }, (_, k) => (
            <span key={k} className="logo-rayo" style={{ ...enCentro, "--giro": `${(k * 360) / CHISPAS}deg` } as CSSProperties} />
          ))}
        </>
      )}
    </span>
  );
}
