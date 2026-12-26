"use client";
import { useId, type ComponentProps } from "react";
import { CAMPO } from "@/components/studios/estilos";

interface CampoTextoProps extends Omit<ComponentProps<"input">, "id" | "className"> {
  etiqueta: string;
}

/** Un campo con su etiqueta arriba, siempre visible. */
export function CampoTexto({ etiqueta, ...resto }: CampoTextoProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-base">{etiqueta}</label>
      <input id={id} className={CAMPO} {...resto} />
    </div>
  );
}
