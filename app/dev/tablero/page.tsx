import { notFound } from "next/navigation";
import { TableroHarness } from "@/components/dev/TableroHarness";

/**
 * Banco de pruebas del tablero de Producción con proyectos de ejemplo: sirve
 * para revisar el deslizado imantado y el alto por columna en vista de celular
 * sin iniciar sesión ni tocar la base. En producción no existe.
 */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <TableroHarness />;
}
