import { rgb, type RGB } from "pdf-lib";
import { LOGO_ARIDO_NEGRO } from "./logo";
import { LOGO_STUDIOS } from "./logo-studios";
import { SELLER } from "./parts";

/** Colores y trazos con los que `renderDocument` dibuja un documento. */
export interface Piel {
  tinta: RGB;
  neutro: RGB;
  acento: RGB;
  etiqueta: RGB;
  divisor: RGB;
  /** Etiquetas de sección y encabezados de tabla en mayúsculas. */
  mayusculas: boolean;
  /** Grosor de las líneas: encabezado y pie, y separadores del cuerpo. */
  lineaMarco: number;
  lineaCuerpo: number;
  /** Espacio entre la línea del encabezado y el documento. */
  aireEncabezado: number;
  /** Cuánto sube cada separador hacia el renglón anterior y cuánto aire deja después. */
  separador: { sube: number; baja: number };
  /** Alto del espacio para firmar. `ajusta`: la firma se encoge para no salirse de él. */
  firma: { alto: number; ajusta: boolean };
  /** Los datos y conceptos largos bajan de renglón; si no, se cortan con "...". */
  textoCompleto: boolean;
}

/** Todo lo que cambia de un documento según la marca con la que se emitió. */
export interface MarcaPdf {
  piel: Piel;
  logo: string;
  logoAncho: { cotizacion: number; contrato: number };
  pie: string;
  /** Espacio entre la última cláusula y las firmas. */
  antesDeFirmas: number;
  /** Espacio extra entre el encabezado y las fechas de la cotización. */
  antesDeFechas: number;
}

const ANTERIOR: MarcaPdf = {
  piel: {
    tinta: rgb(0.125, 0.118, 0.114),
    neutro: rgb(0.376, 0.365, 0.365),
    acento: rgb(0.925, 0.188, 0.075),
    etiqueta: rgb(0.682, 0.094, 0.0),
    divisor: rgb(0.72, 0.71, 0.71),
    mayusculas: true,
    lineaMarco: 2,
    lineaCuerpo: 1.2,
    aireEncabezado: 16,
    separador: { sube: 0, baja: 4 },
    firma: { alto: 44, ajusta: false },
    textoCompleto: false,
  },
  logo: LOGO_ARIDO_NEGRO,
  logoAncho: { cotizacion: 74, contrato: 66 },
  pie: SELLER.brand,
  antesDeFirmas: 50,
  antesDeFechas: 14,
};

const STUDIOS: MarcaPdf = {
  piel: {
    tinta: rgb(0.059, 0.055, 0.055),
    neutro: rgb(0.267, 0.227, 0.188),
    acento: rgb(0.482, 0.153, 0.235),
    etiqueta: rgb(0.482, 0.153, 0.235),
    divisor: rgb(0.8, 0.77, 0.73),
    mayusculas: false,
    lineaMarco: 0.8,
    lineaCuerpo: 0.6,
    aireEncabezado: 28,
    separador: { sube: 6, baja: 6 },
    firma: { alto: 62, ajusta: true },
    textoCompleto: true,
  },
  logo: LOGO_STUDIOS,
  logoAncho: { cotizacion: 128, contrato: 112 },
  pie: "Arido Studios by. Arido Music Group",
  antesDeFirmas: 22,
  antesDeFechas: 0,
};

/**
 * Día en que el sitio estrena Arido Studios. Los PDF no se guardan: se vuelven a
 * armar cada vez que alguien los abre, y uno ya firmado no puede cambiar de cara.
 * Por eso lo emitido antes de este día conserva el diseño con el que se mandó.
 */
export const ESTRENO_STUDIOS = new Date("2026-12-25T23:20:00-06:00");

export function marcaPdf(fecha: Date, esTiendaDeBeats = false): MarcaPdf {
  return esTiendaDeBeats || fecha < ESTRENO_STUDIOS ? ANTERIOR : STUDIOS;
}
