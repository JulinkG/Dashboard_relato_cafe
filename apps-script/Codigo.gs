/**
 * Relato café · Finanzas
 * Puente entre el dashboard (Vercel) y esta hoja de cálculo.
 *
 * Instalación (una sola vez):
 *  1. En esta hoja: Extensiones → Apps Script. Borra lo que haya y pega este archivo completo.
 *  2. Configuración del proyecto (engrane) → Propiedades de la secuencia de comandos →
 *     Agregar propiedad: TOKEN = la misma clave que pongas en Vercel como FINANZAS_TOKEN.
 *  3. Implementar → Nueva implementación → Tipo: Aplicación web.
 *     Ejecutar como: Yo · Quién tiene acceso: Cualquier persona → Implementar → Autorizar.
 *  4. Copia la URL que termina en /exec y ponla en Vercel como FINANZAS_URL.
 *
 * Si creaste el proyecto en script.google.com (no desde la hoja), agrega también la propiedad
 * HOJA_ID = el ID de tu hoja (lo que va entre /d/ y /edit en su enlace).
 *
 * Crea solas las pestañas "Días", "Movimientos", "Costos fijos", "Existencias" y
 * "Entradas y salidas" la primera vez que se usan.
 * Puedes leer y filtrar las pestañas; evita cambiar los encabezados o el orden de las columnas.
 * La existencia de un insumo se puede corregir a mano en la columna "Existencia".
 */

const HOJAS = { dias: "Días", movs: "Movimientos", fijos: "Costos fijos", exist: "Existencias", invmov: "Entradas y salidas" };
const ENCABEZADOS = {
  dias: ["Fecha", "Fondo de apertura", "Abrió", "Hora de apertura", "Efectivo esperado", "Efectivo contado", "Diferencia", "Cerró", "Hora de cierre"],
  movs: ["ID", "Fecha", "Tipo", "Monto", "Método", "Categoría", "Concepto", "Anotó", "Hora", "Registrado"],
  fijos: ["Concepto", "Monto mensual"],
  exist: ["ID", "Insumo", "Existencia", "Presentación", "Actualizó", "Actualizado"],
  invmov: ["Fecha", "Hora", "ID", "Insumo", "Cambio", "Existencia", "Motivo", "Anotó"],
};
const FIJOS_INICIALES = [["Luz", 400], ["Agua", 300], ["Reparaciones varias", 1000]];
const MONEDA = '"$"#,##0.00';

function doGet() {
  return salida({ ok: true, app: "Relato café · Finanzas" });
}

function doPost(e) {
  let b;
  try {
    b = JSON.parse(e.postData.contents);
  } catch (err) {
    return salida({ error: "Petición inválida." });
  }
  const token = PropertiesService.getScriptProperties().getProperty("TOKEN");
  if (!token || b.token !== token) return salida({ error: "La clave FINANZAS_TOKEN no coincide con la TOKEN del Apps Script.", code: "token" });
  const accion = ACCIONES[b.accion];
  if (!accion) return salida({ error: "Acción desconocida." });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return salida(accion(b));
  } catch (err) {
    return salida({ error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

const ACCIONES = {
  leer: (b) => leer(b.desde, b.hasta),

  abrir(b) {
    const h = hoja("dias");
    const fila = filaDelDia(h, b.fecha, true);
    h.getRange(fila, 2, 1, 3).setValues([[b.fondo, b.por, txt(b.hora)]]);
    return leer(b.fecha, b.fecha);
  },

  cerrar(b) {
    const h = hoja("dias");
    const fila = filaDelDia(h, b.fecha, true);
    h.getRange(fila, 5, 1, 5).setValues([[b.esperado, b.contado, b.diferencia, b.por, txt(b.hora)]]);
    return leer(b.fecha, b.fecha);
  },

  reabrir(b) {
    const h = hoja("dias");
    const fila = filaDelDia(h, b.fecha, false);
    if (fila) h.getRange(fila, 5, 1, 5).clearContent();
    return leer(b.fecha, b.fecha);
  },

  movimiento(b) {
    const h = hoja("movs");
    nuevaFila(h, [txt(b.id), txt(b.fecha), b.tipo, b.monto, b.metodo, b.categoria || "", b.concepto || "", b.por, txt(b.hora), new Date()]);
    return leer(b.fecha, b.fecha);
  },

  borrar(b) {
    const h = hoja("movs");
    const fila = buscar(h, 1, b.id);
    if (fila) h.deleteRow(fila);
    return leer(b.fecha, b.fecha);
  },

  existencias: () => ({ existencias: leerExistencias() }),

  // items: [{ id, nombre, presentacion, cambio | valor, motivo }]. `cambio` suma o resta; `valor` fija el conteo.
  inventario(b) {
    const h = hoja("exist");
    const sello = b.fecha + " " + b.hora;
    // Se lee la pestaña una sola vez: un conteo completo se guarda en segundos.
    const mapa = {};
    let ultima = 1;
    filas("exist").forEach((r, i) => {
      ultima = i + 2;
      const id = texto(r[0]);
      if (id && !mapa[id]) mapa[id] = { fila: i + 2, valor: Number(r[2]) || 0, presentacion: r[3] };
    });
    const log = [];
    (b.items || []).forEach((it) => {
      const m = mapa[it.id] || (mapa[it.id] = { fila: ++ultima, valor: 0, presentacion: "" });
      const nuevo = Math.max(0, Math.round((it.valor != null ? Number(it.valor) : m.valor + Number(it.cambio || 0)) * 100) / 100);
      const cambio = Math.round((nuevo - m.valor) * 100) / 100;
      m.valor = nuevo;
      m.presentacion = it.presentacion || m.presentacion || "";
      escribir(h, m.fila, [[txt(it.id), it.nombre, nuevo, m.presentacion, b.por, txt(sello)]]);
      if (cambio !== 0 || it.valor != null) log.push([txt(b.fecha), txt(b.hora), txt(it.id), it.nombre, cambio, nuevo, it.motivo || "", b.por]);
    });
    if (log.length) {
      const l = hoja("invmov");
      escribir(l, l.getLastRow() + 1, log);
    }
    SpreadsheetApp.flush();
    return { existencias: leerExistencias() };
  },

  fijos(b) {
    const h = hoja("fijos");
    if (h.getLastRow() > 1) h.getRange(2, 1, h.getLastRow() - 1, 2).clearContent();
    const filas = (b.fijos || []).map((f) => [f.nombre, f.monto]);
    if (filas.length) h.getRange(2, 1, filas.length, 2).setValues(filas);
    return { fijos: leerFijos() };
  },
};

function leer(desde, hasta) {
  const enRango = (f) => f >= desde && f <= hasta;
  // Si por algo hay dos filas del mismo día, gana la de más abajo.
  const porFecha = {};
  filas("dias")
    .map((r) => ({ fecha: texto(r[0]), fondo: r[1], abrio: r[2], horaApertura: texto(r[3]), esperado: r[4], contado: r[5], diferencia: r[6], cerro: r[7], horaCierre: texto(r[8]) }))
    .filter((d) => enRango(d.fecha))
    .forEach((d) => (porFecha[d.fecha] = d));
  const dias = Object.keys(porFecha).map((f) => porFecha[f]);
  const movimientos = filas("movs")
    .map((r) => ({ id: texto(r[0]), fecha: texto(r[1]), tipo: r[2], monto: r[3], metodo: r[4], categoria: r[5], concepto: r[6], por: r[7], hora: texto(r[8]), ts: r[9] instanceof Date ? r[9].getTime() : 0 }))
    .filter((m) => m.id && enRango(m.fecha));
  return { dias, movimientos, fijos: leerFijos() };
}

function leerExistencias() {
  return filas("exist")
    .filter((r) => texto(r[0]))
    .map((r) => ({ id: texto(r[0]), valor: Number(r[2]) || 0, por: String(r[4] || ""), cuando: texto(r[5]) }));
}

function leerFijos() {
  return filas("fijos")
    .filter((r) => r[0] !== "" && r[1] !== "")
    .map((r) => ({ nombre: String(r[0]), monto: Number(r[1]) }));
}

/* ---------- utilidades de la hoja ---------- */
function libro() {
  const id = PropertiesService.getScriptProperties().getProperty("HOJA_ID");
  const ss = id ? SpreadsheetApp.openById(id.trim()) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("El Apps Script no está dentro de una hoja: agrega la propiedad HOJA_ID con el ID de tu hoja.");
  return ss;
}

function hoja(k) {
  const ss = libro();
  let h = ss.getSheetByName(HOJAS[k]);
  if (!h) {
    h = ss.insertSheet(HOJAS[k]);
    const enc = ENCABEZADOS[k];
    h.getRange(1, 1, 1, enc.length).setValues([enc]).setFontWeight("bold").setBackground("#A3123A").setFontColor("#F6F0F2");
    h.setFrozenRows(1);
    if (k === "dias") {
      h.getRange("A:A").setNumberFormat("@");
      h.getRange("D:D").setNumberFormat("@");
      h.getRange("I:I").setNumberFormat("@");
      h.getRange("B:B").setNumberFormat(MONEDA);
      h.getRange("E:G").setNumberFormat(MONEDA);
    }
    if (k === "movs") {
      h.getRange("A:B").setNumberFormat("@");
      h.getRange("I:I").setNumberFormat("@");
      h.getRange("D:D").setNumberFormat(MONEDA);
      h.getRange("J:J").setNumberFormat("yyyy-mm-dd hh:mm");
    }
    if (k === "exist") {
      h.getRange("A:A").setNumberFormat("@");
      h.getRange("F:F").setNumberFormat("@");
    }
    if (k === "invmov") {
      h.getRange("A:C").setNumberFormat("@");
    }
    if (k === "fijos") {
      h.getRange("B:B").setNumberFormat(MONEDA);
      h.getRange(2, 1, FIJOS_INICIALES.length, 2).setValues(FIJOS_INICIALES);
    }
    h.autoResizeColumns(1, enc.length);
  }
  return h;
}

function filas(k) {
  const h = hoja(k);
  const n = h.getLastRow();
  return n < 2 ? [] : h.getRange(2, 1, n - 1, ENCABEZADOS[k].length).getValues();
}

function buscar(h, col, valor) {
  const n = h.getLastRow();
  if (n < 2) return null;
  const vals = h.getRange(2, col, n - 1, 1).getValues();
  for (let i = 0; i < vals.length; i++) if (texto(vals[i][0]) === valor) return i + 2;
  return null;
}

// Fila del día en "Días". Si hay repetidas, deja solo la de más abajo. Con `crear`, la agrega si no existe.
function filaDelDia(h, fecha, crear) {
  const n = h.getLastRow();
  const vals = n < 2 ? [] : h.getRange(2, 1, n - 1, 1).getValues();
  const filasDia = [];
  for (let i = 0; i < vals.length; i++) if (texto(vals[i][0]) === fecha) filasDia.push(i + 2);
  if (!filasDia.length) return crear ? nuevaFila(h, [txt(fecha), "", "", "", "", "", "", "", ""]) : null;
  for (let i = filasDia.length - 2; i >= 0; i--) h.deleteRow(filasDia[i]);
  return filasDia[filasDia.length - 1] - (filasDia.length - 1);
}

function nuevaFila(h, valores) {
  h.appendRow(valores);
  return h.getLastRow();
}

// Escribe filas completas desde `fila`; agrega renglones si la hoja ya no tiene.
function escribir(h, fila, valores) {
  const faltan = fila + valores.length - 1 - h.getMaxRows();
  if (faltan > 0) h.insertRowsAfter(h.getMaxRows(), faltan);
  h.getRange(fila, 1, valores.length, valores[0].length).setValues(valores);
}

// Guarda como texto (el apóstrofo evita que Sheets convierta "2026-12-03" o "9:44 p.m." en fecha u hora).
function txt(v) {
  return v == null || v === "" ? "" : "'" + String(v);
}

// Lee fechas y horas como texto aunque Sheets las haya convertido, usando la zona horaria de la hoja.
let zonaHoja = null;
function texto(v) {
  if (v instanceof Date) {
    zonaHoja = zonaHoja || libro().getSpreadsheetTimeZone();
    // Sheets guarda las horas sueltas como fechas de 1899.
    return v.getFullYear() < 1901 ? Utilities.formatDate(v, zonaHoja, "h:mm a") : Utilities.formatDate(v, zonaHoja, "yyyy-MM-dd");
  }
  return v == null ? "" : String(v).replace(/^'/, "");
}

function salida(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
