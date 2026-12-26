"use client";
import { useLang } from "@/lib/i18n";
import { Accion } from "./Accion";
import { TEXTOS } from "./textos";

/** La única acción de la portada: abre WhatsApp con el mensaje ya escrito. */
export function Solicitar() {
  const { lang } = useLang();
  const { label, href } = TEXTOS[lang].solicitar;
  return <Accion href={href}>{label}</Accion>;
}
