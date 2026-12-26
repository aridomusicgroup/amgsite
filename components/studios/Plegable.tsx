import type { ReactNode } from "react";
import { Plus } from "lucide-react";

/** Un renglón que se abre al tocarlo. <details> nativo: funciona sin JavaScript. */
export function Plegable({ titulo, children }: { titulo: ReactNode; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-6 py-3 text-xl leading-tight tracking-[-0.01em] sm:text-2xl [&::-webkit-details-marker]:hidden">
        <span>{titulo}</span>
        <Plus aria-hidden="true" size={22} strokeWidth={1.5} className="shrink-0 text-st-crema/65 transition-transform duration-300 group-open:rotate-45" />
      </summary>
      <div className="max-w-[60ch] pb-6 text-lg leading-snug text-st-crema/65">{children}</div>
    </details>
  );
}
