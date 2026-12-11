/* SAFP · lógica de la aplicación (Supabase Auth + Postgres + Storage) */
(() => {
'use strict';
const cfg = window.EDUTEC_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => new Date().toLocaleDateString('en-CA');
const cop = n => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);
const num = n => new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(n || 0);
const SEDES = ['Bello', 'Envigado', 'Medellín', 'Marinilla'], OFERTAS = ['Abierta (Noche)', 'Colegios (Entre semana)', 'Colegios Fin de Semana', 'Convenios (Colegios)'], SEMESTRES = ['I', 'II'];
const COL = ['#1A62D6', '#1CB5E8', '#0A2540', '#FFC857', '#2BA08A', '#8B7CF6'];
const ROLES = { coordinador: 'Coordinador', admin_financiero: 'Coordinador administrativo y financiero', docente: 'Docente', practica: 'Docente de práctica', jefe: 'Jefe de la Unidad', admin: 'Administrador del sistema', pendiente: 'Sin rol asignado' };

if (new URLSearchParams(location.search).get('vista') === 'reportar') { location.replace('reportar'); return; }
if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes('TU-PROYECTO') || !window.supabase) {
  $('#setup').classList.remove('hidden');
  return;
}
const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
const POLITICA = {
  version: 'v1',
  titulo: 'Autorización para el tratamiento de datos personales',
  texto: [
    'TEXTO DE EJEMPLO: debe ser revisado y aprobado por el área jurídica de la institución antes de usarse con datos reales.',
    'Responsable del tratamiento: [NOMBRE DE LA INSTITUCIÓN], contacto: [CORREO DE CONTACTO].',
    'Finalidad: gestionar el seguimiento académico, la práctica empresarial y los reportes institucionales de los programas técnicos laborales.',
    'Tus datos de salud o de casos especiales son datos sensibles: solo los ve el personal autorizado y tu autorización para su tratamiento es voluntaria.',
    'Derechos (Ley 1581 de 2012): conocer, actualizar, rectificar y solicitar la supresión de tus datos, y revocar esta autorización, escribiendo al contacto indicado.'
  ]
};
const state = { user: null, perfil: null, est: null, view: null, periodo: String(new Date().getFullYear()) };

/* ---------- utilidades ---------- */
function toast(msg, err) {
  const d = document.createElement('div'); d.textContent = msg; if (err) d.className = 'err';
  $('#toast').appendChild(d); setTimeout(() => d.remove(), 5000);
}
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
const one = v => Array.isArray(v) ? v[0] : v;
const opts = (arr, sel) => arr.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`; }).join('');
const tag = (t) => { const c = { Aprobada: 'ok', Pendiente: 'wa', 'En gestión': '', Rechazada: 'er', 'Asistió': 'ok', Tarde: 'wa', Ausente: 'er', Visita: '' }[t] ?? ''; return `<span class="tag ${c}">${esc(t)}</span>`; };
const kpi = (cl, v, l) => `<div class="card kpi ${cl}"><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
function bars(d, max) {
  max = max || Math.max(1, ...d.map(x => x[1]));
  return d.length ? `<div class="bars">${d.map(x => `<div class="bar"><b>${esc(num(x[1]))}</b><i style="height:${Math.max(2, x[1] / max * 100)}%"></i>${esc(x[0])}</div>`).join('')}</div>` : '<div class="empty">Sin datos todavía</div>';
}
function donut(d) {
  const t = d.reduce((a, x) => a + x[1], 0);
  if (!t) return '<div class="empty">Sin datos todavía</div>';
  let a = 0; const g = d.map((x, i) => { const s = a; a += x[1] / t * 100; return `${COL[i % 6]} ${s}% ${a}%`; }).join(',');
  return `<div class="donut"><div class="ring" style="background:conic-gradient(${g})"></div><div class="leg">${d.map((x, i) => `<div><span style="background:${COL[i % 6]}"></span>${esc(x[0])}: <b>${x[1]}</b></div>`).join('')}</div></div>`;
}
const prog = (p, a, b) => `<div class="rw"><span>${a}</span><b>${b}</b></div><div class="pg"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
const table = (h, rows) => rows.length ? `<div class="wrap"><table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>` : '<div class="empty">Aún no hay registros</div>';
const head = (t, s) => `<h1>${esc(t)}</h1><p class="sub">${esc(s || '')}</p>`;
function onForm(box, name, fn) {
  const f = box.querySelector(`[data-form="${name}"]`); if (!f) return;
  f.addEventListener('submit', async e => {
    e.preventDefault(); const b = f.querySelector('button[type=submit]'); b.disabled = true;
    try { await fn(new FormData(f), f); } catch (err) { toast(err.message || String(err), true); } finally { b.disabled = false; }
  });
}
function onAct(box, fn) {
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    b.disabled = true; try { await fn(b.dataset.act, b.dataset, b); } catch (err) { toast(err.message || String(err), true); } finally { b.disabled = false; }
  });
}
function onChange(box, fn) {
  box.addEventListener('change', async e => {
    const s = e.target.closest('[data-chg]'); if (!s) return;
    try { await fn(s.dataset.chg, s.dataset, s.value, s); } catch (err) { toast(err.message || String(err), true); go(state.view); }
  });
}
/* ---- Excel real (.xlsx) sin librerías externas: varias hojas, encabezado con estilo y números como números ---- */
const CRC_T = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipBlob(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  const u16 = v => [v & 255, (v >> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  files.forEach(([n, s]) => {
    const nb = enc.encode(n), d = enc.encode(s), c = crc32(d);
    const lh = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(nb.length), ...u16(0)]);
    parts.push(lh, nb, d);
    cen.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nb);
    off += lh.length + nb.length + d.length;
  });
  const cs = cen.reduce((a, x) => a + x.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cs), ...u32(off), 0, 0]);
  return new Blob([...parts, ...cen, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const xe = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const colL = n => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
function hojaXml(cab, filas) {
  const celda = (v, r, c, st) => {
    if (v === null || v === undefined || v === '') return '';
    const ref = colL(c) + r, s = st ? ` s="${st}"` : '';
    if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
  };
  const anch = cab.map((h, i) => Math.min(48, Math.max(10, String(h).length + 2, ...filas.slice(0, 200).map(r => String(r[i] ?? '').length + 1))));
  const rows = [cab, ...filas].map((r, i) => `<row r="${i + 1}">${r.map((v, c) => celda(v, i + 1, c, i === 0 ? 1 : 0)).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${anch.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData></worksheet>`;
}
function xlsxBlob(hojas) {
  const usados = new Set(), nombres = hojas.map(h => {
    let n = String(h.nombre || 'Datos').replace(/[\\/*?:\[\]]/g, ' ').trim().slice(0, 31) || 'Datos', k = 2, b = n;
    while (usados.has(n.toLowerCase())) { n = b.slice(0, 28) + ' ' + k++; } usados.add(n.toLowerCase()); return n;
  });
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = [
    ['[Content_Types].xml', `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${H}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres.map((n, i) => `<sheet name="${xe(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${H}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B5D3B"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h.cab, h.filas)])
  ];
  return zipBlob(files);
}
function descargarXlsx(nombre, hojas) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(xlsxBlob(hojas));
  a.download = `${safeName(nombre)}_${hoy()}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
/* Todas las exportaciones «Excel» de la plataforma generan un .xlsx real */
function descargarCSV(nombre, cab, filas) { descargarXlsx(nombre, [{ nombre: 'Datos', cab, filas }]); }
function imprimir(titulo, cab, filas) {
  const pa = $('#printarea');
  pa.innerHTML = `<h2>${esc(titulo)}</h2><p>SAFP · ${esc(new Date().toLocaleString('es-CO'))}</p>` + table(cab.map(esc), filas.map(r => r.map(esc)));
  window.addEventListener('afterprint', () => { pa.innerHTML = ''; }, { once: true }); window.print();
}
function parseCSV(text) {
  const first = text.split(/\r?\n/, 1)[0] || '';
  const d = [';', ',', '\t'].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === d) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const exportBar = k => `<div class="tools"><button class="btn g s" data-act="csv" data-k="${k}">Descargar Excel (.xlsx)</button><button class="btn g s" data-act="pdf" data-k="${k}">PDF / Imprimir</button></div>`;
const DS = {
  usuarios: { t: 'Usuarios y roles', cab: ['Nombre', 'Correo', 'Rol', 'Activo', 'Creado'], load: async () => (await q(sb.from('perfiles').select('*').order('email'))).map(u => [u.nombre, u.email, ROLES[u.rol], u.activo ? 'Sí' : 'No', (u.creado || '').slice(0, 10)]) },
  auditoria: { t: 'Auditoría', cab: ['Fecha', 'Quién', 'Cuenta afectada', 'Campo', 'Antes', 'Después'], load: async () => (await q(sb.from('auditoria').select('*').order('cuando', { ascending: false }).limit(5000))).map(a => [new Date(a.cuando).toLocaleString('es-CO'), a.actor_nombre || 'Sistema / SQL', a.objetivo_email, a.campo, a.antes, a.despues]) },
  autorizaciones: { t: 'Autorizaciones de datos', cab: ['Nombre', 'Correo', 'Rol', 'Estado', 'Fecha de aceptación'], load: async () => { const [us, c] = await Promise.all([q(sb.from('perfiles').select('id,nombre,email,rol').order('email')), q(sb.from('consentimientos').select('user_id,aceptado_en').eq('version', POLITICA.version))]); const m = Object.fromEntries(c.map(x => [x.user_id, x.aceptado_en])); return us.map(u => [u.nombre, u.email, ROLES[u.rol], m[u.id] ? 'Aceptada' : 'Pendiente', m[u.id] ? new Date(m[u.id]).toLocaleString('es-CO') : '']); } },
  novedades: { t: 'Novedades reportadas', cab: ['Radicado', 'Reportada', 'Nombre', 'ID UPB', 'Programa', 'Contacto', 'Motivo', 'Desde', 'Hasta', 'Descripción', 'Autoriza datos', 'Estado', 'Respuesta al estudiante'], load: async () => (await q(sb.from('novedades').select('*').order('creado', { ascending: false }).limit(5000))).map(n => [n.radicado, (n.creado || '').slice(0, 10), n.rep_nombre, n.rep_documento, n.rep_programa, n.rep_contacto, n.tipo, n.desde, n.hasta, n.detalle, n.acepta_politica ? 'Sí' : '—', n.estado, n.respuesta]) },
  programas: { t: 'Programas', cab: ['Programa', 'Horas', 'Cupos'], load: async () => (await q(sb.from('programas').select('*').order('nombre'))).map(p => [p.nombre, p.horas, p.cupos]) }
};
function bindExport(box) {
  onAct(box, async (a, d) => {
    if (a !== 'csv' && a !== 'pdf') return;
    const ds = DS[d.k]; const filas = await ds.load();
    if (a === 'csv') descargarCSV(ds.t, ds.cab, filas); else imprimir(ds.t, ds.cab, filas);
  });
}
const safeName = n => n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80);
async function subir(bucket, carpeta, file) {
  if (!file || !file.size) return null;
  if (file.size > 10 * 1024 * 1024) throw new Error('El archivo supera 10 MB.');
  const path = `${carpeta}/${Date.now()}_${safeName(file.name)}`;
  const { error } = await sb.storage.from(bucket).upload(path, file, { upsert: false });
  if (error) throw error; return path;
}
async function descargar(bucket, path) {
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 60);
  if (error) throw error; window.open(data.signedUrl, '_blank', 'noopener');
}

/* ---------- login ---------- */
function msg(t, err) { const m = $('#lmsg'); m.textContent = t; m.className = 'msg' + (err ? ' err' : ''); if (!t) m.classList.add('hidden'); }
function tab(up) { $('#f-in').classList.toggle('hidden', up); $('#f-up').classList.toggle('hidden', !up); $('#tab-in').classList.toggle('on', !up); $('#tab-up').classList.toggle('on', up); msg(''); }
$('#tab-in').onclick = () => tab(false); $('#tab-up').onclick = () => tab(true);
$('#f-in').addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.target), b = e.target.querySelector('button[type=submit]'); b.disabled = true; msg('');
  const { error } = await sb.auth.signInWithPassword({ email: f.get('email').trim(), password: f.get('password') });
  b.disabled = false; if (error) msg(error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : error.message, true);
});
$('#f-up').addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.target), b = e.target.querySelector('button[type=submit]'); b.disabled = true; msg('');
  const { data, error } = await sb.auth.signUp({ email: f.get('email').trim(), password: f.get('password'), options: { data: { nombre: f.get('nombre').trim() } } });
  b.disabled = false;
  if (error) return msg(error.message, true);
  if (!data.session) { tab(false); msg('Cuenta creada. Revisa tu correo para confirmarla y luego ingresa.'); }
});
$('#forgot').onclick = async () => {
  const email = $('#f-in [name=email]').value.trim(); if (!email) return msg('Escribe tu correo arriba y vuelve a pulsar.', true);
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
  msg(error ? error.message : 'Si el correo existe, recibirás un enlace para restablecer la contraseña.', !!error);
};
$('#out').onclick = async () => {
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* si falla la red, se limpia igual en este navegador */ }
  try { Object.keys(localStorage).filter(k => k.startsWith('sb-')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* sin almacenamiento */ }
  cargarSesion(null);
};

/* ---------- sesión ---------- */
async function cargarSesion(session) {
  if (session && state.user && state.user.id === session.user.id && state.perfil) return; // evita recargar al volver a la pestaña
  if (!session) { state.user = state.perfil = state.est = null; $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); return; }
  state.user = session.user;
  try {
    const p = await q(sb.from('perfiles').select('*').eq('id', session.user.id).maybeSingle());
    if (!p || !p.activo) { await sb.auth.signOut(); msg('Tu cuenta está inactiva. Contacta a la coordinación.', true); return; }
    state.perfil = p;
    state.est = null;
    try {
      const c = await q(sb.from('consentimientos').select('id').eq('user_id', p.id).eq('version', POLITICA.version).maybeSingle());
      if (!c && !(await pedirConsentimiento())) return;
    } catch (e) { toast('No se pudo verificar la autorización de datos: ' + e.message, true); }
  } catch (e) { toast('No se pudo cargar tu perfil: ' + e.message, true); return; }
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#who-n').textContent = p_nombre(); $('#who-r').textContent = ROLES[state.perfil.rol]; $('#who-i').textContent = (p_nombre() || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  go(MENU[state.perfil.rol][0][0]);
}
function pedirConsentimiento() {
  return new Promise(res => {
    const g = $('#gate'), ok = $('#gok'), yes = $('#gyes');
    $('#gt').textContent = POLITICA.titulo; $('#gtx').innerHTML = POLITICA.texto.map(t => `<p>${esc(t)}</p>`).join('');
    ok.checked = false; yes.disabled = true; g.classList.remove('hidden');
    ok.onchange = () => { yes.disabled = !ok.checked; };
    yes.onclick = async () => {
      yes.disabled = true;
      const { error } = await sb.from('consentimientos').insert({ user_id: state.user.id, version: POLITICA.version });
      if (error) { toast(error.message, true); yes.disabled = false; return; }
      g.classList.add('hidden'); res(true);
    };
    $('#gno').onclick = async () => { g.classList.add('hidden'); await sb.auth.signOut(); res(false); };
  });
}
const p_nombre = () => state.perfil.nombre || state.perfil.email;
sb.auth.onAuthStateChange((ev, s) => { if (ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') setTimeout(() => cargarSesion(s), 0); });

/* ---------- navegación ---------- */
const MENU = {
  admin: [['sistema', 'Panel del sistema'],
    ['#', 'Acceso y permisos'], ['usuarios', 'Usuarios y roles'], ['auditoria', 'Auditoría'],
    ['#', 'Protección de datos'], ['autorizaciones', 'Autorizaciones de datos'], ['accesos', 'Matriz de acceso'],
    ['#', 'Notificaciones'], ['notif', 'Avisos de novedades'],
    ['#', 'Exportación'], ['exportar', 'Centro de exportación'],
    ['#', 'Integración'], ['importar', 'Importar estudiantes'], ['formulario', 'Formulario de novedades'], ['programas', 'Programas']],
  coordinador: [['dash', 'Panel'],
    ['#', 'Académico'], ['nov_programas', 'Novedades por programa'], ['novedades', 'Novedades'], ['estudiantes', 'Estudiantes'], ['docentes', 'Docentes'], ['cartas', 'Cartas descriptivas'], ['aula', 'Seguimiento en aula'], ['casos', 'Casos especiales'],
    ['#', 'Práctica'], ['pr_panel', 'Panel de práctica'], ['pr_registro', 'Registro por estudiante'], ['pr_bitacora', 'Estado de las prácticas'], ['pr_convenios', 'Convenios'],
    ['#', 'Reportes'], ['reportes', 'Reportes e informes'], ['alertas', 'Alertas'], ['avisos', 'Avisos']],
  admin_financiero: [['finanzas', 'Panel financiero'],
    ['#', 'Ejecución de programas'], ['ejecucion', 'Avance por programa'], ['ej_horas', 'Horas programadas vs dictadas'], ['ej_practica', 'Estado de la práctica'],
    ['#', 'Metas institucionales'], ['metas', 'Tablero de metas'], ['fin_egresados', 'Egresados y empleabilidad'], ['historico', 'Comparativo histórico'],
    ['#', 'Financiero'], ['presupuesto', 'Presupuesto y finanzas'], ['fin_beca', 'Becas, subsidios y descuentos'], ['fin_impacto', 'Impacto de la deserción']],
  docente: [['aula', 'Seguimiento en aula'], ['valoraciones', 'Valoraciones'], ['historial', 'Historial del estudiante'], ['grupo', 'Mi grupo'], ['#', 'Novedades de estudiantes'], ['novedades', 'Novedades de mis programas'], ['avisos', 'Avisos'], ['#', 'Consulta'], ['cartas', 'Cartas descriptivas']],
  practica: [['pr_panel', 'Panel de práctica'], ['pr_registro', 'Registro por estudiante'], ['pr_bitacora', 'Seguimientos (bitácora)'], ['pr_cronograma', 'Cronograma de seguimiento'],
    ['#', 'Evaluación y documentos'], ['pr_eval', 'Evaluación de la práctica'], ['pr_tutor', 'Tutor empresarial'], ['pr_docs', 'Documentos'],
    ['#', 'Convenio y ARL'], ['pr_convenios', 'Convenios'], ['pr_arl', 'Estado de la ARL'],
    ['#', 'Avisos'], ['pr_alertas', 'Alertas de práctica'], ['avisos', 'Avisos'], ['novedades', 'Novedades']],
  jefe: [['dash', 'Panel general'],
    ['#', 'Coordinación académica'], ['nov_programas', 'Novedades por programa'], ['novedades', 'Novedades'], ['estudiantes', 'Estudiantes'], ['docentes', 'Docentes y carga'], ['cartas', 'Cartas descriptivas'],
    ['#', 'Docentes'], ['aula', 'Seguimiento en aula'], ['casos', 'Casos especiales'], ['valoraciones', 'Valoraciones'], ['historial', 'Historial del estudiante'], ['grupo', 'Asistencia por NRC'],
    ['#', 'Práctica'], ['pr_panel', 'Panel de práctica'], ['pr_registro', 'Registro por estudiante'], ['pr_bitacora', 'Seguimientos'], ['pr_cronograma', 'Cronograma'], ['pr_convenios', 'Convenios'], ['pr_arl', 'Estado de la ARL'], ['pr_alertas', 'Alertas de práctica'],
    ['#', 'Administrativo y financiero'], ['finanzas', 'Panel financiero'], ['ejecucion', 'Avance por programa'], ['ej_horas', 'Horas programadas vs dictadas'], ['ej_practica', 'Estado de la práctica'], ['metas', 'Tablero de metas'], ['fin_egresados', 'Egresados y empleabilidad'], ['historico', 'Comparativo histórico'], ['presupuesto', 'Presupuesto y finanzas'], ['fin_beca', 'Becas y descuentos'], ['fin_impacto', 'Impacto de la deserción'],
    ['#', 'Reportes'], ['reportes', 'Reportes e informes'], ['alertas', 'Alertas']],
  pendiente: [['pendiente', 'Cuenta pendiente']]
};
/* Jefe de la Unidad: solo consulta. Se retiran formularios y acciones de escritura (la base de datos tampoco lo permite) */
function soloLectura(box) {
  box.querySelectorAll('form[data-form]').forEach(f => { const c = f.closest('.card'); const n = (c || f).nextElementSibling; (c || f).remove(); if (n && n.tagName === 'BR') n.remove(); });
  const ok = new Set(['ftab', 'csv', 'pdf', 'sop', 'dl', 'ver']);
  box.querySelectorAll('button[data-act]').forEach(b => { if (!ok.has(b.dataset.act)) b.remove(); });
  box.querySelectorAll('[data-chg][data-id]').forEach(e => { e.disabled = true; });
  box.querySelectorAll('textarea').forEach(t => t.disabled = true);
}
async function go(v) {
  state.view = v;
  $('#nav').innerHTML = MENU[state.perfil.rol].map(([k, l]) => k === '#' ? `<div class="navh">${l}</div>` : `<button type="button" data-v="${k}" class="${k === v ? 'on' : ''}">${l}</button>`).join('');
  const cr = $('#crumb'); if (cr) cr.textContent = (MENU[state.perfil.rol].find(x => x[0] === v) || [0, ''])[1] || (v === 'presupuesto' ? 'Presupuesto y finanzas' : '');
  const box = $('#view'); const fresh = box.cloneNode(false); box.replaceWith(fresh); // descarta listeners anteriores
  fresh.innerHTML = '<p class="muted">Cargando…</p>';
  try { await VIEWS[v](fresh); if (state.perfil.rol === 'jefe') soloLectura(fresh); } catch (e) { fresh.innerHTML = `<div class="card"><div class="msg err">No se pudo cargar: ${esc(e.message || e)}</div></div>`; }
}
$('#nav').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) go(b.dataset.v); });

/* ---------- vistas ---------- */
const VIEWS = {};


/* Vinculación de docentes: estado según las fechas del módulo */
function vigencia(a) {
  const h = hoy(); if (!a.fecha_inicio || !a.fecha_fin) return ['Sin fechas', '', null];
  if (h < a.fecha_inicio) return ['Programado', '', Math.round((Date.parse(a.fecha_inicio) - Date.parse(h)) / 864e5)];
  if (h > a.fecha_fin) return ['Finalizado', 'ok', 0];
  const r = Math.round((Date.parse(a.fecha_fin) - Date.parse(h)) / 864e5);
  return [r <= 7 ? 'Por finalizar' : 'En curso', r <= 7 ? 'wa' : 'ok', r];
}
async function datosDocentes() {
  const [asig, docs] = await Promise.all([q(sb.from('asignaciones_docentes').select('*, perfiles(nombre,email), programas(nombre)').order('fecha_inicio', { ascending: false, nullsFirst: false })), q(sb.from('perfiles').select('id,nombre,email').eq('rol', 'docente').eq('activo', true).order('nombre'))]);
  return { asig: asig.map(a => ({ ...a, _doc: one(a.perfiles)?.nombre || one(a.perfiles)?.email || '—', _prog: one(a.programas)?.nombre || '—', _v: vigencia(a) })), docs };
}
const cuenta = (arr, f) => { const m = {}; arr.forEach(x => { const k = f(x) || 'Sin dato'; m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((x, y) => y[1] - x[1]); };
function seccionDocentes({ asig, docs }) {
  const act = asig.filter(a => ['En curso', 'Por finalizar'].includes(a._v[0]));
  const vinc = new Set(asig.map(a => a.docente_id)), sin = docs.filter(d => !vinc.has(d.id));
  const porDoc = {}; act.forEach(a => { porDoc[a._doc] = (porDoc[a._doc] || 0) + 1; });
  const docProg = {}; asig.forEach(a => { (docProg[a._prog] ||= new Set()).add(a.docente_id); });
  const prox = act.filter(a => a._v[0] === 'Por finalizar');
  return `<h2 style="margin:22px 0 10px;font-size:18px">Distribución de docentes</h2>
    <div class="grid">${kpi('', vinc.size, 'Docentes vinculados')}${kpi('c', act.length, 'Módulos en curso')}${kpi('e', prox.length, 'Módulos por finalizar (7 días)')}${kpi('b', sin.length, 'Docentes sin vinculación')}</div>
    <div class="grid g2"><div class="card"><h3>Docentes por programa</h3>${bars(Object.entries(docProg).map(([k, s]) => [k, s.size]))}</div>
      <div class="card"><h3>Módulos en curso por sede</h3>${bars(cuenta(act, a => a.sede))}</div>
      <div class="card"><h3>Módulos en curso por oferta</h3>${donut(cuenta(act, a => a.oferta))}</div>
      <div class="card"><h3>Vinculaciones por año, semestre y periodo</h3>${bars(cuenta(asig, a => [a.anio, a.semestre && 'Sem. ' + a.semestre, a.periodo && 'P' + a.periodo].filter(Boolean).join(' · ')))}</div></div>
    <div class="card"><h3>Módulos en curso</h3>${table(['Docente', 'Programa', 'Módulo', 'Oferta · sede', 'Inicio', 'Fin', 'Estado'], act.sort((x, y) => x._v[2] - y._v[2]).map(a => [`<b>${esc(a._doc)}</b>${porDoc[a._doc] > 1 ? `<br><small class="muted">${porDoc[a._doc]} módulos simultáneos</small>` : ''}`, esc(a._prog), esc(a.modulo || 'Todos'), `${esc(a.oferta || '—')}<br><small class="muted">${esc(a.sede || '')}</small>`, `<span class="nw">${esc(a.fecha_inicio)}</span>`, `<span class="nw">${esc(a.fecha_fin)}</span>`, `<span class="tag ${a._v[1]}">${esc(a._v[0])} · ${a._v[2]} d</span>`]))}</div>
    ${sin.length ? `<div class="card"><h3>Docentes sin vinculación</h3><p class="muted">${sin.map(d => esc(d.nombre || d.email)).join(' · ')}</p></div>` : ''}`;
}

VIEWS.dash = async box => {
  const [est, nov, aula, prac] = await Promise.all([
    q(sb.from('estudiantes').select('id,estado,programas(nombre)')),
    q(sb.from('novedades').select('tipo,estado')),
    q(sb.from('aula').select('asistencia,caso_especial,atencion,memoria,razonamiento')),
    q(sb.from('practicas').select('id,practica_seguimientos(numero,realizada)'))]);
  const dd = await datosDocentes();
  const activos = est.filter(e => e.estado === 'Activo');
  const porProg = {}; activos.forEach(e => { const n = one(e.programas)?.nombre || 'Sin programa'; porProg[n] = (porProg[n] || 0) + 1; });
  const tipos = [...new Set(nov.map(n => n.tipo))].map(t => [t, nov.filter(n => n.tipo === t).length]);
  const av = k => aula.length ? aula.reduce((a, x) => a + (x[k] || 0), 0) / aula.length : 0;
  const asist = aula.length ? aula.filter(a => a.asistencia === 'Asistió').length / aula.length * 100 : 0;
  box.innerHTML = head('Panel de coordinación', 'Resumen general de la unidad') +
    `<div class="grid">${kpi('', activos.length, 'Estudiantes activos')}${kpi('b', nov.filter(n => n.estado === 'Pendiente').length, 'Novedades pendientes')}${kpi('c', aula.filter(a => a.caso_especial !== 'Ninguno').length, 'Casos especiales registrados')}${kpi('e', prac.length, 'Prácticas asignadas')}</div>
    <div class="grid g2"><div class="card"><h3>Novedades por motivo</h3>${bars(tipos)}</div><div class="card"><h3>Estudiantes por programa</h3>${donut(Object.entries(porProg))}</div>
    <div class="card"><h3>Procesos cognitivos (promedio sobre 5)</h3>${bars([['Atención', +av('atencion').toFixed(1)], ['Memoria', +av('memoria').toFixed(1)], ['Razonamiento', +av('razonamiento').toFixed(1)]], 5)}<p class="muted">Asistencia en clase: <b>${num(asist)}%</b></p></div>
    <div class="card"><h3>Seguimientos de práctica realizados</h3>${prac.length ? bars([1, 2, 3, 4, 5].map(n => ['Seg. ' + n, prac.filter(p => (p.practica_seguimientos || []).some(x => x.numero === n && x.realizada)).length]), prac.length) + `<p class="muted">${prac.length} prácticas registradas</p>` : '<div class="empty">Sin prácticas</div>'}</div></div>` + seccionDocentes(dd);
};

VIEWS.novedades = async box => {
  const [all, pf, progs] = await Promise.all([q(sb.from('novedades').select('*').order('creado', { ascending: false }).limit(500)), q(sb.from('perfiles').select('id,nombre,email')), q(sb.from('programas').select('nombre').order('nombre'))]);
  const quien = Object.fromEntries(pf.map(p => [p.id, p.nombre || p.email]));
  const rol = state.perfil.rol, puede = rol === 'coordinador' || rol === 'docente', doc = rol === 'docente';
  const fp = state.nfp || '', fe = state.nfe || '';
  const rows = all.filter(n => (!fp || n.rep_programa === fp) && (!fe || n.estado === fe));
  const dias = n => Math.floor((Date.now() - new Date(n.creado)) / 864e5);
  box.innerHTML = head(doc ? 'Novedades de mis programas' : 'Novedades reportadas', doc ? 'Responde a tus estudiantes: el estado y tu mensaje los verán al consultar su radicado' : 'Supervisión: revisa el avance por programa e interviene cuando haga falta') +
    `<div class="grid">${kpi('e', all.filter(n => n.estado === 'Pendiente').length, 'Pendientes')}${kpi('', all.filter(n => n.estado === 'En gestión').length, 'En gestión')}${kpi('c', all.filter(n => n.estado === 'Aprobada').length, 'Aprobadas')}${kpi('b', all.filter(n => n.estado === 'Rechazada').length, 'Rechazadas')}</div>
    ${doc && !all.length ? '<div class="msg">No hay novedades de tus programas. Si esperabas verlas, pide a la coordinación que te vincule a tu programa (Docentes → Vincular docente).</div>' : ''}
    <div class="card"><div class="filt"><label>Programa<select data-chg="nfp"><option value="">Todos</option>${opts([...new Set([...progs.map(p => p.nombre), ...all.map(n => n.rep_programa).filter(Boolean)])], fp)}</select></label><label>Estado<select data-chg="nfe"><option value="">Todos</option>${opts(['Pendiente', 'En gestión', 'Aprobada', 'Rechazada'], fe)}</select></label>${exportBar('novedades')}</div>
    ${table(['Estudiante', 'Radicado y motivo', 'Fechas', 'Descripción', 'Soporte', 'Estado y trazabilidad', 'Respuesta al estudiante'], rows.map(n => [
      `<b>${esc(n.rep_nombre)}</b><br><small class="muted">ID UPB ${esc(n.rep_documento)}${n.rep_programa ? ' · ' + esc(n.rep_programa) : ''}<br>${esc(n.rep_contacto || '')}</small><br>${n.estudiante_id ? '<span class="tag ok">En matrícula</span>' : '<span class="tag wa">No está en matrícula</span>'}`,
      `<b>${esc(n.radicado)}</b><br>${tag(n.tipo)}`, `${n.desde ? esc(n.desde) + (n.hasta && n.hasta !== n.desde ? ' → ' + esc(n.hasta) : '') : '—'}<br><small class="muted">Reportada ${esc((n.creado || '').slice(0, 10))}</small>`, esc(n.detalle),
      n.soporte ? `<button class="btn g s" data-act="sop" data-p="${esc(n.soporte)}">Ver</button>` : '—',
      tag(n.estado) + (n.estado === 'Pendiente' || n.estado === 'En gestión' ? `<br><small class="${n.estado === 'Pendiente' && dias(n) >= 3 ? 'tag er' : 'muted'}">${dias(n) === 0 ? 'Hoy' : 'Hace ' + dias(n) + ' d'}</small>` : '') + (n.resuelto_en ? `<br><small class="muted">${esc(quien[n.resuelto_por] || '')} · ${esc(new Date(n.resuelto_en).toLocaleString('es-CO'))}</small>` : ''),
      puede ? `<textarea class="rsp" data-id="${n.id}" rows="2" maxlength="500" placeholder="Mensaje que verá el estudiante al consultar su radicado" aria-label="Respuesta para ${esc(n.rep_nombre)}">${esc(n.respuesta || '')}</textarea><div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">${[['En gestión', 'g'], ['Aprobada', ''], ['Rechazada', 'g']].filter(([e]) => e !== n.estado).map(([e, c]) => `<button class="btn ${c} s" data-act="res" data-id="${n.id}" data-e="${e}">${e === 'Aprobada' ? 'Aprobar' : e === 'Rechazada' ? 'Rechazar' : 'En gestión'}</button>`).join('')}<button class="btn g s" data-act="msg" data-id="${n.id}" data-e="${esc(n.estado)}">Guardar mensaje</button></div>` : (n.respuesta ? esc(n.respuesta) : '—')]))}</div>`;
  bindExport(box);
  onChange(box, async (k, d, v) => { if (k === 'nfp') state.nfp = v; if (k === 'nfe') state.nfe = v; go('novedades'); });
  onAct(box, async (a, d) => {
    if (a === 'sop') return descargar('soportes', d.p);
    const resp = () => (box.querySelector(`textarea.rsp[data-id="${d.id}"]`)?.value || '').trim() || null;
    if (a === 'res' || a === 'msg') {
      await q(sb.rpc('gestionar_novedad', { p_id: d.id, p_estado: d.e, p_respuesta: resp() }));
      toast(a === 'res' ? 'Estado actualizado a «' + d.e + '». El estudiante lo verá al consultar su radicado.' : 'Mensaje guardado.'); go('novedades');
    }
  });
};

/* Supervisión del coordinador: cómo van las novedades en cada programa */
async function datosNovProg() {
  const [nov, progs, asig] = await Promise.all([q(sb.from('novedades').select('id,rep_nombre,rep_programa,tipo,estado,creado,resuelto_en').limit(5000)), q(sb.from('programas').select('id,nombre').order('nombre')), q(sb.from('asignaciones_docentes').select('programa_id,perfiles(nombre,email)'))]);
  const dias = n => Math.floor((Date.now() - new Date(n.creado)) / 864e5);
  const nombres = new Set(progs.map(p => p.nombre));
  const grupos = [...progs.map(p => [p.nombre, p.id]), ...(nov.some(n => !nombres.has(n.rep_programa)) ? [['Sin programa identificado', null]] : [])];
  const filas = grupos.map(([nombre, id]) => {
    const g = nov.filter(n => id ? n.rep_programa === nombre : !nombres.has(n.rep_programa));
    const doc = [...new Set(asig.filter(x => x.programa_id === id).map(x => one(x.perfiles)?.nombre || one(x.perfiles)?.email).filter(Boolean))];
    const pend = g.filter(n => n.estado === 'Pendiente'), res = g.filter(n => n.estado !== 'Pendiente' && n.resuelto_en);
    const prom = res.length ? Math.round(res.reduce((s, n) => s + (new Date(n.resuelto_en) - new Date(n.creado)) / 864e5, 0) / res.length * 10) / 10 : null;
    return { nombre, doc, total: g.length, pend: pend.length, gest: g.filter(n => n.estado === 'En gestión').length, apro: g.filter(n => n.estado === 'Aprobada').length, rech: g.filter(n => n.estado === 'Rechazada').length, vieja: pend.length ? Math.max(...pend.map(dias)) : null, prom };
  });
  return { nov, filas, dias, asig, progs };
}
DS.nov_programas = { t: 'Novedades por programa', cab: ['Programa', 'Docentes vinculados', 'Total', 'Pendientes', 'En gestión', 'Aprobadas', 'Rechazadas', 'Pendiente más antigua (días)', 'Respuesta promedio (días)'], load: async () => (await datosNovProg()).filas.map(f => [f.nombre, f.doc.join(', '), f.total, f.pend, f.gest, f.apro, f.rech, f.vieja ?? '', f.prom ?? '']) };

VIEWS.nov_programas = async box => {
  const { nov, filas, dias } = await datosNovProg();
  const pend = nov.filter(n => n.estado === 'Pendiente'), urg = pend.filter(n => dias(n) >= 3);
  const res = nov.filter(n => n.estado !== 'Pendiente' && n.resuelto_en);
  const prom = res.length ? (Math.round(res.reduce((s, n) => s + (new Date(n.resuelto_en) - new Date(n.creado)) / 864e5, 0) / res.length * 10) / 10) : '—';
  box.innerHTML = head('Novedades por programa', 'Supervisión: estado de las novedades en cada programa, para decidir dónde intervenir. Las responde el docente del programa') +
    `<div class="grid">${kpi('e', pend.length, 'Pendientes')}${kpi('b', urg.length, 'Pendientes hace 3 días o más')}${kpi('', nov.filter(n => n.estado === 'En gestión').length, 'En gestión')}${kpi('c', prom, 'Días promedio de respuesta')}</div>
    <div class="card">${exportBar('nov_programas')}${table(['Programa', 'Docentes vinculados', 'Total', 'Pendientes', 'En gestión', 'Aprobadas', 'Rechazadas', 'Pendiente más antigua', 'Resp. promedio', ''], filas.map(f => [
      `<b>${esc(f.nombre)}</b>`, f.doc.length ? esc(f.doc.join(', ')) : (f.pend ? '<span class="tag er">Sin docente vinculado</span>' : '<span class="muted">—</span>'), f.total, f.pend ? `<b>${f.pend}</b>` : 0, f.gest, f.apro, f.rech,
      f.vieja == null ? '—' : `<span class="tag ${f.vieja >= 3 ? 'er' : 'wa'}">${f.vieja === 0 ? 'Hoy' : f.vieja + ' d'}</span>`, f.prom == null ? '—' : f.prom + ' d',
      f.total ? `<button class="btn g s" data-act="ver" data-p="${esc(f.nombre)}">Ver novedades</button>` : '']))}</div>
    <p class="muted">Una novedad pendiente por 3 días o más aparece en rojo: es el momento de contactar al docente del programa o intervenir.</p>`;
  bindExport(box);
  onAct(box, async (a, d) => { if (a === 'ver') { state.nfp = d.p; state.nfe = ''; go('novedades'); } });
};

VIEWS.estudiantes = async box => {
  const [progs, ests] = await Promise.all([q(sb.from('programas').select('id,nombre').order('nombre')), q(sb.from('estudiantes').select('*, programas(nombre)').order('nombre'))]);
  box.innerHTML = head('Estudiantes', 'Matrícula. Los estudiantes no tienen cuenta; con esta lista se reconocen las novedades que reportan') +
    `<div class="card"><h3>Matricular estudiante</h3><form class="f" data-form="est"><label>Nombre<input name="nombre" required></label><label>ID UPB<input name="documento"></label><label>NRC<input name="ficha"></label><label>Programa<select name="programa_id" required>${opts(progs.map(p => [p.id, p.nombre]))}</select></label><label>Oferta<select name="oferta"><option value="">—</option>${opts(OFERTAS)}</select></label><label>Sede<select name="sede"><option value="">—</option>${opts(SEDES)}</select></label><label>Semestre<select name="semestre"><option value="">—</option>${opts(SEMESTRES)}</select></label><label>Año<input type="number" name="anio" min="2000" max="2100" value="2027"></label><label>Periodo<input name="periodo" placeholder="Ej. 16"></label><label>Acudiente<input name="acudiente_nombre" maxlength="120"></label><label>Contacto del acudiente<input name="acudiente_contacto" maxlength="120"></label><div style="align-self:end"><button class="btn" type="submit">Agregar</button></div></form></div><br>
    <div class="card">${table(['Nombre', 'ID UPB', 'NRC', 'Programa', 'Oferta', 'Sede', 'Sem.', 'Año', 'Periodo', 'Acudiente', 'Estado'], ests.map(e => [`<b>${esc(e.nombre)}</b>`, esc(e.documento), esc(e.ficha), esc(one(e.programas)?.nombre), esc(e.oferta), esc(e.sede), esc(e.semestre), esc(e.anio), esc(e.periodo), `${esc(e.acudiente_nombre)}<br><small class="muted">${esc(e.acudiente_contacto)}</small>`, `<select data-chg="estado" data-id="${e.id}" aria-label="Estado de ${esc(e.nombre)}">${opts(['Activo', 'Retirado', 'Graduado'], e.estado)}</select>`]))}</div>`;
  onForm(box, 'est', async f => {
    await q(sb.from('estudiantes').insert({ nombre: f.get('nombre').trim(), documento: f.get('documento').trim() || null, ficha: f.get('ficha').trim() || null, programa_id: f.get('programa_id'), oferta: f.get('oferta') || null, sede: f.get('sede') || null, semestre: f.get('semestre') || null, anio: +f.get('anio') || null, periodo: f.get('periodo').trim() || null, acudiente_nombre: f.get('acudiente_nombre').trim() || null, acudiente_contacto: f.get('acudiente_contacto').trim() || null }));
    toast('Estudiante agregado.'); go('estudiantes');
  });
  onChange(box, async (k, d, v) => { await q(sb.from('estudiantes').update({ estado: v }).eq('id', d.id)); toast('Estado actualizado.'); });
};

VIEWS.sistema = async box => {
  const [us, aud] = await Promise.all([q(sb.from('perfiles').select('rol,activo')), q(sb.from('auditoria').select('*').order('cuando', { ascending: false }).limit(6))]);
  const porRol = Object.entries(ROLES).map(([k, l]) => [l.replace('Coordinador administrativo y financiero', 'Admin. financiero').replace('Administrador del sistema', 'Administrador').replace('Sin rol asignado', 'Sin rol'), us.filter(u => u.rol === k && u.activo).length]);
  const mods = [
    ['Acceso y permisos', 'Quién entra y con qué rol. Activar, desactivar cuentas y revisar la auditoría.', 'usuarios', 'Usuarios y roles'],
    ['Protección de datos', 'Autorización de tratamiento de datos (Ley 1581) y matriz de acceso por rol.', 'autorizaciones', 'Autorizaciones'],
    ['Notificaciones', 'Avisos a coordinación y a los docentes del programa cuando un estudiante reporta una novedad.', 'notif', 'Configurar avisos'],
    ['Exportación', 'Descarga listados en Excel (CSV) o PDF.', 'exportar', 'Centro de exportación'],
    ['Integración', 'Importa estudiantes y NRC desde los archivos de la unidad y gestiona programas.', 'importar', 'Importar estudiantes'],
    ['Formulario de novedades', 'Enlace público para incrustar en SharePoint y código de acceso opcional.', 'formulario', 'Configurar formulario']];
  box.innerHTML = head('Panel del sistema', 'Administración de cuentas, datos e integraciones') +
    `<div class="grid">${kpi('', us.length, 'Cuentas registradas')}${kpi('b', us.filter(u => u.activo).length, 'Cuentas activas')}${kpi('e', us.filter(u => !u.activo).length, 'Cuentas desactivadas')}${kpi('c', us.filter(u => u.rol === 'admin' && u.activo).length, 'Administradores activos')}</div>
    <h3 style="margin:18px 0 10px">Módulos</h3><div class="mods">${mods.map(m => `<div class="card"><h3>${m[0]}</h3><p>${m[1]}</p><button class="btn g s" data-act="ir" data-v="${m[2]}">${m[3]}</button></div>`).join('')}</div><br>
    <div class="grid g2"><div class="card"><h3>Usuarios activos por rol</h3>${bars(porRol)}</div>
    <div class="card"><h3>Últimos cambios</h3>${table(['Fecha', 'Quién', 'Cambio'], aud.map(a => [esc(new Date(a.cuando).toLocaleString('es-CO')), esc(a.actor_nombre || 'Sistema'), `${esc(a.objetivo_email || '')} ${esc(a.campo)} <span class="muted">${esc(a.antes ?? '')} → ${esc(a.despues ?? '')}</span>`]))}</div></div>
    <p class="muted">El administrador gestiona cuentas, datos de configuración e integraciones. No accede a la información académica (aula, novedades, prácticas), que es sensible.</p>`;
  onAct(box, (a, d) => { if (a === 'ir') go(d.v); });
};

VIEWS.autorizaciones = async box => {
  const [us, cons] = await Promise.all([q(sb.from('perfiles').select('id,nombre,email,rol').order('email')), q(sb.from('consentimientos').select('user_id,aceptado_en').eq('version', POLITICA.version))]);
  const m = Object.fromEntries(cons.map(c => [c.user_id, c.aceptado_en]));
  const ok = us.filter(u => m[u.id]).length;
  box.innerHTML = head('Autorizaciones de datos', `Quién aceptó el tratamiento de datos personales (política ${POLITICA.version})`) +
    `<div class="grid">${kpi('', ok, 'Autorizaciones aceptadas')}${kpi('e', us.length - ok, 'Pendientes')}${kpi('b', us.length ? num(ok / us.length * 100) + '%' : '—', 'Cobertura')}</div>
    <div class="card"><h3>${esc(POLITICA.titulo)}</h3>${POLITICA.texto.map(t => `<p class="muted">${esc(t)}</p>`).join('')}<p class="muted">Cada persona debe aceptarla al ingresar. Para exigirla de nuevo con un texto actualizado, cambia <code>POLITICA</code> (texto y versión) en <code>app.js</code>.</p></div><br>
    <div class="card">${exportBar('autorizaciones')}${table(['Nombre', 'Correo', 'Rol', 'Estado', 'Fecha'], us.map(u => [`<b>${esc(u.nombre)}</b>`, esc(u.email), esc(ROLES[u.rol]), m[u.id] ? '<span class="tag ok">Aceptada</span>' : '<span class="tag wa">Pendiente</span>', m[u.id] ? esc(new Date(m[u.id]).toLocaleString('es-CO')) : '—']))}</div>`;
  bindExport(box);
};

VIEWS.accesos = async box => {
  const V = '<span class="tag ok">Ver</span>', G = '<span class="tag">Ver y registrar</span>', M = '<span class="tag wa">Gestionar</span>', N = '<span class="muted">—</span>';
  const cab = ['Información', 'Docente', 'Coordinador', 'Admin. financiero', 'Docente de práctica', 'Administrador', 'Jefe de la Unidad'];
  const rows = [
    ['Cartas descriptivas', V, M, V, V, V, V],
    ['Estudiantes (matrícula)', V, M, V, V, '<span class="tag">Solo importar</span>', V],
    ['Docentes vinculados', V, M, V, N, N, V],
    ['Novedades y soportes (reportadas por estudiantes)', '<span class="tag wa">Responder (sus programas)</span>', '<span class="tag">Supervisar e intervenir</span>', N, V, N, V],
    ['Seguimiento en aula y casos especiales (sensible)', G, G, N, N, N, V],
    ['Valoraciones por resultado de aprendizaje', G, G, N, N, N, V],
    ['Práctica: registro por estudiante, seguimientos, evaluación, tutor, documentos (los diligencia la docente de práctica)', N, V, V, M, N, V],
    ['Convenios y ARL', N, V, '<span class="tag ok">Convenios</span>', M, N, V],
    ['Presupuesto, costos, recaudo y cartera, becas, honorarios, metas, egresados y deserción', N, V, M, N, N, V],
    ['Horas dictadas por módulo, grupo y proyecto', N, V, M, N, N, V],
    ['Usuarios y roles', V, V, V, V, M, N],
    ['Programas, horas y cupos', V, V, V, V, M, V],
    ['Auditoría y autorizaciones', N, N, N, N, M, N]];
  box.innerHTML = head('Matriz de acceso', 'Qué puede ver y hacer cada rol. Refleja las reglas de seguridad de la base de datos') +
    `<div class="card"><div class="tools"><button class="btn g s" data-act="pdf">PDF / Imprimir</button></div>${table(cab, rows)}</div>
    <p class="muted"><b>Estudiantes:</b> no tienen cuenta. Solo pueden enviar una novedad desde el formulario público y no pueden leer ningún dato. El administrador no ve información académica: administra cuentas y configuración.</p>`;
  onAct(box, (a) => { if (a === 'pdf') imprimir('Matriz de acceso por rol', cab, rows.map(r => r.map(c => c.replace(/<[^>]*>/g, '')))); });
};

VIEWS.notif = async box => {
  const [cfg, st] = await Promise.all([q(sb.from('config').select('valor').eq('clave', 'notif_novedad').maybeSingle()), q(sb.rpc('stats_notificaciones'))]);
  const on = cfg ? cfg.valor !== false : true;
  box.innerHTML = head('Avisos de novedades', 'Notificaciones a coordinación y a los docentes del programa cuando llega una novedad nueva') +
    `<div class="grid">${kpi('', st.enviadas || 0, 'Avisos enviados')}${kpi('c', st.leidas || 0, 'Leídos')}${kpi('e', (st.enviadas || 0) - (st.leidas || 0), 'Sin leer')}</div>
    <div class="card"><h3>Evento: llega una novedad desde el formulario</h3>
      <label class="ck"><input type="checkbox" data-chg="notif" ${on ? 'checked' : ''}> Avisar a cada coordinador dentro de la plataforma (sección <b>Avisos</b>)</label>
      <p class="muted">Último aviso: ${st.ultima ? esc(new Date(st.ultima).toLocaleString('es-CO')) : '—'}. Por privacidad, el administrador solo ve cifras, no el contenido de los avisos.</p></div><br>
    <div class="card"><h3>Canal de correo electrónico</h3><p class="muted">Pendiente. Enviar correos requiere configurar un servidor de correo (SMTP) y una función en Supabase; hoy los avisos llegan dentro de la plataforma. Dime si quieres que lo agregue.</p></div>`;
  onChange(box, async (k, d, v, el) => {
    await q(sb.from('config').upsert({ clave: 'notif_novedad', valor: el.checked }, { onConflict: 'clave' })); toast(el.checked ? 'Avisos activados.' : 'Avisos desactivados.');
  });
};

VIEWS.exportar = async box => {
  const items = [['usuarios', 'Usuarios y roles', 'Cuentas, rol y estado.'], ['auditoria', 'Auditoría', 'Cambios de rol y de estado de cuenta, e importaciones.'], ['autorizaciones', 'Autorizaciones de datos', 'Quién aceptó la política y cuándo.'], ['programas', 'Programas', 'Horas y cupos por programa.']];
  box.innerHTML = head('Centro de exportación', 'Descarga listados en Excel (CSV) o genera un PDF para imprimir') +
    `<div class="mods">${items.map(i => `<div class="card"><h3>${i[1]}</h3><p>${i[2]}</p><div class="tools" style="margin:0;justify-content:flex-start"><button class="btn g s" data-act="csv" data-k="${i[0]}">Excel (CSV)</button><button class="btn g s" data-act="pdf" data-k="${i[0]}">PDF / Imprimir</button></div></div>`).join('')}</div>
    <p class="muted">El CSV se abre directamente en Excel. Para PDF, en el diálogo de impresión elige "Guardar como PDF". Los listados académicos se exportan desde el rol que los gestiona.</p>`;
  bindExport(box);
};

VIEWS.importar = async box => {
  const progs = await q(sb.from('programas').select('nombre'));
  const pn = new Set(progs.map(p => norm(p.nombre)));
  box.innerHTML = head('Importar estudiantes', 'Carga masiva de estudiantes y NRC desde un archivo CSV') +
    `<div class="card"><h3>1. Prepara el archivo</h3><p class="muted">Columnas obligatorias: <b>nombre, documento (ID UPB), programa</b>. Opcionales: <b>nrc, oferta, sede, semestre, anio, periodo</b> (oferta: ${OFERTAS.join(', ')}; sede: ${SEDES.join(', ')}; semestre: I o II). El programa debe existir (${progs.length ? esc(progs.map(p => p.nombre).join(', ')) : 'crea programas primero'}). Si el ID UPB ya existe, se actualizan sus datos. Máximo 2000 filas.</p>
    <button class="btn g s" data-act="plantilla">Descargar plantilla</button></div><br>
    <div class="card"><h3>2. Sube el archivo</h3><label>Archivo CSV (desde Excel: Guardar como → CSV)<input type="file" id="csvf" accept=".csv,text/csv"></label><div id="prev"></div></div>`;
  let validas = [];
  onAct(box, async (a, d, b) => {
    if (a === 'plantilla') descargarCSV('plantilla_estudiantes', ['nombre', 'documento', 'nrc', 'programa', 'oferta', 'sede', 'semestre', 'anio', 'periodo'], [['Laura Gómez', '1001234567', 'FT-2401', progs[0]?.nombre || 'Nombre del programa', OFERTAS[0], SEDES[0], 'I', '2027', '16']]);
    if (a === 'imp') {
      let ins = 0, upd = 0, errs = [];
      for (let i = 0; i < validas.length; i += 500) {
        const r = await q(sb.rpc('importar_estudiantes', { filas: validas.slice(i, i + 500) }));
        ins += r.insertados; upd += r.actualizados; errs = errs.concat((r.errores || []).map(e => ({ fila: e.fila + i, error: e.error })));
      }
      $('#prev', box).innerHTML = `<div class="msg">Importación terminada: <b>${ins}</b> nuevos, <b>${upd}</b> actualizados, <b>${errs.length}</b> con error.</div>` + (errs.length ? table(['Fila (de las válidas)', 'Error'], errs.map(e => [e.fila, esc(e.error)])) : '');
      toast('Importación terminada.'); validas = [];
    }
  });
  $('#csvf', box).addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const prev = $('#prev', box);
    if (f.size > 2 * 1024 * 1024) { prev.innerHTML = '<div class="msg err">El archivo supera 2 MB.</div>'; return; }
    const rows = parseCSV(await f.text());
    if (rows.length < 2) { prev.innerHTML = '<div class="msg err">El archivo no tiene datos.</div>'; return; }
    const h = rows[0].map(norm), ix = k => h.indexOf(k), iN = ix('nrc') >= 0 ? ix('nrc') : ix('ficha');
    const faltan = ['nombre', 'documento', 'programa'].filter(k => ix(k) < 0);
    if (faltan.length) { prev.innerHTML = `<div class="msg err">Faltan columnas: ${esc(faltan.join(', '))}.</div>`; return; }
    if (rows.length - 1 > 2000) { prev.innerHTML = '<div class="msg err">Máximo 2000 filas por archivo.</div>'; return; }
    const vistos = new Set(); validas = [];
    const out = rows.slice(1).map((r, n) => {
      const o = { nombre: (r[ix('nombre')] || '').trim(), documento: (r[ix('documento')] || '').trim(), ficha: iN >= 0 ? (r[iN] || '').trim() : '', programa: (r[ix('programa')] || '').trim() };
      const opc = k => (ix(k) >= 0 ? (r[ix(k)] || '').trim() : ''); o.oferta = opc('oferta'); o.sede = opc('sede'); o.semestre = opc('semestre').toUpperCase(); o.anio = opc('anio') || opc('ano'); o.periodo = opc('periodo');
      let err = '';
      if (!o.nombre || !o.documento) err = 'Falta nombre o ID UPB';
      else if (!pn.has(norm(o.programa))) err = 'El programa no existe';
      else if (vistos.has(o.documento)) err = 'ID UPB repetido en el archivo';
      else if (o.oferta && !OFERTAS.some(x => norm(x) === norm(o.oferta))) err = 'Oferta no válida';
      else if (o.sede && !SEDES.some(x => norm(x) === norm(o.sede))) err = 'Sede no válida';
      else if (o.semestre && !SEMESTRES.includes(o.semestre)) err = 'Semestre debe ser I o II';
      else if (o.anio && !/^\d{4}$/.test(o.anio)) err = 'Año no válido';
      if (!err) { o.oferta = OFERTAS.find(x => norm(x) === norm(o.oferta)) || ''; o.sede = SEDES.find(x => norm(x) === norm(o.sede)) || ''; vistos.add(o.documento); validas.push(o); }
      return [n + 2, esc(o.nombre), esc(o.documento), esc(o.ficha), esc(o.programa), err ? `<span class="tag er">${esc(err)}</span>` : '<span class="tag ok">Lista</span>'];
    });
    prev.innerHTML = `<p><b>${validas.length}</b> filas listas · <b>${out.length - validas.length}</b> con error (no se importarán)</p>` + table(['Fila', 'Nombre', 'ID UPB', 'NRC', 'Programa', 'Estado'], out.slice(0, 60)) + (out.length > 60 ? `<p class="muted">Se muestran las primeras 60 filas.</p>` : '') + `<br><button class="btn" data-act="imp" ${validas.length ? '' : 'disabled'}>Importar ${validas.length} estudiantes</button>`;
  });
};

VIEWS.avisos = async box => {
  const rows = await q(sb.from('notificaciones').select('*').order('creado', { ascending: false }).limit(100));
  const sin = rows.filter(r => !r.leida).length;
  box.innerHTML = head('Avisos', 'Novedades nuevas reportadas por los estudiantes') +
    `<div class="card">${sin ? `<div class="tools"><button class="btn g s" data-act="leer">Marcar todo como leído (${sin})</button></div>` : ''}${rows.length ? rows.map(n => `<div style="padding:10px 0;border-bottom:1px solid var(--bd)"><b>${esc(n.titulo)}</b> ${n.leida ? '' : '<span class="tag wa">Nuevo</span>'}<div class="muted">${esc(n.cuerpo)}</div><small class="muted">${esc(new Date(n.creado).toLocaleString('es-CO'))}</small></div>`).join('') : '<div class="empty">No tienes avisos todavía</div>'}</div>`;
  onAct(box, async a => { if (a === 'leer') { await q(sb.from('notificaciones').update({ leida: true }).eq('user_id', state.user.id).eq('leida', false)); go('avisos'); } });
};

VIEWS.pendiente = async box => {
  box.innerHTML = head('Cuenta pendiente', 'Tu cuenta aún no tiene un rol asignado') +
    `<div class="card"><p>Tu cuenta está creada, pero todavía no tiene acceso a la información. Pide al administrador del sistema que te asigne un rol (docente, coordinación, docente de práctica o administrativo-financiero) y vuelve a ingresar.</p></div>`;
};

VIEWS.formulario = async box => {
  const cfg = await q(sb.from('config').select('valor').eq('clave', 'codigo_reporte').maybeSingle());
  const codigo = cfg && typeof cfg.valor === 'string' ? cfg.valor : '';
  const url = location.origin + location.pathname.replace(/index\.html$/, '').replace(/\/$/, '') + '/reportar';
  const iframe = `<iframe src="${url}" width="100%" height="950" style="border:0" title="Reporte de novedades"></iframe>`;
  box.innerHTML = head('Formulario de novedades', 'Página de destino (landing) que recibe el estudiante para reportar su novedad, con soporte opcional') +
    `<div class="card"><h3>1. Enlace del formulario</h3><label>Enlace público<input readonly value="${esc(url)}" id="f-url"></label><button class="btn g s" data-act="copy" data-t="${esc(url)}">Copiar enlace</button>
      <p class="muted">Los estudiantes no necesitan cuenta. Este enlace no muestra ningún dato: solo permite enviar una novedad.</p></div><br>
    <div class="card"><h3>2. Incrustarlo en SharePoint</h3>
      <ol style="margin:0 0 10px;padding-left:20px"><li>En tu sitio de SharePoint, edita la página y pulsa <b>+</b> → <b>Insertar (Embed)</b>.</li><li>Pega el enlace del paso 1 (o el código de abajo) y ajusta el alto, unos 950 px.</li><li>Si SharePoint no lo muestra, un administrador del sitio debe permitir el dominio: <b>Configuración del sitio → Seguridad de campos HTML</b> (o "Permitir insertar contenido de este dominio").</li><li>Publica la página y restringe sus permisos a quienes deben reportar.</li></ol>
      <label>Código para incrustar<textarea readonly rows="3">${esc(iframe)}</textarea></label><button class="btn g s" data-act="copy" data-t="${esc(iframe)}">Copiar código</button>
      <p class="muted">Importante: SharePoint controla quién ve la <b>página</b>, pero el enlace de la aplicación sigue siendo público si alguien lo conoce. Para limitar quién puede enviar, usa el código de acceso.</p></div><br>
    <div class="card"><h3>3. Código de acceso (opcional)</h3>
      <form class="f" data-form="cod"><label>Código que pedirá el formulario<input name="codigo" value="${esc(codigo)}" maxlength="40" placeholder="Déjalo vacío para no pedir código"></label><div style="align-self:end"><button class="btn" type="submit">Guardar</button></div></form>
      <p class="muted">Estado: ${codigo ? '<span class="tag ok">Activo</span>' : '<span class="tag wa">Sin código</span>'}. Escribe el código en la propia página de SharePoint, junto al formulario: así solo quienes ven esa página pueden reportar. Cámbialo cuando quieras.</p></div>`;
  onForm(box, 'cod', async f => {
    const c = f.get('codigo').trim();
    if (c && c.length < 4) throw new Error('El código debe tener al menos 4 caracteres.');
    await q(sb.from('config').upsert({ clave: 'codigo_reporte', valor: c }, { onConflict: 'clave' })); toast(c ? 'Código guardado.' : 'Código desactivado.'); go('formulario');
  });
  onAct(box, async (a, d) => { if (a === 'copy') { try { await navigator.clipboard.writeText(d.t); toast('Copiado.'); } catch (e) { toast('Selecciona el texto y copia con Ctrl+C.', true); } } });
};

VIEWS.programas = async box => {
  const rows = await q(sb.from('programas').select('*').order('nombre'));
  box.innerHTML = head('Programas', 'Programas técnicos laborales, horas y cupos') +
    `<div class="card"><h3>Crear o actualizar programa</h3><form class="f" data-form="prog"><label>Nombre<input name="nombre" required></label><label>Horas<input type="number" name="horas" min="0" value="800" required></label><label>Cupos<input type="number" name="cupos" min="0" value="30" required></label><div style="align-self:end"><button class="btn" type="submit">Guardar</button></div></form><p class="muted" style="margin:6px 0 0">Si el nombre ya existe, se actualizan sus horas y cupos.</p></div><br>
    <div class="card">${exportBar('programas')}${table(['Programa', 'Horas', 'Cupos'], rows.map(p => [`<b>${esc(p.nombre)}</b>`, esc(p.horas), esc(p.cupos)]))}</div>`;
  bindExport(box);
  onForm(box, 'prog', async f => {
    await q(sb.from('programas').upsert({ nombre: f.get('nombre').trim(), horas: +f.get('horas'), cupos: +f.get('cupos') }, { onConflict: 'nombre' }));
    toast('Programa guardado.'); go('programas');
  });
};

VIEWS.auditoria = async box => {
  const rows = await q(sb.from('auditoria').select('*').order('cuando', { ascending: false }).limit(300));
  box.innerHTML = head('Auditoría', 'Quién cambió qué rol o estado de cuenta, y cuándo') +
    `<div class="card">${exportBar('auditoria')}${table(['Fecha', 'Quién', 'Cuenta afectada', 'Campo', 'Antes', 'Después'], rows.map(a => [esc(new Date(a.cuando).toLocaleString('es-CO')), esc(a.actor_nombre || 'Sistema / SQL'), esc(a.objetivo_email), `<span class="tag">${esc(a.campo)}</span>`, esc(a.antes), `<b>${esc(a.despues)}</b>`]))}</div>`;
  bindExport(box);
};

VIEWS.usuarios = async box => {
  const us = await q(sb.from('perfiles').select('*').order('creado', { ascending: false }));
  box.innerHTML = head('Usuarios y roles', 'Asigna el rol de cada persona. Las cuentas nuevas nacen sin rol: asígnales uno. Cada cambio queda en la auditoría.') +
    `<div class="card">${exportBar('usuarios')}${table(['Nombre', 'Correo', 'Rol', 'Activo'], us.map(u => { const yo = u.id === state.user.id; return [`<b>${esc(u.nombre)}</b>`, esc(u.email), `<select data-chg="rol" data-id="${u.id}" ${yo ? 'disabled' : ''} aria-label="Rol de ${esc(u.nombre)}">${opts(Object.entries(ROLES), u.rol)}</select>`, `<input type="checkbox" data-chg="activo" data-id="${u.id}" ${u.activo ? 'checked' : ''} ${yo ? 'disabled' : ''} style="width:auto" aria-label="Activo ${esc(u.nombre)}">`]; }))}</div>`;
  bindExport(box);
  onChange(box, async (k, d, v, el) => {
    const val = k === 'activo' ? el.checked : v;
    await q(sb.from('perfiles').update({ [k]: val }).eq('id', d.id)); toast('Cambio guardado.');
  });
};

VIEWS.cartas = async box => {
  const coord = state.perfil.rol === 'coordinador';
  const [rows, progs] = await Promise.all([q(sb.from('cartas').select('*, programas(nombre)').order('creado', { ascending: false })), coord ? q(sb.from('programas').select('id,nombre').order('nombre')) : []]);
  const form = coord ? `<div class="card"><h3>Cargar carta descriptiva</h3><form class="f" data-form="carta"><label>Programa<select name="programa_id" required>${opts(progs.map(p => [p.id, p.nombre]))}</select></label><label>Módulo<input name="modulo" required></label><label>Horas<input type="number" name="horas" min="1" value="60"></label><label class="w">Competencia<input name="competencia"></label><label class="w">Resultados de aprendizaje<textarea name="resultados" rows="2"></textarea></label><label class="w">Contenidos y criterios de evaluación<textarea name="contenidos" rows="3"></textarea></label><label class="w">Archivo (PDF o Word, máx. 10 MB)<input type="file" name="archivo" accept=".pdf,.doc,.docx"></label><div class="w"><button class="btn" type="submit">Guardar carta</button></div></form></div><br>` : '';
  box.innerHTML = head('Cartas descriptivas', (coord || state.perfil.rol === 'jefe') ? 'Competencias, contenidos y horas por módulo' : 'Solo ves las cartas de los programas y módulos a los que estás vinculado') + (!coord && state.perfil.rol !== 'jefe' && !rows.length ? '<div class="msg">No hay cartas para tus vinculaciones. Pide a la coordinación que te vincule a tu programa y módulo.</div>' : '') + form +
    `<div class="card">${table(['Programa', 'Módulo', 'Competencia y resultados', 'Horas', 'Versión', 'Archivo', ''], rows.map(c => [esc(one(c.programas)?.nombre), `<b>${esc(c.modulo)}</b>`, `${esc(c.competencia)}${c.resultados ? '<br><small>' + esc(c.resultados) + '</small>' : ''}<br><small class="muted">${esc(c.contenidos)}</small>`, c.horas ?? '', 'v' + (c.version || 1), c.archivo ? `<button class="btn g s" data-act="dl" data-p="${esc(c.archivo)}">Descargar</button>` : '—', coord ? `<button class="btn d s" data-act="del" data-id="${c.id}">Eliminar</button>` : '']))}</div>`;
  onForm(box, 'carta', async f => {
    const path = await subir('cartas', f.get('programa_id'), f.get('archivo'));
    const prev = rows.filter(c => c.programa_id === f.get('programa_id') && c.modulo.trim().toLowerCase() === f.get('modulo').trim().toLowerCase()), version = prev.reduce((m, c) => Math.max(m, c.version || 1), 0) + 1;
    await q(sb.from('cartas').insert({ version, resultados: f.get('resultados').trim() || null, programa_id: f.get('programa_id'), modulo: f.get('modulo').trim(), competencia: f.get('competencia').trim(), contenidos: f.get('contenidos').trim(), horas: +f.get('horas') || null, archivo: path }));
    toast(version > 1 ? `Carta guardada como versión ${version}.` : 'Carta guardada.'); go('cartas');
  });
  onAct(box, async (a, d) => {
    if (a === 'dl') return descargar('cartas', d.p);
    if (a === 'del' && confirm('¿Eliminar esta carta descriptiva?')) { await q(sb.from('cartas').delete().eq('id', d.id)); go('cartas'); }
  });
};

VIEWS.aula = async box => {
  const [ests, rows] = await Promise.all([q(sb.from('estudiantes').select('id,nombre,ficha').eq('estado', 'Activo').order('nombre')), q(sb.from('aula').select('*, estudiantes(nombre)').order('fecha', { ascending: false }).limit(200))]);
  const casos = {}; rows.filter(a => a.caso_especial !== 'Ninguno').forEach(a => casos[a.caso_especial] = (casos[a.caso_especial] || 0) + 1);
  const sc = (n, l) => `<label>${l}<select name="${n}">${opts(['1', '2', '3', '4', '5'], '3')}</select></label>`;
  box.innerHTML = head('Seguimiento en aula', 'Asistencia, procesos cognitivos y casos especiales (información sensible)') +
    `<div class="card"><h3>Registrar sesión</h3><form class="f" data-form="aula"><label>Estudiante<select name="estudiante_id" required>${opts(ests.map(e => [e.id, `${e.nombre}${e.ficha ? ' · ' + e.ficha : ''}`]))}</select></label><label>Fecha<input type="date" name="fecha" value="${hoy()}" required></label><label>Asistencia<select name="asistencia">${opts(['Asistió', 'Tarde', 'Ausente'])}</select></label>${sc('atencion', 'Atención (1-5)')}${sc('memoria', 'Memoria (1-5)')}${sc('razonamiento', 'Razonamiento (1-5)')}<label>Caso especial<select name="caso_especial">${opts(['Ninguno', 'Necesidad educativa especial', 'Dificultad de aprendizaje', 'Salud', 'Convivencia', 'Otro'])}</select></label><label class="w">Observaciones<textarea name="observacion" rows="2"></textarea></label><label class="w">Compromisos acordados (casos especiales)<textarea name="compromisos" rows="2"></textarea></label><div class="w"><button class="btn" type="submit">Guardar registro</button></div></form></div><br>
    <div class="grid g2"><div class="card"><h3>Asistencia</h3>${donut(['Asistió', 'Tarde', 'Ausente'].map(k => [k, rows.filter(a => a.asistencia === k).length]))}</div><div class="card"><h3>Casos especiales</h3>${bars(Object.entries(casos))}</div></div>
    <div class="card"><h3>Historial reciente</h3>${table(['Fecha', 'Estudiante', 'Asistencia', 'Aten.', 'Mem.', 'Raz.', 'Caso', 'Observaciones'], rows.map(a => [esc(a.fecha), `<b>${esc(one(a.estudiantes)?.nombre)}</b>`, tag(a.asistencia), a.atencion, a.memoria, a.razonamiento, a.caso_especial === 'Ninguno' ? '—' : `<span class="tag er">${esc(a.caso_especial)}</span>`, esc(a.observacion)]))}</div>`;
  onForm(box, 'aula', async f => {
    await q(sb.from('aula').insert({ estudiante_id: f.get('estudiante_id'), fecha: f.get('fecha'), asistencia: f.get('asistencia'), atencion: +f.get('atencion'), memoria: +f.get('memoria'), razonamiento: +f.get('razonamiento'), caso_especial: f.get('caso_especial'), observacion: f.get('observacion').trim() || null, compromisos: f.get('compromisos').trim() || null }));
    toast('Registro guardado.'); go('aula');
  });
};


/* =====================  PRÁCTICA (docente de práctica y coordinación)  ===================== */
const sino = v => v === true ? 'Sí' : v === false ? 'No' : '—';
const selSN = (n, v) => `<select name="${n}"><option value="">—</option><option value="1"${v === true ? ' selected' : ''}>Sí</option><option value="0"${v === false ? ' selected' : ''}>No</option></select>`;
const bool = s => s === '1' ? true : s === '0' ? false : null;
const dias = d => d ? Math.round((Date.parse(d) - Date.parse(hoy())) / 864e5) : null;
const estadoFecha = (d, hecho) => hecho ? '<span class="tag ok">Realizado</span>' : d == null ? '<span class="tag">Sin programar</span>' : dias(d) < 0 ? '<span class="tag er">Vencido</span>' : dias(d) <= 7 ? '<span class="tag wa">Próximo</span>' : '<span class="tag">Programado</span>';
const SEGN = ['Seguimiento 1 · Individual', 'Seguimiento 2 · Líder', 'Seguimiento 3 · Individual', 'Seguimiento 4 · Líder', 'Seguimiento 5 · Cierre'];
const PSEL = 'id, empresa, modalidad, tutor, tutor_contacto, nrc, nrc_fin, inicio, fin, estudiante_id, estudiantes(nombre,documento,ficha,programas(nombre)), practica_seguimientos(numero,programada,realizada,observacion), evaluaciones(*)';
const pEst = p => one(p.estudiantes) || {};
const pProg = p => one(pEst(p).programas)?.nombre || '';
const pLabel = p => `${pEst(p).nombre || '—'} · ${p.empresa || 'sin empresa'}`;
const cargarPracticas = () => q(sb.from('practicas').select(PSEL).order('inicio', { ascending: false }));
const segCel = (p, n) => { const s = (p.practica_seguimientos || []).find(x => x.numero === n); return s ? (s.realizada ? `Realizado ${s.realizada}` : s.programada ? `Programado ${s.programada}` : '') + (s.observacion ? ` — ${s.observacion}` : '') : ''; };
const MODALIDADES = ['Reconocimiento De Saberes', 'Contrato De Práctica Laboral', 'Convenio De Aprendizaje', 'Proyecto De Práctica'];
const cargarReg = () => q(sb.from('practicas').select('*, estudiantes(nombre,documento,ficha,programas(nombre)), practica_seguimientos(numero,programada,realizada,observacion), convenios(empresa)').order('inicio', { ascending: false }));
const segHechos = p => (p.practica_seguimientos || []).filter(s => s.realizada).length;
const arlEst = p => arlEstado(p)[0];
/* Avance de la ficha de práctica: 8 pasos */
const pasos = p => [['Modalidad', !!p.modalidad], ['Inducción', p.induccion === true], ['Hoja de vida', p.hv_docente === true], ['Hoja de vida a la empresa', p.hv_empresa === true], ['Entrevista', p.entrevista_realizada === true], ['Vinculación', p.vinculado === true], ['Carta de presentación', p.carta_presentacion === true], ['ARL', !!p.arl_inicio && !!p.arl_fin]];
const avance = p => Math.round(pasos(p).filter(x => x[1]).length / 8 * 100);
const REG_CAB = ['Programa', 'Estudiante', 'ID UPB', 'Contacto del estudiante', 'Modalidad', 'Tipo de contrato', 'Inducción de práctica', 'Hoja de vida a la docente', 'Fecha HV docente', 'Hoja de vida enviada a la empresa', 'Fechas envío a empresa', 'Convenio', 'Empresa', 'Entrevista realizada', 'Fecha de entrevista', 'Vinculación con la empresa', 'Fecha inicio', 'Fecha fin', 'Carta de presentación', 'Solicitud ARL', 'Inicio ARL', 'Fin ARL', 'Estado ARL', 'NRC', 'Fin del NRC', 'Seguimientos realizados', 'Avance', 'Observaciones'];
const regFila = p => [pProg(p), pEst(p).nombre, pEst(p).documento, p.contacto_estudiante, p.modalidad, p.tipo_contrato, sino(p.induccion), sino(p.hv_docente), p.hv_docente_fecha, sino(p.hv_empresa), (p.hv_empresa_fechas || []).join(' | '), one(p.convenios)?.empresa, p.empresa, sino(p.entrevista_realizada), p.entrevista_fecha, sino(p.vinculado), p.inicio, p.fin, sino(p.carta_presentacion), p.arl_solicitud, p.arl_inicio, p.arl_fin, arlEst(p), p.nrc, p.nrc_fin, segHechos(p) + '/5', avance(p) + '%', p.observaciones];
DS.pr_registro = { t: 'Registro de práctica por estudiante', cab: REG_CAB, load: async () => (await cargarReg()).map(regFila) };
const BIT_CAB = ['Empresa', 'Modalidad', 'Nombre del tutor o líder', 'Contacto del tutor o líder', 'Programa', 'Estudiante', 'ID UPB', ...SEGN];
const bitFila = p => [p.empresa, p.modalidad, p.tutor, p.tutor_contacto, pProg(p), pEst(p).nombre, pEst(p).documento, ...[1, 2, 3, 4, 5].map(n => segCel(p, n))];
DS.pr_bitacora = { t: 'Bitácora de seguimiento', cab: BIT_CAB, load: async () => (await cargarPracticas()).map(bitFila) };
DS.pr_tutor = { t: 'Tutor empresarial', cab: ['Empresa', 'Estudiante', 'ID UPB', 'Tutor', 'Contacto del tutor', 'Nota del tutor (1-5)', 'Fecha de evaluación', 'Observaciones'], load: async () => (await cargarReg()).map(p => [p.empresa, pEst(p).nombre, pEst(p).documento, p.tutor, p.tutor_contacto, p.tutor_eval_nota, p.tutor_eval_fecha, p.tutor_eval_obs]) };
const arlEstado = a => !a.arl_inicio || !a.arl_fin ? ['Sin afiliación completa', 'wa'] : dias(a.arl_fin) < 0 ? ['Vencida', 'er'] : dias(a.arl_inicio) > 0 ? ['Programada', ''] : dias(a.arl_fin) <= 15 ? ['Por vencer', 'wa'] : ['Vigente', 'ok'];
DS.pr_arl = { t: 'Estado de la ARL', cab: ['Programa', 'Estudiante', 'ID UPB', 'Solicitud', 'Inicio ARL', 'Fin ARL', 'Estado'], load: async () => (await cargarReg()).map(p => [pProg(p), pEst(p).nombre, pEst(p).documento, p.arl_solicitud, p.arl_inicio, p.arl_fin, arlEst(p)]) };

const escribePr = () => state.perfil.rol === 'practica';
const secH = t => `<h4 class="w" style="margin:10px 0 2px;color:var(--p);border-bottom:1px solid var(--bd);padding-bottom:4px">${t}</h4>`;

VIEWS.pr_registro = async box => {
  const [list, ests, cv] = await Promise.all([cargarReg(), q(sb.from('estudiantes').select('id,nombre,documento,programas(nombre)').eq('estado', 'Activo').order('nombre')), q(sb.from('convenios').select('id,empresa,estado').order('empresa'))]);
  const esc_ = escribePr(), fp = state.rfp || '', fm = state.rfm || '';
  const cur = list.find(p => p.id === state.sel) || null;
  const usados = new Set(list.map(p => p.estudiante_id));
  const progs = [...new Set([...ests.map(e => one(e.programas)?.nombre), ...list.map(pProg)].filter(Boolean))].sort();
  const disp = ests.filter(e => !usados.has(e.id) && (!fp || one(e.programas)?.nombre === fp));
  const v = k => esc(cur?.[k] ?? ''), fh = cur?.hv_empresa_fechas || [];
  const sg = n => (cur?.practica_seguimientos || []).find(s => s.numero === n) || {};
  const campoEst = cur ? `<label class="w">Estudiante<input value="${esc(pEst(cur).nombre)} · ${esc(pEst(cur).documento)} · ${esc(pProg(cur))}" disabled></label>`
    : `<label>Programa<select data-chg="rfp"><option value="">Todos los programas</option>${opts(progs, fp)}</select></label><label>Estudiante (de la matrícula)<select name="estudiante_id" required><option value="">— Selecciona —</option>${opts(disp.map(e => [e.id, `${e.nombre} · ${e.documento || 's/ID'}`]))}</select></label>`;
  const form = esc_ ? `<div class="card"><h3>${cur ? 'Editar la práctica de ' + esc(pEst(cur).nombre) : 'Nueva práctica'}</h3><form class="f" data-form="reg">
      ${secH('1. Estudiante y modalidad')}${campoEst}
      <label>Contacto del estudiante<input name="contacto_estudiante" value="${v('contacto_estudiante')}" maxlength="120"></label>
      <label><span class="req">Modalidad de práctica</span><select name="modalidad" required><option value="">— Selecciona —</option>${opts(MODALIDADES, cur?.modalidad)}</select></label>
      <label>Tipo de contrato<select name="tipo_contrato"><option value="">— Sin definir —</option>${opts(CONTRATOS, cur?.tipo_contrato)}</select></label>
      ${secH('2. Hoja de vida e inducción')}
      <label>Inducción de práctica${selSN('induccion', cur?.induccion)}</label>
      <label>Hoja de vida entregada a la docente${selSN('hv_docente', cur?.hv_docente)}</label><label>Fecha de entrega<input type="date" name="hv_docente_fecha" value="${v('hv_docente_fecha')}"></label>
      <label>Hoja de vida enviada a la empresa${selSN('hv_empresa', cur?.hv_empresa)}</label>
      <div class="w"><label style="margin-bottom:4px">Fechas de envío a la empresa (hasta 5)</label><div style="margin:0;display:grid;gap:0 12px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${[0, 1, 2, 3, 4].map(i => `<label>Envío ${i + 1}<input type="date" name="hv_f${i + 1}" value="${esc(fh[i] || '')}"></label>`).join('')}</div></div>
      ${secH('3. Convenio, entrevista y vinculación con la empresa')}
      <label>Convenio<select name="convenio_id" data-chg="conv"><option value="">— Sin convenio registrado —</option>${opts(cv.map(c => [c.id, `${c.empresa} (${c.estado})`]), cur?.convenio_id)}</select></label>
      <label>Empresa a la que se postuló / vinculó<input name="empresa" value="${v('empresa')}" maxlength="120"></label>
      <label>Entrevista con la empresa realizada${selSN('entrevista_realizada', cur?.entrevista_realizada)}</label><label>Fecha de la entrevista<input type="date" name="entrevista_fecha" value="${v('entrevista_fecha')}"></label>
      <label>Vinculación con la empresa${selSN('vinculado', cur?.vinculado)}</label>
      <label>Fecha de inicio de la práctica<input type="date" name="inicio" value="${v('inicio')}"></label><label>Fecha de fin de la práctica<input type="date" name="fin" value="${v('fin')}"></label>
      <label>NRC del módulo de práctica<input name="nrc" value="${v('nrc')}" maxlength="20"></label><label>Fecha de fin del NRC<input type="date" name="nrc_fin" value="${v('nrc_fin')}"></label>
      ${secH('4. Carta de presentación y ARL')}
      <label>Carta de presentación${selSN('carta_presentacion', cur?.carta_presentacion)}</label>
      <label>Fecha de solicitud de la ARL<input type="date" name="arl_solicitud" value="${v('arl_solicitud')}"></label><label>Inicio de la ARL<input type="date" name="arl_inicio" value="${v('arl_inicio')}"></label><label>Fin de la ARL<input type="date" name="arl_fin" value="${v('arl_fin')}"></label>
      ${secH('5. Seguimientos')}
      <div class="w" style="overflow:auto"><table><thead><tr><th>Seguimiento</th><th>Programado</th><th>Realizado</th><th>Observación</th></tr></thead><tbody>${SEGN.map((s, i) => `<tr><td>${esc(s)}</td><td><input type="date" name="sp${i + 1}" value="${esc(sg(i + 1).programada || '')}"></td><td><input type="date" name="sr${i + 1}" value="${esc(sg(i + 1).realizada || '')}"></td><td><input name="so${i + 1}" value="${esc(sg(i + 1).observacion || '')}" maxlength="300"></td></tr>`).join('')}</tbody></table></div>
      <label class="w">Observaciones y hallazgos<textarea name="observaciones" rows="3" maxlength="1500">${v('observaciones')}</textarea></label>
      <div class="w"><button class="btn" type="submit">${cur ? 'Guardar cambios' : 'Guardar práctica'}</button>${cur ? ' <button class="btn g" type="button" data-act="nuevo">Cancelar edición</button>' : ''}</div></form></div><br>` : '';
  const vis = list.filter(p => (!fp || pProg(p) === fp) && (!fm || p.modalidad === fm));
  const chip = (t, ok) => `<span class="tag ${ok === true ? 'ok' : ok === false ? 'er' : ''}">${t}</span>`;
  box.innerHTML = head('Registro de práctica por estudiante', esc_ ? 'La docente de práctica registra aquí todo el proceso de cada estudiante: modalidad, hoja de vida, inducción, convenio, entrevista, vinculación, carta, ARL y seguimientos' : 'Consulta del registro de práctica (lo diligencia la docente de práctica)') + form +
    `<div class="card"><div class="filt"><label>Programa<select data-chg="rfp"><option value="">Todos</option>${opts(progs, fp)}</select></label><label>Modalidad<select data-chg="rfm"><option value="">Todas</option>${opts(MODALIDADES, fm)}</select></label>${exportBar('pr_registro')}</div>
    ${table(['Estudiante', 'Modalidad', 'Hoja de vida e inducción', 'Entrevista y vinculación', 'Empresa / convenio', 'Carta', 'ARL', 'Seguim.', 'Avance', ''], vis.map(p => [`<b>${esc(pEst(p).nombre)}</b><br><small class="muted">${esc(pProg(p))} · ${esc(pEst(p).documento || '')}</small>`, esc(p.modalidad) || '<span class="muted">—</span>',
      `Inducción ${chip(sino(p.induccion), p.induccion)}<br>HV docente ${chip(sino(p.hv_docente), p.hv_docente)} · empresa ${chip(sino(p.hv_empresa), p.hv_empresa)}`,
      `Entrevista ${chip(sino(p.entrevista_realizada), p.entrevista_realizada)}<br>Vinculado ${chip(sino(p.vinculado), p.vinculado)}`,
      `<b>${esc(p.empresa || '—')}</b><br><small class="muted">${one(p.convenios)?.empresa ? 'Convenio: ' + esc(one(p.convenios).empresa) : 'Sin convenio'}${p.inicio ? '<br>' + esc(p.inicio) + (p.fin ? ' → ' + esc(p.fin) : '') : ''}</small>`,
      chip(sino(p.carta_presentacion), p.carta_presentacion), `<span class="tag ${arlEstado(p)[1]}">${arlEstado(p)[0]}</span>`, `${segHechos(p)}/5`,
      `<div class="pg"><i style="width:${avance(p)}%"></i></div><small class="muted">${avance(p)}%</small>`,
      esc_ ? `<button class="btn g s" data-act="edit" data-id="${p.id}">Editar</button>` : '']))}</div>`;
  bindExport(box);
  onChange(box, (k, d, val) => {
    if (k === 'rfp') { state.rfp = val; go('pr_registro'); } else if (k === 'rfm') { state.rfm = val; go('pr_registro'); }
    else if (k === 'conv') { const c = cv.find(x => x.id === val), em = box.querySelector('[name=empresa]'); if (c && em && !em.value.trim()) em.value = c.empresa; }
  });
  onForm(box, 'reg', async f => {
    if (!escribePr()) throw new Error('Solo la docente de práctica puede registrar.');
    const row = { contacto_estudiante: f.get('contacto_estudiante').trim() || null, modalidad: f.get('modalidad') || null, tipo_contrato: f.get('tipo_contrato') || null, induccion: bool(f.get('induccion')), hv_docente: bool(f.get('hv_docente')), hv_docente_fecha: f.get('hv_docente_fecha') || null, hv_empresa: bool(f.get('hv_empresa')), hv_empresa_fechas: [1, 2, 3, 4, 5].map(i => f.get('hv_f' + i)).filter(Boolean),
      convenio_id: f.get('convenio_id') || null, empresa: f.get('empresa').trim() || null, entrevista_realizada: bool(f.get('entrevista_realizada')), entrevista_fecha: f.get('entrevista_fecha') || null, vinculado: bool(f.get('vinculado')), inicio: f.get('inicio') || null, fin: f.get('fin') || null,
      nrc: f.get('nrc').trim() || null, nrc_fin: f.get('nrc_fin') || null, carta_presentacion: bool(f.get('carta_presentacion')), arl_solicitud: f.get('arl_solicitud') || null, arl_inicio: f.get('arl_inicio') || null, arl_fin: f.get('arl_fin') || null, observaciones: f.get('observaciones').trim() || null };
    if (!row.modalidad) throw new Error('Selecciona la modalidad de práctica.');
    if (row.inicio && row.fin && row.fin < row.inicio) throw new Error('La fecha de fin de la práctica no puede ser anterior al inicio.');
    if (row.arl_inicio && row.arl_fin && row.arl_fin < row.arl_inicio) throw new Error('El fin de la ARL no puede ser anterior al inicio.');
    let id = cur?.id;
    if (cur) await q(sb.from('practicas').update(row).eq('id', id));
    else { row.estudiante_id = f.get('estudiante_id'); if (!row.estudiante_id) throw new Error('Selecciona el estudiante.'); id = (await q(sb.from('practicas').insert(row).select('id').single())).id; }
    for (let n = 1; n <= 5; n++) {
      const s = { programada: f.get('sp' + n) || null, realizada: f.get('sr' + n) || null, observacion: f.get('so' + n).trim() || null };
      if (s.programada || s.realizada || s.observacion) await q(sb.from('practica_seguimientos').upsert({ practica_id: id, numero: n, ...s }, { onConflict: 'practica_id,numero' }));
      else if ((cur?.practica_seguimientos || []).some(x => x.numero === n)) await q(sb.from('practica_seguimientos').delete().eq('practica_id', id).eq('numero', n));
    }
    state.sel = null; toast('Práctica guardada.'); go('pr_registro');
  });
  onAct(box, (a, d) => { if (a === 'edit') { state.sel = d.id; go('pr_registro'); window.scrollTo(0, 0); } if (a === 'nuevo') { state.sel = null; go('pr_registro'); } });
};

/* Panel de práctica: cómo va el proceso por programa y modalidad */
VIEWS.pr_panel = async box => {
  const [list, ests] = await Promise.all([cargarReg(), q(sb.from('estudiantes').select('id,programas(nombre)').eq('estado', 'Activo'))]);
  const n = f => list.filter(f).length;
  const progs = [...new Set([...ests.map(e => one(e.programas)?.nombre), ...list.map(pProg)].filter(Boolean))].sort();
  const reg = new Set(list.map(p => p.estudiante_id));
  const porProg = progs.map(pg => { const g = list.filter(p => pProg(p) === pg); return { pg, g, act: ests.filter(e => one(e.programas)?.nombre === pg).length, sin: ests.filter(e => one(e.programas)?.nombre === pg && !reg.has(e.id)).length }; });
  const mod = {}; list.forEach(p => { const k = p.modalidad || 'Sin modalidad'; mod[k] = (mod[k] || 0) + 1; });
  const pct = (x, t) => t ? Math.round(x / t * 100) + '%' : '—';
  box.innerHTML = head('Panel de práctica', 'Avance del proceso de práctica por programa, estudiante y modalidad') +
    `<div class="grid">${kpi('', list.length, 'Estudiantes con práctica registrada')}${kpi('c', n(p => p.vinculado === true), 'Vinculados con empresa')}${kpi('e', n(p => p.entrevista_realizada === true), 'Con entrevista realizada')}${kpi('b', n(p => ['Vigente', 'Por vencer'].includes(arlEst(p))), 'ARL vigente')}</div>
    <div class="grid g2"><div class="card"><h3>Prácticas por modalidad</h3>${donut(Object.entries(mod).sort((x, y) => y[1] - x[1]))}</div>
    <div class="card"><h3>Estudiantes por programa (con práctica registrada)</h3>${bars(porProg.map(x => [x.pg, x.g.length]))}</div></div>
    <div class="card"><h3>Avance por programa</h3>${exportBar('pr_registro')}${table(['Programa', 'Activos', 'Sin registro de práctica', 'Con inducción', 'Hoja de vida', 'Entrevista', 'Vinculados', 'Carta', 'ARL vigente', 'Avance promedio'], porProg.map(x => { const t = x.g.length; return [`<b>${esc(x.pg)}</b>`, x.act, x.sin ? `<span class="tag wa">${x.sin}</span>` : 0, pct(x.g.filter(p => p.induccion).length, t), pct(x.g.filter(p => p.hv_docente).length, t), pct(x.g.filter(p => p.entrevista_realizada).length, t), pct(x.g.filter(p => p.vinculado).length, t), pct(x.g.filter(p => p.carta_presentacion).length, t), pct(x.g.filter(p => ['Vigente', 'Por vencer'].includes(arlEst(p))).length, t), t ? Math.round(x.g.reduce((s, p) => s + avance(p), 0) / t) + '%' : '—']; }))}</div>`;
  bindExport(box);
};

VIEWS.pr_bitacora = async box => {
  const list = await cargarPracticas();
  const prs = [...new Set(list.map(pProg).filter(Boolean))].sort(), ems = [...new Set(list.map(p => p.empresa).filter(Boolean))].sort();
  const vis = list.filter(p => (!state.fp || pProg(p) === state.fp) && (!state.fe || p.empresa === state.fe));
  const cel = (p, n) => { const s = (p.practica_seguimientos || []).find(x => x.numero === n); return s ? (s.realizada ? `<span class="tag ok">${esc(s.realizada)}</span>` : `${estadoFecha(s.programada, false)}<br><small class="muted">${esc(s.programada || '')}</small>`) + (s.observacion ? `<br><small class="muted">${esc(s.observacion)}</small>` : '') : '<span class="muted">—</span>'; };
  const puede = state.perfil.rol === 'practica';
  const reg = puede ? `<div class="card"><h3>Registrar un seguimiento</h3><form class="f" data-form="seg"><label>Práctica<select name="practica_id" required>${opts(list.map(p => [p.id, pLabel(p)]))}</select></label><label>Seguimiento<select name="numero">${opts(SEGN.map((s, i) => [i + 1, s]))}</select></label><label>Fecha programada<input type="date" name="programada"></label><label>Fecha realizada<input type="date" name="realizada"></label><label class="w">Observación<textarea name="observacion" rows="2" maxlength="1000"></textarea></label><div class="w"><button class="btn" type="submit">Guardar seguimiento</button></div></form></div><br>` : '';
  box.innerHTML = head('Bitácora de seguimiento', 'Avance y resultados de la práctica por empresa y programa') + reg +
    `<div class="card"><div class="tools"><label style="margin:0">Programa<select data-chg="fp"><option value="">Todos</option>${opts(prs, state.fp)}</select></label><label style="margin:0">Empresa<select data-chg="fe"><option value="">Todas</option>${opts(ems, state.fe)}</select></label>${exportBar('pr_bitacora')}</div>
    ${table(['Empresa', 'Modalidad', 'Tutor o líder', 'Estudiante', ...SEGN.map(s => s.replace('Seguimiento ', 'Seg. ').replace(' · ', '<br>'))], vis.map(p => [`<b>${esc(p.empresa || '—')}</b>`, esc(p.modalidad), `${esc(p.tutor)}<br><small class="muted">${esc(p.tutor_contacto || '')}</small>`, `${esc(pEst(p).nombre)}<br><small class="muted">${esc(pProg(p))}</small>`, ...[1, 2, 3, 4, 5].map(n => cel(p, n))]))}</div>`;
  bindExport(box);
  onChange(box, (k, d, v) => { if (k === 'fp') state.fp = v; if (k === 'fe') state.fe = v; go('pr_bitacora'); });
  onForm(box, 'seg', async f => {
    const row = { practica_id: f.get('practica_id'), numero: +f.get('numero'), programada: f.get('programada') || null, realizada: f.get('realizada') || null, observacion: f.get('observacion').trim() || null };
    await q(sb.from('practica_seguimientos').upsert(row, { onConflict: 'practica_id,numero' })); toast('Seguimiento guardado.'); go('pr_bitacora');
  });
};

VIEWS.pr_cronograma = async box => {
  const list = await cargarPracticas(), ev = [];
  list.forEach(p => {
    (p.practica_seguimientos || []).forEach(s => { if (s.programada || s.realizada) ev.push({ f: s.realizada || s.programada, p, e: SEGN[s.numero - 1], hecho: !!s.realizada }); });
    if (p.nrc_fin) ev.push({ f: p.nrc_fin, p, e: `Fin del módulo de práctica (NRC ${p.nrc || '—'})`, hecho: dias(p.nrc_fin) < 0 });
    if (p.fin) ev.push({ f: p.fin, p, e: 'Fin del proceso de práctica', hecho: dias(p.fin) < 0 });
  });
  ev.sort((a, b) => a.f.localeCompare(b.f));
  const meses = {}; ev.filter(x => !x.hecho).forEach(x => { const m = x.f.slice(0, 7); meses[m] = (meses[m] || 0) + 1; });
  const pend = ev.filter(x => !x.hecho).length, venc = ev.filter(x => !x.hecho && dias(x.f) < 0).length;
  const sinProg = list.reduce((a, p) => a + 5 - (p.practica_seguimientos || []).filter(s => s.programada || s.realizada).length, 0);
  box.innerHTML = head('Cronograma de seguimiento', 'Proyección de seguimientos, cierres de módulo y fin del proceso de práctica') +
    `<div class="grid">${kpi('', pend, 'Eventos por cumplir')}${kpi('e', venc, 'Vencidos')}${kpi('b', sinProg, 'Seguimientos sin programar')}${kpi('c', list.length, 'Prácticas')}</div>
    <div class="grid g2"><div class="card"><h3>Proyección por mes (eventos pendientes)</h3>${bars(Object.entries(meses).sort())}</div></div>
    <div class="card"><div class="tools"><button class="btn g s" data-act="pdf">PDF / Imprimir</button></div>${table(['Fecha', 'Evento', 'Estudiante', 'Programa', 'Empresa', 'Estado'], ev.map(x => [esc(x.f), esc(x.e), `<b>${esc(pEst(x.p).nombre)}</b>`, esc(pProg(x.p)), esc(x.p.empresa), estadoFecha(x.f, x.hecho)]))}</div>`;
  onAct(box, a => { if (a === 'pdf') imprimir('Cronograma de seguimiento', ['Fecha', 'Evento', 'Estudiante', 'Programa', 'Empresa'], ev.map(x => [x.f, x.e, pEst(x.p).nombre, pProg(x.p), x.p.empresa || ''])); });
};

const CRIT = [['responsabilidad', 'Responsabilidad'], ['competencia', 'Competencia técnica'], ['equipo', 'Trabajo en equipo'], ['comunicacion', 'Comunicación'], ['puntualidad', 'Puntualidad']];
VIEWS.pr_eval = async box => {
  const list = await cargarPracticas(), puede = state.perfil.rol === 'practica';
  const evs = list.filter(p => one(p.evaluaciones));
  const form = puede && list.length ? `<div class="card"><h3>Evaluar práctica (rúbrica 1-5)</h3><form class="f" data-form="eval"><label class="w">Práctica<select name="practica_id">${opts(list.map(p => [p.id, pLabel(p)]))}</select></label>${CRIT.map(([k, l]) => `<label>${l}<select name="${k}">${opts(['5', '4', '3', '2', '1'], '4')}</select></label>`).join('')}<label class="w">Observaciones<textarea name="observacion" rows="2"></textarea></label><div class="w"><button class="btn" type="submit">Guardar evaluación</button></div></form><p class="muted">Los criterios son los de la rúbrica actual; si la institución define otros en el formato oficial, se reemplazan aquí.</p></div><br>` : '';
  box.innerHTML = head('Evaluación de la práctica', 'Formato de seguimiento a la práctica, con salida en PDF') + form +
    `<div class="card">${table(['Estudiante', 'Programa', 'Empresa', ...CRIT.map(c => c[1].split(' ')[0]), 'Nota', 'Resultado', ''], evs.map(p => { const e = one(p.evaluaciones); return [`<b>${esc(pEst(p).nombre)}</b>`, esc(pProg(p)), esc(p.empresa), ...CRIT.map(([k]) => e[k]), `<b>${num(e.nota)}</b>`, e.nota >= 3 ? '<span class="tag ok">Aprobada</span>' : '<span class="tag er">No aprobada</span>', `<button class="btn g s" data-act="pdf" data-id="${p.id}">PDF</button>`]; }))}</div>`;
  onForm(box, 'eval', async f => {
    const row = { practica_id: f.get('practica_id'), observacion: f.get('observacion').trim() || null }; CRIT.forEach(([k]) => row[k] = +f.get(k));
    await q(sb.from('evaluaciones').upsert(row, { onConflict: 'practica_id' })); toast('Evaluación guardada.'); go('pr_eval');
  });
  onAct(box, (a, d) => {
    if (a !== 'pdf') return; const p = list.find(x => x.id === d.id), e = one(p.evaluaciones);
    imprimir('Evaluación · formato de seguimiento a la práctica', ['Concepto', 'Detalle'], [['Estudiante', pEst(p).nombre], ['ID UPB', pEst(p).documento], ['Programa', pProg(p)], ['Empresa', p.empresa || ''], ['Tutor', p.tutor || ''], ['Periodo de práctica', `${p.inicio || ''} a ${p.fin || ''}`], ...CRIT.map(([k, l]) => [l + ' (1-5)', e[k]]), ['Nota final', num(e.nota)], ['Observaciones', e.observacion || '']]);
  });
};

VIEWS.pr_tutor = async box => {
  const list = await cargarReg(), puede = state.perfil.rol === 'practica';
  const form = puede && list.length ? `<div class="card"><h3>Registrar contacto y evaluación del tutor</h3><form class="f" data-form="tutor"><label class="w">Práctica<select name="id">${opts(list.map(p => [p.id, pLabel(p)]))}</select></label><label>Nombre del tutor o líder<input name="tutor" maxlength="120"></label><label>Contacto del tutor<input name="tutor_contacto" maxlength="120"></label><label>Evaluación del tutor (1-5)<select name="tutor_eval_nota"><option value="">—</option>${opts(['5', '4', '3', '2', '1'])}</select></label><label>Fecha de la evaluación<input type="date" name="tutor_eval_fecha" value="${hoy()}"></label><label class="w">Observaciones del tutor<textarea name="tutor_eval_obs" rows="2" maxlength="1000"></textarea></label><div class="w"><button class="btn" type="submit">Guardar</button></div></form></div><br>` : '';
  box.innerHTML = head('Tutor empresarial', 'Contacto del tutor en la empresa y su evaluación del estudiante') + form +
    `<div class="card">${exportBar('pr_tutor')}${table(['Empresa', 'Estudiante', 'Tutor', 'Contacto', 'Nota', 'Fecha', 'Observaciones'], list.map(p => [esc(p.empresa), `<b>${esc(pEst(p).nombre)}</b>`, esc(p.tutor), esc(p.tutor_contacto), p.tutor_eval_nota ?? '—', esc(p.tutor_eval_fecha), esc(p.tutor_eval_obs)]))}</div>`;
  bindExport(box);
  onForm(box, 'tutor', async f => {
    const row = { tutor: f.get('tutor').trim() || null, tutor_contacto: f.get('tutor_contacto').trim() || null, tutor_eval_nota: f.get('tutor_eval_nota') ? +f.get('tutor_eval_nota') : null, tutor_eval_fecha: f.get('tutor_eval_nota') ? f.get('tutor_eval_fecha') || null : null, tutor_eval_obs: f.get('tutor_eval_obs').trim() || null };
    await q(sb.from('practicas').update(row).eq('id', f.get('id'))); toast('Tutor guardado.'); go('pr_tutor');
  });
};

VIEWS.pr_docs = async box => {
  const [list, docs] = await Promise.all([cargarPracticas(), q(sb.from('practica_documentos').select('*').order('creado', { ascending: false }).limit(500))]);
  const puede = state.perfil.rol === 'practica', mp = Object.fromEntries(list.map(p => [p.id, p]));
  const periodos = [...new Set(docs.map(d => d.periodo))].sort().reverse(), vis = docs.filter(d => !state.fper || d.periodo === state.fper);
  const form = puede && list.length ? `<div class="card"><h3>Cargar documento</h3><form class="f" data-form="doc"><label class="w">Práctica<select name="practica_id" required>${opts(list.map(p => [p.id, pLabel(p)]))}</select></label><label>Tipo<select name="tipo">${opts(['Convenio', 'Afiliación ARL', 'Carta de presentación', 'Otro'])}</select></label><label>Periodo<input name="periodo" value="${esc(state.periodo)}" required maxlength="20"></label><label class="w">Archivo (PDF, Word o imagen, máx. 10 MB)<input type="file" name="archivo" required accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"></label><div class="w"><button class="btn" type="submit">Subir documento</button></div></form></div><br>` : '';
  box.innerHTML = head('Documentos de práctica', 'Convenio, afiliación a ARL, carta de presentación y demás soportes, por periodo') + form +
    `<div class="card"><div class="tools"><label style="margin:0">Periodo<select data-chg="fper"><option value="">Todos</option>${opts(periodos, state.fper)}</select></label></div>${table(['Periodo', 'Tipo', 'Estudiante', 'Empresa', 'Cargado', 'Archivo'], vis.map(d => { const p = mp[d.practica_id]; return [esc(d.periodo), tag(d.tipo), `<b>${esc(p ? pEst(p).nombre : '')}</b>`, esc(p?.empresa), esc((d.creado || '').slice(0, 10)), `<button class="btn g s" data-act="dl" data-p="${esc(d.archivo)}">Descargar</button>`]; }))}</div>`;
  onChange(box, (k, d, v) => { state.fper = v; go('pr_docs'); });
  onForm(box, 'doc', async f => {
    const path = await subir('practica', f.get('practica_id'), f.get('archivo')); if (!path) throw new Error('Adjunta un archivo.');
    await q(sb.from('practica_documentos').insert({ practica_id: f.get('practica_id'), tipo: f.get('tipo'), periodo: f.get('periodo').trim(), archivo: path })); toast('Documento cargado.'); go('pr_docs');
  });
  onAct(box, (a, d) => { if (a === 'dl') return descargar('practica', d.p); });
};

VIEWS.pr_convenios = async box => {
  const [cv, list] = await Promise.all([q(sb.from('convenios').select('*').order('empresa')), cargarPracticas()]);
  const puede = state.perfil.rol === 'practica', conv = new Set(cv.map(c => c.empresa.toLowerCase()));
  const sin = [...new Set(list.map(p => p.empresa).filter(Boolean))].filter(e => !conv.has(e.toLowerCase()));
  const form = puede ? `<div class="card"><h3>Registrar estado del convenio</h3><form class="f" data-form="conv"><label>Empresa<input name="empresa" required maxlength="120" list="dl-emp"></label><datalist id="dl-emp">${sin.map(e => `<option value="${esc(e)}">`).join('')}</datalist><label>Estado<select name="estado">${opts(['Vigente', 'En trámite', 'Vencido', 'Sin convenio'], 'En trámite')}</select></label><label>Inicio<input type="date" name="inicio"></label><label>Fin<input type="date" name="fin"></label><label class="w">Observación<textarea name="observacion" rows="2" maxlength="1000"></textarea></label><div class="w"><button class="btn" type="submit">Guardar convenio</button></div></form></div><br>` : '';
  const tg = e => `<span class="tag ${{ Vigente: 'ok', 'En trámite': 'wa', Vencido: 'er' }[e] || ''}">${esc(e)}</span>`;
  box.innerHTML = head('Estado del convenio', 'Convenios con las empresas donde hay estudiantes en práctica') + form +
    (sin.length ? `<div class="card"><div class="msg">Empresas con estudiantes y <b>sin convenio registrado</b>: ${esc(sin.join(', '))}</div></div><br>` : '') +
    `<div class="card">${table(['Empresa', 'Estado', 'Inicio', 'Fin', 'Estudiantes', 'Observación', ''], cv.map(c => [`<b>${esc(c.empresa)}</b>`, puede ? `<select data-chg="estado" data-id="${c.id}">${opts(['Vigente', 'En trámite', 'Vencido', 'Sin convenio'], c.estado)}</select>` : tg(c.estado), esc(c.inicio), `${esc(c.fin)}${c.fin && dias(c.fin) < 0 && c.estado === 'Vigente' ? ' <span class="tag er">Fecha cumplida</span>' : ''}`, list.filter(p => (p.empresa || '').toLowerCase() === c.empresa.toLowerCase()).length, esc(c.observacion), puede ? `<button class="btn d s" data-act="del" data-id="${c.id}">Eliminar</button>` : '']))}</div>`;
  onForm(box, 'conv', async f => {
    const row = { empresa: f.get('empresa').trim(), estado: f.get('estado'), inicio: f.get('inicio') || null, fin: f.get('fin') || null, observacion: f.get('observacion').trim() || null };
    try { await q(sb.from('convenios').insert(row)); } catch (e) { throw new Error(e.code === '23505' ? 'Ya hay un convenio con esa empresa; cambia su estado en la tabla.' : e.message); }
    toast('Convenio guardado.'); go('pr_convenios');
  });
  onChange(box, async (k, d, v) => { await q(sb.from('convenios').update({ estado: v }).eq('id', d.id)); toast('Estado actualizado.'); go('pr_convenios'); });
  onAct(box, async (a, d) => { if (a === 'del' && confirm('¿Eliminar este convenio?')) { await q(sb.from('convenios').delete().eq('id', d.id)); go('pr_convenios'); } });
};

VIEWS.pr_arl = async box => {
  const list = await cargarReg(), fp = state.afp || '';
  const progs = [...new Set(list.map(pProg).filter(Boolean))].sort();
  const vis = list.filter(p => !fp || pProg(p) === fp);
  const cnt = k => list.filter(p => arlEst(p) === k).length;
  box.innerHTML = head('Estado de la ARL', escribePr() ? 'La afiliación se registra en el Registro de práctica de cada estudiante (sección 4)' : 'Estado de afiliación de los estudiantes en práctica') +
    `<div class="grid">${kpi('c', cnt('Vigente'), 'Vigentes')}${kpi('e', cnt('Por vencer'), 'Por vencer (15 días)')}${kpi('b', cnt('Vencida'), 'Vencidas')}${kpi('', cnt('Sin afiliación completa') + cnt('Programada'), 'Sin afiliación / programadas')}</div>
    <div class="card"><div class="filt"><label>Programa<select data-chg="afp"><option value="">Todos</option>${opts(progs, fp)}</select></label>${exportBar('pr_arl')}</div>
    ${table(['Estudiante', 'Programa', 'Solicitud', 'Inicio', 'Fin', 'Estado', ''], vis.map(p => { const [t, c] = arlEstado(p); return [`<b>${esc(pEst(p).nombre)}</b><br><small class="muted">${esc(pEst(p).documento || '')}</small>`, esc(pProg(p)), esc(p.arl_solicitud), esc(p.arl_inicio), esc(p.arl_fin), `<span class="tag ${c}">${t}</span>`, escribePr() ? `<button class="btn g s" data-act="edit" data-id="${p.id}">Registrar / editar</button>` : '']; }))}</div>`;
  bindExport(box);
  onChange(box, (k, d, v) => { state.afp = v; go('pr_arl'); });
  onAct(box, (a, d) => { if (a === 'edit') { state.sel = d.id; go('pr_registro'); } });
};

VIEWS.pr_alertas = async box => {
  const list = await cargarReg(), arls = list;
  const mod = list.filter(p => p.nrc_fin && dias(p.nrc_fin) <= 7).sort((a, b) => a.nrc_fin.localeCompare(b.nrc_fin));
  const proc = list.filter(p => p.fin && dias(p.fin) <= 15).sort((a, b) => a.fin.localeCompare(b.fin));
  const arlv = arls.filter(a => ['Vencida', 'Por vencer'].includes(arlEstado(a)[0]));
  const t = (f) => { const d = dias(f); return d < 0 ? `<span class="tag er">Terminó hace ${-d} d</span>` : d === 0 ? '<span class="tag wa">Hoy</span>' : `<span class="tag wa">En ${d} d</span>`; };
  box.innerHTML = head('Alertas de práctica', 'Dos alertas independientes: fin del módulo (ligada al NRC) y fin del proceso de práctica') +
    `<div class="grid g2"><div class="card"><h3>Fin del módulo de práctica (≤ 7 días, según el fin del NRC)</h3>${table(['Estudiante', 'NRC', 'Fin del NRC', ''], mod.map(p => [`<b>${esc(pEst(p).nombre)}</b>`, esc(p.nrc), esc(p.nrc_fin), t(p.nrc_fin)]))}</div>
    <div class="card"><h3>Fin del proceso de práctica (≤ 15 días, independiente del NRC)</h3>${table(['Estudiante', 'Empresa', 'Fin', ''], proc.map(p => [`<b>${esc(pEst(p).nombre)}</b>`, esc(p.empresa), esc(p.fin), t(p.fin)]))}</div></div>
    <div class="card"><h3>ARL vencida o por vencer</h3>${table(['Estudiante', 'Fin de la ARL', 'Estado'], arlv.map(a => [`<b>${esc(pEst(a).nombre)}</b>`, esc(a.arl_fin), `<span class="tag ${arlEstado(a)[1]}">${arlEstado(a)[0]}</span>`]))}</div><br>
    <div class="card"><button class="btn" data-act="gen">Generar avisos en la plataforma</button><p class="muted">Crea un aviso (sección Avisos) para la docente de práctica y coordinación por cada alerta, sin repetirlos. El envío por <b>correo</b> aún no está conectado: requiere un servicio de correo (ver README). La alerta por horas pendientes se retiró según la matriz.</p></div>`;
  onAct(box, async a => { if (a === 'gen') { const r = await q(sb.rpc('generar_alertas_practica')); toast(`Avisos creados: ${r.avisos}.`); } });
};

/* =====================  COORDINADOR Y DOCENTE  ===================== */
const aulaSel = '*, estudiantes(nombre,ficha,documento,programas(nombre))';
const eN = r => one(r.estudiantes)?.nombre || '', eP = r => one(one(r.estudiantes)?.programas)?.nombre || '', eF = r => one(r.estudiantes)?.ficha || '';
const CASOS_EST = ['Abierto', 'En seguimiento', 'Cerrado'];
/* Riesgo de deserción: criterio propuesto (ajustable con la coordinación) */
function riesgo(ses, aus) { const p = ses ? aus / ses * 100 : 0; return ses >= 3 && (p >= 25 || aus >= 4) ? ['Alto', 'er'] : ses >= 3 && (p >= 15 || aus >= 2) ? ['Medio', 'wa'] : ['Bajo', 'ok']; }
function resumenAsistencia(rows) {
  const m = {};
  rows.forEach(a => { const k = a.estudiante_id, x = m[k] ||= { nombre: eN(a), prog: eP(a), ficha: eF(a), ses: 0, aus: 0, tar: 0, at: 0, me: 0, ra: 0 }; x.ses++; if (a.asistencia === 'Ausente') x.aus++; if (a.asistencia === 'Tarde') x.tar++; x.at += a.atencion || 0; x.me += a.memoria || 0; x.ra += a.razonamiento || 0; });
  return Object.values(m).map(x => ({ ...x, pct: x.ses ? (x.ses - x.aus) / x.ses * 100 : 0, riesgo: riesgo(x.ses, x.aus), prom: k => x.ses ? x[k] / x.ses : 0 }));
}

VIEWS.docentes = async box => {
  const [dd, progs, cs] = await Promise.all([datosDocentes(), q(sb.from('programas').select('id,nombre').order('nombre')), q(sb.from('cartas').select('modulo'))]);
  const mods = [...new Set(cs.map(c => c.modulo.trim()))].sort();
  const coord = state.perfil.rol === 'coordinador';
  const fp = state.dfp || '', fs = state.dfs || '', fe = state.dfe || '';
  const lista = dd.asig.filter(a => (!fp || a._prog === fp) && (!fs || a.sede === fs) && (!fe || a._v[0] === fe));
  const form = coord ? `<div class="card"><h3>Vincular docente</h3>${dd.docs.length ? `<form class="f" data-form="asig"><label>Docente<select name="docente_id" required>${opts(dd.docs.map(u => [u.id, `${u.nombre || ''} · ${u.email}`]))}</select></label><label>Programa<select name="programa_id" required>${opts(progs.map(p => [p.id, p.nombre]))}</select></label><label>Módulo (opcional)<input name="modulo" maxlength="120" list="mods" autocomplete="off" placeholder="Vacío = todos los módulos"></label><datalist id="mods">${mods.map(m => `<option value="${esc(m)}">`).join('')}</datalist><label>NRC<input name="ficha" maxlength="40"></label>
      <label>Oferta<select name="oferta"><option value="">—</option>${opts(OFERTAS)}</select></label><label>Sede<select name="sede"><option value="">—</option>${opts(SEDES)}</select></label><label>Semestre<select name="semestre"><option value="">—</option>${opts(SEMESTRES)}</select></label><label>Año<input type="number" name="anio" min="2000" max="2100" value="2027"></label><label>Periodo<input name="periodo" maxlength="20" placeholder="Ej. 16"></label>
      <label><span class="req">Inicio del módulo</span><input type="date" name="fecha_inicio" required></label><label><span class="req">Fin del módulo</span><input type="date" name="fecha_fin" required></label><div style="align-self:end"><button class="btn" type="submit">Vincular</button></div></form>` : '<div class="msg">Aún no hay usuarios con rol Docente. El administrador del sistema debe asignarlo en <b>Usuarios y roles</b>.</div>'}</div><br>` : '';
  box.innerHTML = head('Docentes', (coord || state.perfil.rol === 'jefe') ? 'La vinculación define lo que cada docente ve (novedades, cartas, estudiantes y seguimiento del programa y del módulo) y permite controlar su carga y fechas' : 'Tus vinculaciones a programas y módulos') + form +
    `<div class="card"><div class="filt"><label>Programa<select data-chg="dfp"><option value="">Todos</option>${opts(progs.map(p => p.nombre), fp)}</select></label><label>Sede<select data-chg="dfs"><option value="">Todas</option>${opts(SEDES, fs)}</select></label><label>Estado<select data-chg="dfe"><option value="">Todos</option>${opts(['En curso', 'Por finalizar', 'Programado', 'Finalizado', 'Sin fechas'], fe)}</select></label>${exportBar('docentes')}</div>
    ${table(['Docente', 'Programa', 'Módulo', 'NRC', 'Oferta', 'Sede', 'Sem.', 'Año', 'Periodo', 'Inicio', 'Fin', 'Estado', ''], lista.map(a => [`<b>${esc(a._doc)}</b>`, esc(a._prog), esc(a.modulo || 'Todos'), esc(a.ficha), esc(a.oferta), esc(a.sede), esc(a.semestre), esc(a.anio), esc(a.periodo), `<span class="nw">${esc(a.fecha_inicio)}</span>`, `<span class="nw">${esc(a.fecha_fin)}</span>`, `<span class="tag ${a._v[1]}">${esc(a._v[0])}</span>${a._v[2] != null && ['En curso', 'Por finalizar', 'Programado'].includes(a._v[0]) ? `<br><small class="muted">${a._v[0] === 'Programado' ? 'Inicia en ' : 'Faltan '}${a._v[2]} d</small>` : ''}`, coord ? `<button class="btn d s" data-act="del" data-id="${a.id}">Quitar</button>` : '']))}</div>`;
  bindExport(box);
  onChange(box, async (k, d, v) => { state[k] = v; go('docentes'); });
  onForm(box, 'asig', async f => {
    if (f.get('fecha_fin') < f.get('fecha_inicio')) throw new Error('La fecha de fin no puede ser anterior a la de inicio.');
    await q(sb.from('asignaciones_docentes').insert({ docente_id: f.get('docente_id'), programa_id: f.get('programa_id'), modulo: f.get('modulo').trim() || null, ficha: f.get('ficha').trim() || null, oferta: f.get('oferta') || null, sede: f.get('sede') || null, semestre: f.get('semestre') || null, anio: +f.get('anio') || null, periodo: f.get('periodo').trim() || null, fecha_inicio: f.get('fecha_inicio'), fecha_fin: f.get('fecha_fin') }));
    toast('Docente vinculado.'); go('docentes');
  });
  onAct(box, async (a, d) => { if (a === 'del' && confirm('¿Quitar esta vinculación? El docente dejará de ver la información de ese programa o módulo.')) { await q(sb.from('asignaciones_docentes').delete().eq('id', d.id)); go('docentes'); } });
};
DS.docentes = { t: 'Vinculación de docentes', cab: ['Docente', 'Programa', 'Módulo', 'NRC', 'Oferta', 'Sede', 'Semestre', 'Año', 'Periodo', 'Inicio', 'Fin', 'Estado'], load: async () => (await datosDocentes()).asig.map(a => [a._doc, a._prog, a.modulo || 'Todos', a.ficha, a.oferta, a.sede, a.semestre, a.anio, a.periodo, a.fecha_inicio, a.fecha_fin, a._v[0]]) };

VIEWS.casos = async box => {
  const rows = (await q(sb.from('aula').select(aulaSel).neq('caso_especial', 'Ninguno').order('fecha', { ascending: false }).limit(500)));
  const abiertos = rows.filter(r => r.caso_estado !== 'Cerrado').length;
  const estud = new Set(rows.map(r => r.estudiante_id)).size;
  box.innerHTML = head('Casos especiales', 'Información sensible: solo docentes y coordinación (Ley 1581 de 2012)') +
    `<div class="grid">${kpi('e', abiertos, 'Casos abiertos o en seguimiento')}${kpi('c', rows.length - abiertos, 'Casos cerrados')}${kpi('', estud, 'Estudiantes con casos')}</div>
    <div class="card"><div class="tools"><button class="btn g s" data-act="csv">Descargar Excel (.xlsx)</button><button class="btn g s" data-act="pdf">PDF / Imprimir</button></div>${table(['Fecha', 'Estudiante', 'Programa · NRC', 'Caso', 'Observaciones', 'Compromisos', 'Estado de la atención'], rows.map(r => [esc(r.fecha), `<b>${esc(eN(r))}</b>`, `${esc(eP(r))}<br><small class="muted">${esc(eF(r))}</small>`, `<span class="tag er">${esc(r.caso_especial)}</span>`, esc(r.observacion), esc(r.compromisos), `<select data-chg="cest" data-id="${r.id}" aria-label="Estado del caso">${opts(CASOS_EST, r.caso_estado)}</select>`]))}</div>`;
  const cab = ['Fecha', 'Estudiante', 'Programa', 'NRC', 'Caso', 'Observaciones', 'Compromisos', 'Estado'], fil = rows.map(r => [r.fecha, eN(r), eP(r), eF(r), r.caso_especial, r.observacion, r.compromisos, r.caso_estado]);
  onAct(box, a => { if (a === 'csv') descargarCSV('Casos especiales', cab, fil); if (a === 'pdf') imprimir('Casos especiales', cab, fil); });
  onChange(box, async (k, d, v) => { await q(sb.from('aula').update({ caso_estado: v }).eq('id', d.id)); toast('Estado actualizado.'); go('casos'); });
};

VIEWS.reportes = async box => {
  const [nov, aula, ests, progs] = await Promise.all([q(sb.from('novedades').select('tipo,rep_programa,estado,creado').limit(5000)), q(sb.from('aula').select(aulaSel).limit(5000)), q(sb.from('estudiantes').select('estado,programa_id,programas(nombre)')), q(sb.from('programas').select('nombre').order('nombre'))]);
  const anios = [...new Set(nov.map(n => (n.creado || '').slice(0, 4)).concat(state.periodo))].sort().reverse(), an = state.fanio || state.periodo;
  const vn = nov.filter(n => (n.creado || '').startsWith(an));
  const motivos = [...new Set(vn.map(n => n.tipo))].sort(), pr = [...new Set(vn.map(n => n.rep_programa || 'Sin programa'))].sort();
  const cabN = ['Motivo', ...pr, 'Total'], filN = motivos.map(m => { const c = pr.map(p => vn.filter(n => n.tipo === m && (n.rep_programa || 'Sin programa') === p).length); return [m, ...c, c.reduce((a, b) => a + b, 0)]; });
  const res = resumenAsistencia(aula).sort((a, b) => a.pct - b.pct);
  const porPF = {}; res.forEach(r => { const k = r.prog + '|' + r.ficha, x = porPF[k] ||= { prog: r.prog, ficha: r.ficha, n: 0, pct: 0, alto: 0 }; x.n++; x.pct += r.pct; if (r.riesgo[0] === 'Alto') x.alto++; });
  const cabA = ['Programa', 'NRC', 'Estudiantes con registros', 'Asistencia promedio %', 'Riesgo alto'], filA = Object.values(porPF).map(x => [x.prog, x.ficha, x.n, num(x.pct / x.n), x.alto]);
  const act = ests.filter(e => e.estado === 'Activo').length, grad = ests.filter(e => e.estado === 'Graduado').length, ret = ests.filter(e => e.estado === 'Retirado').length;
  const cabI = ['Programa', 'Activos', 'Graduados', 'Retirados'], filI = progs.map(p => { const es = ests.filter(e => one(e.programas)?.nombre === p.nombre); return [p.nombre, es.filter(e => e.estado === 'Activo').length, es.filter(e => e.estado === 'Graduado').length, es.filter(e => e.estado === 'Retirado').length]; });
  const sec = (t, cab, fil, k) => `<div class="card" style="margin-bottom:14px"><div class="tools"><b>${t}</b><button class="btn g s" data-act="csv" data-k="${k}">Excel (CSV)</button><button class="btn g s" data-act="pdf" data-k="${k}">PDF</button></div>${table(cab, fil.map(r => r.map(esc)))}</div>`;
  const SETS = { n: ['Consolidado de novedades ' + an, cabN, filN], a: ['Asistencia por programa y NRC', cabA, filA], i: ['Informe institucional: estudiantes por programa', cabI, filI] };
  box.innerHTML = head('Reportes e informes', 'Consolidados para coordinación, certificación y entes de control') +
    `<div class="card" style="margin-bottom:14px"><label style="margin:0;max-width:200px">Año<select data-chg="anio">${opts(anios, an)}</select></label></div>` +
    sec('Novedades por motivo y programa (' + an + ')', cabN, filN, 'n') + sec('Asistencia por programa y NRC', cabA, filA, 'a') +
    `<div class="card" style="margin-bottom:14px"><h3>Riesgo de deserción por estudiante</h3><p class="muted">Criterio propuesto, ajustable con coordinación: <b>alto</b> si inasistencia ≥ 25 % o 4 ausencias; <b>medio</b> si ≥ 15 % o 2 ausencias (mínimo 3 sesiones registradas).</p>${table(['Estudiante', 'Programa · NRC', 'Sesiones', 'Ausencias', 'Asistencia', 'Riesgo'], res.filter(r => r.riesgo[0] !== 'Bajo').map(r => [`<b>${esc(r.nombre)}</b>`, `${esc(r.prog)}<br><small class="muted">${esc(r.ficha)}</small>`, r.ses, r.aus, num(r.pct) + '%', `<span class="tag ${r.riesgo[1]}">${r.riesgo[0]}</span>`]))}</div>` +
    sec(`Informe institucional · ${act} activos, ${grad} graduados, ${ret} retirados`, cabI, filI, 'i');
  onChange(box, (k, d, v) => { state.fanio = v; go('reportes'); });
  onAct(box, (a, d) => { const s = SETS[d.k]; if (!s) return; if (a === 'csv') descargarCSV(s[0], s[1], s[2]); if (a === 'pdf') imprimir(s[0], s[1], s[2]); });
};

VIEWS.alertas = async box => {
  const rol = state.perfil.rol; let html = '';
  if (rol === 'admin_financiero') return VIEWS.fin_alertas(box);
  {
    const [aula, nov, pr] = await Promise.all([q(sb.from('aula').select(aulaSel).eq('asistencia', 'Ausente').gte('fecha', new Date(Date.now() - 30 * 864e5).toLocaleDateString('en-CA'))), q(sb.from('novedades').select('*').eq('estado', 'Pendiente').order('creado')), cargarReg()]);
    const por = {}; aula.forEach(a => { const x = por[a.estudiante_id] ||= { n: eN(a), p: eP(a), f: eF(a), c: 0 }; x.c++; });
    const reit = Object.values(por).filter(x => x.c >= 3).sort((a, b) => b.c - a.c), viejas = nov.filter(n => (Date.now() - Date.parse(n.creado)) / 864e5 >= 3);
    const fin = pr.filter(p => (p.nrc_fin && dias(p.nrc_fin) <= 7) || (p.fin && dias(p.fin) <= 15));
    const mf = (await datosDocentes()).asig.filter(x => x._v[0] === 'Por finalizar');
    html = `<div class="grid g2"><div class="card"><h3>Ausencias reiteradas (3 o más en 30 días)</h3>${table(['Estudiante', 'Programa · NRC', 'Ausencias'], reit.map(x => [`<b>${esc(x.n)}</b>`, `${esc(x.p)}<br><small class="muted">${esc(x.f)}</small>`, `<span class="tag er">${x.c}</span>`]))}</div>
      <div class="card"><h3>Novedades sin resolver (3 días o más)</h3>${table(['Estudiante', 'Motivo', 'Reportada'], viejas.map(n => [`<b>${esc(n.rep_nombre)}</b>`, tag(n.tipo), esc((n.creado || '').slice(0, 10))]))}</div></div>
      <div class="card"><h3>Módulos de docentes por finalizar (7 días)</h3>${table(['Docente', 'Programa', 'Módulo', 'Sede', 'Fin', 'Faltan'], mf.map(x => [`<b>${esc(x._doc)}</b>`, esc(x._prog), esc(x.modulo || 'Todos'), esc(x.sede), esc(x.fecha_fin), `<span class="tag wa">${x._v[2]} d</span>`]))}</div>
      <div class="card"><h3>Prácticas por terminar</h3>${table(['Estudiante', 'Empresa', 'Fin del NRC', 'Fin del proceso'], fin.map(p => [`<b>${esc(pEst(p).nombre)}</b>`, esc(p.empresa), esc(p.nrc_fin), esc(p.fin)]))}</div>`;
  }
  box.innerHTML = head('Alertas', 'Situaciones que requieren atención') + html;
};

VIEWS.valoraciones = async box => {
  const [ests, rows] = await Promise.all([q(sb.from('estudiantes').select('id,nombre,ficha').eq('estado', 'Activo').order('nombre')), q(sb.from('valoraciones').select('*, estudiantes(nombre,ficha)').order('fecha', { ascending: false }).limit(300))]);
  const cuenta = k => rows.filter(r => r.valoracion === k).length;
  box.innerHTML = head('Valoraciones por resultado de aprendizaje', 'Registro del nivel alcanzado por cada estudiante') +
    `<div class="card"><h3>Registrar valoración</h3><form class="f" data-form="val"><label>Estudiante<select name="estudiante_id" required>${opts(ests.map(e => [e.id, `${e.nombre}${e.ficha ? ' · ' + e.ficha : ''}`]))}</select></label><label>Módulo<input name="modulo" required maxlength="120"></label><label class="w">Resultado de aprendizaje<input name="resultado" required maxlength="300"></label><label>Valoración<select name="valoracion">${opts(['Alcanzado', 'En proceso', 'No alcanzado'])}</select></label><label>Fecha<input type="date" name="fecha" value="${hoy()}" required></label><label class="w">Observación<textarea name="observacion" rows="2" maxlength="1000"></textarea></label><div class="w"><button class="btn" type="submit">Guardar</button></div></form></div><br>
    <div class="grid">${kpi('c', cuenta('Alcanzado'), 'Alcanzados')}${kpi('e', cuenta('En proceso'), 'En proceso')}${kpi('b', cuenta('No alcanzado'), 'No alcanzados')}</div>
    <div class="card">${table(['Fecha', 'Estudiante', 'Módulo', 'Resultado', 'Valoración', 'Observación'], rows.map(r => [esc(r.fecha), `<b>${esc(eN(r))}</b>`, esc(r.modulo), esc(r.resultado), `<span class="tag ${{ Alcanzado: 'ok', 'En proceso': 'wa', 'No alcanzado': 'er' }[r.valoracion]}">${esc(r.valoracion)}</span>`, esc(r.observacion)]))}</div>`;
  onForm(box, 'val', async f => { await q(sb.from('valoraciones').insert({ estudiante_id: f.get('estudiante_id'), modulo: f.get('modulo').trim(), resultado: f.get('resultado').trim(), valoracion: f.get('valoracion'), fecha: f.get('fecha'), observacion: f.get('observacion').trim() || null })); toast('Valoración guardada.'); go('valoraciones'); });
};

VIEWS.historial = async box => {
  const ests = await q(sb.from('estudiantes').select('id,nombre,ficha,documento,programas(nombre)').order('nombre'));
  const e = ests.find(x => x.id === state.hist);
  let cuerpo = '<div class="card empty">Selecciona un estudiante para ver su historial.</div>';
  if (e) {
    const [aula, val, nov] = await Promise.all([q(sb.from('aula').select('*').eq('estudiante_id', e.id).order('fecha', { ascending: false })), q(sb.from('valoraciones').select('*').eq('estudiante_id', e.id).order('fecha', { ascending: false })), q(sb.from('novedades').select('*').eq('estudiante_id', e.id).order('creado', { ascending: false }))]);
    const asis = aula.length ? aula.filter(a => a.asistencia !== 'Ausente').length / aula.length * 100 : 0, av = k => aula.length ? aula.reduce((a, x) => a + (x[k] || 0), 0) / aula.length : 0;
    cuerpo = `<div class="grid">${kpi('', aula.length, 'Sesiones registradas')}${kpi('c', num(asis) + '%', 'Asistencia')}${kpi('b', val.filter(v => v.valoracion === 'Alcanzado').length + '/' + val.length, 'Resultados alcanzados')}${kpi('e', nov.length, 'Novedades')}</div>
    <div class="grid g2"><div class="card"><h3>Procesos cognitivos (promedio)</h3>${bars([['Atención', +av('atencion').toFixed(1)], ['Memoria', +av('memoria').toFixed(1)], ['Razonamiento', +av('razonamiento').toFixed(1)]], 5)}</div>
    <div class="card"><h3>Valoraciones</h3>${table(['Fecha', 'Módulo', 'Resultado', 'Nivel'], val.map(v => [esc(v.fecha), esc(v.modulo), esc(v.resultado), esc(v.valoracion)]))}</div></div>
    <div class="card" style="margin-bottom:14px"><h3>Seguimiento en aula</h3>${table(['Fecha', 'Asistencia', 'Aten.', 'Mem.', 'Raz.', 'Caso', 'Observaciones', 'Compromisos'], aula.map(a => [esc(a.fecha), tag(a.asistencia), a.atencion, a.memoria, a.razonamiento, a.caso_especial === 'Ninguno' ? '—' : `<span class="tag er">${esc(a.caso_especial)}</span>`, esc(a.observacion), esc(a.compromisos)]))}</div>
    <div class="card"><h3>Novedades reportadas</h3>${table(['Fecha', 'Motivo', 'Descripción', 'Estado'], nov.map(n => [esc((n.creado || '').slice(0, 10)), tag(n.tipo), esc(n.detalle), tag(n.estado)]))}</div>`;
  }
  box.innerHTML = head('Historial del estudiante', 'Seguimiento en aula, valoraciones y novedades en un solo lugar') +
    `<div class="card" style="margin-bottom:14px"><label style="margin:0">Estudiante<select data-chg="hist"><option value="">— Selecciona —</option>${opts(ests.map(x => [x.id, `${x.nombre} · ${x.documento || ''} · ${x.ficha || ''}`]), state.hist)}</select></label></div>` + cuerpo;
  onChange(box, (k, d, v) => { state.hist = v; go('historial'); });
};

VIEWS.grupo = async box => {
  const [ests, aula, val] = await Promise.all([q(sb.from('estudiantes').select('id,nombre,ficha,documento,programas(nombre)').eq('estado', 'Activo').order('nombre')), q(sb.from('aula').select('estudiante_id,asistencia,atencion,memoria,razonamiento,caso_especial').limit(5000)), q(sb.from('valoraciones').select('estudiante_id,valoracion').limit(5000))]);
  const fichas = [...new Set(ests.map(e => e.ficha).filter(Boolean))].sort(), f = state.ficha || fichas[0] || '';
  const g = ests.filter(e => e.ficha === f);
  const cab = ['Estudiante', 'ID UPB', 'Sesiones', 'Asistencia %', 'Atención', 'Memoria', 'Razonamiento', 'Resultados alcanzados', 'Casos especiales'];
  const fil = g.map(e => { const a = aula.filter(x => x.estudiante_id === e.id), v = val.filter(x => x.estudiante_id === e.id), av = k => a.length ? a.reduce((s, x) => s + (x[k] || 0), 0) / a.length : 0; return [e.nombre, e.documento || '', a.length, a.length ? num(a.filter(x => x.asistencia !== 'Ausente').length / a.length * 100) : '—', num(av('atencion')), num(av('memoria')), num(av('razonamiento')), `${v.filter(x => x.valoracion === 'Alcanzado').length}/${v.length}`, a.filter(x => x.caso_especial !== 'Ninguno').length]; });
  box.innerHTML = head('Mi grupo', 'Asistencia y desempeño por NRC') +
    `<div class="card"><div class="tools"><label style="margin:0">NRC<select data-chg="ficha">${opts(fichas, f)}</select></label><button class="btn g s" data-act="csv">Descargar Excel (.xlsx)</button><button class="btn g s" data-act="pdf">PDF / Imprimir</button></div>${table(cab, fil.map(r => r.map(esc)))}</div>`;
  onChange(box, (k, d, v) => { state.ficha = v; go('grupo'); });
  onAct(box, a => { if (a === 'csv') descargarCSV('Grupo ' + f, cab, fil); if (a === 'pdf') imprimir('Reporte del grupo ' + f, cab, fil); });
};

/* =====  COORDINADOR ADMINISTRATIVO Y FINANCIERO  ===== */
/* Cada reporte se ve en pantalla y se exporta a Excel (.xlsx, una hoja por tabla) y a PDF. Escribe solo el Coordinador administrativo y financiero. */
const escribeFin = () => state.perfil.rol === 'admin_financiero';
state.fx = { periodo: '', programa: '', sede: '', oferta: '' };
const PROYECTOS = ['Estrategia Colegios', 'Media Técnica', 'Oferta abierta'];
const MOTIVOS = ['Financiero', 'Personal', 'Calidad académica', 'Psicológico', 'Médico', 'Laboral', 'Otros'];
const ESTADOS_LAB = ['Empleado', 'Desempleado', 'Independiente o emprendedor', 'Continúa estudiando', 'Sin información'];
const CONTRATOS = ['Contrato de aprendizaje', 'Término fijo', 'Término indefinido', 'Obra o labor', 'Prestación de servicios', 'Sin contrato'];
const RUBROS = ['Docentes', 'Materiales', 'Práctica', 'Otros'];
const IND = ['Matrícula', 'Permanencia', 'Deserción', 'Certificación'];
const sec = (t, cab, fm, filas, h) => ({ t, cab, fm, filas, h });
const sumBy = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
const pct = (a, b) => b ? +(a / b * 100).toFixed(1) : null;
const ord = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
const FMT = { c: v => cop(v), p: v => num(v) + '%', n: v => num(v), h: v => num(v) + ' h' };
function fmtc(v, f) {
  if (v === null || v === undefined || v === '') return f ? '<span class="muted">—</span>' : '';
  if (f === 't') return `<span class="tag ${{ 'Crítica': 'er', 'Alerta': 'wa' }[v] || ''}">${esc(v)}</span>`;
  if (f === 'b') return `<b>${esc(v)}</b>`;
  return FMT[f] ? FMT[f](v) : esc(v);
}
const secHtml = s => `<div class="card" style="margin-bottom:14px"><h3>${esc(s.t)}</h3>${s.nota ? `<p class="muted">${esc(s.nota)}</p>` : ''}${table(s.cab.map(esc), s.filas.slice(0, 300).map(r => r.map((v, i) => fmtc(v, s.fm[i]))))}${s.filas.length > 300 ? `<p class="muted">Se muestran 300 de ${s.filas.length} filas; el Excel trae todas.</p>` : ''}</div>`;
function imprimirSecs(titulo, secs) {
  const pa = $('#printarea');
  pa.innerHTML = `<h2>${esc(titulo)}</h2><p>SAFP · ${esc(new Date().toLocaleString('es-CO'))}</p>` + secs.map(s => `<h3>${esc(s.t)}</h3>` + table(s.cab.map(esc), s.filas.map(r => r.map((v, i) => fmtc(v, s.fm[i]))))).join('');
  window.addEventListener('afterprint', () => { pa.innerHTML = ''; }, { once: true }); window.print();
}

/* ---- Carga de datos (todo en memoria, sin límite de 1000 filas) ---- */
async function todos(tabla, sel) {
  let out = [], i = 0;
  for (;;) { const x = await q(sb.from(tabla).select(sel).range(i, i + 999)); out = out.concat(x); if (x.length < 1000) break; i += 1000; }
  return out;
}
async function cargaFin() {
  try {
    const [progs, ests, cartas, hd, pres, mp, becas, egr, reg, prs, cv, aus] = await Promise.all([
      q(sb.from('programas').select('id,nombre,cupos,horas').order('nombre')),
      todos('estudiantes', 'id,nombre,documento,ficha,programa_id,oferta,sede,semestre,anio,periodo,estado,motivo_retiro,fecha_retiro,obs_retiro'),
      todos('cartas', 'programa_id,modulo,horas'), todos('horas_dictadas', '*'), q(sb.from('presupuesto').select('*')), q(sb.from('metas_programa').select('*')),
      todos('becas', '*'), todos('egresados', '*'), todos('fin_registros', '*'),
      todos('practicas', 'id,estudiante_id,empresa,modalidad,tipo_contrato,vinculado,inicio,fin,convenio_id,convenios(empresa,estado)'),
      q(sb.from('convenios').select('*').order('empresa')),
      Promise.resolve(sb.rpc('ausencias_por_programa')).then(r => (r && !r.error && Array.isArray(r.data) ? r.data : []))
    ]);
    const nom = Object.fromEntries(progs.map(p => [p.id, p.nombre])), eid = Object.fromEntries(ests.map(e => [e.id, e]));
    const periodos = [...new Set([...ests.map(e => e.periodo), ...pres.map(x => x.periodo), ...hd.map(x => x.periodo), ...mp.map(x => x.periodo), ...reg.map(x => x.periodo)].filter(Boolean))].sort(ord);
    return { progs, ests, cartas, hd, pres, mp, becas, egr, reg, prs, cv, aus, nom, eid, periodos };
  } catch (e) {
    if (/does not exist|schema cache|Could not find|relation/i.test(e.message || '')) throw new Error('Falta ejecutar migracion_financiero.sql en Supabase. (' + e.message + ')');
    throw e;
  }
}
function filtrar(d, fx) {
  const pg = fx.programa, pe = fx.periodo;
  const ests = d.ests.filter(e => (!pg || e.programa_id === pg) && (!pe || e.periodo === pe) && (!fx.sede || e.sede === fx.sede) && (!fx.oferta || e.oferta === fx.oferta));
  const ids = new Set(ests.map(e => e.id)), fp = r => (!pg || r.programa_id === pg) && (!pe || r.periodo === pe);
  return { ...d, fx, ests, ids, progs: pg ? d.progs.filter(p => p.id === pg) : d.progs, hd: d.hd.filter(fp), pres: d.pres.filter(fp), mp: d.mp.filter(fp), reg: d.reg.filter(fp),
    becas: d.becas.filter(b => (!pe || b.periodo === pe) && ids.has(b.estudiante_id)), egr: d.egr.filter(x => ids.has(x.estudiante_id)), prs: d.prs.filter(p => ids.has(p.estudiante_id)) };
}

/* ---- Cálculos comunes ---- */
const cnt = (d, pid) => { const es = d.ests.filter(e => e.programa_id === pid), c = s => es.filter(e => e.estado === s).length; return { es, mat: es.length, act: c('Activo'), ret: c('Retirado'), grad: c('Graduado') }; };
const hProgP = (d, p) => sumBy(d.cartas.filter(c => c.programa_id === p.id), c => c.horas) || +p.horas || 0;
const hDictP = (d, pid) => sumBy(d.hd.filter(h => h.programa_id === pid), h => h.horas);
const egreso = h => (+h.horas || 0) * (+h.valor_hora || 0);
const valEst = (d, pid) => {
  const rs = d.pres.filter(x => x.programa_id === pid).sort((a, b) => ord(b.periodo, a.periodo)), r = rs.find(x => +x.valor_estudiante > 0);
  if (r) return +r.valor_estudiante;
  const n = d.ests.filter(e => e.programa_id === pid).length; return rs[0] && n ? +rs[0].asignado / n : 0;
};
const metaDe = (d, pid, ind) => { const rs = d.mp.filter(m => m.programa_id === pid && m.indicador === ind).sort((a, b) => ord(b.periodo, a.periodo)); return rs.length ? +rs[0].meta : null; };
const diasMora = r => r.vence && r.categoria === 'Cartera' ? Math.floor((Date.now() - Date.parse(r.vence)) / 864e5) : 0;
function calcMetas(d) {
  return d.progs.map(p => {
    const m = cnt(d, p.id), v = { 'Matrícula': m.mat, 'Permanencia': pct(m.act + m.grad, m.mat), 'Deserción': pct(m.ret, m.mat), 'Certificación': pct(m.grad, m.mat) };
    const meta = Object.fromEntries(IND.map(i => [i, metaDe(d, p.id, i)]));
    const cu = Object.fromEntries(IND.map(i => { const a = v[i], t = meta[i]; let c = null; if (t !== null && a !== null) c = i === 'Deserción' ? (a <= t ? 100 : pct(t, a)) : pct(a, t); return [i, c]; }));
    const def = IND.filter(i => cu[i] !== null);
    return { p, ...m, v, meta, cu, gen: def.length ? +(def.reduce((s, i) => s + Math.min(100, cu[i]), 0) / def.length).toFixed(1) : null };
  });
}
function calcAlertas(d) {
  const out = [], hoyD = hoy();
  d.progs.forEach(p => {
    const pr = d.pres.filter(x => x.programa_id === p.id), asg = sumBy(pr, x => x.asignado), eje = sumBy(pr, x => x.ejecutado), hp = hProgP(d, p), hd = hDictP(d, p.id);
    if (asg > 0) {
      const e = eje / asg * 100, av = hp ? hd / hp * 100 : null;
      if (e > 100) out.push(['Crítica', 'Desviación presupuestal', p.nombre, `Sobreejecución: se ejecutó ${num(e)}% del presupuesto asignado`, e]);
      else if (e < 25 && av !== null && av > 50) out.push(['Alerta', 'Desviación presupuestal', p.nombre, `Subejecución: ${num(e)}% del presupuesto con ${num(av)}% de las horas dictadas`, e]);
      else if (av !== null && Math.abs(e - av) > 25) out.push(['Alerta', 'Desviación presupuestal', p.nombre, `La ejecución presupuestal (${num(e)}%) se aleja del avance de horas (${num(av)}%)`, e]);
    }
    const mora = d.reg.filter(r => r.programa_id === p.id && diasMora(r) > 0);
    if (mora.length) out.push(['Alerta', 'Cartera en mora', p.nombre, `${mora.length} saldo(s) vencido(s) por ${cop(sumBy(mora, r => r.valor))}`, sumBy(mora, r => r.valor)]);
    const a = d.aus.find(x => x.programa_id === p.id); if (a && +a.estudiantes_riesgo > 0) out.push(['Alerta', 'Ausencias', p.nombre, `${a.estudiantes_riesgo} estudiante(s) con ausencias reiteradas (riesgo de deserción)`, +a.estudiantes_riesgo]);
  });
  calcMetas(d).forEach(m => IND.forEach(i => { const c = m.cu[i]; if (c !== null && c < 90) out.push([c < 70 ? 'Crítica' : 'Alerta', 'Incumplimiento de metas', m.p.nombre, `${i}: cumplimiento del ${num(c)}% (actual ${i === 'Matrícula' ? m.v[i] : num(m.v[i]) + '%'} frente a meta ${i === 'Matrícula' ? m.meta[i] : num(m.meta[i]) + '%'})`, c]); }));
  return out.sort((a, b) => (a[0] === 'Crítica' ? 0 : 1) - (b[0] === 'Crítica' ? 0 : 1));
}

/* ---- Secciones de reporte ---- */
const S = {};
S.avance = d => [
  sec('Avance por programa', ['Programa', 'Cupos', 'Matriculados', 'Activos', 'Retirados', 'Graduados', 'Ocupación de cupos %'], ['b', 'n', 'n', 'n', 'n', 'n', 'p'],
    d.progs.map(p => { const m = cnt(d, p.id); return [p.nombre, p.cupos, m.mat, m.act, m.ret, m.grad, pct(m.mat, p.cupos)]; }), 'Avance por programa'),
  sec('Detalle de estudiantes', ['Estudiante', 'ID UPB', 'Programa', 'Periodo', 'NRC', 'Oferta', 'Sede', 'Estado'], ['b', null, null, null, null, null, null, null],
    d.ests.slice().sort((a, b) => ord(d.nom[a.programa_id], d.nom[b.programa_id]) || ord(a.nombre, b.nombre)).map(e => [e.nombre, e.documento, d.nom[e.programa_id], e.periodo, e.ficha, e.oferta, e.sede, e.estado]), 'Detalle estudiantes')];
const normM = s => String(s || '').trim().toLowerCase();
S.horas = d => {
  const progr = d.progs.map(p => { const pg = hProgP(d, p), dc = hDictP(d, p.id); return [p.nombre, pg, dc, pct(dc, pg), Math.max(0, pg - dc)]; });
  const mods = []; d.progs.forEach(p => {
    const cm = {}; d.cartas.filter(c => c.programa_id === p.id).forEach(c => { cm[normM(c.modulo)] ||= { m: c.modulo, h: 0 }; cm[normM(c.modulo)].h += +c.horas || 0; });
    d.hd.filter(h => h.programa_id === p.id).forEach(h => { cm[normM(h.modulo)] ||= { m: h.modulo, h: 0 }; });
    Object.entries(cm).forEach(([k, x]) => { const dc = sumBy(d.hd.filter(h => h.programa_id === p.id && normM(h.modulo) === k), h => h.horas); mods.push([p.nombre, x.m, x.h, dc, pct(dc, x.h)]); });
  });
  const grp = {}; d.hd.forEach(h => { const k = [h.periodo, h.programa_id, normM(h.modulo), h.nrc || '', h.proyecto].join('|'); (grp[k] ||= { h, hs: 0 }).hs += +h.horas || 0; });
  const grupos = Object.values(grp).map(({ h, hs }) => { const c = sumBy(d.cartas.filter(c => c.programa_id === h.programa_id && normM(c.modulo) === normM(h.modulo)), c => c.horas); return [h.periodo, d.nom[h.programa_id], h.modulo, h.nrc, h.proyecto, c || null, hs, pct(hs, c)]; }).sort((a, b) => ord(a[0], b[0]) || ord(a[1], b[1]));
  const proy = d.progs.map(p => [p.nombre, ...PROYECTOS.map(y => sumBy(d.hd.filter(h => h.programa_id === p.id && h.proyecto === y), h => h.horas)), hDictP(d, p.id)]);
  return [sec('Horas programadas (cartas descriptivas) vs dictadas, por programa', ['Programa', 'Horas programadas', 'Horas dictadas', 'Avance %', 'Horas pendientes'], ['b', 'h', 'h', 'p', 'h'], progr, 'Horas por programa'),
    sec('Por módulo', ['Programa', 'Módulo', 'Horas programadas', 'Horas dictadas', 'Avance %'], ['b', null, 'h', 'h', 'p'], mods, 'Horas por módulo'),
    sec('Por grupo (NRC) y proyecto', ['Periodo', 'Programa', 'Módulo', 'NRC', 'Proyecto', 'Horas programadas del módulo', 'Horas dictadas', 'Avance %'], [null, 'b', null, null, null, 'h', 'h', 'p'], grupos, 'Horas por grupo'),
    sec('Horas dictadas por proyecto', ['Programa', ...PROYECTOS, 'Total'], ['b', 'h', 'h', 'h', 'h'], proy, 'Horas por proyecto')];
};
S.practica = d => {
  const act = d.ests.filter(e => e.estado === 'Activo'), enP = new Set(d.prs.map(p => p.estudiante_id));
  const det = d.prs.map(p => { const e = d.eid[p.estudiante_id] || {}; return [d.nom[e.programa_id], e.nombre, e.documento, e.periodo, e.estado, p.modalidad, p.tipo_contrato, p.empresa, one(p.convenios)?.empresa, p.vinculado ? 'Sí' : 'No', p.inicio, p.fin]; }).sort((a, b) => ord(a[0], b[0]) || ord(a[1], b[1]));
  const porProg = d.progs.map(p => { const m = cnt(d, p.id), n = d.prs.filter(x => (d.eid[x.estudiante_id] || {}).programa_id === p.id).length; return [p.nombre, m.act, n, pct(n, m.act)]; });
  const mod = {}; d.prs.forEach(p => { const k = (p.modalidad || 'Sin modalidad') + '|' + (p.tipo_contrato || 'Sin definir'); mod[k] = (mod[k] || 0) + 1; });
  const emp = {}; d.prs.forEach(p => { const k = p.empresa || '(sin empresa)'; (emp[k] ||= { n: 0, conv: one(p.convenios) }).n++; });
  const convs = d.cv.map(c => [c.empresa, c.estado, c.inicio, c.fin, emp[c.empresa]?.n || 0]);
  return [sec('Estudiantes en práctica', ['Programa', 'Estudiante', 'ID UPB', 'Periodo', 'Estado', 'Tipo de práctica', 'Tipo de contrato', 'Empresa o proyecto', 'Convenio', 'Vinculado', 'Inicio', 'Fin'], ['b', 'b', null, null, null, null, null, null, null, null, null, null], det, 'Estudiantes en práctica'),
    sec('Práctica por programa', ['Programa', 'Estudiantes activos', 'En práctica', '% en práctica'], ['b', 'n', 'n', 'p'], porProg, 'Práctica por programa'),
    sec('Tipo de práctica y tipo de contrato', ['Tipo de práctica', 'Tipo de contrato', 'Estudiantes'], [null, null, 'n'], Object.entries(mod).map(([k, n]) => [...k.split('|'), n]).sort((a, b) => b[2] - a[2]), 'Tipo práctica y contrato'),
    sec('Convenios y empresas', ['Empresa', 'Estado del convenio', 'Inicio', 'Fin', 'Estudiantes asignados'], ['b', null, null, null, 'n'], convs, 'Convenios y empresas')];
};
S.metas = d => {
  const m = calcMetas(d);
  return [sec('Tablero de metas por programa', ['Programa', 'Matriculados', 'Activos', 'Meta matrícula', 'Cumpl. matrícula %', 'Permanencia %', 'Meta permanencia %', 'Cumpl. permanencia %', 'Deserción %', 'Meta máx. deserción %', 'Cumpl. deserción %', 'Certificación %', 'Meta certificación %', 'Cumpl. certificación %', 'Cumplimiento general %'],
    ['b', 'n', 'n', 'n', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
    m.map(x => [x.p.nombre, x.mat, x.act, x.meta['Matrícula'], x.cu['Matrícula'], x.v['Permanencia'], x.meta['Permanencia'], x.cu['Permanencia'], x.v['Deserción'], x.meta['Deserción'], x.cu['Deserción'], x.v['Certificación'], x.meta['Certificación'], x.cu['Certificación'], x.gen]), 'Metas')];
};
S.egresados = d => {
  const gr = d.ests.filter(e => e.estado === 'Graduado'), em = Object.fromEntries(d.egr.map(x => [x.estudiante_id, x])), est = e => em[e.id]?.estado_laboral || 'Sin información', mat = d.ests.length;
  const porEst = ESTADOS_LAB.map(s => { const n = gr.filter(e => est(e) === s).length; return [s, n, pct(n, gr.length), pct(n, mat)]; });
  const porProg = d.progs.map(p => { const g = gr.filter(e => e.programa_id === p.id), m = cnt(d, p.id), n = s => g.filter(e => est(e) === s).length; return [p.nombre, m.mat, g.length, ...ESTADOS_LAB.map(n), pct(n('Empleado') + n('Independiente o emprendedor'), g.length)]; });
  const det = gr.map(e => [e.nombre, e.documento, d.nom[e.programa_id], e.periodo, est(e), em[e.id]?.empresa, em[e.id]?.cargo, em[e.id]?.fecha_vinculacion]).sort((a, b) => ord(a[2], b[2]) || ord(a[0], b[0]));
  return [sec('Estado laboral de los egresados', ['Estado laboral', 'Egresados', '% de egresados', '% frente a matriculados'], ['b', 'n', 'p', 'p'], porEst, 'Estado laboral'),
    sec('Empleabilidad por programa', ['Programa', 'Matriculados', 'Egresados', ...ESTADOS_LAB, 'Empleabilidad % (empleado + independiente)'], ['b', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'p'], porProg, 'Empleabilidad por programa'),
    sec('Detalle de egresados', ['Egresado', 'ID UPB', 'Programa', 'Periodo', 'Estado laboral', 'Empresa', 'Cargo', 'Fecha de vinculación'], ['b', null, null, null, null, null, null, null], det, 'Detalle egresados')];
};
S.historico = d => {
  const rows = [], res = [];
  d.periodos.forEach(pe => {
    const dd = filtrar(d, { ...d.fx, periodo: pe });
    let tot = { mat: 0, act: 0, ret: 0, grad: 0, asg: 0, eje: 0 };
    dd.progs.forEach(p => {
      const m = cnt(dd, p.id), pr = dd.pres.filter(x => x.programa_id === p.id), asg = sumBy(pr, x => x.asignado), eje = sumBy(pr, x => x.ejecutado);
      if (!m.mat && !asg && !eje && !hDictP(dd, p.id)) return;
      rows.push([pe, p.nombre, m.mat, m.act, m.ret, m.grad, pct(m.act + m.grad, m.mat), pct(m.ret, m.mat), pct(m.grad, m.mat), asg, eje, pct(eje, asg), hDictP(dd, p.id)]);
      tot.mat += m.mat; tot.act += m.act; tot.ret += m.ret; tot.grad += m.grad; tot.asg += asg; tot.eje += eje;
    });
    if (tot.mat || tot.asg) res.push([pe, tot.mat, tot.act, tot.ret, tot.grad, pct(tot.act + tot.grad, tot.mat), pct(tot.ret, tot.mat), pct(tot.grad, tot.mat), tot.asg, tot.eje, pct(tot.eje, tot.asg)]);
  });
  return [sec('Comparativo por periodo', ['Periodo', 'Matriculados', 'Activos', 'Retirados', 'Graduados', 'Permanencia %', 'Deserción %', 'Certificación %', 'Presupuesto asignado', 'Ejecutado', 'Ejecución %'], ['b', 'n', 'n', 'n', 'n', 'p', 'p', 'p', 'c', 'c', 'p'], res, 'Por periodo'),
    sec('Comparativo por programa y periodo', ['Periodo', 'Programa', 'Matriculados', 'Activos', 'Retirados', 'Graduados', 'Permanencia %', 'Deserción %', 'Certificación %', 'Presupuesto asignado', 'Ejecutado', 'Ejecución %', 'Horas dictadas'], ['b', 'b', 'n', 'n', 'n', 'n', 'p', 'p', 'p', 'c', 'c', 'p', 'h'], rows, 'Por programa y periodo')];
};
S.presupuesto = d => {
  const A = d.pres.slice().sort((a, b) => ord(a.periodo, b.periodo) || ord(d.nom[a.programa_id], d.nom[b.programa_id])).map(x => { const n = d.ests.filter(e => e.programa_id === x.programa_id && e.periodo === x.periodo).length || d.ests.filter(e => e.programa_id === x.programa_id).length; return [x.periodo, d.nom[x.programa_id], +x.asignado, +x.ejecutado, +x.asignado - +x.ejecutado, pct(+x.ejecutado, +x.asignado), +x.valor_estudiante || null, n, n ? Math.round(+x.ejecutado / n) : null]; });
  const B = d.progs.map(p => { const h = d.hd.filter(x => x.programa_id === p.id), ps = h.filter(x => x.vinculacion === 'Prestación de servicios'), ct = h.filter(x => x.vinculacion === 'Cátedra'), hps = sumBy(ps, x => x.horas), hct = sumBy(ct, x => x.horas), eps = sumBy(ps, egreso), ect = sumBy(ct, egreso);
    return [p.nombre, hps, eps, hps ? Math.round(eps / hps) : null, hct, ect, hct ? Math.round(ect / hct) : null, eps + ect, pct(eps, eps + ect)]; });
  return [sec('Presupuesto asignado vs ejecutado', ['Periodo', 'Programa (centro de costos)', 'Asignado', 'Ejecutado', 'Disponible', 'Cumplimiento (ejecución) %', 'Valor por estudiante', 'Estudiantes', 'Ejecutado por estudiante'], ['b', 'b', 'c', 'c', 'c', 'p', 'c', 'n', 'c'], A, 'Presupuesto'),
    sec('Egreso por hora: prestación de servicios (PS) vs cátedra', ['Programa', 'Horas PS', 'Egreso PS', 'Valor hora PS', 'Horas cátedra', 'Egreso cátedra', 'Valor hora cátedra', 'Egreso total', '% PS del egreso'], ['b', 'h', 'c', 'c', 'h', 'c', 'c', 'c', 'p'], B, 'Egreso PS vs cátedra')];
};
S.costos = d => {
  const regs = d.reg.filter(r => r.categoria === 'Costo');
  const filas = d.progs.map(p => {
    const ru = r => sumBy(regs.filter(x => x.programa_id === p.id && (x.rubro || 'Otros') === r), x => x.valor), doc = sumBy(d.hd.filter(h => h.programa_id === p.id), egreso) + ru('Docentes'), m = cnt(d, p.id), tot = doc + ru('Materiales') + ru('Práctica') + ru('Otros');
    return [p.nombre, doc, ru('Materiales'), ru('Práctica'), ru('Otros'), tot, m.act, m.act ? Math.round(tot / m.act) : null, m.mat ? Math.round(tot / m.mat) : null];
  });
  const det = regs.slice().sort((a, b) => String(b.creado).localeCompare(String(a.creado))).map(r => [(r.creado || '').slice(0, 10), r.periodo, d.nom[r.programa_id] || 'General', r.rubro || 'Otros', r.concepto, +r.valor]);
  return [sec('Costo por programa y por estudiante', ['Programa', 'Docentes', 'Materiales', 'Práctica', 'Otros', 'Costo total', 'Estudiantes activos', 'Costo por estudiante activo', 'Costo por estudiante matriculado'], ['b', 'c', 'c', 'c', 'c', 'c', 'n', 'c', 'c'], filas, 'Costos por programa'),
    sec('Registros de costo', ['Fecha', 'Periodo', 'Programa', 'Rubro', 'Concepto', 'Valor'], [null, null, null, null, null, 'c'], det, 'Registros de costo')];
};
S.recaudo = d => {
  const rs = d.reg.filter(r => r.categoria === 'Recaudo' || r.categoria === 'Cartera');
  const A = d.progs.map(p => { const r = rs.filter(x => x.programa_id === p.id), rec = sumBy(r.filter(x => x.categoria === 'Recaudo'), x => x.valor), car = sumBy(r.filter(x => x.categoria === 'Cartera'), x => x.valor), mo = r.filter(x => diasMora(x) > 0); return [p.nombre, rec, car, pct(rec, rec + car), sumBy(mo, x => x.valor), new Set(mo.map(x => x.estudiante_id || x.id)).size]; });
  const porE = {}; rs.forEach(r => { const k = r.estudiante_id || 'g' + r.programa_id; (porE[k] ||= []).push(r); });
  const B = Object.entries(porE).map(([k, r]) => { const e = d.eid[r[0].estudiante_id] || {}, rec = sumBy(r.filter(x => x.categoria === 'Recaudo'), x => x.valor), car = sumBy(r.filter(x => x.categoria === 'Cartera'), x => x.valor), mo = r.filter(x => diasMora(x) > 0), v = r.filter(x => x.categoria === 'Cartera' && x.vence).map(x => x.vence).sort()[0];
    return [e.nombre || '(general)', e.documento, d.nom[r[0].programa_id || e.programa_id], r[0].periodo, rec, car, v || null, mo.length ? Math.max(...mo.map(diasMora)) : 0]; }).sort((a, b) => b[7] - a[7] || b[5] - a[5]);
  const C = rs.slice().sort((a, b) => String(b.creado).localeCompare(String(a.creado))).map(r => [(r.creado || '').slice(0, 10), r.periodo, (d.eid[r.estudiante_id] || {}).nombre || '', d.nom[r.programa_id] || 'General', r.categoria === 'Cartera' ? 'Saldo pendiente' : 'Pago de matrícula', r.concepto, +r.valor, r.vence]);
  return [sec('Recaudo y cartera por programa', ['Programa', 'Recaudado (pagos de matrícula)', 'Saldos pendientes (cartera)', '% recaudado', 'Cartera en mora', 'Estudiantes en mora'], ['b', 'c', 'c', 'p', 'c', 'n'], A, 'Recaudo por programa'),
    sec('Detalle por estudiante', ['Estudiante', 'ID UPB', 'Programa', 'Periodo', 'Pagado', 'Saldo pendiente', 'Primer vencimiento', 'Días de mora'], ['b', null, null, null, 'c', 'c', null, 'n'], B, 'Cartera por estudiante'),
    sec('Movimientos', ['Fecha', 'Periodo', 'Estudiante', 'Programa', 'Tipo', 'Concepto', 'Valor', 'Vence'], [null, null, null, null, null, null, 'c', null], C, 'Movimientos')];
};
S.becas = d => {
  const det = d.becas.map(b => { const e = d.eid[b.estudiante_id] || {}; return [e.nombre, e.documento, d.nom[e.programa_id], b.periodo, b.entidad, b.tipo, +b.porcentaje, b.observacion]; }).sort((a, b) => ord(a[2], b[2]) || ord(a[0], b[0]));
  const porE = {}; d.becas.forEach(b => (porE[b.estudiante_id] ||= []).push(b));
  const est = Object.entries(porE).map(([id, bs]) => { const e = d.eid[id] || {}, tot = Math.min(100, sumBy(bs, x => x.porcentaje)), v = valEst(d, e.programa_id); return [e.nombre, e.documento, d.nom[e.programa_id], bs.map(x => `${x.entidad} (${x.porcentaje}%)`).join(' + '), bs.length, tot, v ? Math.round(v * tot / 100) : null]; }).sort((a, b) => ord(a[2], b[2]) || ord(a[0], b[0]));
  const prog_ = d.progs.map(p => { const bs = d.becas.filter(b => (d.eid[b.estudiante_id] || {}).programa_id === p.id), n = new Set(bs.map(b => b.estudiante_id)).size, m = cnt(d, p.id); return [p.nombre, m.mat, n, pct(n, m.mat), bs.length, bs.length ? +(sumBy(bs, b => b.porcentaje) / bs.length).toFixed(1) : null]; });
  const ent = {}; d.becas.forEach(b => { (ent[b.entidad] ||= []).push(b); });
  const E = Object.entries(ent).map(([n, bs]) => [n, new Set(bs.map(b => b.estudiante_id)).size, +(sumBy(bs, b => b.porcentaje) / bs.length).toFixed(1)]).sort((a, b) => b[1] - a[1]);
  return [sec('Becas, subsidios y descuentos por programa', ['Programa', 'Matriculados', 'Estudiantes con beneficio', '% con beneficio', 'Beneficios otorgados', '% promedio'], ['b', 'n', 'n', 'p', 'n', 'p'], prog_, 'Becas por programa'),
    sec('Por entidad que otorga', ['Entidad', 'Estudiantes', '% promedio'], ['b', 'n', 'p'], E, 'Por entidad'),
    sec('Por estudiante (puede tener varias entidades)', ['Estudiante', 'ID UPB', 'Programa', 'Entidades y porcentaje', 'N.º de entidades', '% total acumulado', 'Valor estimado del descuento'], ['b', null, null, null, 'n', 'p', 'c'], est, 'Becas por estudiante'),
    sec('Detalle de beneficios', ['Estudiante', 'ID UPB', 'Programa', 'Periodo', 'Entidad', 'Tipo', '% de beca', 'Observación'], ['b', null, null, null, null, null, 'p', null], det, 'Detalle becas')];
};
S.honorarios = d => {
  const doc = {}; d.hd.forEach(h => { const k = (h.docente || '(sin nombre)') + '|' + (h.vinculacion || ''); (doc[k] ||= []).push(h); });
  const A = Object.entries(doc).map(([k, hs]) => { const [n, v] = k.split('|'), hrs = sumBy(hs, h => h.horas), eg = sumBy(hs, egreso); return [n, v || null, [...new Set(hs.map(h => d.nom[h.programa_id]))].join(', '), hrs, hrs ? Math.round(eg / hrs) : null, eg]; }).sort((a, b) => b[5] - a[5]);
  const B = d.progs.map(p => { const hs = d.hd.filter(h => h.programa_id === p.id), hrs = sumBy(hs, h => h.horas), eg = sumBy(hs, egreso); return [p.nombre, hrs, eg, hrs ? Math.round(eg / hrs) : null]; });
  const C = d.hd.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).map(h => [h.fecha, h.periodo, d.nom[h.programa_id], h.modulo, h.nrc, h.proyecto, h.docente, h.vinculacion, +h.horas, h.valor_hora === null ? null : +h.valor_hora, egreso(h)]);
  return [sec('Honorarios por docente (horas dictadas × valor hora)', ['Docente', 'Vinculación', 'Programas', 'Horas dictadas', 'Valor hora promedio', 'Honorarios'], ['b', null, null, 'h', 'c', 'c'], A, 'Honorarios por docente'),
    sec('Honorarios por programa', ['Programa', 'Horas dictadas', 'Honorarios', 'Valor hora promedio'], ['b', 'h', 'c', 'c'], B, 'Honorarios por programa'),
    sec('Liquidación detallada', ['Fecha', 'Periodo', 'Programa', 'Módulo', 'NRC', 'Proyecto', 'Docente', 'Vinculación', 'Horas', 'Valor hora', 'Honorario'], [null, null, null, null, null, null, null, null, 'h', 'c', 'c'], C, 'Liquidación')];
};
S.desercion = d => {
  const ret = d.ests.filter(e => e.estado === 'Retirado'), mot = e => e.motivo_retiro || 'Sin motivo registrado';
  const A = d.progs.map(p => { const m = cnt(d, p.id), v = valEst(d, p.id), a = d.aus.find(x => x.programa_id === p.id) || {}; return [p.nombre, p.cupos, m.mat, m.ret, pct(m.ret, m.mat), m.ret, v || null, Math.round(m.ret * v), +a.ausencias || 0, +a.estudiantes_riesgo || 0, Math.round((+a.estudiantes_riesgo || 0) * v)]; });
  const B = [...MOTIVOS, 'Sin motivo registrado'].map(m => { const n = ret.filter(e => mot(e) === m).length; return [m, n, pct(n, ret.length)]; });
  const C = d.progs.map(p => [p.nombre, ...[...MOTIVOS, 'Sin motivo registrado'].map(m => ret.filter(e => e.programa_id === p.id && mot(e) === m).length)]);
  const D = ret.map(e => [e.nombre, e.documento, d.nom[e.programa_id], e.periodo, e.fecha_retiro, mot(e), e.obs_retiro, Math.round(valEst(d, e.programa_id))]).sort((a, b) => ord(a[2], b[2]) || ord(a[0], b[0]));
  return [sec('Impacto financiero por programa', ['Programa', 'Cupos', 'Matriculados', 'Retirados', 'Deserción %', 'Cupos perdidos', 'Valor por estudiante', 'Ingresos no percibidos', 'Ausencias en aula', 'Estudiantes con ausencias reiteradas', 'Ingreso en riesgo'], ['b', 'n', 'n', 'n', 'p', 'n', 'c', 'c', 'n', 'n', 'c'], A, 'Impacto por programa'),
    sec('Motivo de deserción', ['Motivo', 'Retirados', '% del total'], ['b', 'n', 'p'], B, 'Motivos'),
    sec('Motivo de deserción por programa', ['Programa', ...MOTIVOS, 'Sin motivo registrado'], ['b', 'n', 'n', 'n', 'n', 'n', 'n', 'n', 'n'], C, 'Motivos por programa'),
    sec('Detalle de estudiantes retirados', ['Estudiante', 'ID UPB', 'Programa', 'Periodo', 'Fecha de retiro', 'Motivo', 'Observación', 'Ingreso no percibido'], ['b', null, null, null, null, null, null, 'c'], D, 'Detalle retirados')];
};
S.alertas = d => [sec('Alertas por desviación presupuestal e incumplimiento de metas', ['Nivel', 'Tipo', 'Programa', 'Detalle'], ['t', null, 'b', null], calcAlertas(d).map(a => a.slice(0, 4)), 'Alertas')];
S.resumen = d => {
  const m = calcMetas(d);
  return [sec('Resumen ejecutivo por programa', ['Programa', 'Matriculados', 'Activos', 'Retirados', 'Graduados', 'Avance de horas %', 'Presupuesto asignado', 'Ejecutado', 'Ejecución %', 'Costo total', 'Recaudado', 'Cartera', 'Cumplimiento de metas %'], ['b', 'n', 'n', 'n', 'n', 'p', 'c', 'c', 'p', 'c', 'c', 'c', 'p'],
    d.progs.map((p, i) => { const c = cnt(d, p.id), pr = d.pres.filter(x => x.programa_id === p.id), asg = sumBy(pr, x => x.asignado), eje = sumBy(pr, x => x.ejecutado), rg = d.reg.filter(r => r.programa_id === p.id), sm = k => sumBy(rg.filter(r => r.categoria === k), r => r.valor);
      return [p.nombre, c.mat, c.act, c.ret, c.grad, pct(hDictP(d, p.id), hProgP(d, p)), asg, eje, pct(eje, asg), sm('Costo') + sumBy(d.hd.filter(h => h.programa_id === p.id), egreso), sm('Recaudo'), sm('Cartera'), m[i].gen]; }), 'Resumen')];
};

/* ---- Estructura de una vista de reporte ---- */
const dlPer = d => `<datalist id="dl_per">${d.periodos.map(p => `<option value="${esc(p)}">`).join('')}</datalist>`;
const perDef = d => state.fx.periodo || d.periodos[d.periodos.length - 1] || String(new Date().getFullYear());
const estLabel = e => `${e.nombre} · ${e.documento || 's/ID'}`;
const estPicker = (name, ests, req = true) => `<input name="${name}" list="dl_${name}" ${req ? 'required' : ''} placeholder="Escribe el nombre o ID UPB" autocomplete="off"><datalist id="dl_${name}">${ests.slice(0, 4000).map(e => `<option value="${esc(estLabel(e))}">`).join('')}</datalist>`;
const estDe = (f, name, ests, req = true) => { const v = (f.get(name) || '').trim(); if (!v) { if (req) throw new Error('Selecciona el estudiante.'); return null; } const e = ests.find(x => estLabel(x) === v); if (!e) throw new Error('Elige el estudiante de la lista desplegable.'); return e; };
const delBtn = (t, id) => `<button class="btn d s" data-act="del" data-t="${t}" data-id="${id}">Eliminar</button>`;

function vistaRep(titulo, sub, build, o = {}) {
  return async box => {
    const d0 = await cargaFin(), fx = state.fx, d = filtrar(d0, o.todosPeriodos ? { ...fx, periodo: '' } : fx);
    const r = await build(d, d0, box) || {}, secs = r.secs || [];
    const fil = (k, l, ops, v) => `<label>${l}<select data-chg="fx_${k}"><option value="">Todos</option>${opts(ops, v)}</select></label>`;
    const fb = `<div class="card" style="margin-bottom:14px"><div class="filt">${fil('programa', 'Programa', d0.progs.map(p => [p.id, p.nombre]), fx.programa)}${o.todosPeriodos ? '' : fil('periodo', 'Periodo', d0.periodos, fx.periodo)}${o.sinSede ? '' : fil('sede', 'Sede', SEDES, fx.sede)}${o.sinSede ? '' : fil('oferta', 'Oferta', OFERTAS, fx.oferta)}
      <div class="tools"><button class="btn g s" data-act="csv">Descargar Excel (.xlsx)</button><button class="btn g s" data-act="pdf">PDF / Imprimir</button></div></div>${r.nota ? `<p class="muted" style="margin:8px 0 0">${r.nota}</p>` : ''}</div>`;
    box.innerHTML = head(titulo, sub) + fb + (escribeFin() && r.form ? r.form + '<br>' : '') + (r.kpis ? `<div class="grid">${r.kpis.map(k => kpi(...k)).join('')}</div>` : '') + (r.extra || '') + secs.map(secHtml).join('') + dlPer(d0);
    onChange(box, (k, dd, v) => { if (k.startsWith('fx_')) { state.fx[k.slice(3)] = v; go(state.view); } });
    onAct(box, async (a, dd) => {
      if (a === 'csv') descargarXlsx(titulo, secs.map(s => ({ nombre: s.h || s.t, cab: s.cab, filas: s.filas })));
      else if (a === 'pdf') imprimirSecs(titulo + (fx.periodo ? ' · ' + fx.periodo : ''), secs);
      else if (a === 'del' && escribeFin() && ['horas_dictadas', 'becas', 'fin_registros'].includes(dd.t) && confirm('¿Eliminar este registro?')) { await q(sb.from(dd.t).delete().eq('id', dd.id)); toast('Registro eliminado.'); go(state.view); }
    });
    if (r.bind) r.bind(box, d, d0);
  };
}
const formPeriodo = (d0, nombre = 'Periodo de trabajo') => `<form class="f" data-form="perw"><label>${nombre}<input name="periodo" list="dl_per" value="${esc(state.fx.periodo)}" placeholder="Ej. UPB 26" required maxlength="40"></label><div style="align-self:end"><button class="btn g" type="submit">Trabajar con este periodo</button></div></form>`;
const bindPer = box => onForm(box, 'perw', f => { state.fx.periodo = f.get('periodo').trim(); go(state.view); });

/* ---- Vistas ---- */
VIEWS.finanzas = vistaRep('Panel financiero', 'Resumen de ejecución, metas, finanzas y alertas', (d, d0) => {
  const m = calcMetas(d), al = calcAlertas(d), act = d.ests.filter(e => e.estado === 'Activo').length, cupos = sumBy(d.progs, p => p.cupos);
  const asg = sumBy(d.pres, x => x.asignado), eje = sumBy(d.pres, x => x.ejecutado), gens = m.map(x => x.gen).filter(x => x !== null), hp = sumBy(d.progs, p => hProgP(d, p)), hd = sumBy(d.progs, p => hDictP(d, p.id));
  const ret = d.ests.filter(e => e.estado === 'Retirado'), mot = {}; ret.forEach(e => { const k = e.motivo_retiro || 'Sin motivo'; mot[k] = (mot[k] || 0) + 1; });
  return { nota: d.fx.periodo ? '' : 'Mostrando todos los periodos. Elige un periodo para ver las metas y el presupuesto de ese periodo.',
    kpis: [['', act, 'Estudiantes activos'], ['b', cupos ? num(pct(act, cupos)) + '%' : '—', 'Ocupación de cupos'], ['c', asg ? num(pct(eje, asg)) + '%' : '—', 'Ejecución presupuestal'], ['e', gens.length ? num(gens.reduce((a, b) => a + b, 0) / gens.length) + '%' : '—', 'Cumplimiento de metas'], [al.some(a => a[0] === 'Crítica') ? 'e' : 'b', al.length, 'Alertas activas']],
    extra: `<div class="grid g2"><div class="card"><h3>Ejecución presupuestal por programa</h3>${d.progs.map(p => { const pr = d.pres.filter(x => x.programa_id === p.id), a = sumBy(pr, x => x.asignado), e = sumBy(pr, x => x.ejecutado); return prog(a ? e / a * 100 : 0, esc(p.nombre), `${cop(e)} / ${cop(a)}`); }).join('') || '<div class="empty">Sin programas</div>'}</div>
      <div class="card"><h3>Cumplimiento de metas por programa</h3>${m.map(x => prog(x.gen || 0, esc(x.p.nombre), x.gen === null ? 'Sin metas' : num(x.gen) + '%')).join('') || '<div class="empty">Sin programas</div>'}</div>
      <div class="card"><h3>Horas dictadas vs programadas</h3>${prog(hp ? hd / hp * 100 : 0, 'Total de la unidad', `${num(hd)} / ${num(hp)} h`)}${d.progs.map(p => { const a = hProgP(d, p), b = hDictP(d, p.id); return prog(a ? b / a * 100 : 0, esc(p.nombre), `${num(b)} / ${num(a)} h`); }).join('')}</div>
      <div class="card"><h3>Motivos de deserción</h3>${donut(Object.entries(mot).sort((a, b) => b[1] - a[1]))}</div></div>`,
    secs: [...S.resumen(d), ...S.alertas(d)] };
});
VIEWS.ejecucion = vistaRep('Avance por programa', 'Cupos, matriculados, activos, retirados y graduados', d => { const s = S.avance(d), T = k => sumBy(d.progs, p => cnt(d, p.id)[k]); return { kpis: [['', T('mat'), 'Matriculados'], ['c', T('act'), 'Activos'], ['e', T('ret'), 'Retirados'], ['b', T('grad'), 'Graduados']], secs: s }; });
VIEWS.ej_horas = vistaRep('Horas programadas vs dictadas', 'Por programa, módulo, grupo y proyecto (según la carta descriptiva)', (d, d0) => {
  const pg = sumBy(d.progs, p => hProgP(d, p)), dc = sumBy(d.progs, p => hDictP(d, p.id));
  const rec = d.hd.slice().sort((a, b) => String(b.creado).localeCompare(String(a.creado))).slice(0, 15);
  const mods = [...new Set(d0.cartas.map(c => c.modulo))].sort(ord);
  return { kpis: [['', num(pg) + ' h', 'Horas programadas'], ['c', num(dc) + ' h', 'Horas dictadas'], ['b', pg ? num(pct(dc, pg)) + '%' : '—', 'Avance']],
    form: `<div class="card"><h3>Registrar horas dictadas</h3><form class="f" data-form="hd"><label>Periodo<input name="periodo" list="dl_per" value="${esc(perDef(d0))}" required maxlength="40"></label><label>Programa<select name="programa_id" required><option value="">— Selecciona —</option>${opts(d0.progs.map(p => [p.id, p.nombre]))}</select></label><label>Módulo<input name="modulo" list="dl_mod" required maxlength="120"><datalist id="dl_mod">${mods.map(m => `<option value="${esc(m)}">`).join('')}</datalist></label><label>NRC (grupo)<input name="nrc" maxlength="30"></label><label>Proyecto<select name="proyecto" required>${opts(PROYECTOS)}</select></label><label>Docente<input name="docente" maxlength="120"></label><label>Vinculación<select name="vinculacion"><option value="">—</option>${opts(['Prestación de servicios', 'Cátedra'])}</select></label><label>Horas dictadas<input type="number" name="horas" min="0" step="any" required></label><label>Valor por hora (COP)<input type="number" name="valor_hora" min="0" step="any"></label><label>Fecha<input type="date" name="fecha" value="${hoy()}" required></label><div style="align-self:end"><button class="btn" type="submit">Agregar</button></div></form></div>
      ${rec.length ? `<div class="card" style="margin-top:14px"><h3>Últimos registros</h3>${table(['Periodo', 'Programa', 'Módulo', 'NRC', 'Proyecto', 'Docente', 'Horas', ''], rec.map(h => [esc(h.periodo), esc(d0.nom[h.programa_id]), esc(h.modulo), esc(h.nrc), esc(h.proyecto), esc(h.docente), num(h.horas), delBtn('horas_dictadas', h.id)]))}</div>` : ''}`,
    secs: S.horas(d),
    bind: box => onForm(box, 'hd', async f => { await q(sb.from('horas_dictadas').insert({ periodo: f.get('periodo').trim(), programa_id: f.get('programa_id'), modulo: f.get('modulo').trim(), nrc: f.get('nrc').trim() || null, proyecto: f.get('proyecto'), docente: f.get('docente').trim() || null, vinculacion: f.get('vinculacion') || null, horas: +f.get('horas'), valor_hora: f.get('valor_hora') === '' ? null : +f.get('valor_hora'), fecha: f.get('fecha') })); toast('Horas registradas.'); go('ej_horas'); }) };
});
VIEWS.ej_practica = vistaRep('Estado de la práctica', 'Estudiantes en práctica, tipo de práctica, tipo de contrato, empresa o proyecto y convenios', d => {
  const emp = new Set(d.prs.map(p => p.empresa).filter(Boolean)).size;
  return { kpis: [['', d.prs.length, 'Estudiantes en práctica'], ['c', d.prs.filter(p => p.vinculado).length, 'Vinculados a una empresa'], ['b', emp, 'Empresas o proyectos'], ['e', d.cv.filter(c => c.estado === 'Vigente').length, 'Convenios vigentes']], secs: S.practica(d), nota: 'La docente de práctica registra el tipo de práctica, el tipo de contrato y la empresa en «Registro por estudiante».' };
});
VIEWS.metas = vistaRep('Tablero de metas institucionales', 'Matrícula, permanencia, deserción y certificación con % de cumplimiento', (d, d0) => {
  const m = calcMetas(d), gens = m.map(x => x.gen).filter(x => x !== null), pre = Object.fromEntries(d.mp.map(x => [x.programa_id + '|' + x.indicador, x.meta]));
  const form = `<div class="card"><h3>Definir metas del periodo</h3>${formPeriodo(d0)}${state.fx.periodo ? `<form data-form="metas" style="margin-top:12px"><div class="wrap"><table><tr><th>Programa</th><th>Matrícula (n.º de estudiantes)</th><th>Permanencia (%)</th><th>Deserción máxima (%)</th><th>Certificación (%)</th></tr>${d.progs.map(p => `<tr><td>${esc(p.nombre)}</td>${IND.map(i => `<td><input type="number" min="0" step="any" name="m_${p.id}_${i}" value="${esc(pre[p.id + '|' + i] ?? '')}" aria-label="${esc(i)} ${esc(p.nombre)}"></td>`).join('')}</tr>`).join('')}</table></div><br><button class="btn" type="submit">Guardar metas de ${esc(state.fx.periodo)}</button></form>` : '<p class="muted">Elige el periodo de trabajo para registrar las metas por programa.</p>'}</div>`;
  return { kpis: [['', gens.length ? num(gens.reduce((a, b) => a + b, 0) / gens.length) + '%' : '—', 'Cumplimiento general'], ['c', sumBy(m, x => x.mat), 'Matriculados'], ['b', sumBy(m, x => x.act), 'Activos'], ['e', m.filter(x => x.gen !== null && x.gen < 70).length, 'Programas bajo el 70 %']],
    nota: 'Permanencia = (activos + graduados) ÷ matriculados · Deserción = retirados ÷ matriculados (la meta es un máximo) · Certificación = graduados ÷ matriculados. ' + (d.fx.periodo ? '' : 'Elige un periodo para comparar contra las metas de ese periodo (hoy se usan las metas más recientes).'),
    form, secs: S.metas(d),
    extra: `<div class="card" style="margin-bottom:14px"><h3>Cumplimiento general por programa</h3>${m.map(x => prog(x.gen || 0, esc(x.p.nombre), x.gen === null ? 'Sin metas' : num(x.gen) + '%')).join('') || '<div class="empty">Sin programas</div>'}</div>`,
    bind: box => { bindPer(box); onForm(box, 'metas', async f => {
      const pe = state.fx.periodo; if (!pe) throw new Error('Elige el periodo de trabajo.');
      for (const p of d.progs) for (const i of IND) {
        const v = f.get(`m_${p.id}_${i}`);
        if (v !== '' && v !== null) await q(sb.from('metas_programa').upsert({ periodo: pe, programa_id: p.id, indicador: i, meta: +v }, { onConflict: 'periodo,programa_id,indicador' }));
        else if (pre[p.id + '|' + i] !== undefined) await q(sb.from('metas_programa').delete().eq('periodo', pe).eq('programa_id', p.id).eq('indicador', i));
      }
      toast('Metas guardadas.'); go('metas'); }); } };
});
VIEWS.fin_egresados = vistaRep('Egresados y empleabilidad', 'Estado laboral posterior de los graduados frente a los matriculados', (d, d0) => {
  const gr = d.ests.filter(e => e.estado === 'Graduado'), em = Object.fromEntries(d.egr.map(x => [x.estudiante_id, x])), emp = gr.filter(e => ['Empleado', 'Independiente o emprendedor'].includes(em[e.id]?.estado_laboral)).length;
  return { kpis: [['', d.ests.length, 'Matriculados'], ['c', gr.length, 'Egresados'], ['b', gr.length ? num(pct(emp, gr.length)) + '%' : '—', 'Empleabilidad (empleado + independiente)'], ['e', gr.filter(e => !em[e.id]).length, 'Sin información laboral']],
    form: `<div class="card"><h3>Registrar o actualizar estado laboral de un egresado</h3><form class="f" data-form="egr"><label>Egresado${estPicker('est', d0.ests.filter(e => e.estado === 'Graduado'))}</label><label>Estado laboral<select name="estado_laboral" required>${opts(ESTADOS_LAB)}</select></label><label>Empresa<input name="empresa" maxlength="120"></label><label>Cargo<input name="cargo" maxlength="120"></label><label>Fecha de vinculación<input type="date" name="fecha_vinculacion"></label><div style="align-self:end"><button class="btn" type="submit">Guardar</button></div></form><p class="muted">Solo aparecen estudiantes en estado «Graduado».</p></div>`,
    secs: S.egresados(d),
    bind: box => onForm(box, 'egr', async f => { const e = estDe(f, 'est', d0.ests.filter(x => x.estado === 'Graduado')); await q(sb.from('egresados').upsert({ estudiante_id: e.id, estado_laboral: f.get('estado_laboral'), empresa: f.get('empresa').trim() || null, cargo: f.get('cargo').trim() || null, fecha_vinculacion: f.get('fecha_vinculacion') || null, actualizado: new Date().toISOString() }, { onConflict: 'estudiante_id' })); toast('Egresado actualizado.'); go('fin_egresados'); }) };
});
VIEWS.historico = vistaRep('Comparativo histórico entre periodos', 'Matrícula, permanencia, deserción, certificación y ejecución por programa y periodo', d => {
  const s = S.historico(d), res = s[0].filas;
  return { secs: s, todosPeriodos: true, kpis: [['', res.length, 'Periodos con información']],
    extra: res.length ? `<div class="grid g2"><div class="card"><h3>Matriculados por periodo</h3>${bars(res.map(r => [r[0], r[1]]))}</div><div class="card"><h3>Ejecución presupuestal por periodo (%)</h3>${bars(res.map(r => [r[0], r[10] || 0]), 100)}</div><div class="card"><h3>Permanencia por periodo (%)</h3>${bars(res.map(r => [r[0], r[5] || 0]), 100)}</div><div class="card"><h3>Deserción por periodo (%)</h3>${bars(res.map(r => [r[0], r[6] || 0]), 100)}</div></div>` : '' };
}, { todosPeriodos: true });
VIEWS.fin_pres = vistaRep('Presupuesto asignado vs ejecutado', 'Por programa (centro de costos) y periodo, con egreso por hora de prestación de servicios y de cátedra', (d, d0) => {
  const pre = Object.fromEntries(d.pres.map(x => [x.programa_id, x])), asg = sumBy(d.pres, x => x.asignado), eje = sumBy(d.pres, x => x.ejecutado);
  const form = `<div class="card"><h3>Registrar presupuesto del periodo</h3>${formPeriodo(d0)}${state.fx.periodo ? `<form data-form="pres" style="margin-top:12px"><div class="wrap"><table><tr><th>Programa</th><th>Asignado (COP)</th><th>Ejecutado (COP)</th><th>Valor por estudiante (COP)</th></tr>${d.progs.map(p => `<tr><td>${esc(p.nombre)}</td><td><input type="number" min="0" step="1" name="a_${p.id}" value="${pre[p.id]?.asignado ?? 0}"></td><td><input type="number" min="0" step="1" name="e_${p.id}" value="${pre[p.id]?.ejecutado ?? 0}"></td><td><input type="number" min="0" step="1" name="v_${p.id}" value="${pre[p.id]?.valor_estudiante ?? ''}"></td></tr>`).join('')}</table></div><br><button class="btn" type="submit">Guardar presupuesto de ${esc(state.fx.periodo)}</button></form>` : '<p class="muted">Elige el periodo de trabajo para registrar el presupuesto.</p>'}</div>`;
  return { kpis: [['', cop(asg), 'Asignado'], ['b', cop(eje), 'Ejecutado'], ['c', asg ? num(pct(eje, asg)) + '%' : '—', 'Cumplimiento'], ['e', cop(asg - eje), 'Disponible']], nota: 'El «valor por estudiante» (matrícula) se usa para estimar ingresos no percibidos por deserción y el valor de las becas.', form, secs: S.presupuesto(d), bind: box => { bindPer(box); onForm(box, 'pres', async f => {
    const pe = state.fx.periodo; if (!pe) throw new Error('Elige el periodo de trabajo.');
    await q(sb.from('presupuesto').upsert(d.progs.map(p => ({ periodo: pe, programa_id: p.id, asignado: +f.get('a_' + p.id) || 0, ejecutado: +f.get('e_' + p.id) || 0, valor_estudiante: f.get('v_' + p.id) === '' ? null : +f.get('v_' + p.id) })), { onConflict: 'periodo,programa_id' })); toast('Presupuesto guardado.'); go('presupuesto'); }); } };
});
VIEWS.fin_costo = vistaRep('Costos por programa y por estudiante', 'Docentes, materiales, práctica y otros (REQ-019)', (d, d0) => {
  const s = S.costos(d), tot = sumBy(s[0].filas, r => r[5]);
  return { kpis: [['', cop(tot), 'Costo total'], ['b', cop(sumBy(s[0].filas, r => r[1])), 'Docentes'], ['c', cop(sumBy(s[0].filas, r => r[3])), 'Práctica'], ['e', sumBy(s[0].filas, r => r[6]) ? cop(tot / sumBy(s[0].filas, r => r[6])) : '—', 'Costo por estudiante activo']], secs: s,
    nota: 'El costo de docentes incluye lo calculado con las horas dictadas (horas × valor hora) más los registros de rubro «Docentes» que agregues aquí.',
    form: `<div class="card"><h3>Registrar costo</h3><form class="f" data-form="costo"><label>Periodo<input name="periodo" list="dl_per" value="${esc(perDef(d0))}" required maxlength="40"></label><label>Programa<select name="programa_id"><option value="">General</option>${opts(d0.progs.map(p => [p.id, p.nombre]))}</select></label><label>Rubro<select name="rubro">${opts(RUBROS)}</select></label><label>Concepto<input name="concepto" required maxlength="160"></label><label>Valor (COP)<input type="number" name="valor" min="0" step="any" required></label><div style="align-self:end"><button class="btn" type="submit">Agregar</button></div></form>
      ${d.reg.filter(r => r.categoria === 'Costo').length ? `<div style="margin-top:12px">${table(['Periodo', 'Programa', 'Rubro', 'Concepto', 'Valor', ''], d.reg.filter(r => r.categoria === 'Costo').slice(-10).reverse().map(r => [esc(r.periodo), esc(d0.nom[r.programa_id] || 'General'), esc(r.rubro || 'Otros'), esc(r.concepto), cop(r.valor), delBtn('fin_registros', r.id)]))}</div>` : ''}</div>`,
    bind: box => onForm(box, 'costo', async f => { await q(sb.from('fin_registros').insert({ periodo: f.get('periodo').trim(), programa_id: f.get('programa_id') || null, categoria: 'Costo', rubro: f.get('rubro'), concepto: f.get('concepto').trim(), valor: +f.get('valor') })); toast('Costo registrado.'); go('presupuesto'); }) };
});
VIEWS.fin_recaudo = vistaRep('Recaudo y cartera', 'Pagos de matrícula, saldos pendientes y mora (REQ-020)', (d, d0) => {
  const s = S.recaudo(d), rec = sumBy(s[0].filas, r => r[1]), car = sumBy(s[0].filas, r => r[2]), mora = sumBy(s[0].filas, r => r[4]);
  const mov = d.reg.filter(r => r.categoria === 'Recaudo' || r.categoria === 'Cartera').slice(-10).reverse();
  return { kpis: [['', cop(rec), 'Recaudado'], ['b', cop(car), 'Saldos pendientes'], ['c', rec + car ? num(pct(rec, rec + car)) + '%' : '—', '% recaudado'], ['e', cop(mora), 'Cartera en mora']], secs: s,
    nota: 'Un saldo pendiente entra en mora cuando su fecha de vencimiento ya pasó. Cuando el estudiante paga, registra el pago y elimina el saldo pendiente.',
    form: `<div class="card"><h3>Registrar pago o saldo pendiente</h3><form class="f" data-form="rec"><label>Estudiante${estPicker('est', d0.ests.filter(e => e.estado !== 'Graduado'))}</label><label>Periodo<input name="periodo" list="dl_per" value="${esc(perDef(d0))}" required maxlength="40"></label><label>Tipo<select name="categoria"><option value="Recaudo">Pago de matrícula</option><option value="Cartera">Saldo pendiente</option></select></label><label>Concepto<input name="concepto" required maxlength="160" value="Matrícula"></label><label>Valor (COP)<input type="number" name="valor" min="0" step="any" required></label><label>Vence (saldos)<input type="date" name="vence"></label><div style="align-self:end"><button class="btn" type="submit">Agregar</button></div></form>
      ${mov.length ? `<div style="margin-top:12px">${table(['Estudiante', 'Tipo', 'Concepto', 'Valor', 'Vence', ''], mov.map(r => [esc((d0.eid[r.estudiante_id] || {}).nombre || '—'), esc(r.categoria === 'Cartera' ? 'Saldo pendiente' : 'Pago'), esc(r.concepto), cop(r.valor), esc(r.vence || ''), delBtn('fin_registros', r.id)]))}</div>` : ''}</div>`,
    bind: box => onForm(box, 'rec', async f => { const e = estDe(f, 'est', d0.ests); await q(sb.from('fin_registros').insert({ periodo: f.get('periodo').trim(), programa_id: e.programa_id, estudiante_id: e.id, categoria: f.get('categoria'), concepto: f.get('concepto').trim(), valor: +f.get('valor'), vence: f.get('vence') || null })); toast('Registro agregado.'); go('presupuesto'); }) };
});
VIEWS.fin_beca = vistaRep('Becas, subsidios y descuentos', 'Por programa, estudiante y entidad que otorga (un estudiante puede tener varias)', (d, d0) => {
  const s = S.becas(d), n = new Set(d.becas.map(b => b.estudiante_id)).size;
  return { kpis: [['', n, 'Estudiantes con beneficio'], ['b', d.becas.length, 'Beneficios otorgados'], ['c', d.ests.length ? num(pct(n, d.ests.length)) + '%' : '—', '% de la matrícula'], ['e', s[2].filas.filter(r => r[4] > 1).length, 'Con más de una entidad']], secs: s,
    form: `<div class="card"><h3>Registrar beca, subsidio o descuento</h3><form class="f" data-form="beca"><label>Estudiante${estPicker('est', d0.ests)}</label><label>Periodo<input name="periodo" list="dl_per" value="${esc(perDef(d0))}" required maxlength="40"></label><label>Entidad que otorga<input name="entidad" required maxlength="120" placeholder="Ej. Sapiencia, Alcaldía, UPB"></label><label>Tipo<select name="tipo">${opts(['Beca', 'Subsidio', 'Descuento'])}</select></label><label>% de beca<input type="number" name="porcentaje" min="1" max="100" step="any" required></label><label>Observación<input name="observacion" maxlength="200"></label><div style="align-self:end"><button class="btn" type="submit">Agregar</button></div></form>
      ${d.becas.length ? `<div style="margin-top:12px">${table(['Estudiante', 'Entidad', 'Tipo', '%', ''], d.becas.slice(-10).reverse().map(b => [esc((d0.eid[b.estudiante_id] || {}).nombre), esc(b.entidad), esc(b.tipo), num(b.porcentaje) + '%', delBtn('becas', b.id)]))}</div>` : ''}</div>`,
    bind: box => onForm(box, 'beca', async f => { const e = estDe(f, 'est', d0.ests); await q(sb.from('becas').insert({ estudiante_id: e.id, periodo: f.get('periodo').trim(), entidad: f.get('entidad').trim(), tipo: f.get('tipo'), porcentaje: +f.get('porcentaje'), observacion: f.get('observacion').trim() || null })); toast('Beneficio registrado.'); go('fin_beca'); }) };
});
VIEWS.fin_honor = vistaRep('Honorarios según horas dictadas', 'Liquidación de docentes: horas dictadas × valor por hora (REQ-022). Las horas se registran en «Horas programadas vs dictadas».', d => { const s = S.honorarios(d), tot = sumBy(s[1].filas, r => r[2]), h = sumBy(s[1].filas, r => r[1]); return { kpis: [['', cop(tot), 'Honorarios totales'], ['b', num(h) + ' h', 'Horas dictadas'], ['c', h ? cop(tot / h) : '—', 'Valor hora promedio'], ['e', s[0].filas.length, 'Docentes']], secs: s }; });
VIEWS.fin_impacto = vistaRep('Impacto financiero de la deserción y las ausencias', 'Cupos perdidos, ingresos no percibidos y motivo de deserción', (d, d0) => {
  const s = S.desercion(d), A = s[0].filas;
  return { kpis: [['e', sumBy(A, r => r[3]), 'Retirados (cupos perdidos)'], ['b', cop(sumBy(A, r => r[7])), 'Ingresos no percibidos'], ['', sumBy(A, r => r[9]), 'Estudiantes con ausencias reiteradas'], ['c', cop(sumBy(A, r => r[10])), 'Ingreso en riesgo']], secs: s,
    nota: 'Ingreso no percibido = retirados × valor por estudiante (se define en Presupuesto; si no existe se usa asignado ÷ matriculados). Ausencias reiteradas: 3 o más sesiones con al menos 25 % de ausencias (sin periodo).',
    extra: `<div class="card" style="margin-bottom:14px"><h3>Retirados por motivo</h3>${donut(s[1].filas.filter(r => r[1]).map(r => [r[0], r[1]]))}</div>`,
    form: `<div class="card"><h3>Registrar retiro y motivo</h3><form class="f" data-form="ret"><label>Estudiante${estPicker('est', d0.ests.filter(e => e.estado !== 'Graduado'))}</label><label>Motivo<select name="motivo" required>${opts(MOTIVOS)}</select></label><label>Fecha de retiro<input type="date" name="fecha" value="${hoy()}"></label><label>Observación<input name="obs" maxlength="300"></label><div style="align-self:end"><button class="btn" type="submit">Registrar</button></div></form><p class="muted">Marca al estudiante como «Retirado» y guarda el motivo. También sirve para completar el motivo de quienes ya estaban retirados.</p></div>`,
    bind: box => onForm(box, 'ret', async f => { const e = estDe(f, 'est', d0.ests); await q(sb.rpc('registrar_retiro', { p_estudiante: e.id, p_motivo: f.get('motivo'), p_fecha: f.get('fecha') || null, p_obs: f.get('obs').trim() || null })); toast('Retiro registrado.'); go('fin_impacto'); }) };
});
VIEWS.fin_alertas = vistaRep('Alertas financieras y de metas', 'Desviación presupuestal e incumplimiento de metas (REQ-024)', d => { const a = calcAlertas(d); return { kpis: [['e', a.filter(x => x[0] === 'Crítica').length, 'Críticas'], ['b', a.filter(x => x[0] === 'Alerta').length, 'Alertas']], nota: 'Se alerta cuando la ejecución supera el 100 % del presupuesto, se aleja más de 25 puntos del avance de horas, hay cartera vencida, ausencias reiteradas o una meta está por debajo del 90 % (crítica bajo 70 %).', secs: S.alertas(d) }; });
VIEWS.informes = vistaRep('Informe de rendición de cuentas', 'Un solo libro de Excel con todas las hojas, listo para la dirección, la entidad financiadora o entes de control (REQ-025)', d => ({
  nota: 'El Excel trae una hoja por cada tabla de este informe.',
  secs: [...S.resumen(d), ...S.avance(d).slice(0, 1), ...S.horas(d).slice(0, 1), ...S.practica(d).slice(1, 2), ...S.metas(d), ...S.presupuesto(d), ...S.costos(d).slice(0, 1), ...S.recaudo(d).slice(0, 1), ...S.becas(d).slice(0, 1), ...S.honorarios(d).slice(1, 2), ...S.egresados(d).slice(0, 2), ...S.desercion(d).slice(0, 2), ...S.alertas(d)].map(s => s) }));

/* Presupuesto y finanzas: una sola opción de menú con pestañas (REQ-019, 020, 022, 024 y 025 dentro del módulo Financiero) */
const FTABS = [['fin_pres', 'Presupuesto'], ['fin_costo', 'Costos'], ['fin_recaudo', 'Recaudo y cartera'], ['fin_honor', 'Honorarios'], ['fin_alertas', 'Alertas'], ['informes', 'Rendición de cuentas']];
VIEWS.presupuesto = async box => {
  const t = FTABS.some(x => x[0] === state.ftab) ? state.ftab : 'fin_pres';
  box.innerHTML = `<div class="tools" style="margin-bottom:14px;justify-content:flex-start">${FTABS.map(([k, l]) => `<button type="button" class="btn ${k === t ? '' : 'g'} s" data-act="ftab" data-k="${k}">${l}</button>`).join('')}</div><div id="ftab"></div>`;
  onAct(box, (a, d) => { if (a === 'ftab') { state.ftab = d.k; go('presupuesto'); } });
  await VIEWS[t](box.querySelector('#ftab'));
};

})();
