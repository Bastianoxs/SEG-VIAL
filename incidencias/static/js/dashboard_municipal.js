const SVG_PINS = {
  car: '<svg class="icon" viewBox="0 0 24 24"><path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"></path><circle cx="6.5" cy="16.5" r="2.5"></circle><circle cx="16.5" cy="16.5" r="2.5"></circle></svg>',
  bike: '<svg class="icon" viewBox="0 0 24 24"><circle cx="5.5" cy="17.5" r="3.5"></circle><circle cx="18.5" cy="17.5" r="3.5"></circle><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h2"></path></svg>',
  walk: '<svg class="icon" viewBox="0 0 24 24"><circle cx="13" cy="4" r="2"></circle><path d="m7 21 3-4"></path><path d="m16 21-2-4-3-3 1-6"></path></svg>',
  flood: '<svg class="icon" viewBox="0 0 24 24"><path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"></path><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"></path></svg>'
};

const CURICO_CENTER = [-34.9854, -71.2394];

function extraerNombreUsuarioLimpio(raw) {
  if (!raw) return 'Funcionario';
  const str = String(raw).trim();
  if (str.startsWith('{')) {
    try {
      const obj = JSON.parse(str);
      return obj.nombre_completo || obj.username || 'Funcionario';
    } catch (e) {
      return 'Funcionario';
    }
  }
  return str.replace(/^@+/, '') || 'Funcionario';
}

let munToken = localStorage.getItem('municipal_jwt') || localStorage.getItem('ciudadano_jwt') || '';
let munUserName = extraerNombreUsuarioLimpio(localStorage.getItem('municipal_user') || localStorage.getItem('ciudadano_user'));
if (localStorage.getItem('municipal_user')) {
  localStorage.setItem('municipal_user', munUserName);
}

let incidenciasAll = [];
let zonasInundablesAll = [];
let incidenciaSeleccionadaId = null;
let markersMap = {};
let mostrarInundaciones = true;
let usandoSatelite = false;
let map = null;
let layerIncidencias = null;
let layerInundaciones = null;

// Capas Google Maps
const googleStreets = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
  maxZoom: 20, attribution: '&copy; Google Maps'
});
const googleHybrid = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
  maxZoom: 20, attribution: '&copy; Google Maps'
});

function inicializarMapaMunicipal() {
  if (map) return;
  map = L.map('municipalMap', { zoomControl: true, layers: [googleStreets] }).setView(CURICO_CENTER, 14);
  layerInundaciones = L.layerGroup().addTo(map);
  layerIncidencias = L.layerGroup().addTo(map);
}

function alternarCapaMapa() {
  if (!map) return;
  usandoSatelite = !usandoSatelite;
  if (usandoSatelite) {
    map.removeLayer(googleStreets);
    googleHybrid.addTo(map);
    document.getElementById('mapStyleLabel').textContent = 'Calles';
  } else {
    map.removeLayer(googleHybrid);
    googleStreets.addTo(map);
    document.getElementById('mapStyleLabel').textContent = 'Satélite';
  }
  document.getElementById('btnMapStyle').classList.toggle('active', usandoSatelite);
}

function centrarCurico() {
  if (map) map.setView(CURICO_CENTER, 14);
}

// ==================== AUTENTICACIÓN MUNICIPAL ====================
document.getElementById('formMunicipalLogin').addEventListener('submit', async e => {
  e.preventDefault();
  const username = document.getElementById('munUser').value.trim();
  const password = document.getElementById('munPass').value;
  const errBox = document.getElementById('loginErrorBox');
  const btn = document.getElementById('btnMunLogin');

  errBox.style.display = 'none';
  btn.disabled = true;
  btn.textContent = 'Verificando credenciales...';

  try {
    const res = await fetch('/api/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();

    if (!res.ok || !data.access) {
      throw new Error('Usuario o contraseña incorrectos.');
    }

    const checkRes = await fetch('/api/municipal/incidencias/', {
      headers: { 'Authorization': `Bearer ${data.access}` }
    });
    if (checkRes.status === 403) {
      throw new Error('Tu cuenta no tiene permisos de funcionario municipal (is_staff).');
    }
    if (!checkRes.ok) {
      throw new Error('No se pudo validar el acceso con el servidor.');
    }

    munToken = data.access;
    munUserName = extraerNombreUsuarioLimpio(username);
    localStorage.setItem('municipal_jwt', munToken);
    localStorage.setItem('municipal_user', munUserName);

    const payloadInc = await checkRes.json();
    incidenciasAll = Array.isArray(payloadInc) ? payloadInc : (payloadInc.results || []);
    entrarAlPanel();
  } catch (err) {
    errBox.textContent = err.message;
    errBox.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Ingresar al panel operativo';
  }
});

function cerrarSesionMunicipal() {
  munToken = '';
  localStorage.removeItem('municipal_jwt');
  localStorage.removeItem('municipal_user');
  document.getElementById('appShell').style.display = 'none';
  document.getElementById('loginOverlay').style.display = 'flex';
}

async function entrarAlPanel() {
  document.getElementById('loginOverlay').style.display = 'none';
  document.getElementById('appShell').style.display = 'flex';
  document.getElementById('staffNameText').textContent = `@${extraerNombreUsuarioLimpio(munUserName)}`;
  inicializarMapaMunicipal();
  setTimeout(() => map.invalidateSize(), 120);
  await cargarTodo(false);
}

// ==================== CARGA DE DATOS Y KPIs ====================
async function cargarTodo(forzarRecargaIncidencias = true) {
  if (!munToken) return;
  try {
    if (forzarRecargaIncidencias) {
      const resInc = await fetch('/api/municipal/incidencias/', {
        headers: { 'Authorization': `Bearer ${munToken}` }
      });
      if (resInc.status === 401 || resInc.status === 403) {
        cerrarSesionMunicipal();
        return;
      }
      if (resInc.ok) {
        const dataInc = await resInc.json();
        incidenciasAll = Array.isArray(dataInc) ? dataInc : (dataInc.results || []);
      }
    }

    const resClima = await fetch('/api/reportes-climaticos/');
    if (resClima.ok) {
      const dataClima = await resClima.json();
      zonasInundablesAll = Array.isArray(dataClima) ? dataClima : (dataClima.results || []);
    }

    actualizarKPIs();
    aplicarFiltros();
    renderizarZonasInundables();

    if (incidenciaSeleccionadaId) {
      const actual = incidenciasAll.find(i => i.id === incidenciaSeleccionadaId);
      if (actual) renderizarDetalle(actual);
    }

    const ahora = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    document.getElementById('lastSyncText').textContent = `Actualizado: ${ahora}`;
  } catch (e) {
    document.getElementById('lastSyncText').textContent = 'Sin conexión con el servidor';
  }
}

function actualizarKPIs() {
  const activas = incidenciasAll.filter(i => !['Solucionado', 'Expirado'].includes(i.estado_actual)).length;
  const reportadas = incidenciasAll.filter(i => i.estado_actual === 'Reportado').length;
  const verificadas = incidenciasAll.filter(i => ['Verificado', 'En Reparación', 'En Proceso'].includes(i.estado_actual)).length;
  const solucionadas = incidenciasAll.filter(i => i.estado_actual === 'Solucionado').length;

  document.getElementById('countActivos').textContent = activas;
  document.getElementById('countReportado').textContent = reportadas;
  document.getElementById('countVerificado').textContent = verificadas;
  document.getElementById('countSolucionado').textContent = solucionadas;
  document.getElementById('countInundaciones').textContent = zonasInundablesAll.length;
}

function filtrarPorKpi(tipo) {
  document.querySelectorAll('.kpi-card').forEach(c => c.classList.remove('active'));
  const card = document.getElementById('kpi-' + tipo);
  if (card) card.classList.add('active');

  document.getElementById('filterEstado').value = tipo;
  aplicarFiltros();
}

function enfocarZonasInundables() {
  mostrarInundaciones = true;
  document.getElementById('btnToggleFlood').classList.add('active');
  renderizarZonasInundables();
  cambiarVistaMovil('mapa');
  if (zonasInundablesAll.length > 0 && map) {
    const pts = zonasInundablesAll.map(z => [z.latitud, z.longitud]);
    map.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 16 });
  }
}

// ==================== FILTRADO, BANDEJA Y PINES ====================
function getClasif(inc) {
  return inc.clasificacion_detalle || {
    nombre_evento: 'Incidencia vial',
    tipo: 'Estructural',
    nivel_riesgo: 'Motorizado',
    riesgo_climatico: false
  };
}

function getCiudadanoNombre(inc) {
  if (inc.usuario_nombre) return `@${inc.usuario_nombre}`;
  if (inc.usuario_detalle && inc.usuario_detalle.username) return `@${inc.usuario_detalle.username}`;
  if (typeof inc.usuario === 'string') return `@${inc.usuario}`;
  if (typeof inc.usuario === 'number') return `Ciudadano #${inc.usuario}`;
  return 'Ciudadano registrado';
}

function formatFecha(raw) {
  if (!raw) return '--';
  const d = new Date(raw);
  return isNaN(d.getTime()) ? raw : d.toLocaleString('es-CL', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

function resetearFiltros() {
  document.getElementById('searchInput').value = '';
  document.getElementById('filterEstado').value = 'activos';
  document.getElementById('filterRiesgo').value = '';
  filtrarPorKpi('activos');
}

function aplicarFiltros() {
  const q = document.getElementById('searchInput').value.trim().toLowerCase();
  const est = document.getElementById('filterEstado').value;
  const riesgo = document.getElementById('filterRiesgo').value;

  const filtradas = incidenciasAll.filter(inc => {
    const det = getClasif(inc);

    if (est === 'activos') {
      if (['Solucionado', 'Expirado'].includes(inc.estado_actual)) return false;
    } else if (est !== 'todos') {
      if (inc.estado_actual !== est) return false;
    }

    if (riesgo === 'Climatico') {
      if (!(det.riesgo_climatico || det.tipo === 'Temporal')) return false;
    } else if (riesgo) {
      if (det.nivel_riesgo !== riesgo) return false;
    }

    if (q) {
      const texto = `#${inc.id} ${det.nombre_evento} ${det.tipo} ${getCiudadanoNombre(inc)} ${inc.estado_actual}`.toLowerCase();
      if (!texto.includes(q)) return false;
    }

    return true;
  });

  document.getElementById('filteredCountText').textContent =
    `Mostrando ${filtradas.length} reporte${filtradas.length === 1 ? '' : 's'}`;

  renderizarLista(filtradas);
  renderizarMapaIncidencias(filtradas);
}

function renderizarLista(lista) {
  const cont = document.getElementById('incidentList');
  if (lista.length === 0) {
    cont.innerHTML = '<div class="empty-state">No hay reportes que coincidan con los filtros seleccionados.</div>';
    return;
  }

  cont.innerHTML = lista.map(inc => {
    const det = getClasif(inc);
    const selClass = inc.id === incidenciaSeleccionadaId ? 'selected' : '';
    const stClass = 'st-' + inc.estado_actual.replace(/\s+/g, '-');
    const likes = inc.likes_count || 0;
    const dislikes = inc.dislikes_count || 0;
    const alertaFalso = (dislikes >= 3 || inc.sospechoso_falso)
      ? `<span style="color:#F87171; font-weight:700;">⚠️ ${dislikes} dislikes</span>`
      : `<span>👍 ${likes} · 👎 ${dislikes}</span>`;

    return `
      <div class="inc-card ${selClass}" onclick="seleccionarIncidencia(${inc.id})">
        <img src="${inc.fotografia}" alt="Evidencia" class="inc-thumb">
        <div class="inc-card-body">
          <div class="inc-card-top">
            <span class="inc-id">#${inc.id} · ${det.tipo}</span>
            <span class="status-pill ${stClass}">${inc.estado_actual}</span>
          </div>
          <div class="inc-title">${det.nombre_evento}</div>
          <div class="inc-sub">Riesgo ${det.nivel_riesgo} · ${getCiudadanoNombre(inc)} · ${alertaFalso}</div>
          <div class="inc-foot">
            <span>${formatFecha(inc.fecha_creacion)}</span>
            <strong style="color:#7AA4B5;">Gestionar →</strong>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderizarMapaIncidencias(lista) {
  if (!layerIncidencias) return;
  layerIncidencias.clearLayers();
  markersMap = {};

  lista.forEach(inc => {
    const det = getClasif(inc);
    let color = '#F59E0B';
    let iconColor = '#080809';
    let pinSvg = SVG_PINS.walk;

    if (inc.estado_actual === 'Solucionado') {
      color = '#22C55E';
      iconColor = '#080809';
    } else if (det.riesgo_climatico || det.tipo === 'Temporal') {
      color = '#2563EB';
      iconColor = '#FFFFFF';
      pinSvg = SVG_PINS.flood;
    } else if (det.nivel_riesgo === 'Motorizado') {
      color = '#EF4444';
      iconColor = '#FFFFFF';
      pinSvg = SVG_PINS.car;
    } else if (det.nivel_riesgo === 'Ciclista') {
      color = '#F97316';
      iconColor = '#FFFFFF';
      pinSvg = SVG_PINS.bike;
    }

    const selPin = inc.id === incidenciaSeleccionadaId ? 'selected-pin' : '';
    const icon = L.divIcon({
      className: '',
      html: `<div class="custom-pin ${selPin}" style="background:${color}; color:${iconColor};">${pinSvg}</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });

    const marker = L.marker([inc.latitud, inc.longitud], { icon }).addTo(layerIncidencias);
    marker.on('click', () => seleccionarIncidencia(inc.id));
    markersMap[inc.id] = marker;
  });
}

// ==================== CAPA DE ZONAS INUNDABLES ====================
function toggleCapaInundaciones() {
  mostrarInundaciones = !mostrarInundaciones;
  document.getElementById('btnToggleFlood').classList.toggle('active', mostrarInundaciones);
  renderizarZonasInundables();
}

function renderizarZonasInundables() {
  if (!layerInundaciones) return;
  layerInundaciones.clearLayers();
  if (!mostrarInundaciones) return;

  const estilos = {
    1: { color: '#38BDF8', fill: '#0284C7', label: 'Tipo 1 — Cubre los pies' },
    2: { color: '#2563EB', fill: '#1D4ED8', label: 'Tipo 2 — Bajo las rodillas' },
    3: { color: '#1E40AF', fill: '#1E3A8A', label: 'Tipo 3 — Sobre las rodillas' }
  };

  zonasInundablesAll.forEach(rep => {
    const est = estilos[rep.nivel_inundacion] || estilos[1];
    const circle = L.circle([rep.latitud, rep.longitud], {
      radius: rep.radio_metros,
      color: est.color,
      fillColor: est.fill,
      fillOpacity: 0.25,
      weight: 2.5
    }).addTo(layerInundaciones);

    const popup = `
      <div style="width:200px;">
        <img src="${rep.fotografia}" style="width:100%; height:90px; object-fit:cover; border-radius:4px; margin-bottom:6px;">
        <div style="font-weight:700; font-size:12.5px; color:#60A5FA;">${est.label}</div>
        <div style="font-size:11.5px; color:#FFFFFF; margin-top:2px;">Radio afectado: <strong>${rep.radio_metros} m</strong></div>
        <div style="font-size:11px; color:#A1A1AA; margin-top:3px;">@${rep.usuario_nombre} · ${formatFecha(rep.fecha_creacion)}</div>
        <button onclick="desactivarZonaInundable(${rep.id})" style="margin-top:8px; width:100%; padding:7px; border:none; border-radius:2px; background:#7AA4B5; color:#080809; font-weight:700; font-size:11px; text-transform:uppercase; cursor:pointer;">
          Marcar agua drenada / despejada
        </button>
      </div>
    `;
    circle.bindPopup(popup);

    const icon = L.divIcon({
      className: '',
      html: `<div class="custom-pin" style="background:${est.color}; color:#FFFFFF; width:26px; height:26px; font-size:10px; font-weight:800;">T${rep.nivel_inundacion}</div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    });
    L.marker([rep.latitud, rep.longitud], { icon }).addTo(layerInundaciones).bindPopup(popup);
  });
}

async function desactivarZonaInundable(id) {
  const res = await fetch(`/api/reportes-climaticos/${id}/desactivar/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${munToken}`
    }
  });
  if (res.ok) {
    map.closePopup();
    await cargarTodo(false);
  }
}

// ==================== INSPECCIÓN, GESTIÓN DE ESTADOS Y SANCIÓN ====================
function seleccionarIncidencia(id) {
  incidenciaSeleccionadaId = id;
  const inc = incidenciasAll.find(i => i.id === id);
  if (!inc) return;

  cambiarVistaMovil('mapa');
  aplicarFiltros();
  renderizarDetalle(inc);

  if (map) {
    map.setView([inc.latitud, inc.longitud], 17, { animate: true });
  }
}

function renderizarDetalle(inc) {
  const det = getClasif(inc);
  document.getElementById('detIdBadge').textContent = `Reporte #${inc.id}`;

  const badge = document.getElementById('detEstadoBadge');
  badge.textContent = inc.estado_actual;
  badge.className = 'status-pill st-' + inc.estado_actual.replace(/\s+/g, '-');

  document.getElementById('detPhoto').src = inc.fotografia;
  document.getElementById('detPhotoLink').href = inc.fotografia;
  document.getElementById('detTitulo').textContent = det.nombre_evento;
  document.getElementById('detRiesgo').textContent = `${det.tipo} · ${det.nivel_riesgo}`;
  document.getElementById('detCiudadano').textContent = getCiudadanoNombre(inc);
  document.getElementById('detFecha').textContent = formatFecha(inc.fecha_creacion);
  document.getElementById('detGmapsUrl').href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${inc.latitud},${inc.longitud}`;

  document.getElementById('obsInput').value = '';
  const fb = document.getElementById('actionFeedback');
  fb.textContent = '';

  // Bloque dinámico de validación comunitaria y botón de sanción por reporte falso
  let modBox = document.getElementById('detModeracionBox');
  if (!modBox) {
    modBox = document.createElement('div');
    modBox.id = 'detModeracionBox';
    modBox.style.marginTop = '12px';
    modBox.style.padding = '10px';
    modBox.style.borderRadius = '6px';
    modBox.style.border = '1px solid rgba(239, 68, 68, 0.35)';
    modBox.style.background = 'rgba(239, 68, 68, 0.08)';
    fb.parentNode.insertBefore(modBox, fb.nextSibling);
  }

  const likes = inc.likes_count || 0;
  const dislikes = inc.dislikes_count || 0;
  const sospechaTxt = (dislikes >= 3 || inc.sospechoso_falso)
    ? '<div style="color:#F87171; font-weight:700; font-size:11.5px; margin-bottom:6px;">⚠️ Reporte marcado como sospechoso por múltiples dislikes</div>'
    : '';

  modBox.innerHTML = `
    ${sospechaTxt}
    <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; color:#E4E4E7; margin-bottom:8px;">
      <span>Validación ciudadana:</span>
      <strong>👍 ${likes} · 👎 ${dislikes}</strong>
    </div>
    <button type="button" onclick="sancionarReporteFalso()" style="width:100%; padding:8px 10px; border:1px solid #EF4444; border-radius:4px; background:#991B1B; color:#FFFFFF; font-size:12px; font-weight:700; cursor:pointer;">
      ⛔ Eliminar y sancionar reporte falso
    </button>
  `;

  const histCont = document.getElementById('detHistorial');
  const hist = inc.historial || [];
  if (hist.length === 0) {
    histCont.innerHTML = '<div style="font-size:12px; color:#A1A1AA;">Sin movimientos previos registrados.</div>';
  } else {
    histCont.innerHTML = hist.map(h => `
      <div class="hist-item">
        <div class="hist-head">
          <span class="hist-st">${h.estado}</span>
          <span class="hist-date">${formatFecha(h.fecha)}</span>
        </div>
        <div class="hist-obs">${h.observacion || 'Actualización de estado operativo.'}</div>
      </div>
    `).join('');
  }

  document.getElementById('detailDrawer').classList.add('open');
}

function cerrarDetalle() {
  incidenciaSeleccionadaId = null;
  document.getElementById('detailDrawer').classList.remove('open');
  aplicarFiltros();
}

async function ejecutarCambioEstado(nuevoEstado) {
  if (!incidenciaSeleccionadaId || !munToken) return;
  const observacion = document.getElementById('obsInput').value.trim();
  const fb = document.getElementById('actionFeedback');

  fb.style.color = '#7AA4B5';
  fb.textContent = `Actualizando estado a "${nuevoEstado}"...`;

  try {
    const res = await fetch(`/api/municipal/incidencias/${incidenciaSeleccionadaId}/cambiar_estado/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${munToken}`
      },
      body: JSON.stringify({ estado: nuevoEstado, observacion })
    });

    if (!res.ok) {
      throw new Error('No se pudo actualizar el estado.');
    }

    const incActualizada = await res.json();
    const idx = incidenciasAll.findIndex(i => i.id === incidenciaSeleccionadaId);
    if (idx >= 0) incidenciasAll[idx] = incActualizada;

    fb.style.color = '#4ADE80';
    fb.textContent = `Estado cambiado a "${nuevoEstado}" correctamente.`;

    actualizarKPIs();
    aplicarFiltros();
    renderizarDetalle(incActualizada);
  } catch (err) {
    fb.style.color = '#F87171';
    fb.textContent = err.message;
  }
}

async function sancionarReporteFalso() {
  if (!incidenciaSeleccionadaId || !munToken) return;
  const inc = incidenciasAll.find(i => i.id === incidenciaSeleccionadaId);
  if (!inc) return;

  const autor = getCiudadanoNombre(inc);
  const confirmar = confirm(
    `¿Confirmas eliminar el reporte #${inc.id} y aplicar sanción progresiva (2h / 24h / bloqueo) a ${autor}?`
  );
  if (!confirmar) return;

  const motivo = document.getElementById('obsInput').value.trim() ||
    'Publicación de reporte falso verificada por el equipo municipal.';
  const fb = document.getElementById('actionFeedback');
  fb.style.color = '#F87171';
  fb.textContent = 'Aplicando sanción y eliminando reporte...';

  try {
    const res = await fetch(`/api/municipal/incidencias/${incidenciaSeleccionadaId}/sancionar_falso/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${munToken}`
      },
      body: JSON.stringify({ motivo })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || 'No se pudo aplicar la sanción.');
    }

    incidenciasAll = incidenciasAll.filter(i => i.id !== incidenciaSeleccionadaId);
    cerrarDetalle();
    actualizarKPIs();
    aplicarFiltros();
    alert(`Sanción aplicada a @${data.usuario}: ${data.detalle}`);
  } catch (err) {
    fb.style.color = '#F87171';
    fb.textContent = err.message;
  }
}

// ==================== RESPONSIVE MÓVIL ====================
function cambiarVistaMovil(vista) {
  const sidebar = document.getElementById('sidebarPanel');
  const btnLista = document.getElementById('mobTabLista');
  const btnMapa = document.getElementById('mobTabMapa');

  if (vista === 'lista') {
    sidebar.classList.add('mobile-show');
    btnLista.classList.add('active');
    btnMapa.classList.remove('active');
  } else {
    sidebar.classList.remove('mobile-show');
    btnMapa.classList.add('active');
    btnLista.classList.remove('active');
    if (map) setTimeout(() => map.invalidateSize(), 100);
  }
}

// ==================== ARRANQUE INICIAL ====================
(async function init() {
  if (munToken) {
    try {
      const res = await fetch('/api/municipal/incidencias/', {
        headers: { 'Authorization': `Bearer ${munToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        incidenciasAll = Array.isArray(data) ? data : (data.results || []);
        await entrarAlPanel();
        setInterval(() => cargarTodo(true), 20000);
        return;
      }
    } catch (e) {}
  }
  document.getElementById('loginOverlay').style.display = 'flex';
})();