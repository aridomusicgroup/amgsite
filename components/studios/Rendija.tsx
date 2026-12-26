"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

type Props = { alt: string; pausar: string; reproducir: string };

/**
 * El estudio visto por una puerta entreabierta: la rendija se abre al bajar (globals.css).
 * El video sólo corre mientras se ve, y nunca solo si la persona pidió menos
 * movimiento o ahorro de datos.
 */
export function Rendija({ alt, pausar, reproducir }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const pausadoAMano = useRef(false);
  const [corriendo, setCorriendo] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true; // React no lo escribe en el HTML y Safari lo exige para reproducir solo
    const ahorro = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const solo = !ahorro && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const vista = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) v.pause();
      // Si el navegador no deja reproducir solo, se queda la foto.
      else if (solo && !pausadoAMano.current) v.play().catch(() => {});
    }, { threshold: 0.15 });
    vista.observe(v);
    return () => vista.disconnect();
  }, []);

  const alternar = () => {
    const v = ref.current;
    if (!v) return;
    pausadoAMano.current = !v.paused;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  return (
    <div className="relative h-full">
      <video
        ref={ref}
        role="img"
        aria-label={alt}
        poster="/studios/rendija.webp"
        src="/studios/rendija.mp4"
        width={336}
        height={1080}
        loop
        muted
        playsInline
        preload="none"
        onPlaying={() => setCorriendo(true)}
        onPause={() => setCorriendo(false)}
        className="rendija absolute inset-0 size-full object-cover object-[50%_60%]"
      />
      <button
        type="button"
        onClick={alternar}
        aria-label={corriendo ? pausar : reproducir}
        className="absolute bottom-0 left-full grid size-12 cursor-pointer place-items-center text-st-crema/65 transition-colors hover:text-st-crema"
      >
        {corriendo ? <Pause size={18} strokeWidth={1.5} /> : <Play size={18} strokeWidth={1.5} />}
      </button>
    </div>
  );
}
