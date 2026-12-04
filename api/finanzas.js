// Finanzas del día: apertura, ingresos, gastos y cierre de caja, guardados en la hoja de Google
// "Relato café · Finanzas" a través de su Apps Script (ver apps-script/Codigo.gs).
//   GET  /api/finanzas?fecha=YYYY-MM-DD → el día
//   GET  /api/finanzas?mes=YYYY-MM      → resumen por día del mes
//   POST /api/finanzas { accion, fecha, ... } → abrir | movimiento | borrar | cerrar | reabrir | config
import { randomUUID } from "node:crypto";
import { exigirSesion } from "./_sesion.js";
import { hoja } from "./_hoja.js";

// 0 = domingo … 6 = sábado. Relato abre de lunes a sábado.
const DIAS_LABORALES = [1, 2, 3, 4, 5, 6];

// clave interna ↔ texto que se ve en la hoja
const TIPOS = { ingreso: "Ingreso", gasto: "Gasto" };
const METODOS = { efectivo: "Efectivo", tarjeta: "Tarjeta", transferencia: "Transferencia" };
const CATEGORIAS = { insumos: "Compra de insumos", operacion: "Operación", fijo: "Pago de costo fijo", otro: "Otro" };
const clave = (mapa, v) => {
  const t = String(v ?? "").trim().toLowerCase();
  return Object.keys(mapa).find((k) => k === t || mapa[k].toLowerCase() === t) || null;
};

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
const r2 = (n) => Math.round(n * 100) / 100;
const horaMx = () =>
  new Date().toLocaleTimeString("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", minute: "2-digit" });

const configDe = (d) => ({ fijos: (d.fijos || []).filter((f) => f.nombre && isFinite(f.monto)), diasLaborales: DIAS_LABORALES });

function movimientosDe(d) {
  return (d.movimientos || [])
    .map((m) => ({
      id: m.id,
      fecha: m.fecha,
      tipo: clave(TIPOS, m.tipo),
      monto: dinero(m.monto) ?? 0,
      metodo: clave(METODOS, m.metodo) || "efectivo",
      categoria: clave(CATEGORIAS, m.categoria) || (clave(TIPOS, m.tipo) === "gasto" ? "otro" : undefined),
      concepto: texto(m.concepto),
      por: texto(m.por, 40),
      hora: texto(m.hora, 20),
      ts: m.ts || 0,
    }))
    .filter((m) => m.tipo);
}

function resumen(movimientos) {
  const r = { ingresos: 0, gastos: 0, gastosInsumos: 0, gastosFijos: 0, ingresosEfectivo: 0, gastosEfectivo: 0 };
  for (const m of movimientos) {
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
  for (const k in r) r[k] = r2(r[k]);
  return r;
}

// Respuesta del Apps Script → el día como lo usa la página.
function diaDe(fecha, d) {
  const fila = (d.dias || []).find((x) => x.fecha === fecha);
  const movimientos = movimientosDe(d).filter((m) => m.fecha === fecha).sort((a, b) => a.ts - b.ts);
  const fondo = fila ? dinero(fila.fondo) : null;
  const contado = fila ? dinero(fila.contado) : null;
  return {
    fecha,
    apertura: fondo != null ? { fondo, por: texto(fila.abrio, 40), hora: texto(fila.horaApertura, 20) } : null,
    cierre:
      contado != null
        ? { contado, esperado: dinero(fila.esperado) ?? 0, diferencia: Number(fila.diferencia) || 0, por: texto(fila.cerro, 40), hora: texto(fila.horaCierre, 20) }
        : null,
    movimientos,
    resumen: resumen(movimientos),
    config: configDe(d),
  };
}

function mesDe(mes, d) {
  const [y, m] = mes.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const movs = movimientosDe(d);
  const dias = [];
  for (let i = 1; i <= n; i++) {
    const fecha = `${mes}-${String(i).padStart(2, "0")}`;
    const fila = (d.dias || []).find((x) => x.fecha === fecha);
    const mv = movs.filter((x) => x.fecha === fecha);
    dias.push({
      fecha,
      abierto: !!fila && dinero(fila.fondo) != null,
      cerrado: !!fila && dinero(fila.contado) != null,
      fondo: fila ? dinero(fila.fondo) : null,
      movimientos: mv.length,
      ...resumen(mv),
    });
  }
  return { mes, dias, config: configDe(d) };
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
        return res.status(200).json(mesDe(mes, await hoja("leer", { desde: `${mes}-01`, hasta: `${mes}-31` })));
      }
      if (!fechaValida(fecha)) return res.status(400).json({ error: "Fecha inválida." });
      return res.status(200).json(diaDe(fecha, await hoja("leer", { desde: fecha, hasta: fecha })));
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
      const d = await hoja("fijos", { fijos });
      return res.status(200).json({ config: configDe(d) });
    }

    const fecha = b.fecha;
    if (!fechaValida(fecha)) return res.status(400).json({ error: "Fecha inválida." });
    const sello = { por: usuario, hora: horaMx() };
    let d;

    switch (b.accion) {
      case "abrir": {
        const fondo = dinero(b.fondo);
        if (fondo == null) return res.status(400).json({ error: "Escribe el fondo de caja con el que abres (puede ser 0)." });
        d = await hoja("abrir", { fecha, fondo, ...sello });
        break;
      }
      case "movimiento": {
        const tipo = TIPOS[b.tipo] ? b.tipo : null;
        const monto = dinero(b.monto);
        if (!tipo) return res.status(400).json({ error: "Tipo de movimiento inválido." });
        if (!monto) return res.status(400).json({ error: "Escribe un monto mayor a 0." });
        const metodo = METODOS[b.metodo] ? b.metodo : "efectivo";
        const concepto = texto(b.concepto);
        let categoria = "";
        if (tipo === "gasto") {
          if (!concepto) return res.status(400).json({ error: "Escribe en qué se gastó." });
          categoria = CATEGORIAS[CATEGORIAS[b.categoria] ? b.categoria : "operacion"];
        }
        d = await hoja("movimiento", {
          id: randomUUID(), fecha, tipo: TIPOS[tipo], monto, metodo: METODOS[metodo], categoria, concepto, ...sello,
        });
        break;
      }
      case "borrar": {
        if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/i.test(b.id)) return res.status(400).json({ error: "Falta el movimiento." });
        d = await hoja("borrar", { fecha, id: b.id });
        break;
      }
      case "cerrar": {
        const contado = dinero(b.contado);
        if (contado == null) return res.status(400).json({ error: "Escribe cuánto efectivo contaste en caja." });
        const dia = diaDe(fecha, await hoja("leer", { desde: fecha, hasta: fecha }));
        if (!dia.apertura) return res.status(400).json({ error: "Primero abre el día." });
        const esperado = r2(dia.apertura.fondo + dia.resumen.ingresosEfectivo - dia.resumen.gastosEfectivo);
        d = await hoja("cerrar", { fecha, esperado, contado, diferencia: r2(contado - esperado), ...sello });
        break;
      }
      case "reabrir":
        d = await hoja("reabrir", { fecha });
        break;
      default:
        return res.status(400).json({ error: "Acción desconocida." });
    }
    return res.status(200).json(diaDe(fecha, d));
  } catch (e) {
    return res.status(e.code === "config" ? 500 : 502).json({ error: e.message, code: e.code || "error" });
  }
}
