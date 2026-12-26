import Image from "next/image";
import type { ReactNode } from "react";
import { ORILLA } from "@/components/studios/textos";
import { LogoStudios } from "./PortalMarco";

interface AccesoProps {
  titulo: string;
  texto?: ReactNode;
  children?: ReactNode;
  pie?: ReactNode;
}

/** Pantallas de una sola cosa (entrar, crear contraseña, enlace vencido): el formulario y el desierto. */
export function Acceso({ titulo, texto, children, pie }: AccesoProps) {
  return (
    <main className="relative grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
      <div className={`${ORILLA} flex flex-col py-8 sm:py-10`}>
        <LogoStudios className="h-10 self-start" />
        <div className="my-auto w-full max-w-md py-12">
          <h1 className="font-gotica text-[3.25rem] leading-[0.95] text-balance sm:text-7xl">{titulo}</h1>
          {texto && <p className="mt-5 text-lg leading-snug text-st-crema/70">{texto}</p>}
          {children && <div className="mt-9">{children}</div>}
        </div>
        {pie}
      </div>
      <div aria-hidden="true" className="relative hidden overflow-hidden lg:block">
        <Image src="/studios/desierto.webp" alt="" fill unoptimized className="object-cover object-bottom" />
        <div className="absolute inset-0 bg-linear-to-r from-st-noche to-transparent to-45%" />
        <div className="absolute inset-0 bg-linear-to-b from-st-noche to-transparent to-30%" />
      </div>
    </main>
  );
}
