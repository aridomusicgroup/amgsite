import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import { Sk, SkRaiz, SkTarjeta } from "@/components/shared/Skeleton";

/**
 * Esqueleto del avance de un pedido. Esta página encadena varias consultas
 * (acuerdos, detalle, entrega, renders, comentarios…), así que es donde más
 * espera el cliente: ve su marca, el botón de regreso y la forma del avance.
 */
export default function PedidoLoading() {
  return (
    <main className="min-h-screen bg-lgb-black text-white">
      <header className="border-b border-white/5">
        <div className="max-w-2xl mx-auto px-5 py-4 flex items-center justify-between">
          <Image src="/logos/lgb-hero.png" alt="Latino Gang Beats" width={120} height={34} className="h-7 w-auto object-contain" />
          <a href="/cuenta" className="flex items-center gap-1.5 text-white/40 hover:text-white text-xs transition-colors">
            <ArrowLeft size={13} /> Mi cuenta
          </a>
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-5 py-8">
        <SkRaiz>
          <div className="rounded-3xl border border-white/8 bg-white/[0.02] p-6 sm:p-8">
            <Sk className="h-7 w-2/3 max-w-xs mb-3" />
            <div className="flex gap-2 mb-6">
              <Sk className="h-6 w-28 rounded-full" />
              <Sk className="h-6 w-24 rounded-full" />
            </div>

            <Sk className="h-2 w-full rounded-full mb-2" />
            <Sk className="h-3 w-24 mb-8" />

            {/* Las etapas del pedido, una debajo de otra */}
            <div className="flex flex-col gap-5">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Sk className="h-6 w-6 rounded-full shrink-0" />
                  <Sk className="h-4 flex-1 max-w-sm" />
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8">
            <SkTarjeta className="p-5">
              <Sk className="h-5 w-40 mb-4" />
              <Sk className="h-16 w-full rounded-xl" />
            </SkTarjeta>
          </div>

          <div className="mt-8 rounded-2xl border border-white/8 bg-white/[0.02] p-5 flex flex-col items-center">
            <Sk className="h-4 w-52 mb-3" />
            <Sk className="h-10 w-56 rounded-full" />
          </div>
        </SkRaiz>
      </div>
    </main>
  );
}
