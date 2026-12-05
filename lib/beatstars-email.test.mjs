// Pruebas de qué correos de BeatStars cuentan como VENTA.
// Correr con: npm test
//
// Caso real (dic 2026): 7 correos de marketing de BeatStars (planes con descuento,
// "Projects (Beta)", Black Friday) se registraron como ventas "Licencia (BeatStars)"
// de $179.88 USD sin comprador. El fixture de promo es el texto real del correo
// "Up to 44% off plans ends tomorrow" (30 nov); los de venta son los avisos reales
// de Kevin Suarez (4 nov) y Bryan Negrete (13 oct). Los de testimonio y Projects
// (Beta) son reconstrucciones mínimas (no el texto completo) con las mismas señales.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEmail, esVentaReal, motivoDescarte } from "./beatstars-email.ts";

const VENTA_KEVIN = `BeatStars
Congrats aridobeats! acabas de hacer una venta de BeatStars Marketplace
Total
$ 25.00
"LAGRIMA$" JUNIOR H TYPE BEAT
$25.00
Basic License (MP3)
Cliente:

Kevin Suarez
suarezkevin923@gmail.com
Del Paraíso Tonalá Jalisco MX 45428
Mostrar detalles de la transacción
IMPORTANT:
Usted es el comerciante, no BeatStars.
BeatStars.com
Austin, TX 78749`;

const VENTA_BRYAN = `BeatStars
Congrats latinogangbeats! acabas de hacer una venta de BeatStars Marketplace
Total
$ 25.00
"TE PERDI" GABITO BALLESTEROS CORRIDO TYPE BEAT
$25.00
Basic License (MP3)
Cliente:

Bryan Alexis Negrete
bryannegrete70@gmail.com
24 Congreso Tepic Nayarit MX 63069
Mostrar detalles de la transacción`;

const promo = (cabecera) => `${cabecera}

BeatStars

Save up to 44% on yearly producer plans.

44% off

Professional

$179.88

$99.99/year

That’s $8.33 per month for your first year

25% off

Growth

$79.99

$59.99/year

That’s $5.00 per month for your first year

Up to 90% off beats. Shop the Black Friday sale.

Sale ends Tue, Dec. 1 at 11:59 PM PT. Yearly plans only. Sale prices apply to your first year and renew at the regular price. Some exclusions apply.

Need help? Check out our FAQ or reach out to Support.

Download the BeatStars Studio app

Copyright © 2026 BeatStars. All rights reserved.

Terms of Service  |  Privacy Policy

You’re receiving this because you have a BeatStars account.`;

const PROMO_30_NOV = promo("Lowest Professional and Growth prices of 2026 end Dec. 1 at 11:59 PM PT.\n\nCyber Monday • Ends tomorrow");
const PROMO_1_DIC = promo("Lowest Professional and Growth prices of 2026 end tonight at 11:59 PM PT.\n\nLast call • Ends tonight");

const PROMO_TESTIMONIO = `Black Friday: your plan is up to 44% off

“BeatStars Marketplace has been a game-changer for how I sell my beats.” — a producer

Unlimited licenses
Unlimited custom licenses

Growth plan $59.99/year

I’m ready to expand what I sell.

Copyright © 2026 BeatStars.`;

const PROMO_PROJECTS = `Limited spots: BeatStars Projects (Beta)

Projects (Beta) is open to a limited number of producers.
Try it for $5.00 your first month.

You’re receiving this because you have a BeatStars account.`;

test("un aviso de venta real se lee completo y cuenta como venta", () => {
  const p = parseEmail(VENTA_KEVIN);
  assert.equal(p.email, "suarezkevin923@gmail.com");
  assert.equal(p.total, 25);
  assert.equal(p.totalEtiquetado, true);
  assert.equal(p.beat, "LAGRIMA$");
  assert.equal(p.tipo, "Licencia básica");
  assert.equal(p.nombre, "Kevin Suarez");
  assert.equal(esVentaReal(p), true);
});

test("el otro aviso de venta real también pasa", () => {
  const p = parseEmail(VENTA_BRYAN);
  assert.equal(p.email, "bryannegrete70@gmail.com");
  assert.equal(p.total, 25);
  assert.equal(p.beat, "TE PERDI");
  assert.equal(esVentaReal(p), true);
});

test("los correos de planes con descuento NO son venta aunque traigan $179.88", () => {
  for (const cuerpo of [PROMO_30_NOV, PROMO_1_DIC]) {
    const p = parseEmail(cuerpo);
    assert.equal(p.total, 179.88); // el lector sí se confunde con el precio…
    assert.equal(p.email, null);
    assert.equal(esVentaReal(p), false); // …pero ya no se registra
  }
});

test("el correo de testimonio y licencias 'Unlimited' NO es venta", () => {
  const p = parseEmail(PROMO_TESTIMONIO);
  assert.ok(p.total > 0);
  assert.ok(p.beat); // tomó el testimonio como "beat"
  assert.ok(p.licencia); // y "Unlimited licenses" como licencia
  assert.equal(esVentaReal(p), false); // pero no hay comprador
});

test("el correo de Projects (Beta) con $5 NO es venta", () => {
  const p = parseEmail(PROMO_PROJECTS);
  assert.equal(p.total, 5);
  assert.equal(esVentaReal(p), false);
});

test("sin monto no es venta, y el motivo lo dice", () => {
  const p = parseEmail("Your BeatStars Projects access is live\n\nHola!");
  assert.equal(esVentaReal(p), false);
  assert.match(motivoDescarte(p), /sin total/);
});

test("con comprador pero sin recibo (sin total etiquetado, beat ni licencia) tampoco pasa", () => {
  const p = parseEmail("Gracias por tu pedido, escribe a alguien@correo.com\nPromo $9.99");
  assert.equal(p.email, "alguien@correo.com");
  assert.equal(p.totalEtiquetado, false);
  assert.equal(esVentaReal(p), false);
  assert.match(motivoDescarte(p), /recibo/);
});

test("el motivo de descarte de una promo habla de marketing", () => {
  assert.match(motivoDescarte(parseEmail(PROMO_30_NOV)), /marketing/);
});

test("una venta sin la etiqueta 'Total' pero con comprador, beat y licencia sí pasa", () => {
  const cuerpo = `Congrats! you just made a sale\n"CULPABLE$" TYPE BEAT\n$50.00\nPremium License (WAV)\nCustomer:\nJuan Perez\njuan@correo.com`;
  const p = parseEmail(cuerpo);
  assert.equal(p.totalEtiquetado, false);
  assert.equal(esVentaReal(p), true);
  assert.equal(p.tipo, "Licencia premium");
});
