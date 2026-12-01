// Pruebas de los enlaces del previo que se le manda al músico (correo y portal).
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { idDeDrive, descargaDirectaDrive, enlacesDelPrevio } from "./musico-previo-enlaces.ts";

const ID = "1aBcD_efGhIjKlMnOpQrStUvWxYz-0123456";

test("saca el id de un enlace /file/d/<id>/view", () => {
  assert.equal(idDeDrive(`https://drive.google.com/file/d/${ID}/view`), ID);
});

test("saca el id aunque el enlace traiga parámetros", () => {
  assert.equal(idDeDrive(`https://drive.google.com/file/d/${ID}/view?usp=sharing`), ID);
});

test("saca el id de los enlaces open?id= y uc?id=", () => {
  assert.equal(idDeDrive(`https://drive.google.com/open?id=${ID}`), ID);
  assert.equal(idDeDrive(`https://drive.google.com/uc?export=download&id=${ID}`), ID);
});

test("no inventa un id: carpetas, otros sitios y basura devuelven null", () => {
  assert.equal(idDeDrive(`https://drive.google.com/drive/folders/${ID}`), null);
  assert.equal(idDeDrive(`https://example.com/file/d/${ID}/view`), null);
  assert.equal(idDeDrive("#"), null);
  assert.equal(idDeDrive(""), null);
  assert.equal(idDeDrive(undefined), null);
});

test("la descarga directa baja el archivo sin pasar por la vista de Drive", () => {
  assert.equal(
    descargaDirectaDrive(ID),
    `https://drive.google.com/uc?export=download&id=${ID}`,
  );
});

test("el correo recibe descarga directa, portal y el enlace de Drive de respaldo", () => {
  const vista = `https://drive.google.com/file/d/${ID}/view`;
  const r = enlacesDelPrevio({ url: vista, portalUrl: "https://aridomusicgroup.com/musico/entrar?token=x" });
  assert.equal(r.descarga, `https://drive.google.com/uc?export=download&id=${ID}`);
  assert.equal(r.verEnDrive, vista);
  assert.equal(r.portal, "https://aridomusicgroup.com/musico/entrar?token=x");
});

test("sin portal (el músico no lo tiene prendido) no hay botón de portal", () => {
  const r = enlacesDelPrevio({ url: `https://drive.google.com/file/d/${ID}/view` });
  assert.equal(r.portal, null);
});

test("una URL que no es de Drive se usa tal cual como descarga", () => {
  const r = enlacesDelPrevio({ url: "https://ejemplo.com/pista.wav" });
  assert.equal(r.descarga, "https://ejemplo.com/pista.wav");
  assert.equal(r.verEnDrive, "https://ejemplo.com/pista.wav");
});
