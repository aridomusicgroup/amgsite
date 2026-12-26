import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { getCursoPublico } from "@/lib/cursos-publico";
import { pesos, type Venta } from "@/lib/cursos-tipos";

/*
 * La tarjeta que sale al pegar el link del curso en WhatsApp o Facebook:
 * título y precio (de fundador en preventa, normal ya lanzado) sobre el
 * desierto. Se regenera cada 10 min para que el precio y los lugares no se
 * queden viejos.
 */

export const alt = "Curso en línea de Arido Studios";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 600;

const CREMA = "#fff6e7";
const LARGO = 22; // letras: de ahí en adelante el título baja de tamaño

async function archivo(ruta: string): Promise<Buffer | null> {
  try { return await readFile(join(process.cwd(), ruta)); } catch { return null; }
}

function detalleDe(v: Venta | undefined): string {
  if (v?.estado === "preventa") {
    if (v.quedan != null) return `Preventa: quedan ${v.quedan} lugares`;
    return v.lanzamiento ? `Preventa, lanzamiento ${v.lanzamiento}` : "Preventa";
  }
  if (v?.estado === "preventa_cerrada") return v.lanzamiento ? `Lanzamiento: ${v.lanzamiento}` : "Muy pronto";
  return "Curso en línea";
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [c, coolvetica, gotica, fondo] = await Promise.all([
    getCursoPublico(slug),
    archivo("public/fonts/Coolvetica-Rg.otf"),
    archivo("public/fonts/Thannhaeuser.ttf"),
    archivo("public/studios/og-curso.jpg"),
  ]);
  const titulo = c?.titulo ?? "Cursos en línea";
  const precio = c?.venta.precio;
  const fuentes = [
    { name: "Coolvetica", data: coolvetica },
    { name: "Thannhaeuser", data: gotica },
  ].flatMap(({ name, data }) => (data ? [{ name, data, style: "normal" as const, weight: 400 as const }] : []));

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: 64, background: "#0f0e0e", color: CREMA, fontFamily: "Coolvetica", position: "relative" }}>
        {fondo ? (
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
          <img src={`data:image/jpeg;base64,${fondo.toString("base64")}`} width={1200} height={630} style={{ position: "absolute", top: 0, left: 0 }} />
        ) : null}
        <div style={{ display: "flex", fontFamily: "Thannhaeuser", fontSize: titulo.length > LARGO ? 92 : 124, lineHeight: 0.95, maxWidth: 780 }}>{titulo}</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 24, marginTop: 36, fontSize: 36 }}>
          {precio ? <div style={{ display: "flex", fontSize: 60 }}>{`${pesos(precio)} MXN`}</div> : null}
          <div style={{ display: "flex", opacity: 0.75 }}>{detalleDe(c?.venta)}</div>
        </div>
      </div>
    ),
    { ...size, fonts: fuentes.length ? fuentes : undefined },
  );
}
