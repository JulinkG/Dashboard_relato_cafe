// Existencias de insumos, guardadas en la hoja de Google (pestañas "Existencias" y "Entradas y salidas").
//   GET  /api/existencias → [{ id, valor, por, cuando }]
//   POST /api/existencias { items: [{ id, nombre, presentacion, cambio | valor, motivo }] }
//        cambio suma o resta a lo que hay; valor fija el conteo (ajuste).
import { exigirSesion } from "./_sesion.js";
import { hoja } from "./_hoja.js";

const MOTIVOS = { entrada: "Entrada", salida: "Salida", ajuste: "Ajuste por conteo", compra: "Compra (ticket)", inicial: "Existencia inicial" };
const texto = (v, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const numero = (v, min, max) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[,\s]/g, ""));
  return isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : null;
};
const ahoraMx = () => {
  const d = new Date();
  const zona = { timeZone: "America/Mexico_City" };
  return {
    fecha: d.toLocaleDateString("en-CA", zona),
    hora: d.toLocaleTimeString("es-MX", { ...zona, hour: "numeric", minute: "2-digit" }),
  };
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const usuario = exigirSesion(req, res);
  if (!usuario) return;
  try {
    if (req.method === "GET") {
      const d = await hoja("existencias");
      return res.status(200).json({ existencias: d.existencias || [] });
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Método no permitido" });
    }
    const entrada = req.body && Array.isArray(req.body.items) ? req.body.items.slice(0, 200) : [];
    const items = [];
    for (const it of entrada) {
      const id = typeof it?.id === "string" && /^[a-z0-9-]{1,80}$/.test(it.id) ? it.id : null;
      const nombre = texto(it?.nombre, 80);
      if (!id || !nombre) continue;
      const item = { id, nombre, presentacion: texto(it.presentacion, 60), motivo: MOTIVOS[it.motivo] || MOTIVOS.entrada };
      if (it.valor != null) {
        item.valor = numero(it.valor, 0, 100000);
        if (item.valor == null) continue;
      } else {
        item.cambio = numero(it.cambio, -100000, 100000);
        if (!item.cambio) continue;
      }
      items.push(item);
    }
    if (!items.length) return res.status(400).json({ error: "No hay cambios de existencia que guardar." });
    const d = await hoja("inventario", { items, por: usuario, ...ahoraMx() });
    return res.status(200).json({ existencias: d.existencias || [] });
  } catch (e) {
    return res.status(e.code === "config" ? 500 : 502).json({ error: e.message, code: e.code || "error" });
  }
}
