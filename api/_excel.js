// Lee la hoja "Insumos" del Excel de costeo (Drive, enlace público) y la convierte en catálogo.
import * as XLSX from "xlsx";

const ONLINE = new Set(["MERCADOLIBRE"]);

const norm = (s) =>
  String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export const slug = (s) =>
  norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

const capital = (s) => {
  const t = String(s ?? "").trim().replace(/\s+/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const numero = (v) => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  const n = parseFloat(String(v).replace(/[$,\s]/g, ""));
  return isFinite(n) ? n : null;
};

const proveedor = (s) => {
  const p = String(s ?? "").trim().toUpperCase();
  return !p || p === "N/A" || p === "NA" ? "LOCAL" : p;
};

export const esEnLinea = (p) => ONLINE.has(p);
export const nombreProveedor = (p) => (p === "LOCAL" ? "Local / sin proveedor" : p || "Sin proveedor");

export function excelUrl() {
  const id = process.env.EXCEL_FILE_ID;
  return id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : null;
}

async function descargar(id) {
  const urls = [
    `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`,
    `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/export?format=xlsx`,
  ];
  let ultimo = "";
  for (const url of urls) {
    const r = await fetch(url, { redirect: "follow" });
    const tipo = r.headers.get("content-type") || "";
    if (r.ok && !tipo.includes("text/html")) return new Uint8Array(await r.arrayBuffer());
    ultimo = `Drive respondió ${r.status}`;
  }
  const e = new Error(
    `No se pudo descargar el Excel (${ultimo}). Revisa que el archivo esté compartido como "Cualquier persona con el enlace puede ver".`
  );
  e.code = "excel_privado";
  throw e;
}

export async function leerInsumos() {
  const id = process.env.EXCEL_FILE_ID;
  if (!id) {
    const e = new Error("Falta la variable de entorno EXCEL_FILE_ID.");
    e.code = "config";
    throw e;
  }
  return insumosDe(XLSX.read(await descargar(id), { type: "array" }));
}

// Catálogo + menú con costo de receta y food cost, con una sola descarga.
export async function leerTodo() {
  const id = process.env.EXCEL_FILE_ID;
  if (!id) {
    const e = new Error("Falta la variable de entorno EXCEL_FILE_ID.");
    e.code = "config";
    throw e;
  }
  const wb = XLSX.read(await descargar(id), { type: "array" });
  const insumos = insumosDe(wb);
  let menu = null;
  try {
    menu = menuDe(wb, insumos);
  } catch (e) {
    menu = { error: e.message, productos: [], foodCost: null };
  }
  return { insumos, menu };
}

function filasDe(wb, nombre) {
  const hoja = wb.SheetNames.find((n) => norm(n) === nombre);
  return hoja ? XLSX.utils.sheet_to_json(wb.Sheets[hoja], { header: 1, defval: null, raw: true }) : null;
}

// Valor de la hoja Parámetros cuya etiqueta empieza con `pref` (acepta 0.05 o "5%").
function parametro(filas, pref) {
  for (const f of filas || []) {
    const i = f.findIndex((x) => norm(x).startsWith(pref));
    if (i < 0) continue;
    for (const v of f.slice(i + 1)) {
      if (v == null || v === "") continue;
      if (typeof v === "number") return v > 1 ? v / 100 : v;
      const n = parseFloat(String(v).replace(/[%\s]/g, ""));
      if (isFinite(n)) return String(v).includes("%") || n > 1 ? n / 100 : n;
    }
  }
  return null;
}

function menuDe(wb, insumos) {
  const params = filasDe(wb, "parametros");
  const merma = parametro(params, "merma") ?? 0;
  const objetivo = parametro(params, "food cost objetivo");

  // Productos: precio de venta y unidades vendidas
  const pf = filasDe(wb, "productos");
  if (!pf) throw new Error('El Excel no tiene la hoja "Productos".');
  const ph = pf.findIndex((f) => f.some((x) => norm(x) === "producto") && f.some((x) => norm(x).startsWith("precio de venta")));
  if (ph < 0) throw new Error('No encontré los encabezados de la hoja Productos.');
  const pe = pf[ph].map(norm);
  const pc = {
    nombre: pe.indexOf("producto"),
    cat: pe.findIndex((x) => x.startsWith("categoria")),
    precio: pe.findIndex((x) => x.startsWith("precio de venta")),
    unidades: pe.findIndex((x) => x.startsWith("unidades vendidas")),
  };

  // Recetas: producto → [insumo, cantidad en unidad base]
  const rf = filasDe(wb, "recetas") || [];
  const rh = rf.findIndex((f) => norm(f[0]) === "producto" && norm(f[1]) === "insumo");
  const recetas = new Map();
  if (rh >= 0) {
    const ci = rf[rh].map(norm).findIndex((x) => x.startsWith("cantidad"));
    for (const f of rf.slice(rh + 1)) {
      const p = slug(f[0]);
      const ins = String(f[1] ?? "").trim();
      const q = numero(f[ci]);
      if (!p || !ins || q == null) continue;
      if (!recetas.has(p)) recetas.set(p, []);
      recetas.get(p).push({ insumo: ins, cantidad: q });
    }
  }

  const porId = new Map(insumos.map((i) => [i.id, i]));
  const productos = [];
  const vistos = new Set();
  for (const f of pf.slice(ph + 1)) {
    const nombre = capital(f[pc.nombre]);
    const id = slug(nombre);
    if (!id || norm(nombre) === "total" || vistos.has(id)) continue;
    const precio = numero(f[pc.precio]);
    if (precio == null) continue;
    vistos.add(id);
    const unidades = pc.unidades >= 0 ? numero(f[pc.unidades]) || 0 : 0;
    const receta = recetas.get(id);
    let costo = null;
    const faltan = [];
    if (receta) {
      costo = 0;
      for (const r of receta) {
        const ins = porId.get(slug(r.insumo));
        if (!ins || ins.precio == null || !ins.cantidad) {
          faltan.push(r.insumo);
          continue;
        }
        costo += r.cantidad * (ins.precio / ins.cantidad) * (1 + merma);
      }
      costo = Math.round(costo * 100) / 100;
    }
    productos.push({
      id,
      nombre,
      categoria: pc.cat >= 0 ? capital(f[pc.cat] ?? "") : "",
      precio,
      unidades,
      costo,
      foodCost: costo != null && precio > 0 ? costo / precio : null,
      faltan,
    });
  }

  // Food cost ponderado por lo vendido; si no hay ventas registradas, promedio simple.
  const completos = productos.filter((p) => p.costo != null && !p.faltan.length && p.precio > 0);
  const vendidos = completos.filter((p) => p.unidades > 0);
  const ventaTotal = productos.reduce((t, p) => t + p.unidades * p.precio, 0);
  let valor = null;
  let base = "objetivo";
  if (vendidos.length) {
    const venta = vendidos.reduce((t, p) => t + p.unidades * p.precio, 0);
    valor = vendidos.reduce((t, p) => t + p.unidades * p.costo, 0) / venta;
    base = "ventas";
  } else if (completos.length) {
    valor = completos.reduce((t, p) => t + p.foodCost, 0) / completos.length;
    base = "promedio";
  } else if (objetivo != null) {
    valor = objetivo;
  }
  const cubierta = vendidos.reduce((t, p) => t + p.unidades * p.precio, 0);
  return {
    productos,
    merma,
    foodCost: valor == null ? null : {
      valor: Math.round(valor * 10000) / 10000,
      base,
      productosConReceta: completos.length,
      productos: productos.length,
      coberturaVenta: ventaTotal ? Math.round((cubierta / ventaTotal) * 1000) / 1000 : null,
      objetivo,
    },
  };
}

function insumosDe(wb) {
  const filas = filasDe(wb, "insumos");
  if (!filas) {
    const e = new Error('El Excel no tiene una hoja llamada "Insumos".');
    e.code = "formato";
    throw e;
  }
  const h = filas.findIndex((f) => norm(f[0]) === "insumo");
  if (h < 0) {
    const e = new Error('No encontré el encabezado "Insumo" en la hoja Insumos.');
    e.code = "formato";
    throw e;
  }
  const enc = filas[h].map(norm);
  const col = (pref) => enc.findIndex((x) => x.startsWith(pref));
  const c = {
    unidad: col("unidad"),
    pres: col("presentacion"),
    cant: col("cantidad"),
    precio: col("precio"),
    prov: col("proveedor"),
  };
  const vistos = new Set();
  const insumos = [];
  for (const f of filas.slice(h + 1)) {
    const nombre = capital(f[0]);
    const id = slug(nombre);
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    const precio = c.precio >= 0 ? numero(f[c.precio]) : null;
    const prov = c.prov >= 0 && f[c.prov] != null && String(f[c.prov]).trim() !== "" ? proveedor(f[c.prov]) : precio == null ? "" : "LOCAL";
    insumos.push({
      id,
      nombre,
      unidad: c.unidad >= 0 ? String(f[c.unidad] ?? "").trim() : "",
      presentacion: c.pres >= 0 ? capital(f[c.pres] ?? "") : "",
      cantidad: c.cant >= 0 ? numero(f[c.cant]) : null,
      precio,
      proveedor: prov,
    });
  }
  return insumos;
}
