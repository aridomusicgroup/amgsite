import type { ReactNode } from "react";

/**
 * Una opción que se elige: radio o casilla nativa (teclado y lectores de
 * pantalla incluidos) vestida de bloque. Elegida = borgoña lleno y un filo crema, para que no dependa sólo del color.
 */
export function Casilla({ tipo, nombre, marcada, deshabilitada = false, onChange, className = "", children }: {
  tipo: "radio" | "checkbox"; nombre: string; marcada: boolean; deshabilitada?: boolean;
  onChange: () => void; className?: string; children: ReactNode;
}) {
  return (
    <label className={`relative flex cursor-pointer justify-between gap-5 border border-transparent bg-st-crema/5 px-5 text-st-crema transition-colors duration-200 not-has-disabled:hover:bg-st-crema/10 has-checked:border-st-crema/70 has-checked:bg-st-borgona! has-disabled:cursor-default has-disabled:text-st-crema/65 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-st-crema ${className}`}>
      <input type={tipo} name={nombre} checked={marcada} disabled={deshabilitada} onChange={onChange} className="absolute inset-0 size-full cursor-[inherit] opacity-0" />
      {children}
    </label>
  );
}
