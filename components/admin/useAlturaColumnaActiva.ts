"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Con el dedo, el tablero mide lo que mide la columna que tienes enfrente.
 *
 * Sin esto el tablero mide lo que la columna MÁS larga, y parado en una corta
 * podías bajar y bajar por espacio vacío. Aquí se mira qué columna quedó
 * imantada (la más cercana a la orilla izquierda del scroll) y se devuelve su
 * alto; las demás se recortan hasta que llegas a ellas.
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
    if (!board || !window.matchMedia("(pointer: coarse)").matches) return;

    // Se mide directo en cada evento (son 4-7 columnas, es barato) y React
    // no vuelve a pintar si el alto no cambió.
    const medir = () => {
      const cols = Array.from(board.children) as HTMLElement[];
      if (cols.length === 0) return;
      const origen = board.getBoundingClientRect().left;
      let activa = cols[0];
      let mejor = Infinity;
      for (const c of cols) {
        const d = Math.abs(c.getBoundingClientRect().left - origen);
        if (d < mejor) { mejor = d; activa = c; }
      }
      const pb = parseFloat(getComputedStyle(board).paddingBottom) || 0;
      setAltura(activa.offsetHeight + pb);
    };

    medir();
    board.addEventListener("scroll", medir, { passive: true });
    // Una tarjeta que se abre o se cierra cambia el alto de su columna.
    const ro = new ResizeObserver(medir);
    for (const c of Array.from(board.children)) ro.observe(c);

    return () => {
      board.removeEventListener("scroll", medir);
      ro.disconnect();
    };
  }, [boardRef, version]);

  return altura;
}
