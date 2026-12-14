import { notFound } from "next/navigation";
import { EntregaVisibleHarness } from "@/components/dev/EntregaVisibleHarness";

/**
 * Banco de pruebas del check "El cliente ve la fecha" de la ficha del proyecto.
 * El guardado se contesta en el navegador (con opción de fallar). En producción no existe.
 */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <EntregaVisibleHarness />;
}
