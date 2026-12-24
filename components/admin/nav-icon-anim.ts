import type { FocusEvent, PointerEvent } from "react";

/** Atributo que enciende la animación del icono (ver nav-iconos.css). */
const ATTR = "data-ico-play";

/** La animación más larga dura ~0.9 s; pasado esto se suelta el atributo para
 *  que la siguiente entrada pueda volver a dispararla. */
const SUELTA_MS = 1100;

const temporizadores = new WeakMap<HTMLElement, number>();

/** Enciende la animación del icono del link y la apaga sola. */
function tocar(el: HTMLElement): void {
  const previo = temporizadores.get(el);
  if (previo !== undefined) window.clearTimeout(previo);

  // Quitar y volver a poner el atributo reinicia una animación que siguiera
  // en curso (varios toques seguidos); el reflow forzado hace que el navegador
  // vea el estado sin animación entre los dos.
  el.removeAttribute(ATTR);
  void el.offsetWidth;
  el.setAttribute(ATTR, "");

  temporizadores.set(
    el,
    window.setTimeout(() => {
      el.removeAttribute(ATTR);
      temporizadores.delete(el);
    }, SUELTA_MS),
  );
}

/**
 * Para esparcir en el link (o botón) del menú que lleva un icono con
 * `data-ico`:
 *
 *  - `onPointerEnter`: el cursor entra al renglón (ratón) o el dedo lo toca
 *    (celular/tablet, donde no hay hover). Un solo evento cubre los dos casos
 *    y no deja el estado :hover pegado después del toque.
 *  - `onFocus`: sólo con el teclado (`:focus-visible`); un clic de ratón ya
 *    animó al entrar y no hace falta repetirlo.
 */
export const animIcono = {
  onPointerEnter: (e: PointerEvent<HTMLElement>): void => {
    // Con qué se entró ("mouse" | "touch" | "pen"): `.nav-zoom` lo lee para
    // saber si crece mientras el cursor está encima o rebota al tocar. Se
    // pregunta aquí y no con media queries porque un iPad con trackpad se
    // sigue anunciando como táctil.
    e.currentTarget.dataset.puntero = e.pointerType;
    tocar(e.currentTarget);
  },
  onFocus: (e: FocusEvent<HTMLElement>): void => {
    if (e.currentTarget.matches(":focus-visible")) tocar(e.currentTarget);
  },
};
