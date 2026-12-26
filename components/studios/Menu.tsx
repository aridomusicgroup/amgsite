"use client";
import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { useLang } from "@/lib/i18n";
import { ORILLA, TEXTOS } from "./textos";

const BARRA = `${ORILLA} flex h-24 items-center justify-between sm:h-32`;
const TEXTO_BARRA = "-mr-3 min-h-11 cursor-pointer px-3 text-lg";

function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <Link href="/" onClick={onClick}>
      <Image src="/studios/logo-blanco.webp" alt="Arido Studios" width={760} height={342} className="h-11 w-auto sm:h-[52px]" loading="eager" unoptimized />
    </Link>
  );
}

/** El menú es un <dialog> nativo: el navegador atrapa el foco, cierra con Escape y lo devuelve al botón. */
export function StudiosMenu() {
  const { lang, setLang } = useLang();
  const t = TEXTOS[lang];
  const dialogo = useRef<HTMLDialogElement>(null);
  const cerrar = () => dialogo.current?.close();

  return (
    <header className="absolute inset-x-0 top-0 z-10">
      <div className={BARRA}>
        <Logo onClick={cerrar} />
        <button type="button" aria-haspopup="dialog" onClick={() => dialogo.current?.showModal()} className={TEXTO_BARRA}>{t.abrirMenu}</button>
      </div>

      <dialog ref={dialogo} aria-label={t.abrirMenu} className="menu-studios m-0 size-full max-h-none max-w-none flex-col overflow-y-auto bg-st-noche text-st-crema open:flex">
        <div className={`${BARRA} shrink-0`}>
          <Logo />
          <button type="button" onClick={cerrar} className={TEXTO_BARRA}>{t.cerrarMenu}</button>
        </div>
        <nav className={`${ORILLA} mt-auto pt-6 pb-8 sm:pb-11`}>
          <ul className="group/menu -my-1">
            {t.menu.map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={cerrar} className="inline-block py-1 text-[2.5rem] leading-[1.1] tracking-[-0.03em] transition-opacity duration-300 group-hover/menu:opacity-40 hover:opacity-100! sm:text-[clamp(2.75rem,7.6dvh,4.5rem)]">{l.label}</Link>
              </li>
            ))}
          </ul>
          <button type="button" lang={lang === "es" ? "en" : "es"} onClick={() => setLang(lang === "es" ? "en" : "es")} className="mt-6 min-h-11 cursor-pointer text-lg text-st-crema/65 transition-colors hover:text-st-crema">
            {t.idioma}
          </button>
        </nav>
      </dialog>
    </header>
  );
}
