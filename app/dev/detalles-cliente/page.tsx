import { notFound } from "next/navigation";
import { DetallesHarness } from "@/components/dev/DetallesHarness";

/**
 * Banco de pruebas visual de la tarjeta "Detalles de tu proyecto" del cliente,
 * con escenarios de ejemplo (beat vacío, tempo del estudio, EP, producción
 * arrancada, SQL sin correr). El guardado se contesta en el navegador con las
 * mismas reglas del servidor. En producción no existe.
 */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DetallesHarness />;
}
