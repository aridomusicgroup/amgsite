import Image from "next/image";
import { LogOut } from "lucide-react";
import { Sk, SkRaiz, SkFilas, SkTarjeta } from "@/components/shared/Skeleton";

/**
 * Esqueleto de "Mi cuenta" (lo que ve el cliente al entrar).
 *
 * Vive en el grupo `(inicio)` para no cubrir también las demás rutas de
 * /cuenta (login, clave, cursos), que tienen otra forma y cargan al instante.
 * El encabezado es el de verdad —el logo y "Salir" no dependen de ningún dato—,
 * así el cliente ve su marca desde el primer momento y no una pantalla vacía.
 */
export default function CuentaLoading() {
  return (
    <main className="min-h-screen bg-lgb-black text-white">
      <header className="border-b border-white/5">
        <div className="max-w-3xl mx-auto px-5 py-4 flex items-center justify-between">
          <Image src="/logos/lgb-hero.png" alt="Latino Gang Beats" width={120} height={34} className="h-7 w-auto object-contain" />
          <a href="/api/cuenta/logout" className="flex items-center gap-1.5 text-white/40 hover:text-white text-xs transition-colors">
            <LogOut size={13} /> Salir
          </a>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-5 py-8">
        <SkRaiz>
          <Sk className="h-8 w-56 mb-2" />
          <Sk className="h-4 w-48 mb-8" />

          {/* Banner de fidelidad y datos del cliente */}
          <Sk className="h-24 w-full rounded-2xl mb-8" />
          <Sk className="h-20 w-full rounded-2xl mb-8" />

          {/* Mis beats */}
          <section className="mb-10">
            <div className="flex items-center gap-2 mb-4">
              <Sk className="h-5 w-5 rounded" />
              <Sk className="h-6 w-28" />
            </div>
            <SkFilas cantidad={3} />
          </section>

          {/* Mis producciones: tarjeta con la barra de 4 etapas */}
          <section>
            <div className="flex items-center gap-2 mb-4">
              <Sk className="h-5 w-5 rounded" />
              <Sk className="h-6 w-36" />
            </div>
            <SkTarjeta>
              <Sk className="h-4 w-2/3 max-w-xs" />
              <Sk className="h-3 w-28 mt-2 mb-4" />
              <div className="flex items-center gap-1 mb-2">
                {[0, 1, 2, 3].map((i) => <Sk key={i} className="h-1.5 flex-1 rounded-full" />)}
              </div>
              <div className="flex items-center justify-between">
                <Sk className="h-3 w-14" />
                <Sk className="h-3 w-20" />
                <Sk className="h-3 w-14" />
              </div>
              <Sk className="h-8 w-48 rounded-full mt-4" />
            </SkTarjeta>
          </section>
        </SkRaiz>
      </div>
    </main>
  );
}
