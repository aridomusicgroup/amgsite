import type { ReactNode } from "react";
import { preload } from "react-dom";
import { StudiosPie } from "./Cierre";
import { StudiosMenu } from "./Menu";
import { ORILLA } from "./textos";

/** Lo que envuelve a toda página de Arido Studios: la noche, el menú y el pie. */
export function StudiosMarco({ children }: { children: ReactNode }) {
  // Sin esto el titular se pinta primero con otra letra y brinca.
  preload("/fonts/Thannhaeuser.ttf", { as: "font", type: "font/ttf", crossOrigin: "anonymous" });
  return (
    <div data-studios className="flex min-h-dvh flex-col bg-st-noche font-coolvetica text-st-crema">
      <StudiosMenu />
      <main className="flex-1">{children}</main>
      <StudiosPie />
    </div>
  );
}

/** El arranque de una página interna: título en gótica y, si acaso, una frase. */
export function Encabezado({ titulo, texto, children }: { titulo: string; texto?: ReactNode; children?: ReactNode }) {
  return (
    <header className={`${ORILLA} pt-32 pb-12 sm:pt-36 sm:pb-16`}>
      <h1 className="max-w-[16ch] font-gotica text-[clamp(3.25rem,14vw,4.5rem)] leading-[0.95] text-balance sm:text-[clamp(4.5rem,7vw,7.5rem)]">{titulo}</h1>
      {texto && <p className="mt-6 max-w-[42ch] text-lg leading-snug text-st-crema/65 sm:mt-8 sm:text-xl">{texto}</p>}
      {children && <div className="mt-6 sm:mt-8">{children}</div>}
    </header>
  );
}
