// Finanzas del día: apertura, ingresos, gastos y cierre de caja, guardados en Redis.
//   GET  /api/finanzas?fecha=YYYY-MM-DD → el día
//   GET  /api/finanzas?mes=YYYY-MM      → resumen por día del mes
//   POST /api/finanzas { accion, fecha, ... } → abrir | movimiento | borrar | cerrar | reabrir | config
import { randomUUID } from "node:crypto";
import { exigirSesion } from "./_sesion.js";
import { redis, json } from "./_redis.js";

const P = "relato:";
const kApertura = (f) => `${P}dia:${f}:apertura`;
const kMovs = (f) => `${P}dia:${f}:movs`;
const kCierre = (f) => `${P}dia:${f}:cierre`;
const kConfig = `${P}config`;

export const CONFIG_INICIAL = {
  fijos: [
    { nombre: "Luz", monto: 400 },
    { nombre: "Agua", monto: 300 },
    { nombre: "Reparaciones varias", monto: 1000 },
  ],
  // 0 = domingo … 6 = sábado. Relato abre de lunes a sábado.
  diasLaborales: [1, 2, 3, 4, 5, 6],
};

const METODOS = ["efectivo", "tarjeta", "transferencia"];
const CATEGORIAS = ["insumos", "operacion", "fijo", "otro"];

function fechaValida(f) {
  if (typeof f !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const d = new Date(f + "T12:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === f;
}

const dinero = (v) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[$,\s]/g, ""));
  return isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.round(n * 100) / 100 : null;
};
const texto = (v, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const horaMx = () =>
  new Date().toLocaleTimeString("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", minute: "2-digit" });

async function leerConfig() {
  const [c] = await redis(["GET", kConfig]);
  const cfg = json(c);
  return cfg && Array.isArray(cfg.fijos) ? { ...CONFIG_INICIAL, ...cfg } : CONFIG_INICIAL;
}

async function leerDia(fecha) {
  const [a, m, c] = await redis(["GET", kApertura(fecha)], ["HGETALL", kMovs(fecha)], ["GET", kCierre(fecha)]);
  const movimientos = [];
  for (let i = 0; i < (m || []).length; i += 2) {
    const mov = json(m[i + 1]);
    if (mov) movimientos.push({ id: m[i], ...mov });
  }
  movimientos.sort((x, y) => (x.ts || 0) - (y.ts || 0));
  return { fecha, apertura: json(a), movimientos, cierre: json(c) };
}

function resumen(dia) {
  const r = { ingresos: 0, gastos: 0, gastosInsumos: 0, gastosFijos: 0, ingresosEfectivo: 0, gastosEfectivo: 0 };
  for (const m of dia.movimientos) {
    if (m.tipo === "ingreso") {
      r.ingresos += m.monto;
      if (m.metodo === "efectivo") r.ingresosEfectivo += m.monto;
    } else {
      r.gastos += m.monto;
      if (m.categoria === "insumos") r.gastosInsumos += m.monto;
      if (m.categoria === "fijo") r.gastosFijos += m.monto;
      if (m.metodo === "efectivo") r.gastosEfectivo += m.monto;
    }
  }
  for (const k in r) r[k] = Math.round(r[k] * 100) / 100;
  return r;
}

async function leerMes(mes) {
  const [y, m] = mes.split("-").map(Number);
  const dias = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const fechas = Array.from({ length: dias }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`);
  const res = await redis(...fechas.flatMap((f) => [["GET", kApertura(f)], ["HGETALL", kMovs(f)], ["GET", kCierre(f)]]));
  return fechas.map((fecha, i) => {
    const [a, mv, c] = res.slice(i * 3, i * 3 + 3);
    const movimientos = [];
    for (let j = 0; j < (mv || []).length; j += 2) {
      const x = json(mv[j + 1]);
      if (x) movimientos.push(x);
    }
    const ap = json(a);
    return { fecha, abierto: !!ap, cerrado: !!json(c), fondo: ap ? ap.fondo : null, movimientos: movimientos.length, ...resumen({ movimientos }) };
  });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const usuario = exigirSesion(req, res);
  if (!usuario) return;
  try {
    if (req.method === "GET") {
      const { fecha, mes } = req.query || {};
      if (mes) {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ error: "Mes inválido." });
        const [dias, config] = await Promise.all([leerMes(mes), leerConfig()]);
        return res.status(200).json({ mes, dias, config });
      }
      if (!fechaValida(fecha)) return res.status(400).json({ error: "Fecha inválida." });
      const [dia, config] = await Promise.all([leerDia(fecha), leerConfig()]);
      return res.status(200).json({ ...dia, resumen: resumen(dia), config });
    }

    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Método no permitido" });
    }

    const b = req.body || {};
    if (b.accion === "config") {
      const fijos = (Array.isArray(b.fijos) ? b.fijos : [])
        .slice(0, 20)
        .map((f) => ({ nombre: texto(f && f.nombre, 60), monto: dinero(f && f.monto) }))
        .filter((f) => f.nombre && f.monto != null);
      const cfg = { ...(await leerConfig()), fijos };
      await redis(["SET", kConfig, JSON.stringify(cfg)]);
      return res.status(200).json({ config: cfg });
    }

    const fecha = b.fecha;
    if (!fechaValida(fecha)) return res.status(400).json({ error: "Fecha inválida." });
    const sello = { por: usuario, hora: horaMx(), ts: Date.now() };

    switch (b.accion) {
      case "abrir": {
        const fondo = dinero(b.fondo);
        if (fondo == null) return res.status(400).json({ error: "Escribe el fondo de caja con el que abres (puede ser 0)." });
        await redis(["SET", kApertura(fecha), JSON.stringify({ fondo, ...sello })]);
        break;
      }
      case "movimiento": {
        const tipo = b.tipo === "gasto" ? "gasto" : b.tipo === "ingreso" ? "ingreso" : null;
        const monto = dinero(b.monto);
        if (!tipo) return res.status(400).json({ error: "Tipo de movimiento inválido." });
        if (!monto) return res.status(400).json({ error: "Escribe un monto mayor a 0." });
        const metodo = METODOS.includes(b.metodo) ? b.metodo : "efectivo";
        const mov = { tipo, monto, metodo, concepto: texto(b.concepto), ...sello };
        if (tipo === "gasto") {
          mov.categoria = CATEGORIAS.includes(b.categoria) ? b.categoria : "operacion";
          if (!mov.concepto) return res.status(400).json({ error: "Escribe en qué se gastó." });
        }
        await redis(["HSET", kMovs(fecha), randomUUID(), JSON.stringify(mov)]);
        break;
      }
      case "borrar": {
        if (typeof b.id !== "string" || !b.id) return res.status(400).json({ error: "Falta el movimiento." });
        await redis(["HDEL", kMovs(fecha), b.id]);
        break;
      }
      case "cerrar": {
        const contado = dinero(b.contado);
        if (contado == null) return res.status(400).json({ error: "Escribe cuánto efectivo contaste en caja." });
        const dia = await leerDia(fecha);
        const r = resumen(dia);
        const esperado = Math.round(((dia.apertura?.fondo || 0) + r.ingresosEfectivo - r.gastosEfectivo) * 100) / 100;
        await redis(["SET", kCierre(fecha), JSON.stringify({ contado, esperado, diferencia: Math.round((contado - esperado) * 100) / 100, ...sello })]);
        break;
      }
      case "reabrir":
        await redis(["DEL", kCierre(fecha)]);
        break;
      default:
        return res.status(400).json({ error: "Acción desconocida." });
    }
    const [dia, config] = await Promise.all([leerDia(fecha), leerConfig()]);
    return res.status(200).json({ ...dia, resumen: resumen(dia), config });
  } catch (e) {
    return res.status(e.code === "config" ? 500 : 502).json({ error: e.message, code: e.code || "error" });
  }
}
