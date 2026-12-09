import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AjustesHarness } from "@/components/dev/AjustesHarness";

/** Banco de pruebas visual de Ajustes con datos de ejemplo. En producción no existe. */
export const dynamic = "force-dynamic";

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  // El banco lee ?fs= (tamaño de letra) con useSearchParams: pide su Suspense.
  return (
    <Suspense fallback={null}>
      <AjustesHarness />
    </Suspense>
  );
}
