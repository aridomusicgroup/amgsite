import { redirect } from "next/navigation";
import { getSession, userModules } from "@/lib/supabase/auth-server";
import { getDatosHoy } from "@/lib/hoy-data";
import { HoyPanel } from "@/components/admin/hoy/HoyPanel";

export const dynamic = "force-dynamic";

/**
 * Hoy: lo que te toca hoy y lo que se nos está pasando. Es donde se cae al
 * entrar al panel (todos los roles la tienen de base). Las tarjetas de dinero y
 * clientes salen según el rol y los módulos de cada quien (ver hoy-data.ts).
 */
export default async function HoyPage() {
  const session = await getSession();
  if (!session) redirect("/admin/login");
  const modulos = await userModules(session);
  const datos = await getDatosHoy(session.email, session.role, modulos);
  return <HoyPanel datos={datos} />;
}
