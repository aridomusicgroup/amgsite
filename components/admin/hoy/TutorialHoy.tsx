"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { PASOS } from "./tutorial-hoy-pasos";

/**
 * "Primera vez" = este navegador nunca cerró el tutorial. Vive en localStorage y
 * no en la base: no pide SQL y, si alguien entra desde otro aparato, verlo una
 * vez más (cuesta un clic saltarlo) es mejor que no verlo nunca.
 * Subir VERSION vuelve a enseñarlo a todos (p. ej. si cambia mucho la pantalla).
 */
const CLAVE = "arido.tutorial.hoy";
const VERSION = "1";
const EVENTO = "arido:tutorial-hoy";

// Si el navegador no deja guardar (modo privado estricto), al menos no insiste en la misma visita.
let cerradoEnEstaVisita = false;

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO, avisar);
  };
}

function yaLoVio(): boolean {
  if (cerradoEnEstaVisita) return true;
  try {
    return localStorage.getItem(CLAVE) === VERSION;
  } catch {
    return true; // sin acceso al almacenamiento: mejor no estorbar en cada visita
  }
}

function marcarVisto() {
  cerradoEnEstaVisita = true;
  try {
    localStorage.setItem(CLAVE, VERSION);
  } catch {
    /* sin almacenamiento: queda cerrado sólo en esta visita */
  }
  window.dispatchEvent(new Event(EVENTO));
}

/** Abre el tutorial solo la primera vez y deja reabrirlo con un botón. */
export function useTutorialHoy() {
  // En el servidor cuenta como visto: el tutorial nunca viene en el HTML, sólo aparece en el navegador.
  const visto = useSyncExternalStore(suscribir, yaLoVio, () => true);
  const [aMano, setAMano] = useState(false);
  const abrir = useCallback(() => setAMano(true), []);
  // Estable a propósito: el tutorial lo usa en un efecto y no debe volver a enchufar el teclado en cada render.
  const cerrar = useCallback(() => {
    marcarVisto();
    setAMano(false);
  }, []);
  return { abierto: aMano || !visto, abrir, cerrar };
}

/** Tab y Shift+Tab dan la vuelta dentro del cuadro: con el tutorial abierto, la página de atrás no se alcanza. */
function encerrarTab(e: KeyboardEvent, caja: HTMLElement | null) {
  const botones = caja ? [...caja.querySelectorAll<HTMLElement>("button:not([disabled])")] : [];
  if (!botones.length) return;
  const primero = botones[0];
  const ultimo = botones[botones.length - 1];
  const dentro = caja?.contains(document.activeElement);
  if (e.shiftKey && (document.activeElement === primero || !dentro)) {
    e.preventDefault();
    ultimo.focus();
  } else if (!e.shiftKey && (document.activeElement === ultimo || !dentro)) {
    e.preventDefault();
    primero.focus();
  }
}

export function TutorialHoy({ onCerrar }: { onCerrar: () => void }) {
  const [paso, setPaso] = useState(0);
  const siguiente = useRef<HTMLButtonElement>(null);
  const dialogo = useRef<HTMLDivElement>(null);
  // Sólo cierra si el clic EMPEZÓ en el fondo: seleccionar texto y soltar afuera no cuenta.
  const presionoFondo = useRef(false);
  const p = PASOS[paso];
  const ultimo = paso === PASOS.length - 1;

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onCerrar();
      if (e.key === "Tab") return encerrarTab(e, dialogo.current);
      // Alt/Ctrl/Cmd + flecha es Atrás/Adelante del navegador: eso no es para el tutorial.
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowRight") setPaso((n) => Math.min(n + 1, PASOS.length - 1));
      else if (e.key === "ArrowLeft") setPaso((n) => Math.max(n - 1, 0));
    };
    // Al cerrar, el foco regresa a donde estaba (p. ej. "Cómo se usa"), no al principio de la página.
    const previo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    window.addEventListener("keydown", tecla);
    // Que la página de atrás no se mueva mientras está abierto (sobre todo en el celular).
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", tecla);
      document.body.style.overflow = antes;
      previo?.focus();
    };
  }, [onCerrar]);

  // Va DESPUÉS del efecto de arriba a propósito: ése guarda dónde estaba el foco antes de que éste lo mueva.
  // El foco va al botón principal en cada paso: Enter avanza y el lector de pantalla lee el paso nuevo.
  useEffect(() => {
    siguiente.current?.focus();
  }, [paso]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => { presionoFondo.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (presionoFondo.current && e.target === e.currentTarget) onCerrar(); }}
    >
      <div
        ref={dialogo}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tutorial-hoy-titulo"
        aria-describedby="tutorial-hoy-texto"
        className="flex max-h-[92vh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl border border-white/10 bg-lgb-dark p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
            Cómo se usa Hoy · {paso + 1} de {PASOS.length}
          </span>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar la guía"
            className="cursor-pointer rounded-md p-1 text-white/40 hover:bg-white/5 hover:text-white"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        {/* Alto mínimo fijo: que los botones no brinquen de lugar entre un paso y otro. */}
        <div aria-hidden={!p.dibujoSeLee} className="flex min-h-[190px] flex-col justify-center rounded-xl bg-lgb-black p-3.5">
          {p.dibujo}
        </div>

        <div className="flex flex-col gap-1.5">
          <h2 id="tutorial-hoy-titulo" className="text-lg font-semibold">{p.titulo}</h2>
          <p id="tutorial-hoy-texto" className="text-sm leading-relaxed text-white/65">{p.texto}</p>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex gap-1.5" aria-hidden>
            {PASOS.map((x, i) => (
              <span key={x.titulo} className={`h-1.5 rounded-full transition-all ${i === paso ? "w-4 bg-white/70" : "w-1.5 bg-white/20"}`} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {paso > 0 ? (
              <button
                type="button"
                onClick={() => setPaso(paso - 1)}
                className="cursor-pointer rounded-full px-3 py-2 text-[13px] text-white/55 hover:text-white"
              >
                Atrás
              </button>
            ) : (
              <button
                type="button"
                onClick={onCerrar}
                className="cursor-pointer rounded-full px-3 py-2 text-[13px] text-white/55 hover:text-white"
              >
                Saltar
              </button>
            )}
            <button
              ref={siguiente}
              type="button"
              onClick={() => (ultimo ? onCerrar() : setPaso(paso + 1))}
              className="cursor-pointer rounded-full bg-lgb-red px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110"
            >
              {ultimo ? "Empezar" : "Siguiente"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
