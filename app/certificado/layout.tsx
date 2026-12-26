import type { ReactNode } from "react";
import { PortalMarco } from "@/components/portal/PortalMarco";

export default function Layout({ children }: { children: ReactNode }) {
  return <PortalMarco>{children}</PortalMarco>;
}
