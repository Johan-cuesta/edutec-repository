/* SAFP · página de destino para que el estudiante reporte su novedad (sin cuenta) */
(() => {
'use strict';
const cfg = window.EDUTEC_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => new Date().toLocaleDateString('en-CA');
const opts = a => a.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
const safeName = n => n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80);
const box = $('#repc');

/* Texto de la autorización. Copiado del formato institucional; el original continúa después de este
   fragmento (el PDF recibido lo muestra cortado). Pega aquí el texto COMPLETO antes de publicar. */
const POLITICA_VERSION = 'v1';
const POLITICA_TITULO = 'Autorización uso y tratamiento de datos personales';
const POLITICA_TEXTO = [
  'Diligencia este formulario cuando necesites comunicar una situación a la Coordinación de Técnicos Laborales.',
  'De conformidad con lo establecido por la Ley 1581 de 2012, el Decreto Reglamentario 1074 de 2015 y las demás normas que las modifiquen y/o amplíen, autorizo de manera libre, expresa e informada a la Universidad Pontificia Bolivariana para recolectar, almacenar, circular y utilizar los datos personales suministrados mediante el presente formato. El tratamiento de los datos personales estará sujeto a las siguientes finalidades: i) Comunicar mediante correos electrónicos, redes sociales, plataformas virtuales propias o determinadas por la institución, mensajes de texto, aplicaciones de mensajería instantánea y/o llamadas telefónicas, información institucional y/o promocional de la Universidad Pontificia Bolivariana. ii) Establecer contacto mediante llamadas telefónicas, mensajes de texto, aplicaciones de mensajería instantánea…'
];
const MOTIVOS = ['Inasistencia', 'Dificultad académica', 'Situación personal', 'Otra situación'];

if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes('TU-PROYECTO') || !window.supabase) {
  box.innerHTML = '<div class="msg err">Falta configurar la conexión (config.js).</div>'; return;
}
const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

(async () => {
  let progs = [], pideCodigo = false;
  try {
    const [a, b] = await Promise.all([sb.rpc('programas_publicos'), sb.rpc('reporte_requiere_codigo')]);
    progs = Array.isArray(a.data) ? a.data.map(x => x.nombre) : []; pideCodigo = b.data === true;
  } catch (e) { /* si falla, el formulario permite escribir el programa */ }

  function formulario() {
    box.innerHTML = `<div id="rmsg" class="msg err hidden" role="alert"></div>
      <form id="rf" class="f" novalidate>
        <h3 class="w" style="margin:0 0 8px">${esc(POLITICA_TITULO)}</h3>
        <div class="w pol" tabindex="0" aria-label="Texto de la autorización">${POLITICA_TEXTO.map(t => `<p style="margin:0 0 8px">${esc(t)}</p>`).join('')}</div>
        <div class="w"><b class="req">¿Aceptas la política de datos personales?</b>
          <div class="opt" role="radiogroup" aria-label="Aceptación de la política"><label><input type="radio" name="acepto" value="si" required> Sí</label><label><input type="radio" name="acepto" value="no"> No</label></div></div>
        <label class="w"><span class="req">ID UPB</span><input name="documento" required maxlength="20" pattern="[A-Za-z0-9]{4,20}" inputmode="text" autocomplete="off" title="Entre 4 y 20 letras o números, sin espacios ni puntos"></label>
        <label class="w"><span class="req">Nombres y apellidos completos</span><input name="nombre" required maxlength="120" autocomplete="name"></label>
        <label class="w"><span class="req">Programa de formación</span>${progs.length ? `<select name="programa" required><option value="">— Selecciona —</option>${opts(progs)}</select>` : '<input name="programa" required maxlength="120">'}</label>
        <label class="w"><span class="req">¿Cuál es el motivo de tu reporte?</span><select name="tipo" required><option value="">— Selecciona —</option>${opts(MOTIVOS)}</select></label>
        <div class="w" style="margin:0;display:grid;gap:0 12px;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))"><label><span class="req" id="lbl-desde">Fecha de la novedad</span><input type="date" name="desde" required></label><label id="w-hasta" class="hidden"><span>Fecha final de la inasistencia</span><input type="date" name="hasta"></label></div>
        <label class="w"><span class="req">Describe brevemente la situación que deseas informar a la Coordinación</span><textarea name="detalle" rows="4" required minlength="5" maxlength="1000"></textarea></label>
        <label class="w">Soporte (opcional): PDF o imagen, máx. 5 MB<input type="file" name="soporte" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"></label>
        <label class="w">Correo o teléfono de contacto (opcional)<input name="contacto" maxlength="120" autocomplete="email"></label>
        ${pideCodigo ? '<label class="w"><span class="req">Código de acceso</span><input name="codigo" autocomplete="off" required maxlength="40"></label>' : ''}
        <div class="hp" aria-hidden="true"><label>No llenar<input name="web" tabindex="-1" autocomplete="off"></label></div>
        <div class="w"><button class="btn" type="submit">Enviar reporte</button></div>
      </form>`;
    const f = $('#rf'), msgEl = $('#rmsg');
    const fail = t => { msgEl.textContent = t; msgEl.classList.remove('hidden'); msgEl.scrollIntoView({ block: 'nearest' }); };
    f.tipo.addEventListener('change', () => { const ina = f.tipo.value === 'Inasistencia'; $('#w-hasta').classList.toggle('hidden', !ina); $('#lbl-desde').textContent = ina ? 'Inasistencia desde' : 'Fecha de la novedad'; });
    f.addEventListener('submit', async e => {
      e.preventDefault(); msgEl.classList.add('hidden');
      if (f.web.value) return;
      const btn = f.querySelector('button[type=submit]');
      if (f.acepto.value !== 'si') return fail(f.acepto.value === 'no' ? 'Para enviar el reporte debes aceptar la política de datos personales.' : 'Indica si aceptas la política de datos personales.');
      if (!f.checkValidity()) { f.reportValidity(); return; }
      const fd = new FormData(f); btn.disabled = true; btn.textContent = 'Enviando…';
      try {
        const d = fd.get('desde'), h = (f.tipo.value === 'Inasistencia' && fd.get('hasta')) || d;
        if (!d) throw new Error('Indica la fecha de la novedad.');
        if (h < d) throw new Error('La fecha final no puede ser anterior a la inicial.');
        const file = fd.get('soporte'); let ruta = null;
        if (file && file.size) {
          if (file.size > 5 * 1024 * 1024) throw new Error('El archivo supera 5 MB.');
          if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('El soporte debe ser PDF o imagen (PNG, JPG o WEBP).');
          const id = (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
          ruta = `publico/${id}/${safeName(file.name)}`;
          const up = await sb.storage.from('soportes').upload(ruta, file, { upsert: false, contentType: file.type });
          if (up.error) throw new Error('No se pudo subir el soporte: ' + up.error.message);
        }
        const { data, error } = await sb.rpc('reportar_novedad', { p: { acepto: 'true', politica_version: POLITICA_VERSION, documento: fd.get('documento'), nombre: fd.get('nombre'), programa: fd.get('programa'), tipo: fd.get('tipo'), desde: d, hasta: h, detalle: fd.get('detalle'), soporte: ruta, contacto: fd.get('contacto'), codigo: fd.get('codigo') || '' } });
        if (error) throw new Error(error.message);
        box.innerHTML = `<div style="text-align:center"><h2 style="margin:0 0 6px">Gracias por comunicarte con la Coordinación de Técnicos Laborales</h2><p class="muted">La información será revisada y, de acuerdo con la situación reportada, se realizará el seguimiento correspondiente a través de los canales institucionales.</p><p class="muted" style="margin:14px 0 0">Número de radicado</p><div class="ok-big">${esc(data.radicado || String(data.id).slice(0, 8).toUpperCase())}</div><p class="muted">Guárdalo: con este número y tu ID UPB puedes consultar el estado de tu solicitud en esta misma página.</p><button class="btn" id="vercon" type="button" data-r="${esc(data.radicado || '')}" data-d="${esc(fd.get('documento'))}">Consultar el estado</button> <button class="btn g" id="otra" type="button">Enviar otro reporte</button></div>`;
        $('#vercon').onclick = e => consulta(e.currentTarget.dataset.r, e.currentTarget.dataset.d);
        $('#otra').onclick = () => { setTab('rep'); formulario(); };
      } catch (err) { fail(err.message || String(err)); btn.disabled = false; btn.textContent = 'Enviar reporte'; }
    });
  }
  const ESTADOS = {
    'Pendiente': ['Recibida · en revisión', 'wa', 'Tu solicitud llegó a la Coordinación y está pendiente de revisión.'],
    'En gestión': ['En gestión', 'pr', 'La Coordinación está atendiendo tu solicitud.'],
    'Aprobada': ['Aprobada', 'ok', 'Tu solicitud fue revisada y aprobada.'],
    'Rechazada': ['No aprobada', 'er', 'Tu solicitud fue revisada y no pudo ser aprobada. Revisa el mensaje de la Coordinación.']
  };
  const fecha = s => s ? new Date(s).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const dia = s => s ? new Date(s + 'T12:00:00').toLocaleDateString('es-CO', { dateStyle: 'medium' }) : '';

  function consulta(rad = '', doc = '') {
    setTab('con');
    box.innerHTML = `<h3 style="margin:0 0 4px">Consultar el estado de mi solicitud</h3><p class="muted" style="margin:0 0 14px">Escribe el número de radicado que recibiste al enviar tu reporte y tu ID UPB.</p>
      <div id="cmsg" class="msg err hidden" role="alert"></div>
      <form id="cf" class="f" novalidate><label><span class="req">Número de radicado</span><input name="rad" required maxlength="20" autocomplete="off" placeholder="NV-XXXXXX" style="text-transform:uppercase" value="${esc(rad)}"></label>
      <label><span class="req">ID UPB</span><input name="doc" required maxlength="20" autocomplete="off" value="${esc(doc)}"></label>
      <div class="w"><button class="btn" type="submit">Consultar</button></div></form><div id="cres"></div>`;
    const f = $('#cf'), m = $('#cmsg'), res = $('#cres');
    async function buscar() {
      m.classList.add('hidden'); res.innerHTML = '';
      if (!f.rad.value.trim() || !f.doc.value.trim()) { m.textContent = 'Escribe el número de radicado y tu ID UPB.'; m.classList.remove('hidden'); return; }
      const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Consultando…';
      try {
        const { data, error } = await sb.rpc('consultar_novedad', { p_radicado: f.rad.value, p_documento: f.doc.value });
        if (error) throw new Error(error.message);
        const [lbl, cls, txt] = ESTADOS[data.estado] || [data.estado, 'pr', ''];
        res.innerHTML = `<hr style="border:0;border-top:1px solid var(--bd);margin:16px 0"><div class="muted" style="font-size:13px">Radicado</div><div style="font-size:22px;font-weight:800;letter-spacing:.05em;color:var(--p)">${esc(data.radicado)}</div>
          <p style="margin:10px 0 4px"><span class="st ${cls}">${esc(lbl)}</span></p><p class="muted" style="margin:0 0 6px">${esc(txt)}</p>
          ${data.respuesta ? `<div class="resp"><b>Mensaje de la Coordinación</b><br>${esc(data.respuesta).replace(/\n/g, '<br>')}<br><small class="muted">${esc(fecha(data.respuesta_en))}</small></div>` : ''}
          <dl class="res"><dt>Motivo</dt><dd>${esc(data.tipo)}</dd><dt>Reportada</dt><dd>${esc(fecha(data.creado))}</dd>${data.desde ? `<dt>Fecha de la novedad</dt><dd>${esc(dia(data.desde))}${data.hasta && data.hasta !== data.desde ? ' → ' + esc(dia(data.hasta)) : ''}</dd>` : ''}<dt>Última actualización</dt><dd>${esc(fecha(data.actualizado))}</dd></dl>`;
      } catch (err) { m.textContent = err.message || String(err); m.classList.remove('hidden'); }
      btn.disabled = false; btn.textContent = 'Consultar';
    }
    f.addEventListener('submit', e => { e.preventDefault(); buscar(); });
    if (rad && doc) buscar();
  }
  function setTab(t) {
    $('#tab-rep').setAttribute('aria-selected', t === 'rep'); $('#tab-con').setAttribute('aria-selected', t === 'con');
  }
  $('#tab-rep').onclick = () => { setTab('rep'); formulario(); };
  $('#tab-con').onclick = () => consulta();
  if (location.hash === '#consulta') consulta(); else formulario();
})();
})();
