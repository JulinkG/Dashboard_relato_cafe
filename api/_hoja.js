// Habla con el Apps Script de la hoja "Relato café · Finanzas" en Google Drive.
// Variables: FINANZAS_URL (URL /exec de la aplicación web) y FINANZAS_TOKEN (la TOKEN del Apps Script).

export async function hoja(accion, datos = {}) {
  const url = process.env.FINANZAS_URL;
  const token = process.env.FINANZAS_TOKEN;
  if (!url || !token) {
    const e = new Error("Falta conectar la hoja de Finanzas: agrega FINANZAS_URL y FINANZAS_TOKEN en Vercel.");
    e.code = "config";
    throw e;
  }
  let r;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ token, accion, ...datos }),
      redirect: "follow",
    });
  } catch {
    const e = new Error("No hubo respuesta de la hoja de Finanzas en Google.");
    e.code = "hoja";
    throw e;
  }
  const txt = await r.text();
  let d;
  try {
    d = JSON.parse(txt);
  } catch {
    const e = new Error(
      r.status === 200
        ? "La hoja respondió algo inesperado. Revisa que la aplicación web esté implementada con acceso para “Cualquier persona”."
        : `La hoja de Finanzas respondió ${r.status}. Revisa FINANZAS_URL.`
    );
    e.code = "hoja";
    throw e;
  }
  if (d.error) {
    const e = new Error(d.error);
    e.code = d.code === "token" ? "config" : "hoja";
    throw e;
  }
  return d;
}
