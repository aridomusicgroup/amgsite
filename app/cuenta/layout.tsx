import type { ReactNode } from "react";
import { PortalMarco } from "@/components/portal/PortalMarco";
import { metaStudios } from "@/lib/studios-meta";

/** Entrar y crear contraseña son componentes de cliente: su título sale de aquí. */
export const metadata = metaStudios({ titulo: "Mi cuenta", indexar: false });

export default function Layout({ children }: { children: ReactNode }) {
  return <PortalMarco>{children}</PortalMarco>;
}
