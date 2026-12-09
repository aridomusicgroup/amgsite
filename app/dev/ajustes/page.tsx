import { notFound } from "next/navigation";
import { AjustesHarness } from "@/components/dev/AjustesHarness";

/** Banco de pruebas visual de Ajustes con datos de ejemplo. En producción no existe. */
export const dynamic = "force-dynamic";

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <AjustesHarness />;
}
