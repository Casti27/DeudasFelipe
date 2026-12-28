/**
 * Mis Créditos · Puente con tu Google Sheet
 *
 * - Recibe las compras que pagas con Apple Pay (desde el atajo del iPhone) y las deja en la hoja "Compras".
 * - Guarda el respaldo automático de la app en la hoja "Respaldos" (una fila por día y por equipo).
 *
 * Todo funciona con una clave secreta larga. Sin la clave no se puede leer ni escribir nada.
 * Instalación paso a paso: ver GUIA.md en el repositorio.
 *
 * Funciones que puedes ejecutar tú desde el editor:
 *   configurar()   → crea las hojas y la clave (solo la primera vez)
 *   cambiarClave() → genera una clave nueva (luego actualiza la app y el atajo)
 */

const HOJA_COMPRAS = 'Compras';
const HOJA_RESPALDOS = 'Respaldos';
const HOJA_CONEXION = 'Conexión';
const TAM_PARTE = 40000;      // una celda admite máx. 50.000 caracteres
const MAX_RESPALDOS = 90;     // filas de respaldo que se conservan
const MAX_COMPRAS_DIA = 300;  // freno por si alguien abusa de la clave

function configurar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  prepararHoja_(ss, HOJA_COMPRAS, ['id', 'recibida', 'monto', 'comercio', 'tarjeta', 'estado', 'equipo', 'actualizada']);
  prepararHoja_(ss, HOJA_RESPALDOS, ['dia', 'fecha', 'equipo', 'equipoId', 'partes', 'datos (en partes)']);
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CLAVE')) props.setProperty('CLAVE', nuevaClave_());
  escribirConexion_(ss);
  Logger.log('Listo. Ahora: Implementar → Nueva implementación → Aplicación web.');
}

function cambiarClave() {
  PropertiesService.getScriptProperties().setProperty('CLAVE', nuevaClave_());
  escribirConexion_(SpreadsheetApp.getActiveSpreadsheet());
  Logger.log('Clave cambiada. Copia el código nuevo de la hoja Conexión (B5) en la app y la clave en el atajo.');
}

// Al pegar la URL en Conexión!B4 se arma solo el código de B5
function onEdit(e) {
  try {
    const r = e && e.range;
    if (!r || r.getSheet().getName() !== HOJA_CONEXION || r.getA1Notation() !== 'B4') return;
    escribirConexion_(r.getSheet().getParent());
  } catch (err) {}
}

function doGet() {
  return ContentService.createTextOutput('Mis Créditos: conexión activa ✓');
}

function doPost(e) {
  let p = {};
  try {
    p = JSON.parse((e && e.postData && e.postData.contents) || '{}') || {};
  } catch (err) {
    p = {};
  }
  if (e && e.parameter) p = Object.assign({}, e.parameter, p);

  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  if (!clave || typeof p.clave !== 'string' || p.clave !== clave) {
    return salida_({ ok: false, error: 'Clave incorrecta' });
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return salida_({ ok: false, error: 'Ocupado, intenta de nuevo' });
  try {
    switch (p.accion) {
      case 'compra': return salida_(registrarCompra_(p));
      case 'probar': return salida_({ ok: true });
      case 'estado': return salida_(estado_());
      case 'tomarCompras': return salida_(tomarCompras_(p));
      case 'marcarCompras': return salida_(marcarCompras_(p));
      case 'guardarRespaldo': return salida_(guardarRespaldo_(p));
      case 'leerRespaldo': return salida_(leerRespaldo_());
      default: return salida_({ ok: false, error: 'Acción desconocida' });
    }
  } catch (err) {
    return salida_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Compras de Apple Pay ---------- */

function registrarCompra_(p) {
  const hoja = hoja_(HOJA_COMPRAS);
  const monto = texto_(p.monto, 60);
  const comercio = texto_(p.comercio, 120);
  const tarjeta = texto_(p.tarjeta, 80);
  if (!monto) return { ok: false, error: 'Falta el monto' };

  const ahora = new Date();
  const ultima = hoja.getLastRow();
  if (ultima > 1) {
    // Evita duplicados si el atajo se ejecuta dos veces seguidas
    const desde = Math.max(2, ultima - 9);
    const filas = hoja.getRange(desde, 1, ultima - desde + 1, 5).getValues();
    for (let i = 0; i < filas.length; i++) {
      const f = filas[i];
      const t = f[1] instanceof Date ? f[1].getTime() : 0;
      if (ahora.getTime() - t < 90000 && limpio_(f[2]) === monto && limpio_(f[3]) === comercio && limpio_(f[4]) === tarjeta) {
        return { ok: true, duplicada: true, id: limpio_(f[0]) };
      }
    }
    // Freno diario
    const desdeDia = Math.max(2, ultima - MAX_COMPRAS_DIA);
    const fechas = hoja.getRange(desdeDia, 2, ultima - desdeDia + 1, 1).getValues();
    const hace24h = ahora.getTime() - 86400000;
    const recientes = fechas.filter(r => r[0] instanceof Date && r[0].getTime() > hace24h).length;
    if (recientes >= MAX_COMPRAS_DIA) return { ok: false, error: 'Demasiadas compras hoy' };
  }

  const id = Utilities.getUuid();
  // El apóstrofo guarda el valor como texto (evita fórmulas y conversiones)
  hoja.appendRow([id, ahora, "'" + monto, "'" + comercio, "'" + tarjeta, 'nueva', '', '']);
  return { ok: true, id: id };
}

function tomarCompras_(p) {
  const hoja = hoja_(HOJA_COMPRAS);
  const n = hoja.getLastRow() - 1;
  if (n < 1) return { ok: true, compras: [] };
  const datos = hoja.getRange(2, 1, n, 5).getValues();
  const rangoEstado = hoja.getRange(2, 6, n, 3);
  const estados = rangoEstado.getValues();
  const yo = idSeguro_(p.dispositivoId);
  const ahora = new Date();
  const compras = [];
  let cambio = false;
  for (let i = 0; i < n; i++) {
    const estado = limpio_(estados[i][0]);
    const tomadaPor = limpio_(estados[i][1]);
    const cuando = estados[i][2] instanceof Date ? estados[i][2].getTime() : 0;
    // Una compra la toma un solo equipo; si no la confirma en 6 h, queda libre otra vez
    const libre = estado === 'nueva' || (estado === 'tomada' && (tomadaPor === yo || ahora.getTime() - cuando > 6 * 3600000));
    if (!libre) continue;
    estados[i] = ['tomada', "'" + yo, ahora];
    cambio = true;
    const f = datos[i];
    compras.push({ id: limpio_(f[0]), recibida: fechaLocal_(f[1]), monto: limpio_(f[2]), comercio: limpio_(f[3]), tarjeta: limpio_(f[4]) });
  }
  if (cambio) rangoEstado.setValues(estados);
  return { ok: true, compras: compras };
}

function marcarCompras_(p) {
  const ids = Array.isArray(p.ids) ? p.ids.map(String) : [];
  if (!ids.length) return { ok: true, marcadas: 0 };
  const hoja = hoja_(HOJA_COMPRAS);
  const n = hoja.getLastRow() - 1;
  if (n < 1) return { ok: true, marcadas: 0 };
  const colId = hoja.getRange(2, 1, n, 1).getValues();
  const rangoEstado = hoja.getRange(2, 6, n, 3);
  const estados = rangoEstado.getValues();
  const ahora = new Date();
  let marcadas = 0;
  for (let i = 0; i < n; i++) {
    if (ids.indexOf(limpio_(colId[i][0])) >= 0 && limpio_(estados[i][0]) !== 'cargada') {
      estados[i] = ['cargada', estados[i][1] === '' ? '' : "'" + limpio_(estados[i][1]), ahora];
      marcadas++;
    }
  }
  if (marcadas) rangoEstado.setValues(estados);
  return { ok: true, marcadas: marcadas };
}

/* ---------- Respaldo automático ---------- */

function ultimoRespaldo_(hoja) {
  const n = hoja.getLastRow() - 1;
  if (n < 1) return null;
  const filas = hoja.getRange(2, 1, n, 5).getValues();
  let mejor = null;
  for (let i = 0; i < n; i++) {
    const fecha = limpio_(filas[i][1]);
    if (!fecha) continue;
    if (!mejor || fecha > mejor.fecha) {
      mejor = { fila: i + 2, dia: limpio_(filas[i][0]), fecha: fecha, equipo: limpio_(filas[i][2]), equipoId: limpio_(filas[i][3]), partes: Number(filas[i][4]) || 0 };
    }
  }
  return mejor;
}

function estado_() {
  const ult = ultimoRespaldo_(hoja_(HOJA_RESPALDOS));
  return { ok: true, respaldo: ult ? { fecha: ult.fecha, dispositivo: ult.equipo, dispositivoId: ult.equipoId } : null };
}

function leerRespaldo_() {
  const hoja = hoja_(HOJA_RESPALDOS);
  const ult = ultimoRespaldo_(hoja);
  if (!ult || ult.partes < 1) return { ok: true, respaldo: null };
  const partes = hoja.getRange(ult.fila, 6, 1, ult.partes).getValues()[0].map(parte_);
  return { ok: true, respaldo: { fecha: ult.fecha, dispositivo: ult.equipo, dispositivoId: ult.equipoId, datos: partes.join('') } };
}

function guardarRespaldo_(p) {
  const datos = typeof p.datos === 'string' ? p.datos : '';
  let obj = null;
  try { obj = JSON.parse(datos); } catch (err) { obj = null; }
  if (!obj || !Array.isArray(obj.deudas)) return { ok: false, error: 'Respaldo inválido' };

  const equipoId = idSeguro_(p.dispositivoId);
  const equipo = texto_(p.dispositivo, 40);
  const hoja = hoja_(HOJA_RESPALDOS);
  const ult = ultimoRespaldo_(hoja);

  // Si otro equipo guardó algo que este no ha visto, no se pisa: la app pregunta
  if (ult && !p.forzar && ult.equipoId !== equipoId && ult.fecha > String(p.base || '')) {
    return { ok: false, conflicto: true, remoto: { fecha: ult.fecha, dispositivo: ult.equipo } };
  }

  const ahora = new Date();
  const fecha = ahora.toISOString();
  const dia = Utilities.formatDate(ahora, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const partes = [];
  for (let i = 0; i < datos.length; i += TAM_PARTE) partes.push("'~" + datos.slice(i, i + TAM_PARTE));
  const fila = ["'" + dia, "'" + fecha, "'" + equipo, "'" + equipoId, partes.length].concat(partes);

  // Una fila por día y por equipo: el mismo equipo el mismo día reemplaza su fila
  let numFila = 0;
  if (ult && ult.dia === dia && ult.equipoId === equipoId) numFila = ult.fila;
  if (hoja.getMaxColumns() < fila.length) hoja.insertColumnsAfter(hoja.getMaxColumns(), fila.length - hoja.getMaxColumns());
  if (numFila) hoja.getRange(numFila, 1, 1, hoja.getMaxColumns()).clearContent();
  else numFila = hoja.getLastRow() + 1;
  hoja.getRange(numFila, 1, 1, fila.length).setValues([fila]);

  const total = hoja.getLastRow() - 1;
  if (total > MAX_RESPALDOS) hoja.deleteRows(2, total - MAX_RESPALDOS);
  return { ok: true, fecha: fecha };
}

/* ---------- Utilidades ---------- */

function prepararHoja_(ss, nombre, encabezados) {
  let h = ss.getSheetByName(nombre);
  if (!h) h = ss.insertSheet(nombre);
  if (h.getLastRow() === 0) {
    h.getRange(1, 1, 1, encabezados.length).setValues([encabezados]).setFontWeight('bold');
    h.setFrozenRows(1);
  }
  return h;
}

function hoja_(nombre) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const h = ss.getSheetByName(nombre);
  if (h) return h;
  configurar();
  return ss.getSheetByName(nombre);
}

function escribirConexion_(ss) {
  let h = ss.getSheetByName(HOJA_CONEXION);
  if (!h) h = ss.insertSheet(HOJA_CONEXION, 0);
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  const url = limpio_(h.getRange('B4').getValue());
  h.getRange('A1').setValue('Mis Créditos · Conexión').setFontWeight('bold').setFontSize(14);
  h.getRange('A3:A5').setValues([['Clave secreta'], ['URL de la aplicación web (pégala aquí)'], ['Código para la app (cópialo)']]).setFontWeight('bold');
  h.getRange('B3').setValue("'" + clave);
  if (url) h.getRange('B4').setValue("'" + url);
  // Se escribe como texto (no fórmula) para que funcione con la hoja en cualquier idioma
  h.getRange('B5').setValue(url ? "'MC1|" + url + '|' + clave : '← Primero pega la URL en B4');
  h.getRange('A7').setValue('No compartas esta hoja. Si crees que alguien vio la clave, ejecuta cambiarClave en Extensiones → Apps Script.');
  h.setColumnWidth(1, 300);
  h.setColumnWidth(2, 520);
}

function nuevaClave_() {
  return (Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function texto_(v, max) {
  return String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function idSeguro_(v) {
  return String(v || '').replace(/[^\w-]/g, '').slice(0, 60);
}

function limpio_(v) {
  let s = String(v === null || v === undefined ? '' : v);
  if (s.charAt(0) === "'") s = s.slice(1);
  return s.trim();
}

function parte_(v) {
  let s = String(v === null || v === undefined ? '' : v);
  if (s.charAt(0) === "'") s = s.slice(1);
  if (s.charAt(0) === '~') s = s.slice(1);
  return s;
}

function fechaLocal_(d) {
  return d instanceof Date ? Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss") : '';
}

function salida_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
