import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { LOGO_STUDIOS } from "@/lib/pdf/logo-studios";
import { DOMAINS } from "@/lib/site";

/**
 * Certificado de un curso (de término o con mención). Horizontal, tamaño
 * carta, con folio y la URL pública donde cualquiera puede verificarlo.
 * Las fuentes estándar de PDF sólo aceptan Latin-1: se limpian acentos raros,
 * emojis y comillas tipográficas.
 */

export interface CertificadoData {
  id: string;
  nombre: string;
  curso: string;
  tipo: "termino" | "mencion";
  fecha: Date;
}

const limpiar = (s: string): string =>
  (s || "")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\xFF]/g, "")
    .trim();

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fechaLarga = (d: Date) => `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;

export async function generarCertificado(d: CertificadoData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(limpiar(`Certificado - ${d.curso}`));
  pdf.setAuthor("Arido Studios");
  const W = 792;
  const H = 612;
  const page = pdf.addPage([W, H]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const borgona = rgb(0.482, 0.153, 0.235);
  const tinta = rgb(0.059, 0.055, 0.055);
  const marron = rgb(0.267, 0.227, 0.188);
  const X = 72;

  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 0.965, 0.906) });
  page.drawRectangle({ x: 0, y: 0, width: 18, height: H, color: borgona });

  const linea = (texto: string, y: number, font = normal, size = 14, color = marron): void => {
    page.drawText(limpiar(texto), { x: X, y, size, font, color });
  };
  // Los textos largos se achican para que nunca se salgan de la hoja.
  const cabe = (texto: string, size: number): number => {
    let s = size;
    while (s > 14 && negrita.widthOfTextAtSize(texto, s) > W - X * 2) s -= 1;
    return s;
  };

  try {
    const logo = await pdf.embedPng(Buffer.from(LOGO_STUDIOS, "base64"));
    const ancho = 150;
    const alto = (logo.height / logo.width) * ancho;
    page.drawImage(logo, { x: X, y: H - 60 - alto, width: ancho, height: alto });
  } catch {
    /* sin logo: el certificado sigue siendo válido */
  }

  linea(d.tipo === "mencion" ? "Certificado con mención" : "Certificado de término", 400, normal, 16, borgona);
  const nombre = limpiar(d.nombre) || "Alumno";
  linea(nombre, 348, negrita, cabe(nombre, 42), tinta);
  linea(
    d.tipo === "mencion" ? "Completó y aprobó con revisión personal las evaluaciones del curso" : "Completó la ruta principal del curso",
    306,
  );
  const curso = limpiar(d.curso);
  linea(curso, 268, negrita, cabe(curso, 24), tinta);
  linea(fechaLarga(d.fecha), 236);

  page.drawLine({ start: { x: X, y: 104 }, end: { x: W - X, y: 104 }, thickness: 0.8, color: borgona });
  linea("Arido Studios by. Arido Music Group", 82, normal, 10);
  linea(`Folio ${d.id.slice(0, 8).toUpperCase()} · Verifica en ${DOMAINS.main.replace("https://", "")}/certificado/${d.id}`, 66, normal, 9);

  return pdf.save();
}
