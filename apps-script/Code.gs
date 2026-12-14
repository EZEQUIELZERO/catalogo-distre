/**
 * ============================================================================
 * CATALOGO-DISTRE — Backend Google Apps Script para CATALOGO-DISTRE-BASE
 * ============================================================================
 * Pegar este código en Extensiones -> Apps Script dentro de la planilla
 * CATALOGO-DISTRE-BASE, cambiar DEFAULT_API_KEY (o configurar la propiedad
 * DISTRE_API_KEY), ejecutar "setupSheets" una vez e implementar como
 * Aplicación web (Ejecutar como: Yo | Acceso: Cualquier persona).
 * ============================================================================
 */

const DEFAULT_API_KEY = 'CAMBIAR_POR_TU_CLAVE_SECRETA';
const CLIENT_ORDERS_FILE_NAME = 'CATALOGO-DISTRE-PEDIDOS-CLIENTES.json';
const DEFAULT_USERS_JSON_URLS = [
  'https://raw.githubusercontent.com/EZEQUIELZERO/catalogo-distre/main/data/users.json',
  'https://ezequielzero.github.io/catalogo-distre/data/users.json'
];

const SHEET_NAMES = {
  CLIENTES: 'CLIENTES',
  VENTAS: 'VENTAS',
  VENTAS_DETALLE: 'VENTAS_DETALLE',
  COBROS: 'COBROS',
  MOVIMIENTOS_STOCK: 'MOVIMIENTOS_STOCK',
  STOCK_ACTUAL: 'STOCK_ACTUAL',
  FALTANTES: 'FALTANTES',
  DEVOLUCIONES: 'DEVOLUCIONES'
};

const HEADERS = {
  CLIENTES_CTACTE: ['TOTAL VENTAS', 'TOTAL COBROS', 'DEUDA / SALDO', 'ESTADO'],
  VENTAS: [
    'ID_VENTA', 'FECHA', 'CATALOGO', 'COD_CLIENTE', 'CLIENTE',
    'SUBTOTAL', 'DESC_BULTO', 'TOTAL', 'PAGADO', 'SALDO_VENTA',
    'CONDICION', 'MEDIO_PAGO', 'ESTADO', 'NOTA',
    'ESTADO_DEPOSITO', 'FECHA_ARMADO', 'FECHA_ENTREGA',
    'FECHA_COBRO_ACORDADA', 'DEVOLUCIONES_JSON', 'TOTAL_DEVOLUCIONES',
    'SALDO_ANTERIOR', 'SALDO_ANTERIOR_DESC', 'VENDEDOR', 'FACTURA_A_HECHA',
    'EN_RUTA', 'RUTA_NOMBRE', 'REPARTIDOR', 'RUTA_ORDEN'
  ],
  VENTAS_DETALLE: [
    'ID_VENTA', 'FECHA', 'CATALOGO', 'EAN', 'DESCRIPCION',
    'CANTIDAD', 'PRECIO_UNIT', 'TOTAL',
    'CANT_PEDIDA', 'CANT_ARMADA', 'CANT_DESCONTADA'
  ],
  COBROS: [
    'ID_COBRO', 'FECHA', 'COD_CLIENTE', 'CLIENTE', 'ID_VENTA',
    'MONTO', 'MEDIO_PAGO', 'NOTA'
  ],
  MOVIMIENTOS_STOCK: [
    'FECHA', 'TIPO', 'REFERENCIA', 'CATALOGO', 'EAN', 'DESCRIPCION',
    'CANTIDAD', 'STOCK_ANTERIOR', 'STOCK_NUEVO', 'CLIENTE'
  ],
  STOCK_ACTUAL: [
    'EAN', 'CODIGO_INTERNO', 'MARCA', 'FAMILIA', 'DESCRIPCION',
    'PRECIO', 'STOCK', 'ACTUALIZADO'
  ],
  FALTANTES: [
    'ID_FALTANTE', 'FECHA', 'ID_VENTA_ORIGEN', 'COD_CLIENTE', 'CLIENTE',
    'EAN', 'CODIGO', 'PRODUCTO', 'CANT_PEDIDA', 'CANT_ARMADA',
    'CANT_FALTANTE', 'PRECIO_UNIT', 'OBSERVACIONES', 'ESTADO',
    'FECHA_RESOLUCION', 'ID_VENTA_DESTINO'
  ],
  DEVOLUCIONES: [
    'ID_DEVOLUCION', 'FECHA', 'ID_VENTA', 'COD_CLIENTE', 'CLIENTE',
    'ORIGEN', 'EAN', 'PRODUCTO', 'CANTIDAD', 'PRECIO_UNIT',
    'MONTO_DESCUENTO', 'MOTIVO', 'REGISTRADO_POR', 'ESTADO_STOCK',
    'FECHA_CONFIRMACION', 'CONFIRMADO_POR', 'STOCK_ACTUALIZADO_WEB'
  ]
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('⚙️ Distre')
    .addItem('Preparar hojas y cuentas corrientes', 'setupSheetsFromMenu')
    .addToUi();
}

function getExpectedApiKey_() {
  try {
    const prop = PropertiesService.getScriptProperties().getProperty('DISTRE_API_KEY');
    if (prop && String(prop).trim()) return String(prop).trim();
  } catch (e) {}
  return DEFAULT_API_KEY;
}

function checkAuth_(key) {
  const expected = getExpectedApiKey_();
  const given = String(key || '').trim();
  if (!given || given !== expected) {
    throw new Error('Clave secreta inválida.');
  }
}

function sha256Hex_(str) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(str === null || str === undefined ? '' : str),
    Utilities.Charset.UTF_8
  );
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = (bytes[i] + 256) % 256;
    hex += ('0' + b.toString(16)).slice(-2);
  }
  return hex;
}

function fetchPortalUsersList_(bypassCache) {
  let cache = null;
  try {
    cache = CacheService.getScriptCache();
    if (!bypassCache && cache) {
      const cached = cache.get('DISTRE_USERS_JSON');
      if (cached) {
        const parsedCached = JSON.parse(cached);
        if (parsedCached && Array.isArray(parsedCached.users)) return parsedCached.users;
      }
    }
  } catch (e) {}

  const urls = [];
  try {
    const customUrl = PropertiesService.getScriptProperties().getProperty('DISTRE_USERS_URL');
    if (customUrl && String(customUrl).trim()) urls.push(String(customUrl).trim());
  } catch (e) {}
  DEFAULT_USERS_JSON_URLS.forEach(function (u) {
    if (urls.indexOf(u) < 0) urls.push(u);
  });

  for (let i = 0; i < urls.length; i++) {
    const base = urls[i];
    const sep = base.indexOf('?') >= 0 ? '&' : '?';
    try {
      const resp = UrlFetchApp.fetch(base + sep + 't=' + Date.now(), { muteHttpExceptions: true });
      if (resp.getResponseCode() >= 200 && resp.getResponseCode() < 300) {
        const text = resp.getContentText() || '{}';
        const data = JSON.parse(text);
        if (data && Array.isArray(data.users)) {
          try { if (cache) cache.put('DISTRE_USERS_JSON', text, 60); } catch (e) {}
          return data.users;
        }
      }
    } catch (e) {}
  }
  return [];
}

function verifyPortalClient_(body) {
  const username = String(body && body.username || '').trim().toLowerCase();
  const password = String(body && body.password || '');
  if (!username || !password) {
    throw new Error('Ingresá usuario y contraseña de cliente.');
  }
  const passHash = sha256Hex_(password);

  function matchFromList(users) {
    for (let i = 0; i < users.length; i++) {
      const u = users[i];
      if (!u || u.enabled === false) continue;
      if (String(u.role || '').trim().toLowerCase() !== 'cliente') continue;
      if (String(u.username || '').trim().toLowerCase() !== username) continue;
      const ok = u.passwordHash ? (String(u.passwordHash).toLowerCase() === passHash) : (u.password === password);
      if (ok) return u;
    }
    return null;
  }

  let found = matchFromList(fetchPortalUsersList_(false));
  if (!found) {
    found = matchFromList(fetchPortalUsersList_(true));
  }
  if (!found) {
    throw new Error('Usuario o contraseña de cliente inválidos (verificá que el usuario esté guardado en GitHub).');
  }
  return {
    username: String(found.username || '').trim(),
    displayName: String(found.displayName || found.clientName || found.username || '').trim(),
    clientCode: String(found.clientCode || '').trim(),
    clientName: String(found.clientName || found.displayName || found.username || '').trim()
  };
}

function getClientOrdersFile_(ss) {
  const props = PropertiesService.getScriptProperties();
  try {
    const savedId = String(props.getProperty('DISTRE_CLIENT_ORDERS_FILE_ID') || '').trim();
    if (savedId) {
      const existingById = DriveApp.getFileById(savedId);
      if (existingById && !existingById.isTrashed()) return existingById;
    }
  } catch (e) {}

  let parentFolder = null;
  try {
    const ssFile = DriveApp.getFileById(ss.getId());
    const parents = ssFile.getParents();
    while (parents.hasNext()) {
      const folder = parents.next();
      if (!parentFolder) parentFolder = folder;
      const filesInFolder = folder.getFilesByName(CLIENT_ORDERS_FILE_NAME);
      while (filesInFolder.hasNext()) {
        const f = filesInFolder.next();
        if (!f.isTrashed()) {
          try { props.setProperty('DISTRE_CLIENT_ORDERS_FILE_ID', f.getId()); } catch (e) {}
          return f;
        }
      }
    }
  } catch (e) {}

  try {
    const byName = DriveApp.getFilesByName(CLIENT_ORDERS_FILE_NAME);
    while (byName.hasNext()) {
      const f = byName.next();
      if (!f.isTrashed()) {
        try { props.setProperty('DISTRE_CLIENT_ORDERS_FILE_ID', f.getId()); } catch (e) {}
        return f;
      }
    }
  } catch (e) {}

  const initialJson = '{\n  "orders": []\n}\n';
  const created = parentFolder
    ? parentFolder.createFile(CLIENT_ORDERS_FILE_NAME, initialJson, MimeType.PLAIN_TEXT)
    : DriveApp.createFile(CLIENT_ORDERS_FILE_NAME, initialJson, MimeType.PLAIN_TEXT);
  try { props.setProperty('DISTRE_CLIENT_ORDERS_FILE_ID', created.getId()); } catch (e) {}
  return created;
}

function readClientOrdersStore_(ss) {
  const file = getClientOrdersFile_(ss);
  let parsed = null;
  try {
    const txt = String(file.getBlob().getDataAsString('UTF-8') || '').trim();
    parsed = txt ? JSON.parse(txt) : { orders: [] };
  } catch (e) {
    parsed = { orders: [] };
  }
  if (!parsed || !Array.isArray(parsed.orders)) parsed = { orders: [] };
  return parsed;
}

function writeClientOrdersStore_(ss, store) {
  const file = getClientOrdersFile_(ss);
  const clean = { orders: Array.isArray(store && store.orders) ? store.orders : [] };
  file.setContent(JSON.stringify(clean, null, 2));
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function round2_(n) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

function toNum_(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v === null || v === undefined ? '' : v).trim().replace(/\$/g, '').replace(/\s+/g, '');
  if (!s) return 0;
  // Normaliza separadores AR si viene formateado como texto
  const normalized = (s.indexOf(',') >= 0 && s.indexOf('.') >= 0)
    ? s.replace(/\./g, '').replace(',', '.')
    : (s.indexOf(',') >= 0 ? s.replace(',', '.') : s);
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

function formatDate_(ss, d) {
  const tz = ss.getSpreadsheetTimeZone() || 'America/Argentina/Buenos_Aires';
  return Utilities.formatDate(d || new Date(), tz, 'dd/MM/yyyy HH:mm');
}

function formatSheetDateVal_(ss, val) {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return formatDate_(ss, val);
  }
  const s = String(val === null || val === undefined ? '' : val).trim();
  if (!s) return '';
  if (/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{4}/.test(s)) {
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) return formatDate_(ss, parsed);
  }
  return s;
}

function makeId_(ss, prefix, d) {
  const tz = ss.getSpreadsheetTimeZone() || 'America/Argentina/Buenos_Aires';
  const rand = Math.floor(100 + Math.random() * 900);
  return prefix + '-' + Utilities.formatDate(d || new Date(), tz, 'yyyyMMdd-HHmmss') + '-' + rand;
}

function styleHeaderRow_(sheet, rowNum, colCount, bgHex) {
  const rng = sheet.getRange(rowNum, 1, 1, colCount);
  rng.setFontWeight('bold')
    .setBackground(bgHex || '#1e3a5f')
    .setFontColor('#ffffff');
  if (sheet.getFrozenRows() < rowNum) {
    sheet.setFrozenRows(rowNum);
  }
}

function ensureAdminSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  if (sh.getMaxColumns() < headers.length) {
    sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    styleHeaderRow_(sh, 1, headers.length, '#1e3a5f');
  } else {
    const existing = sh.getRange(1, 1, 1, headers.length).getValues()[0];
    let dirty = false;
    for (let i = 0; i < headers.length; i++) {
      if (!String(existing[i] || '').trim()) {
        dirty = true;
        break;
      }
    }
    if (dirty) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      styleHeaderRow_(sh, 1, headers.length, '#1e3a5f');
    }
  }
  return sh;
}

function findClientsHeaderRow_(sheet) {
  const maxCheck = Math.min(10, Math.max(1, sheet.getLastRow()));
  const vals = sheet.getRange(1, 1, maxCheck, Math.min(17, Math.max(2, sheet.getLastColumn()))).getValues();
  for (let r = 0; r < vals.length; r++) {
    const c0 = String(vals[r][0] || '').trim().toUpperCase();
    const c1 = String(vals[r][1] || '').trim().toUpperCase();
    if (c0 === 'CODIGO' && c1 === 'CLIENTE') return r + 1;
  }
  return 2;
}

function isRealClientRow_(row) {
  const cliente = String(row[1] || '').trim();
  const nombre = String(row[4] || '').trim();
  return !!(cliente || nombre);
}

function findLastClientRow_(sheet, headerRow) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= headerRow) return headerRow;
  const vals = sheet.getRange(1, 1, lastRow, 5).getValues();
  for (let r = vals.length - 1; r >= headerRow; r--) {
    const cod = String(vals[r][0] || '').trim();
    const cli = String(vals[r][1] || '').trim();
    const nom = String(vals[r][4] || '').trim();
    if (cod || cli || nom) return r + 1;
  }
  return headerRow;
}

function getMaxClientCode_(vals, headerRow) {
  let maxCode = 0;
  for (let r = headerRow; r < vals.length; r++) {
    const raw = String(vals[r][0] || '').trim();
    if (/^\d+$/.test(raw)) {
      const n = parseInt(raw, 10);
      if (n > maxCode) maxCode = n;
    }
  }
  return maxCode;
}

function buildClientRowFormulas_(rowNum) {
  const r = rowNum;
  return [
    '=IF(A' + r + '="",0,SUMIFS(VENTAS!$H:$H,VENTAS!$D:$D,A' + r + ',VENTAS!$O:$O,"<>PREVENTA"))',
    '=IF(A' + r + '="",0,SUMIF(COBROS!$C:$C,A' + r + ',COBROS!$F:$F))',
    '=R' + r + '-S' + r,
    '=IF(T' + r + '>0,"CON DEUDA",IF(T' + r + '<0,"A FAVOR","AL DIA"))'
  ];
}

function applyClientRowFormulas_(sheet, rowNum) {
  sheet.getRange(rowNum, 18, 1, 4).setFormulas([buildClientRowFormulas_(rowNum)]);
  sheet.getRange(rowNum, 18, 1, 3).setNumberFormat('$ #,##0');
}

function ensureSheets_(applyFormulas) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let clientsSh = ss.getSheetByName(SHEET_NAMES.CLIENTES);
  if (!clientsSh) {
    clientsSh = ss.insertSheet(SHEET_NAMES.CLIENTES);
    clientsSh.getRange(2, 1, 1, 17).setValues([[
      'CODIGO', 'CLIENTE', 'LOCALIDAD', 'ZONA', 'NOMBRE', 'DIRECCION',
      'ES CLIENTE?', 'TELEFONO', 'CUIT', 'MEDIO DE PAGO', 'FRECU VISITA (SEMANAS)',
      'TIENE EXI', 'SAPHIRUS', 'SANDRA', 'ALGABO', 'VA ETIQUETADO?', 'REMITO/FACTURA'
    ]]);
  }

  ensureAdminSheet_(ss, SHEET_NAMES.VENTAS, HEADERS.VENTAS);
  ensureAdminSheet_(ss, SHEET_NAMES.VENTAS_DETALLE, HEADERS.VENTAS_DETALLE);
  ensureAdminSheet_(ss, SHEET_NAMES.COBROS, HEADERS.COBROS);
  ensureAdminSheet_(ss, SHEET_NAMES.MOVIMIENTOS_STOCK, HEADERS.MOVIMIENTOS_STOCK);
  ensureAdminSheet_(ss, SHEET_NAMES.STOCK_ACTUAL, HEADERS.STOCK_ACTUAL);
  ensureAdminSheet_(ss, SHEET_NAMES.FALTANTES, HEADERS.FALTANTES);
  ensureAdminSheet_(ss, SHEET_NAMES.DEVOLUCIONES, HEADERS.DEVOLUCIONES);

  if (clientsSh.getMaxColumns() < 21) {
    clientsSh.insertColumnsAfter(clientsSh.getMaxColumns(), 21 - clientsSh.getMaxColumns());
  }

  const headerRow = findClientsHeaderRow_(clientsSh);
  clientsSh.getRange(headerRow, 18, 1, 4)
    .setValues([HEADERS.CLIENTES_CTACTE])
    .setFontWeight('bold')
    .setBackground('#1b4332')
    .setFontColor('#ffffff');

  let clientsUpdated = 0;
  if (applyFormulas) {
    const lastClientRow = findLastClientRow_(clientsSh, headerRow);
    const numRows = lastClientRow - headerRow;
    if (numRows > 0) {
      const vals = clientsSh.getRange(1, 1, lastClientRow, 6).getValues();
      let maxCode = getMaxClientCode_(vals, headerRow);
      const colAValues = [];
      const formulasGrid = [];
      let codesChanged = false;
      for (let r = headerRow; r < vals.length; r++) {
        const rowNum = r + 1;
        const curCode = vals[r][0];
        if (isRealClientRow_(vals[r])) {
          if (!String(curCode || '').trim()) {
            maxCode += 1;
            colAValues.push([maxCode]);
            codesChanged = true;
          } else {
            colAValues.push([curCode]);
          }
          formulasGrid.push(buildClientRowFormulas_(rowNum));
          clientsUpdated += 1;
        } else {
          colAValues.push([curCode]);
          formulasGrid.push(['', '', '', '']);
        }
      }
      if (codesChanged) {
        clientsSh.getRange(headerRow + 1, 1, numRows, 1).setValues(colAValues);
      }
      clientsSh.getRange(headerRow + 1, 18, numRows, 4).setFormulas(formulasGrid);
      clientsSh.getRange(headerRow + 1, 18, numRows, 3).setNumberFormat('$ #,##0');
    }
  }
  return {
    ss: ss,
    clientsSh: clientsSh,
    headerRow: headerRow,
    clientsUpdated: clientsUpdated,
    sheets: ss.getSheets().map(function (s) { return s.getName(); })
  };
}

/** Se puede ejecutar manualmente desde Apps Script o desde la web (sin cartel bloqueante) */
function setupSheets() {
  const res = ensureSheets_(true);
  let portalOrdersFile = '';
  try {
    const f = getClientOrdersFile_(res.ss);
    portalOrdersFile = f ? f.getName() : '';
  } catch (e) {
    Logger.log('portalOrdersFile init warning: ' + (e && e.message ? e.message : e));
  }
  Logger.log('setupSheets OK: ' + res.clientsUpdated + ' clientes actualizados.');
  return { ok: true, clientsUpdated: res.clientsUpdated, sheets: res.sheets, portalOrdersFile: portalOrdersFile };
}

/** Solo para ejecutar desde el menú ⚙️ Distre dentro de Google Sheets */
function setupSheetsFromMenu() {
  const res = setupSheets();
  SpreadsheetApp.getUi().alert(
    'Listo ✅\nSe prepararon las hojas administrativas y ' +
    res.clientsUpdated + ' cuentas corrientes en CLIENTES.'
  );
  return res;
}

function normName_(v) {
  return String(v || '').trim().toUpperCase();
}

function isManualDebtRow_(v) {
  if (!v) return false;
  const est = String(v.ESTADO_DEPOSITO || '').trim().toUpperCase();
  const cat = String(v.CATALOGO || '').trim().toUpperCase();
  const id = String(v.ID_VENTA || '').trim().toUpperCase();
  return est === 'DEUDA_MANUAL' || cat === 'DEUDA_MANUAL' || id.indexOf('D-') === 0;
}

function isTruthyFlag_(val) {
  if (val === true) return true;
  return /^(SI|SÍ|S|TRUE|1|YES|HECHA|OK)$/i.test(String(val === null || val === undefined ? '' : val).trim());
}

function parseEtiquetado_(rawVal, explicitPct) {
  if (explicitPct !== undefined && explicitPct !== null && String(explicitPct).trim() !== '') {
    const n = Number(String(explicitPct).replace(',', '.').replace('%', '').trim());
    if (Number.isFinite(n)) {
      const pct = Math.max(0, Math.min(100, Math.round(n)));
      return { enabled: pct > 0, pct: pct };
    }
  }
  const raw = String(rawVal === null || rawVal === undefined ? '' : rawVal).trim();
  if (!raw) return { enabled: false, pct: 0 };

  const pctMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (pctMatch) {
    const n = parseFloat(pctMatch[1].replace(',', '.'));
    if (Number.isFinite(n)) {
      const pct = Math.max(0, Math.min(100, Math.round(n)));
      return { enabled: pct > 0, pct: pct };
    }
  }

  if (/^\d+(?:[.,]\d+)?$/.test(raw)) {
    const n = parseFloat(raw.replace(',', '.'));
    if (Number.isFinite(n)) {
      const scaled = (n > 0 && n < 1) ? Math.round(n * 100) : Math.round(n);
      const pct = Math.max(0, Math.min(100, scaled));
      return { enabled: pct > 0, pct: pct };
    }
  }

  const numMatch = raw.match(/(\d+(?:[.,]\d+)?)/);
  if (numMatch) {
    const n = parseFloat(numMatch[1].replace(',', '.'));
    if (Number.isFinite(n)) {
      const pct = Math.max(0, Math.min(100, Math.round(n)));
      return { enabled: pct > 0, pct: pct };
    }
  }

  if (/^(NO|N|FALSE|NINGUNO|SIN|NO\s+VA|-)$/i.test(raw)) {
    return { enabled: false, pct: 0 };
  }
  if (/^(SI|SÍ|S|YES|TRUE|ETIQUETADO|VA)/i.test(raw)) {
    return { enabled: true, pct: null };
  }
  return { enabled: false, pct: 0 };
}

function formatVaEtiquetadoCell_(vaEtiquetado, etiquetadoPct) {
  if (vaEtiquetado === false || /^(NO|N|FALSE|0|0%)$/i.test(String(vaEtiquetado === null || vaEtiquetado === undefined ? '' : vaEtiquetado).trim())) {
    return 'NO';
  }
  const parsed = parseEtiquetado_(vaEtiquetado, etiquetadoPct);
  if (!parsed.enabled || parsed.pct === 0) return 'NO';
  if (typeof parsed.pct === 'number') return 'SI ' + parsed.pct + '%';
  return 'SI';
}

function readSheetObjects_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() <= 1) return [];
  const data = sh.getDataRange().getValues();
  const hdr = data[0].map(function (h) { return String(h || '').trim(); });
  const out = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row.some(function (c) { return String(c === null || c === undefined ? '' : c).trim() !== ''; })) continue;
    const obj = {};
    for (let j = 0; j < hdr.length; j++) {
      obj[hdr[j]] = row[j];
    }
    out.push(obj);
  }
  return out;
}

function getClientsPayload_(ss) {
  const clientsSh = ss.getSheetByName(SHEET_NAMES.CLIENTES);
  if (!clientsSh) return { clients: [], summary: { totalClients: 0, debtorsCount: 0, totalDeuda: 0 } };
  const headerRow = findClientsHeaderRow_(clientsSh);
  const lastRow = findLastClientRow_(clientsSh, headerRow);
  const rawClients = lastRow > headerRow
    ? clientsSh.getRange(headerRow + 1, 1, lastRow - headerRow, 17).getValues()
    : [];
  const displayClients = lastRow > headerRow
    ? clientsSh.getRange(headerRow + 1, 1, lastRow - headerRow, 17).getDisplayValues()
    : [];

  const ventas = readSheetObjects_(ss, SHEET_NAMES.VENTAS);
  const cobros = readSheetObjects_(ss, SHEET_NAMES.COBROS);

  const statsByCode = {};
  const statsByName = {};
  function ensureStat(map, k) {
    if (!map[k]) map[k] = { totalVentas: 0, totalCobros: 0, ventasCount: 0, cobrosCount: 0, lastActivity: '' };
    return map[k];
  }

  ventas.forEach(function (v) {
    if (String(v.ESTADO_DEPOSITO || '').trim().toUpperCase() === 'PREVENTA') return;
    const cod = String(v.COD_CLIENTE || '').trim();
    const nom = normName_(v.CLIENTE);
    const total = toNum_(v.TOTAL);
    const fecha = String(v.FECHA || '').trim();
    const bucket = cod ? ensureStat(statsByCode, cod) : (nom ? ensureStat(statsByName, nom) : null);
    if (!bucket) return;
    bucket.totalVentas = round2_(bucket.totalVentas + total);
    bucket.ventasCount += 1;
    if (fecha) bucket.lastActivity = fecha;
  });

  cobros.forEach(function (c) {
    const cod = String(c.COD_CLIENTE || '').trim();
    const nom = normName_(c.CLIENTE);
    const monto = toNum_(c.MONTO);
    const fecha = String(c.FECHA || '').trim();
    const bucket = cod ? ensureStat(statsByCode, cod) : (nom ? ensureStat(statsByName, nom) : null);
    if (!bucket) return;
    bucket.totalCobros = round2_(bucket.totalCobros + monto);
    bucket.cobrosCount += 1;
    if (fecha) bucket.lastActivity = fecha;
  });

  const clients = [];
  let debtorsCount = 0;
  let totalDeuda = 0;

  rawClients.forEach(function (row, idx) {
    if (!isRealClientRow_(row)) return;
    const dRow = displayClients[idx] || row;
    const rowIndex = headerRow + 1 + idx;
    const codigo = String(row[0] || '').trim();
    const cliente = String(row[1] || '').trim();
    const nombre = String(row[4] || '').trim();
    const keyName = normName_(cliente || nombre);
    const st = (codigo && statsByCode[codigo])
      ? statsByCode[codigo]
      : (keyName && statsByName[keyName] ? statsByName[keyName] : { totalVentas: 0, totalCobros: 0, ventasCount: 0, cobrosCount: 0, lastActivity: '' });
    const saldo = round2_(st.totalVentas - st.totalCobros);
    if (saldo > 0) {
      debtorsCount += 1;
      totalDeuda = round2_(totalDeuda + saldo);
    }
    const telefono = String(dRow[7] || row[7] || '').trim();
    const cuit = String(dRow[8] || row[8] || '').trim();
    const vaEtiquetadoRaw = String(dRow[15] || row[15] || '').trim();
    const etiq = parseEtiquetado_(vaEtiquetadoRaw);
    const remitoFactura = String(dRow[16] || row[16] || '').trim();
    clients.push({
      rowIndex: rowIndex,
      codigo: codigo,
      cliente: cliente || nombre,
      localidad: String(row[2] || '').trim(),
      zona: String(row[3] || '').trim(),
      nombre: nombre,
      direccion: String(row[5] || '').trim(),
      esCliente: String(row[6] || '').trim(),
      telefono: telefono,
      cuit: cuit,
      medioPago: String(row[9] || '').trim(),
      vaEtiquetado: vaEtiquetadoRaw,
      etiquetadoPct: etiq.pct,
      remitoFactura: remitoFactura,
      totalVentas: st.totalVentas,
      totalCobros: st.totalCobros,
      saldo: saldo,
      ventasCount: st.ventasCount,
      cobrosCount: st.cobrosCount,
      lastActivity: st.lastActivity
    });
  });

  return {
    clients: clients,
    summary: {
      totalClients: clients.length,
      debtorsCount: debtorsCount,
      totalDeuda: totalDeuda
    }
  };
}

function ensureClientCodigoOnSheet_(clientsSh, headerRow, targetClient) {
  const rowIndex = Number(targetClient && targetClient.rowIndex);
  if (rowIndex > headerRow) {
    const curCod = String(clientsSh.getRange(rowIndex, 1).getValue() || '').trim();
    if (curCod) return curCod;
    const lastRow = findLastClientRow_(clientsSh, headerRow);
    const vals = lastRow > headerRow ? clientsSh.getRange(1, 1, lastRow, 5).getValues() : [];
    const nextCode = String(getMaxClientCode_(vals, headerRow) + 1);
    clientsSh.getRange(rowIndex, 1).setValue(Number(nextCode));
    applyClientRowFormulas_(clientsSh, rowIndex);
    return nextCode;
  }
  return String((targetClient && targetClient.codigo) || '').trim();
}

function findClientBalance_(ss, codigo, clienteName) {
  const payload = getClientsPayload_(ss);
  const codStr = String(codigo || '').trim();
  const nomUp = normName_(clienteName);
  const found = payload.clients.find(function (c) {
    return (codStr && c.codigo === codStr) || (!codStr && nomUp && normName_(c.cliente) === nomUp);
  });
  return found || { codigo: codStr, cliente: clienteName, totalVentas: 0, totalCobros: 0, saldo: 0 };
}

function handleGetClients_(ss) {
  const payload = getClientsPayload_(ss);
  return { ok: true, clients: payload.clients, summary: payload.summary };
}

function handleGetClientLedger_(ss, body) {
  const codigo = String(body.codigo || '').trim();
  const clienteName = String(body.cliente || '').trim();
  const nomUp = normName_(clienteName);
  const matches = function (rowCod, rowCliente) {
    const rc = String(rowCod || '').trim();
    const rn = normName_(rowCliente);
    if (codigo && rc) return rc === codigo;
    if (nomUp && rn) return rn === nomUp;
    return false;
  };

  const ventas = readSheetObjects_(ss, SHEET_NAMES.VENTAS).filter(function (v) {
    return matches(v.COD_CLIENTE, v.CLIENTE);
  });
  const cobros = readSheetObjects_(ss, SHEET_NAMES.COBROS).filter(function (c) {
    return matches(c.COD_CLIENTE, c.CLIENTE);
  });

  const timeline = [];
  ventas.forEach(function (v) {
    timeline.push({
      tipo: isManualDebtRow_(v) ? 'DEUDA' : 'VENTA',
      id: String(v.ID_VENTA || ''),
      fecha: String(v.FECHA || ''),
      catalogo: String(v.CATALOGO || ''),
      total: toNum_(v.TOTAL),
      pagado: toNum_(v.PAGADO),
      monto: toNum_(v.TOTAL),
      medioPago: String(v.MEDIO_PAGO || ''),
      estado: String(v.ESTADO || ''),
      nota: String(v.NOTA || ''),
      fechaCobroAcordada: String(v.FECHA_COBRO_ACORDADA || '').trim()
    });
  });
  cobros.forEach(function (c) {
    timeline.push({
      tipo: 'COBRO',
      id: String(c.ID_COBRO || ''),
      fecha: String(c.FECHA || ''),
      refVenta: String(c.ID_VENTA || ''),
      monto: toNum_(c.MONTO),
      medioPago: String(c.MEDIO_PAGO || ''),
      nota: String(c.NOTA || '')
    });
  });
  timeline.reverse();

  const client = findClientBalance_(ss, codigo, clienteName);
  return { ok: true, client: client, ventas: ventas.reverse(), cobros: cobros.reverse(), timeline: timeline };
}

function handleCreateClient_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const info = ensureSheets_(false);
    const sh = info.clientsSh;
    const headerRow = info.headerRow;
    const c = body.client || body;
    const cliente = String(c.cliente || '').trim();
    if (!cliente) throw new Error('Ingresá el nombre o razón social del cliente.');

    const lastRow = findLastClientRow_(sh, headerRow);
    const vals = lastRow > headerRow ? sh.getRange(1, 1, lastRow, 5).getValues() : [];
    const nextCode = getMaxClientCode_(vals, headerRow) + 1;
    const newRowNum = lastRow + 1;

    const vaEtiquetadoCell = formatVaEtiquetadoCell_(c.vaEtiquetado, c.etiquetadoPct);
    const etiq = parseEtiquetado_(vaEtiquetadoCell);
    const rowValues = [
      nextCode,
      cliente,
      String(c.localidad || '').trim(),
      String(c.zona || '').trim(),
      String(c.nombre || '').trim(),
      String(c.direccion || '').trim(),
      String(c.esCliente || 'SI').trim(),
      String(c.telefono || '').trim(),
      String(c.cuit || '').trim(),
      String(c.medioPago || '').trim(),
      '', '', '', '', '',
      vaEtiquetadoCell,
      String(c.remitoFactura || '').trim()
    ];
    sh.getRange(newRowNum, 1, 1, 17).setValues([rowValues]);
    applyClientRowFormulas_(sh, newRowNum);

    return {
      ok: true,
      client: {
        rowIndex: newRowNum,
        codigo: String(nextCode),
        cliente: cliente,
        localidad: rowValues[2],
        zona: rowValues[3],
        nombre: rowValues[4],
        direccion: rowValues[5],
        esCliente: rowValues[6],
        telefono: rowValues[7],
        cuit: rowValues[8],
        medioPago: rowValues[9],
        vaEtiquetado: vaEtiquetadoCell,
        etiquetadoPct: etiq.pct,
        remitoFactura: rowValues[16],
        totalVentas: 0,
        totalCobros: 0,
        saldo: 0,
        ventasCount: 0,
        cobrosCount: 0,
        lastActivity: ''
      }
    };
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateClientFiscal_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const info = ensureSheets_(false);
    const sh = info.clientsSh;
    const headerRow = info.headerRow;
    const c = body.client || body;
    const targetCodigo = String(c.codigo || body.codigo || '').trim();
    const targetCliente = String(c.cliente || body.cliente || '').trim();
    const targetNomUp = normName_(targetCliente);
    let rowIdx = Number(c.rowIndex || body.rowIndex);

    const lastRow = findLastClientRow_(sh, headerRow);
    const matchesRow = function (rNum) {
      if (!(rNum > headerRow && rNum <= lastRow)) return false;
      const vals = sh.getRange(rNum, 1, 1, 5).getValues()[0];
      const rc = String(vals[0] || '').trim();
      const rn = normName_(vals[1] || vals[4]);
      if (targetCodigo && rc) return rc === targetCodigo;
      if (targetNomUp && rn) return rn === targetNomUp;
      return false;
    };

    if (!matchesRow(rowIdx)) {
      rowIdx = -1;
      if (lastRow > headerRow) {
        const allVals = sh.getRange(headerRow + 1, 1, lastRow - headerRow, 5).getValues();
        for (let i = 0; i < allVals.length; i++) {
          const rc = String(allVals[i][0] || '').trim();
          const rn = normName_(allVals[i][1] || allVals[i][4]);
          if (targetCodigo && rc === targetCodigo) {
            rowIdx = headerRow + 1 + i;
            break;
          }
          if (!targetCodigo && targetNomUp && rn === targetNomUp) {
            rowIdx = headerRow + 1 + i;
            break;
          }
        }
        if (rowIdx < 0 && targetNomUp) {
          for (let i = 0; i < allVals.length; i++) {
            const rn = normName_(allVals[i][1] || allVals[i][4]);
            if (rn === targetNomUp) {
              rowIdx = headerRow + 1 + i;
              break;
            }
          }
        }
      }
    }

    if (rowIdx < headerRow + 1) {
      throw new Error('No se encontró el cliente en la hoja CLIENTES.');
    }

    const vaEtiquetadoCell = formatVaEtiquetadoCell_(c.vaEtiquetado, c.etiquetadoPct);
    const cuitVal = String(c.cuit !== undefined ? c.cuit : '').trim();
    const remitoFacturaVal = String(c.remitoFactura !== undefined ? c.remitoFactura : '').trim();

    sh.getRange(rowIdx, 9).setValue(cuitVal);
    sh.getRange(rowIdx, 16).setValue(vaEtiquetadoCell);
    sh.getRange(rowIdx, 17).setValue(remitoFacturaVal);

    const rowIdent = sh.getRange(rowIdx, 1, 1, 5).getValues()[0];
    const resolvedCodigo = String(rowIdent[0] || targetCodigo || '').trim();
    const resolvedCliente = String(rowIdent[1] || rowIdent[4] || targetCliente || '').trim();
    const updatedClient = findClientBalance_(info.ss, resolvedCodigo, resolvedCliente);
    return { ok: true, client: updatedClient };
  } finally {
    lock.releaseLock();
  }
}

function updateStockActualRows_(stockSh, deductions, fechaStr) {
  if (!deductions || !deductions.length) return;
  const lastRow = stockSh.getLastRow();
  const eanRowMap = {};
  if (lastRow > 1) {
    const eanCol = stockSh.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < eanCol.length; i++) {
      const k = String(eanCol[i][0] || '').trim();
      if (k && !eanRowMap[k]) eanRowMap[k] = i + 2;
    }
  }
  const toAppend = [];
  deductions.forEach(function (d) {
    const rowData = [
      String(d.ean || ''),
      String(d.codigoInterno || ''),
      String(d.brand || ''),
      String(d.cat || ''),
      String(d.name || ''),
      d.price !== null && d.price !== undefined ? toNum_(d.price) : '',
      d.newStock !== null && d.newStock !== undefined ? toNum_(d.newStock) : 0,
      fechaStr
    ];
    const existingRow = eanRowMap[String(d.ean || '').trim()];
    if (existingRow) {
      stockSh.getRange(existingRow, 1, 1, 8).setValues([rowData]);
    } else {
      toAppend.push(rowData);
    }
  });
  if (toAppend.length) {
    const startRow = stockSh.getLastRow() + 1;
    stockSh.getRange(startRow, 1, toAppend.length, 8).setValues(toAppend);
  }
}

function registerSaleUnlocked_(body) {
  const info = ensureSheets_(false);
  const ss = info.ss;
  const now = new Date();
  const fecha = formatDate_(ss, now);

  const clientInput = body.client || {};
  const clienteName = String(clientInput.cliente || '').trim();
  if (!clienteName) throw new Error('Falta seleccionar el cliente.');
  const codigo = ensureClientCodigoOnSheet_(info.clientsSh, info.headerRow, clientInput);

  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw new Error('La venta no tiene productos.');

  const subtotal = round2_(body.subtotal);
  const descBulto = round2_(body.totalSavings);
  const total = round2_(body.total);
  const saldoAnterior = Math.max(0, round2_(body.saldoAnterior));
  const saldoAnteriorDesc = saldoAnterior > 0
    ? (String(body.saldoAnteriorDesc || '').trim() || 'SALDO ANTERIOR')
    : '';
  const pagado = Math.min(round2_(total + saldoAnterior), Math.max(0, round2_(body.pagado)));
  const saldoVenta = Math.max(0, round2_(total + saldoAnterior - pagado));
  const condicion = String(body.condicion || (saldoVenta <= 0 ? 'CONTADO' : (pagado > 0 ? 'PARCIAL' : 'CUENTA CORRIENTE'))).trim();
  const medioPago = String(body.medioPago || '').trim();
  const nota = String(body.nota || '').trim();
  const catalogo = String(body.catalogName || 'COMPLETO').trim();
  const rawEstadoDep = String(body.estadoDeposito || 'PARA_ARMAR').trim().toUpperCase();
  const estadoDeposito = (rawEstadoDep === 'LISTO' || rawEstadoDep === 'EN_ESPERA' || rawEstadoDep === 'PREVENTA') ? rawEstadoDep : 'PARA_ARMAR';
  const isPreventa = estadoDeposito === 'PREVENTA';
  const pagadoFinal = isPreventa ? 0 : pagado;
  const saldoVentaFinal = Math.max(0, round2_(total + saldoAnterior - pagadoFinal));
  const condicionFinal = isPreventa ? 'PRE-VENTA' : condicion;
  const medioPagoFinal = isPreventa ? 'Pre-venta' : medioPago;
  const estado = isPreventa
    ? 'PRE-VENTA'
    : (saldoVentaFinal <= 0 ? 'PAGADO' : (pagadoFinal > 0 ? 'PARCIAL' : 'PENDIENTE'));
  const fechaArmado = estadoDeposito === 'LISTO' ? fecha : '';
  const devs = Array.isArray(body.devoluciones) ? body.devoluciones : [];
  const totalDevoluciones = round2_(body.totalDevoluciones);
  const vendedor = String(body.vendedor || '').trim();
  const facturaAHecha = isTruthyFlag_(body.facturaAHecha);

  const saleId = makeId_(ss, 'V', now);

  const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
  ventasSh.appendRow([
    saleId, fecha, catalogo, /^\d+$/.test(codigo) ? Number(codigo) : codigo,
    clienteName, subtotal, descBulto, total, pagadoFinal, saldoVentaFinal,
    condicionFinal, medioPagoFinal, estado, nota,
    estadoDeposito, fechaArmado, '', '', JSON.stringify(devs), totalDevoluciones,
    saldoAnterior, saldoAnteriorDesc, vendedor, facturaAHecha ? 'SI' : '',
    '', '', '', ''
  ]);

  const deductions = isPreventa ? [] : (Array.isArray(body.stockDeductions) ? body.stockDeductions : []);
  const deductedMap = {};
  deductions.forEach(function (d) {
    const k = String(d.ean || '').trim();
    if (k) deductedMap[k] = round2_((deductedMap[k] || 0) + toNum_(d.qty));
  });

  const detSh = ss.getSheetByName(SHEET_NAMES.VENTAS_DETALLE);
  const detRows = items.map(function (it) {
    const eanStr = String(it.ean || '').trim();
    const qty = toNum_(it.cantidad);
    const cantPed = (it.cantPedida !== undefined && it.cantPedida !== null && String(it.cantPedida).trim() !== '') ? toNum_(it.cantPedida) : qty;
    const cantArm = isPreventa ? 0 : ((it.cantArmada !== undefined && it.cantArmada !== null && String(it.cantArmada).trim() !== '') ? toNum_(it.cantArmada) : 0);
    const cantDesc = isPreventa ? 0 : ((it.cantDescontada !== undefined && it.cantDescontada !== null && String(it.cantDescontada).trim() !== '') ? toNum_(it.cantDescontada) : (deductedMap[eanStr] || 0));
    return [
      saleId, fecha, catalogo, eanStr,
      String(it.descripcion || it.name || ''),
      qty,
      round2_(it.precioUnitario),
      round2_(it.total),
      cantPed,
      cantArm,
      cantDesc
    ];
  });
  detSh.getRange(detSh.getLastRow() + 1, 1, detRows.length, HEADERS.VENTAS_DETALLE.length).setValues(detRows);

  let cobroId = '';
  if (pagadoFinal > 0) {
    cobroId = makeId_(ss, 'C', now);
    const cobrosSh = ss.getSheetByName(SHEET_NAMES.COBROS);
    cobrosSh.appendRow([
      cobroId, fecha, /^\d+$/.test(codigo) ? Number(codigo) : codigo,
      clienteName, saleId, pagadoFinal, medioPagoFinal, nota || 'Pago al cerrar venta'
    ]);
  }

  if (deductions.length) {
    const movSh = ss.getSheetByName(SHEET_NAMES.MOVIMIENTOS_STOCK);
    const movRows = deductions.map(function (d) {
      return [
        fecha, 'VENTA', saleId, 'EN STOCK',
        String(d.ean || ''), String(d.name || ''),
        -Math.abs(toNum_(d.qty)), toNum_(d.prevStock), toNum_(d.newStock),
        clienteName
      ];
    });
    movSh.getRange(movSh.getLastRow() + 1, 1, movRows.length, HEADERS.MOVIMIENTOS_STOCK.length).setValues(movRows);
    updateStockActualRows_(ss.getSheetByName(SHEET_NAMES.STOCK_ACTUAL), deductions, fecha);
  }

  const clientBalance = findClientBalance_(ss, codigo, clienteName);
  return {
    ok: true,
    saleId: saleId,
    cobroId: cobroId,
    fecha: fecha,
    codigo: codigo,
    estadoDeposito: estadoDeposito,
    fechaArmado: fechaArmado,
    saldoAnterior: saldoAnterior,
    saldoAnteriorDesc: saldoAnteriorDesc,
    vendedor: vendedor,
    facturaAHecha: facturaAHecha,
    clientBalance: clientBalance
  };
}

function handleRegisterSale_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return registerSaleUnlocked_(body);
  } finally {
    lock.releaseLock();
  }
}

function findVentaRowIndex_(ventasSh, saleId) {
  const lastRow = ventasSh.getLastRow();
  if (lastRow <= 1) return -1;
  const colA = ventasSh.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < colA.length; i++) {
    if (String(colA[i][0] || '').trim() === saleId) return i + 2;
  }
  return -1;
}

function rewriteSheetRows_(sheet, headerCount, keepRowsArray) {
  if (!sheet) return;
  const cols = Math.max(1, Number(headerCount) || sheet.getLastColumn() || 1);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const clearCols = Math.max(cols, sheet.getLastColumn() || cols);
    sheet.getRange(2, 1, lastRow - 1, clearCols).clearContent();
  }
  const rows = Array.isArray(keepRowsArray) ? keepRowsArray : [];
  if (rows.length) {
    const padded = rows.map(function (r) {
      const out = [];
      for (let c = 0; c < cols; c++) {
        out.push(r && r[c] !== undefined ? r[c] : '');
      }
      return out;
    });
    sheet.getRange(2, 1, padded.length, cols).setValues(padded);
  }
}

function normalizeUniqueIdList_(rawList, fallbackSingle) {
  const arr = Array.isArray(rawList)
    ? rawList
    : (fallbackSingle !== undefined && fallbackSingle !== null ? [fallbackSingle] : []);
  const seen = {};
  const out = [];
  arr.forEach(function (x) {
    const id = String(x === null || x === undefined ? '' : x).trim();
    if (id && !seen[id]) {
      seen[id] = true;
      out.push(id);
    }
  });
  return out;
}

function readNonEmptySheetRows_(sheet, minCols) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const lastRow = sheet.getLastRow();
  const readCols = Math.max(minCols, sheet.getLastColumn());
  const data = sheet.getRange(2, 1, lastRow - 1, readCols).getValues();
  return data.filter(function (r) {
    return r.some(function (c) {
      return String(c === null || c === undefined ? '' : c).trim() !== '';
    });
  });
}

function removeSheetRowsByIdSet_(sheet, headerCount, colIndex, idSet) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const rows = readNonEmptySheetRows_(sheet, headerCount);
  const kept = [];
  const removedIds = [];
  rows.forEach(function (r) {
    const id = String(r[colIndex] || '').trim();
    if (id && idSet[id]) {
      removedIds.push(id);
      return;
    }
    kept.push(r);
  });
  if (removedIds.length) {
    rewriteSheetRows_(sheet, headerCount, kept);
  }
  return removedIds;
}

function handleGetOrders_(ss) {
  const ventasRows = readSheetObjects_(ss, SHEET_NAMES.VENTAS);
  const detalleRows = readSheetObjects_(ss, SHEET_NAMES.VENTAS_DETALLE);
  const clientsData = getClientsPayload_(ss).clients || [];

  const cliByCode = {};
  const cliByName = {};
  clientsData.forEach(function (c) {
    if (c.codigo) cliByCode[c.codigo] = c;
    const n = normName_(c.cliente);
    if (n && !cliByName[n]) cliByName[n] = c;
  });

  const detBySale = {};
  detalleRows.forEach(function (d) {
    const id = String(d.ID_VENTA || '').trim();
    if (!id) return;
    if (!detBySale[id]) detBySale[id] = [];
    detBySale[id].push(d);
  });

  const orders = [];
  ventasRows.forEach(function (v) {
    const saleId = String(v.ID_VENTA || '').trim();
    if (!saleId) return;
    const codigo = String(v.COD_CLIENTE || '').trim();
    const cliente = String(v.CLIENTE || '').trim();
    const cliMeta = (codigo && cliByCode[codigo]) || cliByName[normName_(cliente)] || {};
    const estadoDep = String(v.ESTADO_DEPOSITO || '').trim().toUpperCase() || 'PARA_ARMAR';

    const rawItems = detBySale[saleId] || [];
    const items = rawItems.map(function (d) {
      const cantidad = toNum_(d.CANTIDAD);
      const hasPedida = d.CANT_PEDIDA !== undefined && String(d.CANT_PEDIDA).trim() !== '';
      const hasArmada = d.CANT_ARMADA !== undefined && String(d.CANT_ARMADA).trim() !== '';
      const hasDesc = d.CANT_DESCONTADA !== undefined && String(d.CANT_DESCONTADA).trim() !== '';
      const cantPedida = hasPedida ? toNum_(d.CANT_PEDIDA) : cantidad;
      const cantArmada = hasArmada ? toNum_(d.CANT_ARMADA)
        : ((estadoDep === 'LISTO' || estadoDep === 'ENTREGADO') ? cantidad : 0);
      const cantDescontada = hasDesc ? toNum_(d.CANT_DESCONTADA) : cantidad;
      return {
        ean: String(d.EAN || '').trim(),
        descripcion: String(d.DESCRIPCION || '').trim(),
        catalogo: String(d.CATALOGO || '').trim(),
        cantidad: cantidad,
        cantPedida: cantPedida,
        cantArmada: cantArmada,
        cantDescontada: cantDescontada,
        precioUnitario: round2_(d.PRECIO_UNIT),
        total: round2_(d.TOTAL)
      };
    });

    let devoluciones = [];
    try {
      const parsed = JSON.parse(String(v.DEVOLUCIONES_JSON || '[]'));
      if (Array.isArray(parsed)) devoluciones = parsed;
    } catch (e) {}

    orders.push({
      saleId: saleId,
      fecha: String(v.FECHA || '').trim(),
      catalogo: String(v.CATALOGO || '').trim(),
      codigo: codigo,
      cliente: cliente,
      localidad: cliMeta.localidad || '',
      direccion: cliMeta.direccion || '',
      telefono: cliMeta.telefono || '',
      zona: cliMeta.zona || '',
      cuit: cliMeta.cuit || '',
      remitoFactura: cliMeta.remitoFactura || '',
      vaEtiquetado: cliMeta.vaEtiquetado || '',
      etiquetadoPct: cliMeta.etiquetadoPct !== undefined ? cliMeta.etiquetadoPct : 0,
      clientSaldo: typeof cliMeta.saldo === 'number' ? cliMeta.saldo : 0,
      subtotal: round2_(v.SUBTOTAL),
      descBulto: round2_(v.DESC_BULTO),
      totalDevoluciones: round2_(v.TOTAL_DEVOLUCIONES),
      total: round2_(v.TOTAL),
      saldoAnterior: Math.max(0, round2_(v.SALDO_ANTERIOR)),
      saldoAnteriorDesc: String(v.SALDO_ANTERIOR_DESC || '').trim() || 'SALDO ANTERIOR',
      pagado: round2_(v.PAGADO),
      saldoVenta: round2_(v.SALDO_VENTA),
      condicion: String(v.CONDICION || '').trim(),
      medioPago: String(v.MEDIO_PAGO || '').trim(),
      estado: String(v.ESTADO || '').trim(),
      nota: String(v.NOTA || '').trim(),
      estadoDeposito: estadoDep,
      fechaArmado: String(v.FECHA_ARMADO || '').trim(),
      fechaEntrega: String(v.FECHA_ENTREGA || '').trim(),
      fechaCobroAcordada: String(v.FECHA_COBRO_ACORDADA || '').trim(),
      vendedor: String(v.VENDEDOR || '').trim(),
      facturaAHecha: isTruthyFlag_(v.FACTURA_A_HECHA),
      enRuta: isTruthyFlag_(v.EN_RUTA),
      rutaNombre: String(v.RUTA_NOMBRE || '').trim(),
      repartidor: String(v.REPARTIDOR || '').trim(),
      rutaOrden: toNum_(v.RUTA_ORDEN),
      isManualDebt: isManualDebtRow_(v),
      devoluciones: devoluciones,
      items: items
    });
  });

  orders.reverse();
  return { ok: true, orders: orders };
}

function handleSaveOrderPacking_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const saleId = String(body.saleId || '').trim();
    if (!saleId) throw new Error('Falta ID de venta.');

    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const rowIdx = findVentaRowIndex_(ventasSh, saleId);
    if (rowIdx < 2) throw new Error('No se encontró la venta ' + saleId + '.');

    const row = ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).getValues()[0];
    const saleFecha = String(row[1] || '').trim();
    const catalogo = String(row[2] || 'EN STOCK').trim();
    const codigo = String(row[3] || '').trim();
    const clienteName = String(row[4] || '').trim();
    const pagado = round2_(row[8]);
    const existingFechaArmado = String(row[15] || '').trim();

    const subtotal = round2_(body.subtotal);
    const descBulto = round2_(body.descBulto);
    const totalDevoluciones = round2_(body.totalDevoluciones);
    const total = round2_(body.total);
    const saldoAnterior = body.saldoAnterior !== undefined
      ? Math.max(0, round2_(body.saldoAnterior))
      : Math.max(0, round2_(row[20]));
    const rawSaldoDesc = body.saldoAnteriorDesc !== undefined
      ? String(body.saldoAnteriorDesc || '').trim()
      : String(row[21] || '').trim();
    const saldoAnteriorDesc = saldoAnterior > 0 ? (rawSaldoDesc || 'SALDO ANTERIOR') : '';
    const saldoVenta = Math.max(0, round2_(total + saldoAnterior - pagado));
    const estado = saldoVenta <= 0 ? 'PAGADO' : (pagado > 0 ? 'PARCIAL' : 'PENDIENTE');
    const nextStatus = String(body.nextStatus || 'EN_ESPERA').trim().toUpperCase();
    const now = new Date();
    const fecha = formatDate_(ss, now);
    const fechaArmado = nextStatus === 'LISTO' ? fecha : existingFechaArmado;
    const devs = Array.isArray(body.devoluciones) ? body.devoluciones : [];

    row[5] = subtotal;
    row[6] = descBulto;
    row[7] = total;
    row[9] = saldoVenta;
    row[12] = estado;
    row[13] = body.nota !== undefined ? String(body.nota || '').trim() : String(row[13] || '').trim();
    row[14] = nextStatus;
    row[15] = fechaArmado;
    row[18] = JSON.stringify(devs);
    row[19] = totalDevoluciones;
    row[20] = saldoAnterior;
    row[21] = saldoAnteriorDesc;
    const vendedor = body.vendedor !== undefined
      ? String(body.vendedor || '').trim()
      : String(row[22] || '').trim();
    row[22] = vendedor;
    const facturaAHecha = body.facturaAHecha !== undefined
      ? isTruthyFlag_(body.facturaAHecha)
      : isTruthyFlag_(row[23]);
    if (body.facturaAHecha !== undefined) {
      row[23] = facturaAHecha ? 'SI' : 'NO';
    }
    ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).setValues([row]);

    const items = Array.isArray(body.items) ? body.items : [];
    const detSh = ss.getSheetByName(SHEET_NAMES.VENTAS_DETALLE);
    const detLast = detSh.getLastRow();
    const detCols = HEADERS.VENTAS_DETALLE.length;
    const keptRows = [];
    if (detLast > 1) {
      const existingDet = detSh.getRange(2, 1, detLast - 1, Math.max(detCols, detSh.getLastColumn())).getValues();
      existingDet.forEach(function (r) {
        if (String(r[0] || '').trim() !== saleId && r.some(function (c) { return String(c === null || c === undefined ? '' : c).trim() !== ''; })) {
          const padded = [];
          for (let c = 0; c < detCols; c++) padded.push(r[c] !== undefined ? r[c] : '');
          keptRows.push(padded);
        }
      });
    }
    const newDetRows = items.map(function (it) {
      const cantPed = toNum_(it.cantPedida);
      const cantArm = toNum_(it.cantArmada);
      const cantDesc = it.cantDescontada !== undefined ? toNum_(it.cantDescontada) : cantArm;
      return [
        saleId,
        saleFecha || fecha,
        String(it.catalogo || catalogo),
        String(it.ean || '').trim(),
        String(it.descripcion || it.name || '').trim(),
        cantArm,
        round2_(it.precioUnitario),
        round2_(it.total),
        cantPed,
        cantArm,
        cantDesc
      ];
    });
    const combinedDet = keptRows.concat(newDetRows);
    if (detLast > 1) detSh.getRange(2, 1, detLast - 1, detCols).clearContent();
    if (combinedDet.length) detSh.getRange(2, 1, combinedDet.length, detCols).setValues(combinedDet);

    const stockAdj = Array.isArray(body.stockAdjustments) ? body.stockAdjustments : [];
    if (stockAdj.length) {
      const movSh = ss.getSheetByName(SHEET_NAMES.MOVIMIENTOS_STOCK);
      const movRows = stockAdj.map(function (d) {
        const delta = toNum_(d.delta); // +N => salió más stock; -N => volvió al stock
        const tipo = delta > 0 ? 'AJUSTE_ARMADO_MAS' : 'DEVOLUCION_ARMADO';
        return [
          fecha, tipo, saleId, 'EN STOCK',
          String(d.ean || ''), String(d.name || ''),
          -delta, toNum_(d.prevStock), toNum_(d.newStock),
          clienteName
        ];
      });
      movSh.getRange(movSh.getLastRow() + 1, 1, movRows.length, HEADERS.MOVIMIENTOS_STOCK.length).setValues(movRows);
      updateStockActualRows_(ss.getSheetByName(SHEET_NAMES.STOCK_ACTUAL), stockAdj, fecha);
    }

    const missingItems = Array.isArray(body.missingItems) ? body.missingItems : [];
    const createdMissing = [];
    if (missingItems.length) {
      let faltSh = ss.getSheetByName(SHEET_NAMES.FALTANTES);
      if (!faltSh) {
        ensureAdminSheet_(ss, SHEET_NAMES.FALTANTES, HEADERS.FALTANTES);
        faltSh = ss.getSheetByName(SHEET_NAMES.FALTANTES);
      }
      const faltRows = [];
      missingItems.forEach(function (m, idx) {
        const cantFaltante = Math.max(0, Math.round(toNum_(m.cantFaltante != null ? m.cantFaltante : (toNum_(m.cantPedida) - toNum_(m.cantArmada)))));
        if (!cantFaltante) return;
        const faltId = String(m.id || '').trim() || ('FAL-' + Date.now() + '-' + (idx + 1));
        const cantPedida = Math.max(cantFaltante, Math.round(toNum_(m.cantPedida)));
        const cantArmada = Math.max(0, Math.round(toNum_(m.cantArmada)));
        const precioUnit = Math.max(0, toNum_(m.precioUnit != null ? m.precioUnit : m.precio));
        const row = [
          faltId,
          fecha,
          saleId,
          codigo,
          clienteName,
          String(m.ean || ''),
          String(m.codigo || ''),
          String(m.name || m.producto || ''),
          cantPedida,
          cantArmada,
          cantFaltante,
          precioUnit,
          String(m.observaciones || body.missingNote || 'Faltante al armar pedido'),
          'PENDIENTE',
          '',
          ''
        ];
        faltRows.push(row);
        createdMissing.push({
          id: faltId,
          fecha: fecha,
          saleIdOrigen: saleId,
          codCliente: codigo,
          cliente: clienteName,
          ean: row[5],
          codigo: row[6],
          producto: row[7],
          cantPedida: cantPedida,
          cantArmada: cantArmada,
          cantFaltante: cantFaltante,
          precioUnit: precioUnit,
          observaciones: row[12],
          estado: 'PENDIENTE',
          fechaResolucion: '',
          saleIdDestino: ''
        });
      });
      if (faltRows.length) {
        faltSh.getRange(faltSh.getLastRow() + 1, 1, faltRows.length, HEADERS.FALTANTES.length).setValues(faltRows);
      }
    }

    const clientBalance = findClientBalance_(ss, codigo, clienteName);
    return {
      ok: true,
      saleId: saleId,
      estadoDeposito: nextStatus,
      fechaArmado: fechaArmado,
      total: total,
      saldoAnterior: saldoAnterior,
      saldoAnteriorDesc: saldoAnteriorDesc || 'SALDO ANTERIOR',
      saldoVenta: saldoVenta,
      estado: estado,
      vendedor: vendedor,
      facturaAHecha: facturaAHecha,
      createdMissing: createdMissing,
      clientBalance: clientBalance
    };
  } finally {
    lock.releaseLock();
  }
}

function handleConfirmDelivery_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const saleId = String(body.saleId || '').trim();
    if (!saleId) throw new Error('Falta ID de venta.');

    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const rowIdx = findVentaRowIndex_(ventasSh, saleId);
    if (rowIdx < 2) throw new Error('No se encontró la venta ' + saleId + '.');

    const now = new Date();
    const fecha = formatDate_(ss, now);
    const row = ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).getValues()[0];
    const codigo = String(row[3] || '').trim();
    const clienteName = String(row[4] || '').trim();
    const saldoAnterior = Math.max(0, round2_(row[20]));
    let pagado = round2_(row[8]);
    const entregadoPor = String(body.entregadoPor || '').trim();

    let devs = [];
    try {
      const parsedDevs = JSON.parse(String(row[18] || '[]'));
      if (Array.isArray(parsedDevs)) devs = parsedDevs;
    } catch (e) {}

    const rejectedItems = Array.isArray(body.rejectedItems) ? body.rejectedItems : [];
    const extraReturns = Array.isArray(body.extraReturns) ? body.extraReturns : [];
    const hasReturnAdjustments = rejectedItems.some(function (r) { return Math.max(0, Math.round(toNum_(r.cantRechazada))) > 0; })
      || extraReturns.some(function (r) { return Math.max(0, Math.round(toNum_(r.cantidad))) > 0; });

    const createdReturns = [];
    let updatedOrderItems = null;

    if (hasReturnAdjustments) {
      const detSh = ss.getSheetByName(SHEET_NAMES.VENTAS_DETALLE);
      const detCols = HEADERS.VENTAS_DETALLE.length;
      const detLast = detSh ? detSh.getLastRow() : 1;
      const allDet = (detSh && detLast > 1)
        ? detSh.getRange(2, 1, detLast - 1, Math.max(detCols, detSh.getLastColumn())).getValues()
        : [];
      const orderDetRows = [];
      allDet.forEach(function (r, idx) {
        if (String(r[0] || '').trim() === saleId) {
          orderDetRows.push({ rowIndex: idx, data: r });
        }
      });

      const returnRowsToInsert = [];
      let retSeq = 1;
      const makeRetId = function () {
        return 'DEV-' + now.getTime() + '-' + (retSeq++);
      };

      rejectedItems.forEach(function (rej) {
        const cantRej = Math.max(0, Math.round(toNum_(rej.cantRechazada)));
        if (!cantRej) return;
        const rejEan = String(rej.ean || '').trim();
        let remaining = cantRej;
        let matchedUnit = round2_(rej.precioUnit);
        let matchedDesc = String(rej.descripcion || rej.producto || rej.name || rejEan).trim();

        for (let k = 0; k < orderDetRows.length && remaining > 0; k++) {
          const dr = orderDetRows[k].data;
          const drEan = String(dr[3] || '').trim();
          const drDesc = String(dr[4] || '').trim();
          const isMatch = rejEan ? (drEan === rejEan) : (matchedDesc && drDesc === matchedDesc);
          if (!isMatch) continue;
          const curQty = Math.max(0, Math.round(toNum_(dr[9] !== '' && dr[9] !== null ? dr[9] : dr[5])));
          if (curQty <= 0) continue;
          const take = Math.min(curQty, remaining);
          const nextQty = Math.max(0, curQty - take);
          const unitP = round2_(dr[6]) || matchedUnit;
          dr[5] = nextQty;
          dr[7] = round2_(nextQty * unitP);
          dr[9] = nextQty;
          matchedUnit = unitP;
          if (!matchedDesc) matchedDesc = drDesc;
          remaining -= take;
        }

        const effectiveRej = cantRej - remaining > 0 ? cantRej - remaining : cantRej;
        const montoDesc = round2_(rej.montoDescuento != null ? toNum_(rej.montoDescuento) : (effectiveRej * matchedUnit));
        const retId = makeRetId();
        const motivo = String(rej.motivo || 'Rechazado en entrega').trim();
        const retRow = [
          retId, fecha, saleId, /^\d+$/.test(codigo) ? Number(codigo) : codigo, clienteName,
          'RECHAZO_ENTREGA', rejEan, matchedDesc, effectiveRej, matchedUnit,
          montoDesc, motivo, entregadoPor, 'PENDIENTE_DEPOSITO', '', '', ''
        ];
        returnRowsToInsert.push(retRow);
        createdReturns.push({
          id: retId, fecha: fecha, saleId: saleId, codCliente: codigo, cliente: clienteName,
          origen: 'RECHAZO_ENTREGA', ean: rejEan, producto: matchedDesc, cantidad: effectiveRej,
          precioUnit: matchedUnit, montoDescuento: montoDesc, motivo: motivo,
          registradoPor: entregadoPor, estadoStock: 'PENDIENTE_DEPOSITO',
          fechaConfirmacion: '', confirmadoPor: '', stockActualizadoWeb: ''
        });
      });

      if (detSh && orderDetRows.length) {
        const paddedAll = allDet.map(function (r) {
          const out = [];
          for (let c = 0; c < detCols; c++) out.push(r[c] !== undefined ? r[c] : '');
          return out;
        });
        detSh.getRange(2, 1, paddedAll.length, detCols).setValues(paddedAll);
      }

      let itemsNetSum = 0;
      updatedOrderItems = orderDetRows.map(function (entry) {
        const dr = entry.data;
        const t = round2_(dr[7]);
        itemsNetSum = round2_(itemsNetSum + t);
        return {
          ean: String(dr[3] || '').trim(),
          descripcion: String(dr[4] || '').trim(),
          catalogo: String(dr[2] || '').trim(),
          cantidad: toNum_(dr[5]),
          cantPedida: toNum_(dr[8]),
          cantArmada: toNum_(dr[9]),
          cantDescontada: toNum_(dr[10]),
          precioUnitario: round2_(dr[6]),
          total: t
        };
      });

      extraReturns.forEach(function (ext) {
        const qty = Math.max(0, Math.round(toNum_(ext.cantidad)));
        if (!qty) return;
        const extEan = String(ext.ean || '').trim();
        const extDesc = String(ext.descripcion || ext.producto || ext.name || extEan || 'Devolución').trim();
        const unitP = Math.max(0, round2_(ext.precioUnit));
        const montoDesc = round2_(ext.monto != null ? toNum_(ext.monto) : (qty * unitP));
        const motivo = String(ext.motivo || 'Devolución de cliente en entrega').trim();
        devs.push({
          descripcion: extDesc + ' x' + qty + (motivo ? ' (' + motivo + ')' : ''),
          monto: montoDesc,
          ean: extEan,
          cantidad: qty,
          precioUnit: unitP,
          origen: 'DEVOLUCION_CLIENTE'
        });
        const retId = makeRetId();
        const retRow = [
          retId, fecha, saleId, /^\d+$/.test(codigo) ? Number(codigo) : codigo, clienteName,
          'DEVOLUCION_CLIENTE', extEan, extDesc, qty, unitP,
          montoDesc, motivo, entregadoPor, 'PENDIENTE_DEPOSITO', '', '', ''
        ];
        returnRowsToInsert.push(retRow);
        createdReturns.push({
          id: retId, fecha: fecha, saleId: saleId, codCliente: codigo, cliente: clienteName,
          origen: 'DEVOLUCION_CLIENTE', ean: extEan, producto: extDesc, cantidad: qty,
          precioUnit: unitP, montoDescuento: montoDesc, motivo: motivo,
          registradoPor: entregadoPor, estadoStock: 'PENDIENTE_DEPOSITO',
          fechaConfirmacion: '', confirmadoPor: '', stockActualizadoWeb: ''
        });
      });

      if (returnRowsToInsert.length) {
        let devSh = ss.getSheetByName(SHEET_NAMES.DEVOLUCIONES);
        if (!devSh) {
          ensureAdminSheet_(ss, SHEET_NAMES.DEVOLUCIONES, HEADERS.DEVOLUCIONES);
          devSh = ss.getSheetByName(SHEET_NAMES.DEVOLUCIONES);
        }
        devSh.getRange(devSh.getLastRow() + 1, 1, returnRowsToInsert.length, HEADERS.DEVOLUCIONES.length).setValues(returnRowsToInsert);
      }

      const newTotalDevs = round2_(devs.reduce(function (a, d) { return a + Math.max(0, toNum_(d.monto)); }, 0));
      const baseItemsTotal = updatedOrderItems.length
        ? itemsNetSum
        : Math.max(0, round2_(toNum_(row[7]) + toNum_(row[19])));
      const rawNewTotal = round2_(baseItemsTotal - newTotalDevs);
      const nextTotal = Math.max(0, rawNewTotal);
      const excessCredit = rawNewTotal < 0 ? round2_(Math.abs(rawNewTotal)) : 0;

      row[5] = baseItemsTotal;
      row[7] = nextTotal;
      row[18] = JSON.stringify(devs);
      row[19] = newTotalDevs;

      if (excessCredit > 0) {
        const credId = makeId_(ss, 'C', now);
        const cobrosSh = ss.getSheetByName(SHEET_NAMES.COBROS);
        cobrosSh.appendRow([
          credId, fecha, /^\d+$/.test(codigo) ? Number(codigo) : codigo,
          clienteName, saleId, excessCredit, 'Nota de crédito / Devolución',
          'Saldo a favor por devolución mayor al total del remito (' + saleId + ')'
        ]);
      }
    }

    const total = round2_(row[7]);
    const totalDevoluciones = round2_(row[19]);
    const subtotal = round2_(row[5]);
    const monto = round2_(body.monto);
    const medioPago = String(body.medioPago || row[11] || '').trim();
    const fechaCobroAcordada = String(body.fechaCobroAcordada || '').trim();
    const notaEntrega = String(body.nota || '').trim();

    let cobroId = '';
    if (monto > 0) {
      cobroId = makeId_(ss, 'C', now);
      const cobrosSh = ss.getSheetByName(SHEET_NAMES.COBROS);
      cobrosSh.appendRow([
        cobroId, fecha, /^\d+$/.test(codigo) ? Number(codigo) : codigo,
        clienteName, saleId, monto, medioPago,
        notaEntrega || (entregadoPor ? ('Cobro en entrega (' + entregadoPor + ')') : 'Cobro al confirmar entrega en Depósito')
      ]);
      pagado = round2_(pagado + monto);
    }

    const saldoVenta = Math.max(0, round2_(total + saldoAnterior - pagado));
    const estado = saldoVenta <= 0 ? 'PAGADO' : (pagado > 0 ? 'PARCIAL' : 'PENDIENTE');
    const prevNota = String(row[13] || '').trim();
    const driverTag = entregadoPor ? (' [' + entregadoPor + ']') : '';
    const extraNoteTxt = notaEntrega
      ? ('Entrega' + driverTag + ': ' + notaEntrega)
      : (createdReturns.length && entregadoPor ? ('Entrega' + driverTag + ': Con devolución/rechazo') : '');
    const finalNota = extraNoteTxt ? (prevNota ? prevNota + ' | ' + extraNoteTxt : extraNoteTxt) : prevNota;

    row[8] = pagado;
    row[9] = saldoVenta;
    if (medioPago) row[11] = medioPago;
    row[12] = estado;
    row[13] = finalNota;
    row[14] = 'ENTREGADO';
    row[16] = fecha;
    row[17] = fechaCobroAcordada;
    const facturaAHecha = body.facturaAHecha !== undefined
      ? isTruthyFlag_(body.facturaAHecha)
      : isTruthyFlag_(row[23]);
    if (body.facturaAHecha !== undefined) {
      row[23] = facturaAHecha ? 'SI' : 'NO';
    }
    ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).setValues([row]);

    const clientBalance = findClientBalance_(ss, codigo, clienteName);
    const out = {
      ok: true,
      saleId: saleId,
      cobroId: cobroId,
      estadoDeposito: 'ENTREGADO',
      fechaEntrega: fecha,
      subtotal: subtotal,
      total: total,
      totalDevoluciones: totalDevoluciones,
      devoluciones: devs,
      pagado: pagado,
      saldoVenta: saldoVenta,
      estado: estado,
      fechaCobroAcordada: fechaCobroAcordada,
      nota: finalNota,
      facturaAHecha: facturaAHecha,
      createdReturns: createdReturns,
      clientBalance: clientBalance
    };
    if (updatedOrderItems) out.items = updatedOrderItems;
    return out;
  } finally {
    lock.releaseLock();
  }
}

function handleReopenOrder_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const saleId = String(body.saleId || '').trim();
    if (!saleId) throw new Error('Falta ID de venta.');
    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const rowIdx = findVentaRowIndex_(ventasSh, saleId);
    if (rowIdx < 2) throw new Error('No se encontró la venta ' + saleId + '.');
    ventasSh.getRange(rowIdx, 15).setValue('EN_ESPERA');
    return { ok: true, saleId: saleId, estadoDeposito: 'EN_ESPERA' };
  } finally {
    lock.releaseLock();
  }
}

function handleSetOrderFacturaA_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const saleId = String(body.saleId || '').trim();
    if (!saleId) throw new Error('Falta ID de venta.');
    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const rowIdx = findVentaRowIndex_(ventasSh, saleId);
    if (rowIdx < 2) throw new Error('No se encontró la venta ' + saleId + '.');
    const done = isTruthyFlag_(body.facturaAHecha);
    ventasSh.getRange(rowIdx, 24).setValue(done ? 'SI' : 'NO');
    return { ok: true, saleId: saleId, facturaAHecha: done };
  } finally {
    lock.releaseLock();
  }
}

function handleCancelOrder_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const saleId = String(body.saleId || '').trim();
    if (!saleId) throw new Error('Falta ID de venta.');

    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const rowIdx = findVentaRowIndex_(ventasSh, saleId);
    if (rowIdx < 2) throw new Error('No se encontró la venta ' + saleId + '.');

    const row = ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).getValues()[0];
    const currentDep = String(row[14] || '').trim().toUpperCase();
    if (currentDep === 'CANCELADO') {
      throw new Error('Este pedido ya está cancelado.');
    }

    const codigo = String(row[3] || '').trim();
    const clienteName = String(row[4] || '').trim();
    const origTotal = round2_(row[7]);
    const motivo = String(body.motivo || '').trim();
    const fecha = formatDate_(ss, new Date());
    const cancelTag = 'CANCELADO ' + fecha
      + (origTotal > 0 ? ' (total orig. $ ' + origTotal + ')' : '')
      + (motivo ? ': ' + motivo : '');
    const prevNota = String(row[13] || '').trim();
    const finalNota = prevNota ? (prevNota + ' | ' + cancelTag) : cancelTag;

    row[5] = 0;
    row[6] = 0;
    row[7] = 0;
    row[9] = 0;
    row[12] = 'CANCELADO';
    row[13] = finalNota;
    row[14] = 'CANCELADO';
    row[17] = '';
    row[19] = 0;
    row[20] = 0;
    row[21] = '';
    row[23] = '';
    ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).setValues([row]);

    const detSh = ss.getSheetByName(SHEET_NAMES.VENTAS_DETALLE);
    const detLast = detSh.getLastRow();
    const detCols = HEADERS.VENTAS_DETALLE.length;
    const stockRestored = body.stockRestored !== false;
    if (detLast > 1) {
      const detVals = detSh.getRange(2, 1, detLast - 1, Math.max(detCols, detSh.getLastColumn())).getValues();
      let detDirty = false;
      const updatedDet = detVals.map(function (r) {
        const padded = [];
        for (let c = 0; c < detCols; c++) padded.push(r[c] !== undefined ? r[c] : '');
        if (String(padded[0] || '').trim() === saleId) {
          padded[5] = 0; // CANTIDAD
          padded[7] = 0; // TOTAL
          padded[9] = 0; // CANT_ARMADA
          if (stockRestored) padded[10] = 0; // CANT_DESCONTADA
          detDirty = true;
        }
        return padded;
      });
      if (detDirty) {
        detSh.getRange(2, 1, updatedDet.length, detCols).setValues(updatedDet);
      }
    }

    const stockAdj = Array.isArray(body.stockAdjustments) ? body.stockAdjustments : [];
    if (stockAdj.length) {
      const movSh = ss.getSheetByName(SHEET_NAMES.MOVIMIENTOS_STOCK);
      const movRows = stockAdj.map(function (d) {
        return [
          fecha, 'CANCELACION_PEDIDO', saleId, 'EN STOCK',
          String(d.ean || ''), String(d.name || ''),
          Math.abs(toNum_(d.delta)), toNum_(d.prevStock), toNum_(d.newStock),
          clienteName
        ];
      });
      movSh.getRange(movSh.getLastRow() + 1, 1, movRows.length, HEADERS.MOVIMIENTOS_STOCK.length).setValues(movRows);
      updateStockActualRows_(ss.getSheetByName(SHEET_NAMES.STOCK_ACTUAL), stockAdj, fecha);
    }

    const clientBalance = findClientBalance_(ss, codigo, clienteName);
    return {
      ok: true,
      saleId: saleId,
      estadoDeposito: 'CANCELADO',
      estado: 'CANCELADO',
      total: 0,
      saldoVenta: 0,
      nota: finalNota,
      clientBalance: clientBalance
    };
  } finally {
    lock.releaseLock();
  }
}

function handleRegisterPayment_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const now = new Date();
    const fecha = formatDate_(ss, now);

    const clientInput = body.client || {};
    const clienteName = String(clientInput.cliente || '').trim();
    if (!clienteName) throw new Error('Falta especificar el cliente.');
    const codigo = ensureClientCodigoOnSheet_(info.clientsSh, info.headerRow, clientInput);
    const monto = round2_(body.monto);
    if (!(monto > 0)) throw new Error('El monto del cobro debe ser mayor a 0.');

    const cobroId = makeId_(ss, 'C', now);
    const cobrosSh = ss.getSheetByName(SHEET_NAMES.COBROS);
    cobrosSh.appendRow([
      cobroId, fecha,
      /^\d+$/.test(codigo) ? Number(codigo) : codigo,
      clienteName,
      String(body.idVenta || '').trim(),
      monto,
      String(body.medioPago || '').trim(),
      String(body.nota || '').trim()
    ]);

    const clientBalance = findClientBalance_(ss, codigo, clienteName);
    return { ok: true, cobroId: cobroId, fecha: fecha, codigo: codigo, clientBalance: clientBalance };
  } finally {
    lock.releaseLock();
  }
}

function handleRegisterDebt_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const now = new Date();
    const fecha = formatDate_(ss, now);

    const clientInput = body.client || {};
    const clienteName = String(clientInput.cliente || '').trim();
    if (!clienteName) throw new Error('Falta especificar el cliente.');
    const codigo = ensureClientCodigoOnSheet_(info.clientsSh, info.headerRow, clientInput);
    const monto = round2_(body.monto);
    if (!(monto > 0)) throw new Error('El monto de la deuda debe ser mayor a 0.');

    const concepto = String(body.concepto || '').trim() || 'Saldo / deuda agregada';
    const rawNota = String(body.nota || '').trim();
    const finalNota = rawNota ? (concepto + ' | ' + rawNota) : concepto;
    const fechaCobroAcordada = String(body.fechaCobroAcordada || '').trim();
    const vendedor = String(body.vendedor || '').trim();
    const debtId = makeId_(ss, 'D', now);

    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    ventasSh.appendRow([
      debtId,
      fecha,
      'DEUDA_MANUAL',
      /^\d+$/.test(codigo) ? Number(codigo) : codigo,
      clienteName,
      monto,
      0,
      monto,
      0,
      monto,
      'DEUDA MANUAL',
      concepto,
      'PENDIENTE',
      finalNota,
      'DEUDA_MANUAL',
      '',
      '',
      fechaCobroAcordada,
      '[]',
      0,
      0,
      '',
      vendedor,
      '',
      '', '', '', ''
    ]);

    const clientBalance = findClientBalance_(ss, codigo, clienteName);
    return {
      ok: true,
      debtId: debtId,
      fecha: fecha,
      codigo: codigo,
      monto: monto,
      concepto: concepto,
      nota: finalNota,
      fechaCobroAcordada: fechaCobroAcordada,
      clientBalance: clientBalance
    };
  } finally {
    lock.releaseLock();
  }
}

function handleSyncStockSnapshot_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const stockSh = ss.getSheetByName(SHEET_NAMES.STOCK_ACTUAL);
    const fecha = formatDate_(ss, new Date());
    const items = Array.isArray(body.items) ? body.items : [];

    const lastRow = stockSh.getLastRow();
    if (lastRow > 1) {
      stockSh.getRange(2, 1, lastRow - 1, 8).clearContent();
    }
    if (items.length) {
      const rows = items.map(function (p) {
        return [
          String(p.ean || ''),
          String(p.codigoInterno || ''),
          String(p.brand || p.tab || ''),
          String(p.cat || ''),
          String(p.name || ''),
          p.price !== null && p.price !== undefined ? toNum_(p.price) : '',
          p.stock !== null && p.stock !== undefined ? toNum_(p.stock) : 0,
          fecha
        ];
      });
      stockSh.getRange(2, 1, rows.length, 8).setValues(rows);
    }
    return { ok: true, count: items.length, fecha: fecha };
  } finally {
    lock.releaseLock();
  }
}

function handleGetReportsData_(ss) {
  const clientsPayload = getClientsPayload_(ss);
  const ordersPayload = handleGetOrders_(ss);
  const cobrosRaw = readSheetObjects_(ss, SHEET_NAMES.COBROS);
  const cobros = [];
  for (let i = cobrosRaw.length - 1; i >= 0; i--) {
    const c = cobrosRaw[i];
    cobros.push({
      idCobro: String(c.ID_COBRO || '').trim(),
      fecha: String(c.FECHA || '').trim(),
      codigo: String(c.COD_CLIENTE || '').trim(),
      cliente: String(c.CLIENTE || '').trim(),
      idVenta: String(c.ID_VENTA || '').trim(),
      monto: round2_(c.MONTO),
      medioPago: String(c.MEDIO_PAGO || '').trim(),
      nota: String(c.NOTA || '').trim()
    });
  }
  const movRaw = readSheetObjects_(ss, SHEET_NAMES.MOVIMIENTOS_STOCK);
  const movLimit = 1000;
  const movimientosStock = [];
  for (let i = movRaw.length - 1; i >= 0 && movimientosStock.length < movLimit; i--) {
    const m = movRaw[i];
    movimientosStock.push({
      fecha: String(m.FECHA || '').trim(),
      tipo: String(m.TIPO || '').trim(),
      referencia: String(m.REFERENCIA || '').trim(),
      catalogo: String(m.CATALOGO || '').trim(),
      ean: String(m.EAN || '').trim(),
      descripcion: String(m.DESCRIPCION || '').trim(),
      cantidad: round2_(m.CANTIDAD),
      stockAnterior: toNum_(m.STOCK_ANTERIOR),
      stockNuevo: toNum_(m.STOCK_NUEVO),
      cliente: String(m.CLIENTE || '').trim()
    });
  }
  return {
    ok: true,
    clients: clientsPayload.clients || [],
    summary: clientsPayload.summary || { totalClients: 0, debtorsCount: 0, totalDeuda: 0 },
    orders: ordersPayload.orders || [],
    cobros: cobros,
    movimientosStock: movimientosStock
  };
}

function handlePortalSubmitOrder_(ss, body) {
  const authUser = verifyPortalClient_(body);
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (!rawItems.length) throw new Error('Tu carrito está vacío.');
  if (rawItems.length > 200) throw new Error('El pedido supera el máximo permitido de ítems.');

  const items = [];
  let sumItems = 0;
  for (let i = 0; i < rawItems.length; i++) {
    const it = rawItems[i] || {};
    const qty = Math.max(0, Math.round(toNum_(it.cantidad)));
    if (qty <= 0) continue;
    const pu = Math.max(0, round2_(it.precioUnitario));
    const lineTot = round2_(it.total !== undefined ? it.total : (pu * qty));
    sumItems = round2_(sumItems + lineTot);
    items.push({
      ean: String(it.ean || '').trim(),
      descripcion: String(it.descripcion || it.name || it.ean || '').trim(),
      cantidad: qty,
      precioUnitario: pu,
      total: lineTot
    });
  }
  if (!items.length) throw new Error('El pedido no tiene productos válidos.');

  const totalSavings = Math.max(0, round2_(body.totalSavings));
  const subtotal = round2_(body.subtotal !== undefined ? body.subtotal : (sumItems + totalSavings));
  const total = round2_(body.total !== undefined ? body.total : sumItems);
  const now = new Date();
  const fecha = formatDate_(ss, now);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const store = readClientOrdersStore_(ss);
    const order = {
      portalOrderId: makeId_(ss, 'PC', now),
      fecha: fecha,
      createdAtIso: now.toISOString(),
      username: authUser.username,
      codigo: authUser.clientCode,
      cliente: authUser.clientName,
      catalogo: String(body.catalogName || 'EN STOCK').trim() || 'EN STOCK',
      subtotal: subtotal,
      totalSavings: totalSavings,
      total: total,
      nota: String(body.nota || '').trim(),
      status: 'PENDIENTE',
      confirmedBy: '',
      confirmedRole: '',
      confirmedAt: '',
      saleId: '',
      rejectReason: '',
      items: items
    };
    store.orders.unshift(order);
    writeClientOrdersStore_(ss, store);
    return {
      ok: true,
      order: order,
      fileName: CLIENT_ORDERS_FILE_NAME
    };
  } finally {
    lock.releaseLock();
  }
}

function handlePortalGetAccount_(ss, body) {
  const authUser = verifyPortalClient_(body);
  const ledger = handleGetClientLedger_(ss, {
    codigo: authUser.clientCode,
    cliente: authUser.clientName
  });
  const store = readClientOrdersStore_(ss);
  const uLower = String(authUser.username || '').trim().toLowerCase();
  const uCode = String(authUser.clientCode || '').trim();
  const uName = normName_(authUser.clientName);

  const myOrders = (store.orders || []).filter(function (o) {
    if (!o) return false;
    const oUser = String(o.username || '').trim().toLowerCase();
    const oCode = String(o.codigo || '').trim();
    const oName = normName_(o.cliente);
    if (uCode && oCode) return oCode === uCode;
    if (uLower && oUser && oUser === uLower) return true;
    return !!(uName && oName && oName === uName);
  });

  return {
    ok: true,
    client: ledger.client,
    timeline: ledger.timeline || [],
    portalOrders: myOrders
  };
}

function handleGetClientPortalOrders_(ss) {
  const store = readClientOrdersStore_(ss);
  const clientsData = getClientsPayload_(ss).clients || [];
  const cliByCode = {};
  const cliByName = {};
  clientsData.forEach(function (c) {
    if (c.codigo) cliByCode[c.codigo] = c;
    const n = normName_(c.cliente);
    if (n && !cliByName[n]) cliByName[n] = c;
  });

  let pendingCount = 0;
  const enriched = (store.orders || []).map(function (o) {
    const cod = String(o.codigo || '').trim();
    const nom = normName_(o.cliente);
    const cli = (cod && cliByCode[cod]) || (nom && cliByName[nom]) || {};
    const status = String(o.status || 'PENDIENTE').trim().toUpperCase();
    if (status === 'PENDIENTE') pendingCount += 1;
    return {
      portalOrderId: String(o.portalOrderId || '').trim(),
      fecha: String(o.fecha || '').trim(),
      createdAtIso: String(o.createdAtIso || '').trim(),
      username: String(o.username || '').trim(),
      codigo: cod || String(cli.codigo || '').trim(),
      cliente: String(o.cliente || cli.cliente || '').trim(),
      rowIndex: cli.rowIndex || null,
      localidad: cli.localidad || '',
      direccion: cli.direccion || '',
      telefono: cli.telefono || '',
      zona: cli.zona || '',
      cuit: cli.cuit || '',
      remitoFactura: cli.remitoFactura || '',
      vaEtiquetado: cli.vaEtiquetado || '',
      etiquetadoPct: cli.etiquetadoPct !== undefined ? cli.etiquetadoPct : 0,
      clientSaldo: typeof cli.saldo === 'number' ? cli.saldo : 0,
      catalogo: String(o.catalogo || 'EN STOCK').trim(),
      subtotal: round2_(o.subtotal),
      totalSavings: round2_(o.totalSavings),
      total: round2_(o.total),
      nota: String(o.nota || '').trim(),
      status: status,
      confirmedBy: String(o.confirmedBy || '').trim(),
      confirmedRole: String(o.confirmedRole || '').trim(),
      confirmedAt: String(o.confirmedAt || '').trim(),
      saleId: String(o.saleId || '').trim(),
      rejectReason: String(o.rejectReason || '').trim(),
      items: Array.isArray(o.items) ? o.items : []
    };
  });

  return {
    ok: true,
    orders: enriched,
    pendingCount: pendingCount,
    fileName: CLIENT_ORDERS_FILE_NAME
  };
}

function handleConfirmClientPortalOrder_(ss, body) {
  const portalOrderId = String(body.portalOrderId || '').trim();
  if (!portalOrderId) throw new Error('Falta ID del pedido del cliente.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const store = readClientOrdersStore_(ss);
    const idx = (store.orders || []).findIndex(function (o) {
      return String(o && o.portalOrderId || '').trim() === portalOrderId;
    });
    if (idx < 0) throw new Error('No se encontró el pedido ' + portalOrderId + '.');
    const ord = store.orders[idx];
    if (String(ord.status || '').toUpperCase() === 'CONFIRMADO') {
      throw new Error('Este pedido ya fue confirmado (' + (ord.saleId || 'registrado') + ').');
    }

    const clientsData = getClientsPayload_(ss).clients || [];
    const oCod = String(ord.codigo || '').trim();
    const oNom = normName_(ord.cliente);
    const matchedClient = clientsData.find(function (c) {
      return (oCod && c.codigo === oCod) || (!oCod && oNom && normName_(c.cliente) === oNom);
    }) || clientsData.find(function (c) {
      return oNom && normName_(c.cliente) === oNom;
    }) || {};

    const clientObj = {
      rowIndex: matchedClient.rowIndex || null,
      codigo: matchedClient.codigo || oCod,
      cliente: matchedClient.cliente || ord.cliente
    };

    const saleRes = registerSaleUnlocked_({
      catalogName: ord.catalogo || 'EN STOCK',
      client: clientObj,
      items: Array.isArray(ord.items) ? ord.items : [],
      subtotal: ord.subtotal,
      totalSavings: ord.totalSavings,
      total: ord.total,
      pagado: body.pagado !== undefined ? body.pagado : 0,
      condicion: body.condicion || 'CUENTA CORRIENTE',
      medioPago: body.medioPago || 'Cuenta Corriente',
      nota: body.nota !== undefined ? body.nota : ord.nota,
      vendedor: body.vendedor !== undefined ? body.vendedor : (body.confirmedBy || ''),
      facturaAHecha: body.facturaAHecha,
      estadoDeposito: body.estadoDeposito || 'PARA_ARMAR',
      stockDeductions: Array.isArray(body.stockDeductions) ? body.stockDeductions : []
    });

    ord.status = 'CONFIRMADO';
    ord.saleId = saleRes.saleId;
    ord.confirmedBy = String(body.confirmedBy || body.vendedor || '').trim();
    ord.confirmedRole = String(body.confirmedRole || '').trim();
    ord.confirmedAt = formatDate_(ss, new Date());
    ord.rejectReason = '';
    store.orders[idx] = ord;
    writeClientOrdersStore_(ss, store);

    return {
      ok: true,
      portalOrder: ord,
      sale: saleRes
    };
  } finally {
    lock.releaseLock();
  }
}

function handleRejectClientPortalOrder_(ss, body) {
  const portalOrderId = String(body.portalOrderId || '').trim();
  if (!portalOrderId) throw new Error('Falta ID del pedido del cliente.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const store = readClientOrdersStore_(ss);
    const idx = (store.orders || []).findIndex(function (o) {
      return String(o && o.portalOrderId || '').trim() === portalOrderId;
    });
    if (idx < 0) throw new Error('No se encontró el pedido ' + portalOrderId + '.');
    const ord = store.orders[idx];
    if (String(ord.status || '').toUpperCase() === 'CONFIRMADO') {
      throw new Error('Este pedido ya fue confirmado y registrado como venta (' + (ord.saleId || '') + ').');
    }
    ord.status = 'RECHAZADO';
    ord.rejectReason = String(body.reason || '').trim();
    ord.confirmedBy = String(body.rejectedBy || '').trim();
    ord.confirmedRole = String(body.rejectedRole || '').trim();
    ord.confirmedAt = formatDate_(ss, new Date());
    store.orders[idx] = ord;
    writeClientOrdersStore_(ss, store);
    return {
      ok: true,
      portalOrder: ord
    };
  } finally {
    lock.releaseLock();
  }
}

function handleChangeOrderClient_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const saleId = String(body.saleId || '').trim();
    if (!saleId) throw new Error('Falta ID de venta.');

    const reqCodigo = String(body.newCodigo || body.codigo || '').trim();
    const reqCliente = String(body.newCliente || body.cliente || '').trim();
    if (!reqCodigo && !reqCliente) throw new Error('Indicá el nuevo cliente.');

    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const rowIdx = findVentaRowIndex_(ventasSh, saleId);
    if (rowIdx < 2) throw new Error('No se encontró la venta ' + saleId + '.');

    const row = ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).getValues()[0];
    const oldCodigo = String(row[3] || '').trim();
    const oldCliente = String(row[4] || '').trim();

    const clientsPayload = getClientsPayload_(ss);
    const reqUp = normName_(reqCliente);
    let targetClient = clientsPayload.clients.find(function (c) {
      return (reqCodigo && c.codigo === reqCodigo) || (reqUp && normName_(c.cliente) === reqUp);
    });
    let newCodigo = reqCodigo;
    let newCliente = reqCliente;
    if (targetClient) {
      newCodigo = ensureClientCodigoOnSheet_(info.clientsSh, info.headerRow, targetClient);
      newCliente = String(targetClient.cliente || reqCliente).trim();
    }
    if (!newCliente) throw new Error('Nombre de cliente inválido.');

    // 1) Actualizar VENTAS cols COD_CLIENTE (col 4 / idx 3) y CLIENTE (col 5 / idx 4)
    row[3] = newCodigo;
    row[4] = newCliente;
    ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).setValues([row]);

    // 2) Actualizar COBROS vinculados al ID_VENTA (cols: 3 COD_CLIENTE, 4 CLIENTE, 5 ID_VENTA)
    const cobSh = ss.getSheetByName(SHEET_NAMES.COBROS);
    if (cobSh && cobSh.getLastRow() > 1) {
      const cobLast = cobSh.getLastRow();
      const cobCols = Math.max(HEADERS.COBROS.length, cobSh.getLastColumn());
      const cobData = cobSh.getRange(2, 1, cobLast - 1, cobCols).getValues();
      let cobChanged = false;
      for (let i = 0; i < cobData.length; i++) {
        if (String(cobData[i][4] || '').trim() === saleId) {
          cobData[i][2] = newCodigo;
          cobData[i][3] = newCliente;
          cobChanged = true;
        }
      }
      if (cobChanged) {
        cobSh.getRange(2, 1, cobLast - 1, cobCols).setValues(cobData);
      }
    }

    // 3) Actualizar MOVIMIENTOS_STOCK vinculados a REFERENCIA (col 3 idx 2 -> col 10 idx 9 CLIENTE)
    const movSh = ss.getSheetByName(SHEET_NAMES.MOVIMIENTOS_STOCK);
    if (movSh && movSh.getLastRow() > 1) {
      const movLast = movSh.getLastRow();
      const movCols = Math.max(HEADERS.MOVIMIENTOS_STOCK.length, movSh.getLastColumn());
      const movData = movSh.getRange(2, 1, movLast - 1, movCols).getValues();
      let movChanged = false;
      for (let i = 0; i < movData.length; i++) {
        if (String(movData[i][2] || '').trim() === saleId) {
          movData[i][9] = newCliente;
          movChanged = true;
        }
      }
      if (movChanged) {
        movSh.getRange(2, 1, movLast - 1, movCols).setValues(movData);
      }
    }

    // 4) Actualizar FALTANTES vinculados a ID_VENTA_ORIGEN (col 3 idx 2 -> cols 4 idx 3 COD_CLIENTE, 5 idx 4 CLIENTE)
    const faltSh = ss.getSheetByName(SHEET_NAMES.FALTANTES);
    if (faltSh && faltSh.getLastRow() > 1) {
      const faltLast = faltSh.getLastRow();
      const faltCols = Math.max(HEADERS.FALTANTES.length, faltSh.getLastColumn());
      const faltData = faltSh.getRange(2, 1, faltLast - 1, faltCols).getValues();
      let faltChanged = false;
      for (let i = 0; i < faltData.length; i++) {
        if (String(faltData[i][2] || '').trim() === saleId) {
          faltData[i][3] = newCodigo;
          faltData[i][4] = newCliente;
          faltChanged = true;
        }
      }
      if (faltChanged) {
        faltSh.getRange(2, 1, faltLast - 1, faltCols).setValues(faltData);
      }
    }

    // 5) Actualizar DEVOLUCIONES vinculadas a ID_VENTA (col 3 idx 2 -> cols 4 idx 3 COD_CLIENTE, 5 idx 4 CLIENTE)
    const devSh = ss.getSheetByName(SHEET_NAMES.DEVOLUCIONES);
    if (devSh && devSh.getLastRow() > 1) {
      const devLast = devSh.getLastRow();
      const devCols = Math.max(HEADERS.DEVOLUCIONES.length, devSh.getLastColumn());
      const devData = devSh.getRange(2, 1, devLast - 1, devCols).getValues();
      let devChanged = false;
      for (let i = 0; i < devData.length; i++) {
        if (String(devData[i][2] || '').trim() === saleId) {
          devData[i][3] = newCodigo;
          devData[i][4] = newCliente;
          devChanged = true;
        }
      }
      if (devChanged) {
        devSh.getRange(2, 1, devLast - 1, devCols).setValues(devData);
      }
    }

    const oldClientBalance = (oldCodigo || oldCliente) ? findClientBalance_(ss, oldCodigo, oldCliente) : null;
    const newClientBalance = findClientBalance_(ss, newCodigo, newCliente);
    return {
      ok: true,
      saleId: saleId,
      oldCodigo: oldCodigo,
      oldCliente: oldCliente,
      newCodigo: newCodigo,
      newCliente: newCliente,
      oldClientBalance: oldClientBalance,
      newClientBalance: newClientBalance
    };
  } finally {
    lock.releaseLock();
  }
}

function handleGetMissingItems_(ss) {
  let faltSh = ss.getSheetByName(SHEET_NAMES.FALTANTES);
  if (!faltSh) {
    ensureAdminSheet_(ss, SHEET_NAMES.FALTANTES, HEADERS.FALTANTES);
    return { ok: true, missingItems: [] };
  }
  const rows = readSheetObjects_(ss, SHEET_NAMES.FALTANTES);
  const missingItems = rows.map(function (r) {
    return {
      id: String(r.ID_FALTANTE || '').trim(),
      fecha: formatSheetDateVal_(ss, r.FECHA),
      saleIdOrigen: String(r.ID_VENTA_ORIGEN || '').trim(),
      codCliente: String(r.COD_CLIENTE || '').trim(),
      cliente: String(r.CLIENTE || '').trim(),
      ean: String(r.EAN || '').trim(),
      codigo: String(r.CODIGO || '').trim(),
      producto: String(r.PRODUCTO || '').trim(),
      cantPedida: toNum_(r.CANT_PEDIDA),
      cantArmada: toNum_(r.CANT_ARMADA),
      cantFaltante: toNum_(r.CANT_FALTANTE),
      precioUnit: toNum_(r.PRECIO_UNIT),
      observaciones: String(r.OBSERVACIONES || '').trim(),
      estado: String(r.ESTADO || 'PENDIENTE').trim().toUpperCase(),
      fechaResolucion: formatSheetDateVal_(ss, r.FECHA_RESOLUCION),
      saleIdDestino: String(r.ID_VENTA_DESTINO || '').trim()
    };
  }).filter(function (x) { return Boolean(x.id || x.producto); });
  missingItems.reverse();
  return { ok: true, missingItems: missingItems };
}

function handleUpdateMissingStatus_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const faltSh = ss.getSheetByName(SHEET_NAMES.FALTANTES);
    if (!faltSh || faltSh.getLastRow() <= 1) {
      throw new Error('No hay faltantes registrados.');
    }

    const idsInput = Array.isArray(body.ids)
      ? body.ids.map(function (x) { return String(x || '').trim(); }).filter(Boolean)
      : (body.id ? [String(body.id).trim()] : []);
    if (!idsInput.length) throw new Error('Falta ID de faltante.');

    const estado = String(body.estado || 'RESUELTO').trim().toUpperCase();
    const saleIdDestino = body.saleIdDestino !== undefined ? String(body.saleIdDestino || '').trim() : null;
    const obs = body.observaciones !== undefined ? String(body.observaciones || '').trim() : null;
    const fechaRes = estado === 'PENDIENTE' ? '' : formatDate_(ss, new Date());

    const lastRow = faltSh.getLastRow();
    const cols = Math.max(HEADERS.FALTANTES.length, faltSh.getLastColumn());
    const data = faltSh.getRange(2, 1, lastRow - 1, cols).getValues();
    const idSet = {};
    idsInput.forEach(function (id) { idSet[id] = true; });
    const updated = [];

    for (let i = 0; i < data.length; i++) {
      const id = String(data[i][0] || '').trim();
      if (!idSet[id]) continue;
      data[i][13] = estado;
      data[i][14] = fechaRes;
      if (saleIdDestino !== null) {
        data[i][15] = saleIdDestino;
      } else if (estado === 'PENDIENTE') {
        data[i][15] = '';
      }
      if (obs !== null) {
        data[i][12] = obs;
      }
      updated.push({
        id: id,
        estado: estado,
        fechaResolucion: data[i][14],
        saleIdDestino: data[i][15]
      });
    }

    if (!updated.length) {
      throw new Error('No se encontraron los faltantes seleccionados.');
    }
    faltSh.getRange(2, 1, lastRow - 1, cols).setValues(data);
    return { ok: true, updated: updated };
  } finally {
    lock.releaseLock();
  }
}

function handleAssignOrderRoute_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const lastRow = ventasSh ? ventasSh.getLastRow() : 1;
    if (!ventasSh || lastRow <= 1) throw new Error('No hay pedidos en VENTAS.');

    const rawIds = Array.isArray(body.saleIds)
      ? body.saleIds.map(function (x) { return String(x || '').trim(); }).filter(Boolean)
      : (body.saleId ? [String(body.saleId).trim()] : []);
    if (!rawIds.length) throw new Error('Indicá al menos un pedido para asignar a ruta.');

    const enRuta = body.enRuta === false ? false : true;
    const rutaNombre = enRuta ? String(body.rutaNombre || 'Ruta del día').trim() : '';
    const repartidor = enRuta ? String(body.repartidor || '').trim() : '';
    const explicitOrder = (body.rutaOrden !== undefined && body.rutaOrden !== null && String(body.rutaOrden).trim() !== '')
      ? toNum_(body.rutaOrden)
      : null;

    const totalCols = HEADERS.VENTAS.length;
    const data = ventasSh.getRange(2, 1, lastRow - 1, Math.max(totalCols, ventasSh.getLastColumn())).getValues();
    let maxOrder = 0;
    data.forEach(function (r) {
      const o = toNum_(r[27]);
      if (o > maxOrder) maxOrder = o;
    });

    const idSet = {};
    rawIds.forEach(function (id) { idSet[id] = true; });
    const updated = [];

    for (let i = 0; i < data.length; i++) {
      const r = data[i];
      const sid = String(r[0] || '').trim();
      if (!idSet[sid]) continue;
      while (r.length < totalCols) r.push('');
      if (enRuta) {
        r[24] = 'SI';
        r[25] = rutaNombre;
        r[26] = repartidor;
        if (explicitOrder !== null) {
          r[27] = explicitOrder;
        } else if (!toNum_(r[27])) {
          maxOrder += 1;
          r[27] = maxOrder;
        }
      } else {
        r[24] = '';
        r[25] = '';
        r[26] = '';
        r[27] = '';
      }
      updated.push({
        saleId: sid,
        enRuta: enRuta,
        rutaNombre: r[25],
        repartidor: r[26],
        rutaOrden: toNum_(r[27])
      });
    }
    if (!updated.length) throw new Error('No se encontraron los pedidos indicados.');

    const normalizedData = data.map(function (r) {
      const row = [];
      for (let c = 0; c < totalCols; c++) row.push(r[c] !== undefined ? r[c] : '');
      return row;
    });
    ventasSh.getRange(2, 1, normalizedData.length, totalCols).setValues(normalizedData);
    return { ok: true, updated: updated };
  } finally {
    lock.releaseLock();
  }
}

function handleGetReturns_(ss) {
  let devSh = ss.getSheetByName(SHEET_NAMES.DEVOLUCIONES);
  if (!devSh) {
    ensureAdminSheet_(ss, SHEET_NAMES.DEVOLUCIONES, HEADERS.DEVOLUCIONES);
    return { ok: true, returns: [] };
  }
  const rows = readSheetObjects_(ss, SHEET_NAMES.DEVOLUCIONES);
  const returns = rows.map(function (r) {
    return {
      id: String(r.ID_DEVOLUCION || '').trim(),
      fecha: formatSheetDateVal_(ss, r.FECHA),
      saleId: String(r.ID_VENTA || '').trim(),
      codCliente: String(r.COD_CLIENTE || '').trim(),
      cliente: String(r.CLIENTE || '').trim(),
      origen: String(r.ORIGEN || '').trim().toUpperCase(),
      ean: String(r.EAN || '').trim(),
      producto: String(r.PRODUCTO || '').trim(),
      cantidad: toNum_(r.CANTIDAD),
      precioUnit: round2_(r.PRECIO_UNIT),
      montoDescuento: round2_(r.MONTO_DESCUENTO),
      motivo: String(r.MOTIVO || '').trim(),
      registradoPor: String(r.REGISTRADO_POR || '').trim(),
      estadoStock: String(r.ESTADO_STOCK || 'PENDIENTE_DEPOSITO').trim().toUpperCase(),
      fechaConfirmacion: formatSheetDateVal_(ss, r.FECHA_CONFIRMACION),
      confirmadoPor: String(r.CONFIRMADO_POR || '').trim(),
      stockActualizadoWeb: String(r.STOCK_ACTUALIZADO_WEB || '').trim()
    };
  }).filter(function (x) { return Boolean(x.id || x.producto); });
  returns.reverse();
  return { ok: true, returns: returns };
}

function handleConfirmReturnRestock_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const devSh = ss.getSheetByName(SHEET_NAMES.DEVOLUCIONES);
    if (!devSh || devSh.getLastRow() <= 1) {
      throw new Error('No hay devoluciones registradas.');
    }

    const idsInput = Array.isArray(body.ids)
      ? body.ids.map(function (x) { return String(x || '').trim(); }).filter(Boolean)
      : (body.id ? [String(body.id).trim()] : []);
    if (!idsInput.length) throw new Error('Falta ID de devolución.');

    const actionMode = String(body.actionMode || 'REINGRESADO').trim().toUpperCase();
    if (actionMode !== 'REINGRESADO' && actionMode !== 'DESCARTADO') {
      throw new Error('Acción de devolución inválida.');
    }
    const confirmadoPor = String(body.confirmadoPor || '').trim();
    const stockUpdatedWeb = body.stockUpdatedWeb ? 'SI' : 'NO';
    const fecha = formatDate_(ss, new Date());

    const lastRow = devSh.getLastRow();
    const cols = Math.max(HEADERS.DEVOLUCIONES.length, devSh.getLastColumn());
    const data = devSh.getRange(2, 1, lastRow - 1, cols).getValues();
    const idSet = {};
    idsInput.forEach(function (id) { idSet[id] = true; });

    const matchedRows = [];
    for (let i = 0; i < data.length; i++) {
      const id = String(data[i][0] || '').trim();
      if (!idSet[id]) continue;
      const curEstado = String(data[i][13] || 'PENDIENTE_DEPOSITO').trim().toUpperCase();
      if (curEstado !== 'PENDIENTE_DEPOSITO') {
        throw new Error('La devolución ' + id + ' ya fue procesada (' + curEstado + ').');
      }
      data[i][13] = actionMode;
      data[i][14] = fecha;
      data[i][15] = confirmadoPor;
      data[i][16] = actionMode === 'REINGRESADO' ? stockUpdatedWeb : 'NO';
      matchedRows.push(data[i]);
    }
    if (!matchedRows.length) throw new Error('No se encontraron devoluciones pendientes.');

    const paddedDev = data.map(function (r) {
      const out = [];
      for (let c = 0; c < HEADERS.DEVOLUCIONES.length; c++) out.push(r[c] !== undefined ? r[c] : '');
      return out;
    });
    devSh.getRange(2, 1, paddedDev.length, HEADERS.DEVOLUCIONES.length).setValues(paddedDev);

    if (actionMode === 'REINGRESADO') {
      const movSh = ss.getSheetByName(SHEET_NAMES.MOVIMIENTOS_STOCK);
      const stockAdj = Array.isArray(body.stockAdjustments) ? body.stockAdjustments : [];
      const movRows = [];
      if (stockAdj.length) {
        stockAdj.forEach(function (d) {
          const qtyPos = Math.abs(toNum_(d.delta));
          movRows.push([
            fecha, 'REINGRESO_DEVOLUCION', String(d.saleId || matchedRows[0][2] || ''), 'EN STOCK',
            String(d.ean || ''), String(d.name || ''),
            qtyPos, toNum_(d.prevStock), toNum_(d.newStock),
            String(d.cliente || matchedRows[0][4] || '')
          ]);
        });
        updateStockActualRows_(ss.getSheetByName(SHEET_NAMES.STOCK_ACTUAL), stockAdj, fecha);
      } else {
        matchedRows.forEach(function (mr) {
          const qty = Math.abs(toNum_(mr[8]));
          if (!qty) return;
          movRows.push([
            fecha, 'REINGRESO_DEVOLUCION', String(mr[2] || ''), 'EN STOCK',
            String(mr[6] || ''), String(mr[7] || ''),
            qty, '', '', String(mr[4] || '')
          ]);
        });
      }
      if (movRows.length && movSh) {
        movSh.getRange(movSh.getLastRow() + 1, 1, movRows.length, HEADERS.MOVIMIENTOS_STOCK.length).setValues(movRows);
      }

      // Si vino de RECHAZO_ENTREGA, restar CANT_DESCONTADA en VENTAS_DETALLE para evitar doble devolución si luego se cancela
      const detSh = ss.getSheetByName(SHEET_NAMES.VENTAS_DETALLE);
      const rejections = matchedRows.filter(function (mr) { return String(mr[5] || '').trim().toUpperCase() === 'RECHAZO_ENTREGA'; });
      if (detSh && detSh.getLastRow() > 1 && rejections.length) {
        const detCols = HEADERS.VENTAS_DETALLE.length;
        const detLast = detSh.getLastRow();
        const detData = detSh.getRange(2, 1, detLast - 1, Math.max(detCols, detSh.getLastColumn())).getValues();
        let detChanged = false;
        rejections.forEach(function (mr) {
          const sId = String(mr[2] || '').trim();
          const eanStr = String(mr[6] || '').trim();
          const prodStr = String(mr[7] || '').trim();
          let rem = Math.max(0, Math.round(toNum_(mr[8])));
          for (let d = 0; d < detData.length && rem > 0; d++) {
            if (String(detData[d][0] || '').trim() !== sId) continue;
            const dEan = String(detData[d][3] || '').trim();
            const dProd = String(detData[d][4] || '').trim();
            if (eanStr ? (dEan !== eanStr) : (dProd !== prodStr)) continue;
            const curDesc = Math.max(0, Math.round(toNum_(detData[d][10])));
            if (curDesc <= 0) continue;
            const sub = Math.min(curDesc, rem);
            detData[d][10] = curDesc - sub;
            rem -= sub;
            detChanged = true;
          }
        });
        if (detChanged) {
          const paddedDet = detData.map(function (r) {
            const out = [];
            for (let c = 0; c < detCols; c++) out.push(r[c] !== undefined ? r[c] : '');
            return out;
          });
          detSh.getRange(2, 1, paddedDet.length, detCols).setValues(paddedDet);
        }
      }
    }

    return {
      ok: true,
      updated: matchedRows.map(function (mr) {
        return {
          id: String(mr[0] || '').trim(),
          estadoStock: String(mr[13] || '').trim(),
          fechaConfirmacion: String(mr[14] || '').trim(),
          confirmadoPor: String(mr[15] || '').trim(),
          stockActualizadoWeb: String(mr[16] || '').trim()
        };
      })
    };
  } finally {
    lock.releaseLock();
  }
}

function handleActivatePreventaOrder_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const saleId = String(body.saleId || '').trim();
    if (!saleId) throw new Error('Falta ID de venta.');

    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const rowIdx = findVentaRowIndex_(ventasSh, saleId);
    if (rowIdx < 2) throw new Error('No se encontró la venta ' + saleId + '.');

    const row = ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).getValues()[0];
    const codigo = String(row[3] || '').trim();
    const clienteName = String(row[4] || '').trim();
    const total = round2_(row[7]);
    const pagado = round2_(row[8]);
    const saldoAnterior = Math.max(0, round2_(row[20]));
    const saldoVenta = Math.max(0, round2_(total + saldoAnterior - pagado));
    const estado = saldoVenta <= 0 ? 'PAGADO' : (pagado > 0 ? 'PARCIAL' : 'PENDIENTE');

    row[12] = estado;
    row[14] = 'PARA_ARMAR';
    ventasSh.getRange(rowIdx, 1, 1, HEADERS.VENTAS.length).setValues([row]);

    const clientBalance = findClientBalance_(ss, codigo, clienteName);
    return {
      ok: true,
      saleId: saleId,
      estadoDeposito: 'PARA_ARMAR',
      estado: estado,
      saldoVenta: saldoVenta,
      clientBalance: clientBalance
    };
  } finally {
    lock.releaseLock();
  }
}

function handleMergeOrders_(body) {
  const rawActorRole = String(body.actorRole || '').trim().toLowerCase();
  if (rawActorRole && rawActorRole !== 'admin' && rawActorRole !== 'deposito' && rawActorRole !== 'depósito') {
    throw new Error('Acción permitida solo para Administrador o Depósito.');
  }

  const rawTargetSaleId = String(body.targetSaleId || '').trim();
  const absorbSaleIds = normalizeUniqueIdList_(body.absorbSaleIds);
  const portalOrderIds = normalizeUniqueIdList_(body.portalOrderIds);
  const missingIds = normalizeUniqueIdList_(body.missingIds);
  const absorbSet = {};
  absorbSaleIds.forEach(function (id) { absorbSet[id] = true; });

  if (rawTargetSaleId && absorbSet[rawTargetSaleId]) {
    throw new Error('El pedido destino no puede estar incluido en los pedidos a absorber.');
  }
  if (rawTargetSaleId && rawTargetSaleId.toUpperCase().indexOf('D-') === 0) {
    throw new Error('No se pueden unificar ajustes de deuda manual (' + rawTargetSaleId + ').');
  }
  absorbSaleIds.forEach(function (id) {
    if (id.toUpperCase().indexOf('D-') === 0) {
      throw new Error('No se pueden unificar ajustes de deuda manual (' + id + ').');
    }
  });

  const clientInput = body.client || {};
  const clienteName = String(clientInput.cliente || '').trim();
  if (!clienteName) throw new Error('Falta seleccionar el cliente.');

  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw new Error('El pedido unificado no tiene productos.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const now = new Date();
    const fecha = formatDate_(ss, now);
    const codigo = ensureClientCodigoOnSheet_(info.clientsSh, info.headerRow, clientInput);
    const finalTargetSaleId = rawTargetSaleId || makeId_(ss, 'V', now);

    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const existingVentas = readNonEmptySheetRows_(ventasSh, HEADERS.VENTAS.length);
    const keptVentasRows = [];
    let targetExistingRow = null;
    let targetKeepIdx = -1;
    const foundAbsorb = {};
    let combinedPagado = 0;
    let anyFacturaA = isTruthyFlag_(body.facturaAHecha);

    existingVentas.forEach(function (r) {
      const id = String(r[0] || '').trim();
      const isTarget = Boolean(rawTargetSaleId && id === rawTargetSaleId);
      const isAbsorb = Boolean(id && absorbSet[id]);
      if (isTarget || isAbsorb) {
        if (isManualDebtRow_({ ID_VENTA: r[0], CATALOGO: r[2], ESTADO_DEPOSITO: r[14] })) {
          throw new Error('No se pueden unificar ajustes de deuda manual (' + id + ').');
        }
        const stVenta = String(r[12] || '').trim().toUpperCase();
        const stDep = String(r[14] || '').trim().toUpperCase();
        if (stVenta === 'CANCELADO' || stDep === 'CANCELADO') {
          throw new Error('No se puede unificar un pedido cancelado (' + id + ').');
        }
        combinedPagado = round2_(combinedPagado + Math.max(0, round2_(r[8])));
        if (isTruthyFlag_(r[23])) anyFacturaA = true;
        if (isTarget) {
          targetExistingRow = r;
          targetKeepIdx = keptVentasRows.length;
          keptVentasRows.push(r);
        } else {
          foundAbsorb[id] = true;
        }
        return;
      }
      keptVentasRows.push(r);
    });

    if (rawTargetSaleId && !targetExistingRow) {
      throw new Error('No se encontró el pedido destino ' + rawTargetSaleId + '.');
    }
    absorbSaleIds.forEach(function (id) {
      if (!foundAbsorb[id]) {
        throw new Error('No se encontró el pedido a unificar ' + id + '.');
      }
    });

    const subtotal = round2_(body.subtotal);
    const descBulto = round2_(body.descBulto !== undefined ? body.descBulto : body.totalSavings);
    const devs = Array.isArray(body.devoluciones) ? body.devoluciones : [];
    const totalDevoluciones = round2_(body.totalDevoluciones);
    const total = round2_(body.total);
    const saldoAnterior = Math.max(0, round2_(body.saldoAnterior));
    const saldoAnteriorDesc = saldoAnterior > 0
      ? (String(body.saldoAnteriorDesc || '').trim() || 'SALDO ANTERIOR')
      : '';
    const saldoVenta = Math.max(0, round2_(total + saldoAnterior - combinedPagado));
    const estado = saldoVenta <= 0 ? 'PAGADO' : (combinedPagado > 0 ? 'PARCIAL' : 'PENDIENTE');

    const rawDep = String(body.estadoDeposito || 'PARA_ARMAR').trim().toUpperCase();
    const estadoDeposito = (rawDep === 'EN_ESPERA' || rawDep === 'LISTO') ? rawDep : 'PARA_ARMAR';
    const targetFecha = targetExistingRow ? (formatSheetDateVal_(ss, targetExistingRow[1]) || fecha) : fecha;
    const catalogo = String(body.catalogName || body.catalogo || (targetExistingRow ? targetExistingRow[2] : '') || 'COMPLETO').trim();
    const condicion = String(body.condicion || (saldoVenta <= 0 ? 'CONTADO' : (combinedPagado > 0 ? 'PARCIAL' : 'CUENTA CORRIENTE'))).trim();
    const medioPago = String(body.medioPago || (targetExistingRow ? targetExistingRow[11] : '') || (combinedPagado > 0 ? 'Mixto' : 'Cuenta Corriente')).trim();
    const nota = body.nota !== undefined
      ? String(body.nota || '').trim()
      : (targetExistingRow ? String(targetExistingRow[13] || '').trim() : '');
    const fechaArmado = estadoDeposito === 'LISTO'
      ? ((targetExistingRow && formatSheetDateVal_(ss, targetExistingRow[15])) || fecha)
      : '';
    const fechaEntrega = targetExistingRow ? (formatSheetDateVal_(ss, targetExistingRow[16]) || '') : '';
    const fechaCobroAcordada = targetExistingRow ? (formatSheetDateVal_(ss, targetExistingRow[17]) || '') : '';
    const vendedor = body.vendedor !== undefined
      ? String(body.vendedor || '').trim()
      : (targetExistingRow ? String(targetExistingRow[22] || '').trim() : '');
    const codCell = /^\d+$/.test(codigo) ? Number(codigo) : codigo;

    const mergedVentaRow = [
      finalTargetSaleId,
      targetFecha,
      catalogo,
      codCell,
      clienteName,
      subtotal,
      descBulto,
      total,
      combinedPagado,
      saldoVenta,
      condicion,
      medioPago,
      estado,
      nota,
      estadoDeposito,
      fechaArmado,
      fechaEntrega,
      fechaCobroAcordada,
      JSON.stringify(devs),
      totalDevoluciones,
      saldoAnterior,
      saldoAnteriorDesc,
      vendedor,
      anyFacturaA ? 'SI' : '',
      targetExistingRow ? (targetExistingRow[24] || '') : '',
      targetExistingRow ? (targetExistingRow[25] || '') : '',
      targetExistingRow ? (targetExistingRow[26] || '') : '',
      targetExistingRow ? (targetExistingRow[27] || '') : ''
    ];

    if (targetKeepIdx >= 0) {
      keptVentasRows[targetKeepIdx] = mergedVentaRow;
    } else {
      keptVentasRows.push(mergedVentaRow);
    }
    rewriteSheetRows_(ventasSh, HEADERS.VENTAS.length, keptVentasRows);

    const detSh = ss.getSheetByName(SHEET_NAMES.VENTAS_DETALLE);
    const existingDet = readNonEmptySheetRows_(detSh, HEADERS.VENTAS_DETALLE.length);
    const keptDetRows = existingDet.filter(function (r) {
      const id = String(r[0] || '').trim();
      return id !== finalTargetSaleId && !absorbSet[id];
    });
    const newDetRows = items.map(function (it) {
      const cantPed = (it.cantPedida !== undefined && it.cantPedida !== null && String(it.cantPedida).trim() !== '')
        ? toNum_(it.cantPedida)
        : toNum_(it.cantidad);
      const cantArm = (it.cantArmada !== undefined && it.cantArmada !== null && String(it.cantArmada).trim() !== '')
        ? toNum_(it.cantArmada)
        : 0;
      const cantDesc = (it.cantDescontada !== undefined && it.cantDescontada !== null && String(it.cantDescontada).trim() !== '')
        ? toNum_(it.cantDescontada)
        : 0;
      const colCantidad = cantArm > 0
        ? cantArm
        : (cantPed > 0 ? cantPed : toNum_(it.cantidad));
      return [
        finalTargetSaleId,
        targetFecha,
        String(it.catalogo || catalogo),
        String(it.ean || '').trim(),
        String(it.descripcion || it.name || '').trim(),
        colCantidad,
        round2_(it.precioUnitario),
        round2_(it.total),
        cantPed,
        cantArm,
        cantDesc
      ];
    });
    rewriteSheetRows_(detSh, HEADERS.VENTAS_DETALLE.length, keptDetRows.concat(newDetRows));

    if (absorbSaleIds.length) {
      const cobSh = ss.getSheetByName(SHEET_NAMES.COBROS);
      const cobRows = readNonEmptySheetRows_(cobSh, HEADERS.COBROS.length);
      let cobChanged = false;
      cobRows.forEach(function (r) {
        const idVenta = String(r[4] || '').trim();
        if (!absorbSet[idVenta]) return;
        r[2] = codCell;
        r[3] = clienteName;
        r[4] = finalTargetSaleId;
        const prevNota = String(r[7] || '').trim();
        r[7] = (prevNota + ' (unificado en ' + finalTargetSaleId + ')').trim();
        cobChanged = true;
      });
      if (cobChanged) {
        rewriteSheetRows_(cobSh, HEADERS.COBROS.length, cobRows);
      }
    }

    const resolvedMissingIds = [];
    if (absorbSaleIds.length || missingIds.length) {
      const faltSh = ss.getSheetByName(SHEET_NAMES.FALTANTES);
      const faltRows = readNonEmptySheetRows_(faltSh, HEADERS.FALTANTES.length);
      const missingSet = {};
      missingIds.forEach(function (id) { missingSet[id] = true; });
      let faltChanged = false;
      faltRows.forEach(function (r) {
        const fid = String(r[0] || '').trim();
        const origId = String(r[2] || '').trim();
        const destId = String(r[15] || '').trim();
        if (origId && absorbSet[origId]) {
          r[2] = finalTargetSaleId;
          faltChanged = true;
        }
        if (destId && absorbSet[destId]) {
          r[15] = finalTargetSaleId;
          faltChanged = true;
        }
        if (fid && missingSet[fid]) {
          r[13] = 'EN_PEDIDO';
          r[14] = fecha;
          r[15] = finalTargetSaleId;
          resolvedMissingIds.push(fid);
          faltChanged = true;
        }
      });
      if (faltChanged) {
        rewriteSheetRows_(faltSh, HEADERS.FALTANTES.length, faltRows);
      }
    }

    if (absorbSaleIds.length) {
      const devSh = ss.getSheetByName(SHEET_NAMES.DEVOLUCIONES);
      const devRows = readNonEmptySheetRows_(devSh, HEADERS.DEVOLUCIONES.length);
      let devChanged = false;
      devRows.forEach(function (r) {
        const idVenta = String(r[2] || '').trim();
        if (idVenta && absorbSet[idVenta]) {
          r[2] = finalTargetSaleId;
          devChanged = true;
        }
      });
      if (devChanged) {
        rewriteSheetRows_(devSh, HEADERS.DEVOLUCIONES.length, devRows);
      }
    }

    const resolvedPortalIds = [];
    if (portalOrderIds.length) {
      const portalSet = {};
      portalOrderIds.forEach(function (id) { portalSet[id] = true; });
      const store = readClientOrdersStore_(ss);
      let storeDirty = false;
      (store.orders || []).forEach(function (ord) {
        const pid = String(ord && ord.portalOrderId || '').trim();
        if (!pid || !portalSet[pid]) return;
        ord.status = 'CONFIRMADO';
        ord.saleId = finalTargetSaleId;
        ord.confirmedAt = fecha;
        ord.confirmedBy = String(body.confirmedBy || 'Depósito').trim() || 'Depósito';
        ord.confirmedRole = String(body.confirmedRole || '').trim();
        ord.confirmNote = 'Unificado en pedido ' + finalTargetSaleId;
        ord.rejectReason = '';
        resolvedPortalIds.push(pid);
        storeDirty = true;
      });
      if (storeDirty) {
        writeClientOrdersStore_(ss, store);
      }
    }

    return {
      ok: true,
      targetSaleId: finalTargetSaleId,
      absorbedSaleIds: absorbSaleIds,
      resolvedPortalIds: resolvedPortalIds,
      resolvedMissingIds: resolvedMissingIds,
      clientBalance: findClientBalance_(ss, codigo, clienteName)
    };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteOrders_(body) {
  if (String(body.actorRole || '').trim().toLowerCase() !== 'admin') {
    throw new Error('Acción exclusiva de Administrador.');
  }

  const saleIds = normalizeUniqueIdList_(body.saleIds, body.saleId);
  if (!saleIds.length) throw new Error('Faltan IDs de pedidos a eliminar.');
  const saleIdSet = {};
  saleIds.forEach(function (id) { saleIdSet[id] = true; });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;
    const fecha = formatDate_(ss, new Date());

    const ventasSh = ss.getSheetByName(SHEET_NAMES.VENTAS);
    const ventasRows = readNonEmptySheetRows_(ventasSh, HEADERS.VENTAS.length);
    const keptVentas = [];
    const deletedSaleIds = [];
    const saleClientMap = {};
    ventasRows.forEach(function (r) {
      const id = String(r[0] || '').trim();
      if (id && saleIdSet[id]) {
        deletedSaleIds.push(id);
        saleClientMap[id] = String(r[4] || '').trim();
        return;
      }
      keptVentas.push(r);
    });
    if (deletedSaleIds.length) {
      rewriteSheetRows_(ventasSh, HEADERS.VENTAS.length, keptVentas);
    }

    removeSheetRowsByIdSet_(ss.getSheetByName(SHEET_NAMES.VENTAS_DETALLE), HEADERS.VENTAS_DETALLE.length, 0, saleIdSet);

    if (body.deleteLinkedCobros !== false) {
      removeSheetRowsByIdSet_(ss.getSheetByName(SHEET_NAMES.COBROS), HEADERS.COBROS.length, 4, saleIdSet);
    }

    if (body.deleteLinkedRecords !== false) {
      removeSheetRowsByIdSet_(ss.getSheetByName(SHEET_NAMES.FALTANTES), HEADERS.FALTANTES.length, 2, saleIdSet);
      removeSheetRowsByIdSet_(ss.getSheetByName(SHEET_NAMES.DEVOLUCIONES), HEADERS.DEVOLUCIONES.length, 2, saleIdSet);
    }

    const stockAdj = Array.isArray(body.stockAdjustments) ? body.stockAdjustments : [];
    if (stockAdj.length) {
      const movSh = ss.getSheetByName(SHEET_NAMES.MOVIMIENTOS_STOCK);
      const fallbackRef = deletedSaleIds.length === 1 ? deletedSaleIds[0] : (deletedSaleIds.join(',') || saleIds.join(','));
      const movRows = stockAdj.map(function (d) {
        const refId = String(d.saleId || fallbackRef);
        const cli = String(d.cliente || (d.saleId && saleClientMap[String(d.saleId).trim()]) || '');
        const qtyVal = Math.abs(toNum_(d.delta !== undefined ? d.delta : d.qty));
        return [
          fecha, 'ELIMINACION_PEDIDO', refId, 'EN STOCK',
          String(d.ean || ''), String(d.name || ''),
          qtyVal, toNum_(d.prevStock), toNum_(d.newStock),
          cli
        ];
      });
      if (movSh) {
        movSh.getRange(movSh.getLastRow() + 1, 1, movRows.length, HEADERS.MOVIMIENTOS_STOCK.length).setValues(movRows);
      }
      updateStockActualRows_(ss.getSheetByName(SHEET_NAMES.STOCK_ACTUAL), stockAdj, fecha);
    }

    const clientsPayload = getClientsPayload_(ss);
    return {
      ok: true,
      deletedCount: deletedSaleIds.length,
      deletedSaleIds: deletedSaleIds,
      clients: clientsPayload.clients,
      summary: clientsPayload.summary
    };
  } finally {
    lock.releaseLock();
  }
}

function handlePurgeDepositoHistory_(body) {
  if (String(body.actorRole || '').trim().toLowerCase() !== 'admin') {
    throw new Error('Acción exclusiva de Administrador.');
  }

  const saleIds = normalizeUniqueIdList_(body.saleIds);
  const portalOrderIds = normalizeUniqueIdList_(body.portalOrderIds);
  const missingIds = normalizeUniqueIdList_(body.missingIds);
  const returnIds = normalizeUniqueIdList_(body.returnIds);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const info = ensureSheets_(false);
    const ss = info.ss;

    let deletedSales = 0;
    if (saleIds.length) {
      const saleIdSet = {};
      saleIds.forEach(function (id) { saleIdSet[id] = true; });
      const removedSales = removeSheetRowsByIdSet_(ss.getSheetByName(SHEET_NAMES.VENTAS), HEADERS.VENTAS.length, 0, saleIdSet);
      deletedSales = removedSales.length;
      removeSheetRowsByIdSet_(ss.getSheetByName(SHEET_NAMES.VENTAS_DETALLE), HEADERS.VENTAS_DETALLE.length, 0, saleIdSet);
      if (body.deleteLinkedCobros !== false) {
        removeSheetRowsByIdSet_(ss.getSheetByName(SHEET_NAMES.COBROS), HEADERS.COBROS.length, 4, saleIdSet);
      }
    }

    let deletedPortal = 0;
    if (portalOrderIds.length) {
      const portalSet = {};
      portalOrderIds.forEach(function (id) { portalSet[id] = true; });
      const store = readClientOrdersStore_(ss);
      const beforeCount = (store.orders || []).length;
      store.orders = (store.orders || []).filter(function (o) {
        const pid = String(o && o.portalOrderId || '').trim();
        return !pid || !portalSet[pid];
      });
      deletedPortal = beforeCount - store.orders.length;
      if (deletedPortal > 0) {
        writeClientOrdersStore_(ss, store);
      }
    }

    let deletedMissing = 0;
    if (missingIds.length) {
      const missingSet = {};
      missingIds.forEach(function (id) { missingSet[id] = true; });
      deletedMissing = removeSheetRowsByIdSet_(ss.getSheetByName(SHEET_NAMES.FALTANTES), HEADERS.FALTANTES.length, 0, missingSet).length;
    }

    let deletedReturns = 0;
    if (returnIds.length) {
      const returnSet = {};
      returnIds.forEach(function (id) { returnSet[id] = true; });
      deletedReturns = removeSheetRowsByIdSet_(ss.getSheetByName(SHEET_NAMES.DEVOLUCIONES), HEADERS.DEVOLUCIONES.length, 0, returnSet).length;
    }

    const clientsPayload = getClientsPayload_(ss);
    return {
      ok: true,
      deletedSales: deletedSales,
      deletedPortal: deletedPortal,
      deletedMissing: deletedMissing,
      deletedReturns: deletedReturns,
      clients: clientsPayload.clients,
      summary: clientsPayload.summary
    };
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    checkAuth_(p.apiKey || '');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (p.action === 'getClients') return jsonOut_(handleGetClients_(ss));
    if (p.action === 'getClientLedger') return jsonOut_(handleGetClientLedger_(ss, p));
    if (p.action === 'getOrders') return jsonOut_(handleGetOrders_(ss));
    if (p.action === 'getClientPortalOrders') return jsonOut_(handleGetClientPortalOrders_(ss));
    if (p.action === 'getMissingItems') return jsonOut_(handleGetMissingItems_(ss));
    if (p.action === 'getReturns') return jsonOut_(handleGetReturns_(ss));
    if (p.action === 'getReportsData') return jsonOut_(handleGetReportsData_(ss));
    return jsonOut_({
      ok: true,
      spreadsheetName: ss.getName(),
      sheets: ss.getSheets().map(function (s) { return s.getName(); })
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || 'ping');
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'portalSubmitOrder') return jsonOut_(handlePortalSubmitOrder_(ss, body));
    if (action === 'portalGetAccount') return jsonOut_(handlePortalGetAccount_(ss, body));

    checkAuth_(body.apiKey);

    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        spreadsheetName: ss.getName(),
        sheets: ss.getSheets().map(function (s) { return s.getName(); })
      });
    }
    if (action === 'setupSheets') return jsonOut_(setupSheets());
    if (action === 'getClients') return jsonOut_(handleGetClients_(ss));
    if (action === 'getClientLedger') return jsonOut_(handleGetClientLedger_(ss, body));
    if (action === 'createClient') return jsonOut_(handleCreateClient_(body));
    if (action === 'updateClientFiscal') return jsonOut_(handleUpdateClientFiscal_(body));
    if (action === 'registerSale') return jsonOut_(handleRegisterSale_(body));
    if (action === 'registerPayment') return jsonOut_(handleRegisterPayment_(body));
    if (action === 'registerDebt') return jsonOut_(handleRegisterDebt_(body));
    if (action === 'syncStockSnapshot') return jsonOut_(handleSyncStockSnapshot_(body));
    if (action === 'getOrders') return jsonOut_(handleGetOrders_(ss));
    if (action === 'getClientPortalOrders') return jsonOut_(handleGetClientPortalOrders_(ss));
    if (action === 'confirmClientPortalOrder') return jsonOut_(handleConfirmClientPortalOrder_(ss, body));
    if (action === 'rejectClientPortalOrder') return jsonOut_(handleRejectClientPortalOrder_(ss, body));
    if (action === 'getReportsData') return jsonOut_(handleGetReportsData_(ss));
    if (action === 'saveOrderPacking') return jsonOut_(handleSaveOrderPacking_(body));
    if (action === 'confirmDelivery') return jsonOut_(handleConfirmDelivery_(body));
    if (action === 'reopenOrderToPacking') return jsonOut_(handleReopenOrder_(body));
    if (action === 'setOrderFacturaA') return jsonOut_(handleSetOrderFacturaA_(body));
    if (action === 'changeOrderClient') return jsonOut_(handleChangeOrderClient_(body));
    if (action === 'getMissingItems') return jsonOut_(handleGetMissingItems_(ss));
    if (action === 'updateMissingStatus') return jsonOut_(handleUpdateMissingStatus_(body));
    if (action === 'assignOrderRoute') return jsonOut_(handleAssignOrderRoute_(body));
    if (action === 'getReturns') return jsonOut_(handleGetReturns_(ss));
    if (action === 'confirmReturnRestock') return jsonOut_(handleConfirmReturnRestock_(body));
    if (action === 'activatePreventaOrder') return jsonOut_(handleActivatePreventaOrder_(body));
    if (action === 'cancelOrder') return jsonOut_(handleCancelOrder_(body));
    if (action === 'mergeOrders') return jsonOut_(handleMergeOrders_(body));
    if (action === 'deleteOrders') return jsonOut_(handleDeleteOrders_(body));
    if (action === 'purgeDepositoHistory') return jsonOut_(handlePurgeDepositoHistory_(body));

    throw new Error('Acción desconocida: ' + action);
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}
