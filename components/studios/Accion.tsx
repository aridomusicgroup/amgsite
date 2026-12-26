import type { ComponentProps } from "react";

/** La acción escrita: texto con un subrayado fino. Un https:// abre en otra pestaña. */
export function Accion({ children, className = "", ...resto }: ComponentProps<"a">) {
  const externo = resto.href?.startsWith("https://");
  return (
    <a {...resto} {...(externo && { target: "_blank", rel: "noopener noreferrer" })}
      className={`group inline-flex min-h-12 items-center text-lg active:translate-y-px sm:text-xl ${className}`}>
      <span className="border-b border-st-crema/45 pb-1.5 transition-colors duration-300 group-hover:border-st-crema">{children}</span>
    </a>
  );
}
