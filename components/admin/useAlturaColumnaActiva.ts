"use client";

import { useEffect, useState, type RefObject } from "react";

/** Sin eventos de scroll por este tiempo = el deslizón (y su imán) terminó. */
const ASENTADO_MS = 140;
/** Lo que tarda la subida suave de la página antes de encoger el tablero. */
const SUBIDA_MS = 380;
/** Una columna cuenta como "a la vista" si asoma más que esto. */
const VISIBLE_PX = 8;

/**
 * Con el dedo, el tablero mide lo que las columnas que tienes enfrente.
 *
 * Sin esto el tablero mide lo que la columna MÁS larga, y parado en una corta
 * podías bajar y bajar por espacio vacío. Se devuelve el alto de la columna a
 * la vista más alta (en el celular es una; en el iPad pueden ser varias) y lo
 * que sobre de las demás se recorta hasta que llegas a ellas.
 *
 * Lo delicado es CUÁNDO cambiar el alto, porque cambiarlo mientras el dedo
 * desliza jala la página (si estabas abajo en una columna larga y la de junto
 * es corta, la página brincaba cientos de px a media pasada):
 *  - CRECER, en cuanto asoma una columna más alta: así no se ve cortada al
 *    entrar, y crecer no mueve nada de lo que estás viendo.
 *  - ENCOGER, sólo cuando el deslizón terminó. Y si estabas más abajo de donde
 *    va a terminar la página, primero se sube con suavidad hasta ese final y
 *    luego se encoge: el navegador ya no tiene que recortar de golpe.
 *
 * Sólo en pantallas táctiles (pointer: coarse). Con ratón devuelve null y el
 * tablero queda como siempre: ahí las columnas son zonas para soltar tarjetas
 * y deben medir todo el alto.
 *
 * `version` es cualquier valor que cambie cuando cambian las columnas (los
 * estados visibles, la lista filtrada) para volver a medir.
 */
export function useAlturaColumnaActiva(
  boardRef: RefObject<HTMLElement | null>,
  version: unknown,
): number | null {
  const [altura, setAltura] = useState<number | null>(null);

  useEffect(() => {
    const board = boardRef.current;
    if (!board || !window.matchMedia("(pointer: coarse)").matches) {
      setAltura(null);
      return;
    }

    let aplicada = 0;
    let asentarTimer: ReturnType<typeof setTimeout> | undefined;
    let encogerTimer: ReturnType<typeof setTimeout> | undefined;

    const aplicar = (h: number) => {
      if (h === aplicada) return;
      aplicada = h;
      setAltura(h);
    };

    /** Alto de la columna más alta que se ve ahora (+ el padding de abajo). */
    const medir = (): number => {
      const caja = board.getBoundingClientRect();
      let max = 0;
      for (const c of Array.from(board.children) as HTMLElement[]) {
        const r = c.getBoundingClientRect();
        const asoma = Math.min(r.right, caja.right) - Math.max(r.left, caja.left);
        if (asoma > VISIBLE_PX) max = Math.max(max, c.offsetHeight);
      }
      if (max === 0) return aplicada;
      return max + (parseFloat(getComputedStyle(board).paddingBottom) || 0);
    };

    const alAsentar = () => {
      const h = medir();
      if (h >= aplicada) { aplicar(h); return; }
      // Va a encoger. ¿Dónde quedaría el final de la página?
      const finNuevo = document.documentElement.scrollHeight - window.innerHeight - (aplicada - h);
      if (window.scrollY <= finNuevo + 1) { aplicar(h); return; }
      window.scrollTo({ top: Math.max(0, finNuevo), behavior: "smooth" });
      clearTimeout(encogerTimer);
      encogerTimer = setTimeout(() => aplicar(medir()), SUBIDA_MS);
    };

    const alDeslizar = () => {
      clearTimeout(encogerTimer); // si vuelves a deslizar, la subida pendiente ya no aplica
      const h = medir();
      if (h > aplicada) aplicar(h);
      clearTimeout(asentarTimer);
      asentarTimer = setTimeout(alAsentar, ASENTADO_MS);
    };

    aplicar(medir());
    board.addEventListener("scroll", alDeslizar, { passive: true });
    // Una tarjeta que se abre o se cierra cambia el alto de su columna.
    const ro = new ResizeObserver(() => aplicar(medir()));
    for (const c of Array.from(board.children)) ro.observe(c);

    return () => {
      clearTimeout(asentarTimer);
      clearTimeout(encogerTimer);
      board.removeEventListener("scroll", alDeslizar);
      ro.disconnect();
    };
  }, [boardRef, version]);

  return altura;
}
