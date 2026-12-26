import Image from "next/image";
import type { ReactNode } from "react";
import { preload } from "react-dom";

/**
 * Lo que envuelve a la cuenta del cliente, el portal del músico y la firma: la
 * noche de Arido Studios. `data-portal` cambia colores, esquinas y contraste de
 * los componentes de adentro desde globals.css, sin tocar uno por uno.
 */
export function PortalMarco({ children }: { children: ReactNode }) {
  preload("/fonts/Thannhaeuser.ttf", { as: "font", type: "font/ttf", crossOrigin: "anonymous" });
  return (
    <div data-studios data-portal className="min-h-dvh bg-st-noche font-coolvetica text-st-crema">
      {children}
    </div>
  );
}

export function LogoStudios({ className = "h-9" }: { className?: string }) {
  return (
    <Image src="/studios/logo-blanco.webp" alt="Arido Studios" width={760} height={342} unoptimized loading="eager"
      className={`w-auto object-contain ${className}`} />
  );
}
