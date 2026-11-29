// REEMPLAZA ESTA URL POR TU TÚNEL ACTUAL (sin barra / al final)
const DEFAULT_TUNNEL_URL = "https://beans-sacrifice-renewal-incurred.trycloudflare.com";

function obtenerUrlApiActiva() {
  const guardada = localStorage.getItem("api_tunnel_override");
  const base = (guardada && guardada.trim()) ? guardada.trim() : DEFAULT_TUNNEL_URL;
  return base.replace(/\/+$/, "");
}
const ACTIVE_API_URL = obtenerUrlApiActiva();
let MOBILE_CSRF_TOKEN = "";

function resolverUrlRecurso(url) {
  if (!url) return "";
  if (url.startsWith("/")) return ACTIVE_API_URL + url;
  return url;
}

function configurarUrlServidorMovil() {
  const actual = obtenerUrlApiActiva();
  const nueva = prompt(
    "URL del servidor backend (ej. https://xxxx.trycloudflare.com):",
    actual
  );
  if (nueva === null) return;
  const limpia = nueva.trim().replace(/\/+$/, "");
  if (!limpia || limpia === DEFAULT_TUNNEL_URL) {
    localStorage.removeItem("api_tunnel_override");
  } else {
    localStorage.setItem("api_tunnel_override", limpia);
  }
  window.location.reload();
}

// 1. Puente nativo de GPS para Android (@capacitor/geolocation + respaldo en interiores)
(function initCapacitorGeolocation() {
  const getGeoPlugin = () =>
    window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Geolocation;

  const setGpsUiEstado = (texto, activo = false, diagnostico = "") => {
    const lbl = document.getElementById("gpsLabel");
    const dot = document.getElementById("gpsDot");
    const msg = document.getElementById("gpsDiagnosticMsg");
    if (lbl) lbl.textContent = texto;
    if (dot) {
      dot.style.background = activo ? "#10B981" : "#F59E0B";
      dot.style.boxShadow = activo ? "0 0 8px #10B981" : "none";
    }
    if (msg && diagnostico) msg.textContent = diagnostico;
  };

  const asegurarPermisoUbicacion = async (Geo) => {
    try {
      const estado = await Geo.checkPermissions();
      if (estado.location === "granted" || estado.coarseLocation === "granted") return true;
      setGpsUiEstado("Solicitando permiso GPS...", false, "Acepta el permiso de ubicación en tu teléfono.");
      const solicitado = await Geo.requestPermissions();
      return solicitado.location === "granted" || solicitado.coarseLocation === "granted";
    } catch (_) {
      return false;
    }
  };

  const obtenerPosicionConRespaldo = async (Geo, timeoutMs = 10000) => {
    try {
      return await Geo.getCurrentPosition({ enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 3000 });
    } catch (_) {
      return await Geo.getCurrentPosition({ enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 10000 });
    }
  };

  const watchMap = new Map();
  let watchSeq = 1;

  const customGetCurrentPosition = async function (success, error, options = {}) {
    const Geo = getGeoPlugin();
    if (!Geo) {
      if (error) error({ code: 2, message: "Plugin GPS nativo no disponible" });
      return;
    }
    try {
      const ok = await asegurarPermisoUbicacion(Geo);
      if (!ok) {
        setGpsUiEstado("Permiso GPS denegado", false, "Habilita el permiso de ubicación en Ajustes.");
        if (error) error({ code: 1, message: "Permiso de ubicación denegado" });
        return;
      }
      const pos = await obtenerPosicionConRespaldo(Geo, options.timeout || 10000);
      setGpsUiEstado("GPS activo", true, "Señal fijada (±" + Math.round(pos.coords.accuracy || 15) + " m)");
      if (success) success(pos);
    } catch (err) {
      setGpsUiEstado("Sin señal GPS", false, "Activa la Ubicación en tu teléfono.");
      if (error) error({ code: 2, message: (err && err.message) || "No se pudo obtener ubicación" });
    }
  };

  const customWatchPosition = function (success, error, options = {}) {
    const localId = watchSeq++;
    const Geo = getGeoPlugin();
    if (!Geo) {
      if (error) error({ code: 2, message: "Plugin GPS nativo no disponible" });
      return localId;
    }

    let fallbackTimer = null;
    let tuvoFix = false;

    (async () => {
      try {
        const ok = await asegurarPermisoUbicacion(Geo);
        if (!ok) {
          setGpsUiEstado("Permiso GPS denegado", false, "Habilita el permiso de ubicación en Ajustes.");
          if (error) error({ code: 1, message: "Permiso de ubicación denegado" });
          return;
        }

        try {
          const inicial = await obtenerPosicionConRespaldo(Geo, 8000);
          tuvoFix = true;
          setGpsUiEstado("GPS en tiempo real", true, "Ubicación activa (±" + Math.round(inicial.coords.accuracy || 15) + " m)");
          if (success && watchMap.get(localId) !== "CANCELLED") success(inicial);
        } catch (_) {}

        const capId = await Geo.watchPosition(
          { enableHighAccuracy: false, timeout: 15000, maximumAge: 5000 },
          (pos, err) => {
            if (watchMap.get(localId) === "CANCELLED") return;
            if (pos && success) {
              tuvoFix = true;
              setGpsUiEstado("GPS en tiempo real", true, "Ubicación activa (±" + Math.round(pos.coords.accuracy || 15) + " m)");
              success(pos);
            } else if (err && !tuvoFix && error) {
              error({ code: 2, message: (err && err.message) || "Buscando señal GPS..." });
            }
          }
        );

        fallbackTimer = setInterval(async () => {
          if (watchMap.get(localId) === "CANCELLED") {
            clearInterval(fallbackTimer);
            return;
          }
          try {
            const pos = await obtenerPosicionConRespaldo(Geo, 6000);
            tuvoFix = true;
            setGpsUiEstado("GPS en tiempo real", true, "Ubicación activa (±" + Math.round(pos.coords.accuracy || 15) + " m)");
            if (success) success(pos);
          } catch (_) {}
        }, 6000);

        if (watchMap.get(localId) === "CANCELLED") {
          clearInterval(fallbackTimer);
          Geo.clearWatch({ id: capId });
          watchMap.delete(localId);
        } else {
          watchMap.set(localId, { capId, fallbackTimer });
        }
      } catch (err) {
        setGpsUiEstado("Error de GPS", false, "Verifica que la Ubicación esté encendida.");
        if (error) error({ code: 2, message: (err && err.message) || "Error en seguimiento GPS" });
      }
    })();

    return localId;
  };

  const customClearWatch = function (localId) {
    const Geo = getGeoPlugin();
    const entry = watchMap.get(localId);
    if (entry && entry !== "CANCELLED") {
      if (entry.fallbackTimer) clearInterval(entry.fallbackTimer);
      if (Geo && entry.capId) Geo.clearWatch({ id: entry.capId });
      watchMap.delete(localId);
    } else {
      watchMap.set(localId, "CANCELLED");
    }
  };

  if (window.Geolocation && window.Geolocation.prototype) {
    window.Geolocation.prototype.getCurrentPosition = customGetCurrentPosition;
    window.Geolocation.prototype.watchPosition = customWatchPosition;
    window.Geolocation.prototype.clearWatch = customClearWatch;
  }
  try {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: customGetCurrentPosition,
        watchPosition: customWatchPosition,
        clearWatch: customClearWatch
      }
    });
  } catch (_) {}
})();

// 2. Redirección de peticiones API e imágenes al túnel remoto
const _nativeFetch = window.fetch.bind(window);
window.fetch = function(url, options = {}) {
  const esApiLocal = typeof url === "string" && url.startsWith("/");
  if (esApiLocal) {
    url = ACTIVE_API_URL + url;
  }
  const method = (options.method || "GET").toUpperCase();
  const extraHeaders = {};
  if (esApiLocal && method !== "GET" && method !== "HEAD" && MOBILE_CSRF_TOKEN) {
    extraHeaders["X-CSRFToken"] = MOBILE_CSRF_TOKEN;
  }
  if (Object.keys(extraHeaders).length > 0) {
    if (options.headers instanceof Headers) {
      Object.entries(extraHeaders).forEach(([k, v]) => options.headers.set(k, v));
    } else {
      options.headers = Object.assign({}, options.headers || {}, extraHeaders);
    }
  }
  return _nativeFetch(url, options);
};

async function poblarSelectClasificaciones() {
  const selectClasif = document.querySelector('select[name="clasificacion"]');
  try {
    const res = await fetch(`/api/clasificaciones/`, {
      method: "GET",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    if (data && data.csrfToken) MOBILE_CSRF_TOKEN = data.csrfToken;

    const lista = Array.isArray(data)
      ? data
      : Array.isArray(data.clasificaciones)
      ? data.clasificaciones
      : [];

    if (selectClasif) {
      while (selectClasif.options.length > 1) {
        selectClasif.remove(1);
      }

      if (lista.length === 0) {
        const optVacio = document.createElement("option");
        optVacio.value = "";
        optVacio.textContent = "Sin eventos disponibles en el servidor";
        selectClasif.appendChild(optVacio);
      } else {
        lista.forEach(c => {
          const opt = document.createElement("option");
          opt.value = c.id;
          const tipo = c.tipo || "";
          const nombre = c.nombre_evento || c.nombre || "Evento";
          const riesgo = c.nivel_riesgo || "";
          opt.textContent = tipo
            ? `${tipo} — ${nombre}${riesgo ? " (" + riesgo + ")" : ""}`
            : nombre;
          selectClasif.appendChild(opt);
        });
      }
    }
  } catch (err) {
    console.error("Error cargando clasificaciones móviles:", err);
    if (selectClasif && selectClasif.options.length <= 1) {
      const optError = document.createElement("option");
      optError.value = "";
      optError.textContent = `Error (${err.message || "sin red"})`;
      selectClasif.appendChild(optError);
    }
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  const observer = new MutationObserver(() => {
    document.querySelectorAll('img[src^="/media/"]').forEach(img => {
      img.src = ACTIVE_API_URL + img.getAttribute("src");
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });

  const btnGpsReal = document.querySelector(".btn-gps-opt.primary");
  if (btnGpsReal) {
    btnGpsReal.addEventListener("click", () => {
      if (typeof watchId !== "undefined" && watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (typeof modoFijarUbicacionManual !== "undefined") {
        modoFijarUbicacionManual = false;
      }
    }, true);
  }

  // Botón en el drawer GPS para actualizar URL de túnel sin recompilar APK si cambia
  const gpsDrawer = document.getElementById("gpsDrawer");
  if (gpsDrawer && !document.getElementById("btnConfigTunnelMobile")) {
    const btnTunnel = document.createElement("button");
    btnTunnel.id = "btnConfigTunnelMobile";
    btnTunnel.type = "button";
    btnTunnel.textContent = "Cambiar URL de servidor / túnel";
    Object.assign(btnTunnel.style, {
      marginTop: "8px",
      width: "100%",
      padding: "7px 10px",
      borderRadius: "2px",
      border: "1px solid #23242A",
      background: "#18191D",
      color: "#9A9CA6",
      fontSize: "11px",
      cursor: "pointer"
    });
    btnTunnel.addEventListener("click", configurarUrlServidorMovil);
    gpsDrawer.appendChild(btnTunnel);
  }

  setTimeout(() => {
    if (typeof iniciarSeguimientoGPS === "function") {
      if (typeof watchId !== "undefined" && watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      iniciarSeguimientoGPS(true);
    }
  }, 600);

  await poblarSelectClasificaciones();
});

const SVG = {
  pin: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>',
  clock: '<svg class="icon icon-sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
  shield: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>',
  alert: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
  check: '<svg class="icon icon-sm" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  sun: '<svg class="icon icon-sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line></svg>',
  cloud: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>',
  rain: '<svg class="icon icon-sm" viewBox="0 0 24 24"><line x1="16" y1="13" x2="16" y2="21"></line><line x1="8" y1="13" x2="8" y2="21"></line><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"></path></svg>',
  user: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>',
  pinCar: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"></path><circle cx="6.5" cy="16.5" r="2.5"></circle><circle cx="16.5" cy="16.5" r="2.5"></circle></svg>',
  pinBike: '<svg class="icon icon-sm" viewBox="0 0 24 24"><circle cx="5.5" cy="17.5" r="3.5"></circle><circle cx="18.5" cy="17.5" r="3.5"></circle><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h2"></path></svg>',
  pinWalk: '<svg class="icon icon-sm" viewBox="0 0 24 24"><circle cx="13" cy="4" r="2"></circle><path d="m7 21 3-4"></path><path d="m16 21-2-4-3-3 1-6"></path></svg>',
  pinFlood: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"></path><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"></path></svg>'
};

let token = localStorage.getItem('ciudadano_jwt') || '';
let usuarioActual = JSON.parse(localStorage.getItem('ciudadano_user') || 'null');
let userCoords = null;
let watchId = null;
let modoFijarUbicacionManual = false;
let todasLasAlertas = [];
let todosLosReportesClimaticos = [];
let markersPorAlertaId = {};
let filtroRiesgo = '';
let ordenCerca = 'distancia';
let modoRutaActivo = false;
let origenCoords = null;
let destinoCoords = null;
let modoTransporte = (usuarioActual && usuarioActual.transporte_preferido) ? usuarioActual.transporte_preferido : 'driving';

let climaActual = {
  nombreLugar: 'Ubicación actual',
  temp: null,
  precipitacionMm: 0,
  lluviaReal: false,
  lluviaSimulada: false,
  ultimaCoord: null
};

let previewCirculoInundacion = null;
let pushActivo = localStorage.getItem('segvial_push_activo') !== 'false';
let alertasNotificadasIds = new Set();
let rutasCalculadas = { principal: null, alternativa: null, seleccionada: 'principal' };

// === AUDIO DE NOTIFICACIÓN EN MÓVIL ===
let audioCtx = null;
let bufferAlerta = null;
let fuenteActiva = null;

async function inicializarBufferAudio() {
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContextClass();
    }
    if (!bufferAlerta) {
      const res = await fetch(`${ACTIVE_API_URL}/static/audio/alerta.mp3`);
      if (res.ok) {
        const arrayBuffer = await res.arrayBuffer();
        bufferAlerta = await audioCtx.decodeAudioData(arrayBuffer);
      }
    }
  } catch (_) {}
}

function desbloquearAudioNotificacion() {
  inicializarBufferAudio().then(() => {
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  });
}

['click', 'touchstart'].forEach(evt => {
  document.addEventListener(evt, desbloquearAudioNotificacion, { once: true, passive: true });
});

async function reproducirSonidoAlerta() {
  if (!pushActivo) return;
  try {
    await inicializarBufferAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') await audioCtx.resume();

    if (!bufferAlerta) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(587.33, audioCtx.currentTime + 0.28);
      gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.31);
      return;
    }

    if (fuenteActiva) {
      try { fuenteActiva.stop(); } catch (_) {}
      fuenteActiva.disconnect();
      fuenteActiva = null;
    }
    const source = audioCtx.createBufferSource();
    source.buffer = bufferAlerta;
    const gainNode = audioCtx.createGain();
    gainNode.gain.value = 0.7;
    source.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    fuenteActiva = source;
    source.onended = () => { if (fuenteActiva === source) fuenteActiva = null; };
    source.start(0);
  } catch (_) {}
}

function probarNotificacionAlerta() {
  pushActivo = true;
  localStorage.setItem('segvial_push_activo', 'true');
  const btn = document.getElementById('btnPushTool');
  if (btn) btn.classList.add('active');
  desbloquearAudioNotificacion();
  document.getElementById('pushToastDist').textContent = '120 m (Prueba)';
  document.getElementById('pushToastText').textContent = 'Alerta de prueba: Calzada anegada / obstáculo detectado en tu ruta.';
  document.getElementById('pushToast').style.display = 'block';
  document.getElementById('btnPushLocate').onclick = () => { cerrarPushToast(); centrarEnUsuario(); };
  reproducirSonidoAlerta();
}

const CURICO_CENTER = [-34.9854, -71.2394];

const lugaresCurico = [
  { nombre: 'Plaza de Armas de Curicó', sub: 'Estado / Merced, Centro Curicó', lat: -34.9828, lng: -71.2394 },
  { nombre: 'INACAP Sede Curicó', sub: 'Av. Archipiélago Juan Fernández 2010', lat: -34.9965, lng: -71.2312 },
  { nombre: 'Mall Curicó', sub: 'Av. O’Higgins 201, Curicó', lat: -34.9896, lng: -71.2448 },
  { nombre: 'Hospital Provincial de Curicó', sub: 'Av. San Martín / Chacabuco', lat: -34.9765, lng: -71.2355 },
  { nombre: 'Terminal de Buses Curicó', sub: 'Av. Arturo Prat / Maipú', lat: -34.9838, lng: -71.2455 },
  { nombre: 'Estación de Trenes Curicó', sub: 'Av. Maipú / Freire', lat: -34.9855, lng: -71.2468 },
  { nombre: 'Paso Bajo Nivel Freire', sub: 'Av. Freire, Curicó', lat: -34.9859, lng: -71.2476 },
  { nombre: 'Cerro Condell', sub: 'Alameda Manso de Velasco, Curicó', lat: -34.9788, lng: -71.2315 },
  { nombre: 'Estadio La Granja', sub: 'Av. Juan Luis Diez 1345, Curicó', lat: -34.9742, lng: -71.2305 },
  { nombre: 'Alameda Manso de Velasco', sub: 'Paseo Peatonal y Ciclovía, Curicó', lat: -34.9815, lng: -71.2362 }
];

// --- CAPAS GOOGLE MAPS ---
const googleStreets = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
  maxZoom: 20, attribution: '&copy; Google Maps'
});
const googleHybrid = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
  maxZoom: 20, attribution: '&copy; Google Maps'
});
let usandoSatelite = false;

const map = L.map('map', { zoomControl: false, layers: [googleStreets] }).setView(CURICO_CENTER, 15);

function alternarCapaGoogleMaps() {
  usandoSatelite = !usandoSatelite;
  if (usandoSatelite) { map.removeLayer(googleStreets); googleHybrid.addTo(map); }
  else { map.removeLayer(googleHybrid); googleStreets.addTo(map); }
  document.getElementById('btnMapStyleTool').classList.toggle('active', usandoSatelite);
}

let layerAlertas = L.layerGroup().addTo(map);
let layerZonasClima = L.layerGroup().addTo(map);
let layerRutas = L.layerGroup().addTo(map);
let markerUsuario = null;
let circuloProximidad = null;
let markerOrigen = null;
let markerDestino = null;

// --- GPS EN TIEMPO REAL ---
function toggleGpsDrawer() {
  const el = document.getElementById('gpsDrawer');
  el.style.display = el.style.display === 'block' ? 'none' : 'block';
}

function iniciarSeguimientoGPS(centrarPrimeraVez = false, altaPrecision = true) {
  if (!navigator.geolocation) {
    actualizarEstadoGPS('inactive', 'Sin soporte GPS', 'Tu dispositivo no soporta geolocalización.');
    return;
  }
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  let yaCentro = false;
  watchId = navigator.geolocation.watchPosition(
    pos => {
      modoFijarUbicacionManual = false;
      userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy), modo: 'real' };
      actualizarEstadoGPS('active', `GPS en vivo (±${userCoords.acc} m)`, `Coordenadas activas: ${userCoords.lat.toFixed(5)}, ${userCoords.lng.toFixed(5)}.`);
      const debeCentrar = centrarPrimeraVez && !yaCentro;
      if (debeCentrar) yaCentro = true;
      dibujarUsuarioEnMapa(debeCentrar);
      actualizarClimaSiCambioUbicacion(userCoords.lat, userCoords.lng);
      actualizarGuardiaGPSReporte();
      aplicarFiltrosMapa();
      renderAlertasCercanas();
      verificarAlertasProximidad();
    },
    err => {
      if (altaPrecision && (err.code === 2 || err.code === 3)) {
        iniciarSeguimientoGPS(centrarPrimeraVez, false);
        return;
      }
      actualizarEstadoGPS('inactive', 'Sin señal GPS', 'No se detectó señal GPS. Puedes marcar tu posición tocando el mapa.');
      actualizarGuardiaGPSReporte();
    },
    { enableHighAccuracy: altaPrecision, maximumAge: 4000, timeout: altaPrecision ? 8000 : 15000 }
  );
}

function activarModoPinManual() {
  modoFijarUbicacionManual = true;
  document.getElementById('gpsDrawer').style.display = 'none';
  actualizarEstadoGPS('manual', 'Toca el mapa para ubicarte', 'Toca cualquier calle del mapa para fijar tu ubicación.');
}

function fijarUbicacionManual(lat, lng) {
  if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
  modoFijarUbicacionManual = false;
  userCoords = { lat, lng, acc: 5, modo: 'manual' };
  actualizarEstadoGPS('manual', 'Ubicación fijada en mapa', `Posición: ${lat.toFixed(5)}, ${lng.toFixed(5)}.`);
  dibujarUsuarioEnMapa(false);
  actualizarClimaSiCambioUbicacion(lat, lng, true);
  actualizarGuardiaGPSReporte();
  aplicarFiltrosMapa();
  renderAlertasCercanas();
  verificarAlertasProximidad();
}

function actualizarEstadoGPS(estado, etiqueta, diagnostico) {
  document.getElementById('gpsDot').className = 'gps-indicator ' + estado;
  document.getElementById('gpsLabel').textContent = etiqueta;
  if (diagnostico) document.getElementById('gpsDiagnosticMsg').textContent = diagnostico;
}

function dibujarUsuarioEnMapa(centrar) {
  if (!userCoords) return;
  const ll = [userCoords.lat, userCoords.lng];
  if (!markerUsuario) {
    const userIcon = L.divIcon({ className: '', html: '<div class="user-pulse-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
    markerUsuario = L.marker(ll, { icon: userIcon, draggable: true }).addTo(map).bindPopup('Tu ubicación actual');
    markerUsuario.on('dragend', e => fijarUbicacionManual(e.target.getLatLng().lat, e.target.getLatLng().lng));
  } else {
    markerUsuario.setLatLng(ll);
  }
  if (centrar) map.setView(ll, 16);
}

function centrarEnUsuario() {
  if (userCoords) map.setView([userCoords.lat, userCoords.lng], 16);
  else { iniciarSeguimientoGPS(true); toggleGpsDrawer(); }
}

// --- CLIMA PRECISO EN UBICACIÓN DEL USUARIO ---
function estaEnZonaLluviosa() {
  return climaActual.lluviaReal || climaActual.lluviaSimulada;
}

function actualizarClimaSiCambioUbicacion(lat, lng, forzar = false) {
  if (!forzar && climaActual.ultimaCoord) {
    const dist = distanciaKm(climaActual.ultimaCoord.lat, climaActual.ultimaCoord.lng, lat, lng);
    if (dist < 0.35) return;
  }
  climaActual.ultimaCoord = { lat, lng };
  cargarClimaExacto(lat, lng);
}

async function obtenerNombreLocalidad(lat, lng) {
  try {
    const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=es`);
    if (!res.ok) return 'Tu ubicación';
    const data = await res.json();
    return data.locality || data.city || data.principalSubdivision || 'Tu ubicación';
  } catch (e) {
    return 'Tu ubicación';
  }
}

async function cargarClimaExacto(lat, lng) {
  const list = document.getElementById('weatherVerticalList');
  try {
    const [nombreLugar, resClima] = await Promise.all([
      obtenerNombreLocalidad(lat, lng),
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,rain,showers,weather_code&hourly=temperature_2m,precipitation_probability,precipitation,weather_code&timezone=auto&forecast_days=2`)
    ]);
    const data = await resClima.json();
    const cur = data.current || {};
    const tempActual = Math.round(cur.temperature_2m ?? 18);
    const precip = Number(cur.precipitation ?? 0);
    const rain = Number(cur.rain ?? 0);
    const showers = Number(cur.showers ?? 0);
    const wcode = Number(cur.weather_code ?? 0);

    const codigosLluvia = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99];
    const hayLluviaReal = precip > 0 || rain > 0 || showers > 0 || codigosLluvia.includes(wcode);

    climaActual.nombreLugar = nombreLugar;
    climaActual.temp = tempActual;
    climaActual.precipitacionMm = precip;
    climaActual.lluviaReal = hayLluviaReal;

    document.getElementById('weatherLocationTitle').textContent = `${nombreLugar} · Clima en vivo`;
    document.getElementById('weatherBigTemp').textContent = `${tempActual}°C`;

    const ahoraIsoPrefix = (cur.time || '').slice(0, 13);
    let startIdx = (data.hourly?.time || []).findIndex(t => t.startsWith(ahoraIsoPrefix));
    if (startIdx < 0) startIdx = 0;

    const horasHtml = [];
    for (let i = startIdx; i < Math.min(startIdx + 5, (data.hourly?.time || []).length); i++) {
      const prob = data.hourly.precipitation_probability[i] ?? 0;
      const hTemp = Math.round(data.hourly.temperature_2m[i] ?? tempActual);
      const hHora = data.hourly.time[i].slice(11, 16);
      horasHtml.push(`
        <div class="weather-row">
          <span class="weather-row-left">${prob > 40 ? SVG.rain : SVG.sun} <span>${hHora}</span></span>
          <span style="font-weight:600;">${hTemp}°C</span>
          <span style="color:var(--brand-blue); font-weight:600;">${prob}%</span>
        </div>
      `);
    }
    list.innerHTML = horasHtml.join('');
    actualizarUIEstadoLluvia();
  } catch (e) {
    document.getElementById('weatherMini').textContent = 'Clima no disponible';
  }
}

function toggleSimulacionLluvia() {
  climaActual.lluviaSimulada = document.getElementById('chkLluvia').checked;
  actualizarUIEstadoLluvia();
  if (destinoCoords) calcularRutas();
}

function actualizarUIEstadoLluvia() {
  const lluvioso = estaEnZonaLluviosa();
  const pill = document.getElementById('weatherPillBox');
  const iconSlot = document.getElementById('weatherIconSlot');
  const mini = document.getElementById('weatherMini');
  const subNow = document.getElementById('weatherConditionSub');
  const btnMain = document.getElementById('btnMainReporteClimatico');
  const badgeMain = document.getElementById('climaBtnStatusBadge');
  const btnDrawer = document.getElementById('btnDrawerReporteClimatico');

  const tempStr = climaActual.temp !== null ? `${climaActual.temp}°C` : '--°C';

  if (lluvioso) {
    pill.classList.add('rain-active');
    iconSlot.innerHTML = SVG.rain;
    const etiquetaLluvia = climaActual.lluviaReal
      ? `Lluvia (${climaActual.precipitacionMm} mm)`
      : 'Lluvia simulada';
    mini.textContent = `${tempStr} · ${etiquetaLluvia} · ${climaActual.nombreLugar}`;
    subNow.textContent = `${etiquetaLluvia} en tu sector`;

    btnMain.classList.remove('disabled-dry');
    badgeMain.textContent = 'Lluvia activa · Reportar';
    btnDrawer.classList.remove('locked');
    btnDrawer.textContent = '+ Reportar inundación en mi zona';
  } else {
    pill.classList.remove('rain-active');
    iconSlot.innerHTML = SVG.cloud;
    mini.textContent = `${tempStr} · ${climaActual.nombreLugar}`;
    subNow.textContent = 'Sin precipitaciones en tu ubicación';

    btnMain.classList.add('disabled-dry');
    badgeMain.textContent = 'Solo en zona lluviosa';
    btnDrawer.classList.add('locked');
    btnDrawer.textContent = 'Reporte climático (Solo en zona con lluvia)';
  }
}

// --- MAPA ACUMULATIVO DE ZONAS INUNDABLES ---
async function cargarReportesClimaticos() {
  try {
    const res = await fetch('/api/reportes-climaticos/');
    if (!res.ok) return;
    const data = await res.json();
    todosLosReportesClimaticos = Array.isArray(data) ? data : (data.results || []);
    document.getElementById('floodZonesCountText').textContent =
      `${todosLosReportesClimaticos.length} zona${todosLosReportesClimaticos.length === 1 ? '' : 's'} mapeada${todosLosReportesClimaticos.length === 1 ? '' : 's'}`;
    renderizarZonasInundables();
  } catch (e) {}
}

function renderizarZonasInundables() {
  layerZonasClima.clearLayers();
  const mostrar = document.getElementById('chkMapaInundacion')?.checked ?? true;
  if (!mostrar) return;

  const estilos = {
    1: { color: '#7AA4B5', fill: '#7AA4B5', titulo: 'Tipo 1 — Cubre los pies' },
    2: { color: '#0284C7', fill: '#38BDF8', titulo: 'Tipo 2 — Bajo las rodillas' },
    3: { color: '#7E22CE', fill: '#9333EA', titulo: 'Tipo 3 — Sobre las rodillas' }
  };

  todosLosReportesClimaticos.forEach(rep => {
    const est = estilos[rep.nivel_inundacion] || estilos[1];
    const fotoUrl = resolverUrlRecurso(rep.fotografia);
    const circle = L.circle([rep.latitud, rep.longitud], {
      radius: rep.radio_metros,
      color: est.color,
      fillColor: est.fill,
      fillOpacity: 0.26,
      weight: 2
    }).addTo(layerZonasClima);

    const popupHtml = `
      <div style="width:195px; font-family:'Plus Jakarta Sans',sans-serif;">
        <img src="${fotoUrl}" style="width:100%; height:90px; object-fit:cover; border-radius:2px; margin-bottom:6px;">
        <div style="font-weight:700; font-size:12.5px; color:#080809;">${est.titulo}</div>
        <div style="font-size:11.5px; color:#334155; margin-top:2px;">Radio afectado: <strong>${rep.radio_metros} m</strong></div>
        <div style="font-size:11px; color:#64748b; margin-top:3px;">Reportado por @${rep.usuario_nombre} · ${obtenerFechaPublicacion(rep)}</div>
      </div>
    `;
    circle.bindPopup(popupHtml);

    const badgeIcon = L.divIcon({
      className: '',
      html: `<div class="custom-pin" style="background:${est.color}; width:26px; height:26px; font-size:10px; font-weight:800;">T${rep.nivel_inundacion}</div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    });
    L.marker([rep.latitud, rep.longitud], { icon: badgeIcon }).addTo(layerZonasClima).bindPopup(popupHtml);
  });
}

// --- MODAL REPORTE CLIMÁTICO CON VISTA PREVIA EN MAPA ---
async function abrirModalReporteClimatico() {
  document.getElementById('weatherDrawer').style.display = 'none';
  if (!token) {
    cambiarVista('Usuario');
    mostrarBannerAuth('err', 'Inicia sesión o regístrate para enviar un reporte climático.');
    return;
  }

  await refrescarPerfilUsuario();
  const sanc = usuarioActual && usuarioActual.sancion_info;
  if (sanc && !sanc.puede_reportar) {
    cambiarVista('Usuario');
    return;
  }

  if (!estaEnZonaLluviosa()) {
    document.getElementById('weatherDrawer').style.display = 'block';
    alert(`Tu ubicación actual (${climaActual.nombreLugar}) no presenta lluvias en este momento. El reporte climático se habilita cuando estás en una zona lluviosa (puedes activar "Simular zona lluviosa" en el panel de clima para probarlo).`);
    return;
  }

  if (!userCoords) iniciarSeguimientoGPS(false);
  actualizarGuardiaClimaReporte();
  document.getElementById('modalReporteClimatico').classList.add('open');
  seleccionarNivelInundacion(1);
}

function cerrarModalReporteClimatico() {
  document.getElementById('modalReporteClimatico').classList.remove('open');
  if (previewCirculoInundacion) {
    map.removeLayer(previewCirculoInundacion);
    previewCirculoInundacion = null;
  }
}

function actualizarGuardiaClimaReporte() {
  const box = document.getElementById('climaGuardBox');
  const btn = document.getElementById('btnEnviarReporteClimatico');
  if (userCoords) {
    box.style.background = 'rgba(122, 164, 181, 0.14)';
    box.style.color = '#7AA4B5';
    box.style.border = '1px solid rgba(122, 164, 181, 0.35)';
    box.innerHTML = `Zona lluviosa en <strong>${climaActual.nombreLugar}</strong> (${userCoords.lat.toFixed(5)}, ${userCoords.lng.toFixed(5)}). Puedes tocar el mapa arriba para ajustar el centro.`;
    btn.disabled = false;
  } else {
    box.style.background = 'rgba(220, 38, 38, 0.14)';
    box.style.color = '#FCA5A5';
    box.style.border = '1px solid rgba(220, 38, 38, 0.35)';
    box.innerHTML = `Toca el punto exacto de la inundación en el mapa superior o activa tu GPS para continuar.`;
    btn.disabled = true;
  }
}

function seleccionarNivelInundacion(nivel) {
  document.getElementById('inputNivelInundacion').value = nivel;
  [1, 2, 3].forEach(n => {
    document.getElementById('floodOpt' + n).classList.toggle('selected', n === nivel);
  });
  const slider = document.getElementById('rangeRadioInundacion');
  if (slider) actualizarRadioInundacion(slider.value);
}

function actualizarRadioInundacion(valor) {
  const radio = parseInt(valor, 10) || 35;
  document.getElementById('radioInundacionLabel').textContent = `${radio} metros`;

  const nivel = parseInt(document.getElementById('inputNivelInundacion').value, 10) || 1;
  const coloresNivel = {
    1: { color: '#7AA4B5', fill: '#7AA4B5' },
    2: { color: '#0284C7', fill: '#38BDF8' },
    3: { color: '#7E22CE', fill: '#9333EA' }
  };
  const est = coloresNivel[nivel] || coloresNivel[1];
  const centro = userCoords || { lat: map.getCenter().lat, lng: map.getCenter().lng };

  if (previewCirculoInundacion) map.removeLayer(previewCirculoInundacion);
  previewCirculoInundacion = L.circle([centro.lat, centro.lng], {
    radius: radio,
    color: est.color,
    fillColor: est.fill,
    fillOpacity: 0.34,
    dashArray: '6, 5',
    weight: 2.5
  }).addTo(map);

  const altoPanel = Math.round(window.innerHeight * 0.56);
  map.fitBounds(previewCirculoInundacion.getBounds(), {
    paddingTopLeft: [24, 65],
    paddingBottomRight: [24, altoPanel],
    maxZoom: 18,
    animate: true
  });
}

function fijarPresetRadio(metros) {
  const slider = document.getElementById('rangeRadioInundacion');
  slider.value = metros;
  actualizarRadioInundacion(metros);
}

document.getElementById('formReporteClimatico').addEventListener('submit', async e => {
  e.preventDefault();
  if (!userCoords || !estaEnZonaLluviosa()) return;

  const fd = new FormData(e.target);
  fd.append('latitud', userCoords.lat);
  fd.append('longitud', userCoords.lng);
  fd.append('precipitacion_mm', climaActual.precipitacionMm || 0);

  const fb = document.getElementById('climaReporteFeedback');
  fb.style.color = '#7AA4B5';
  fb.textContent = 'Guardando zona inundada...';

  const res = await fetch('/api/reportes-climaticos/', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
    body: fd
  });

  if (res.ok) {
    e.target.reset();
    fb.textContent = '';
    cerrarModalReporteClimatico();
    await cargarReportesClimaticos();
    if (destinoCoords) calcularRutas();
  } else {
    const err = await res.json();
    fb.style.color = '#FCA5A5';
    fb.textContent = err.detail || Object.values(err).flat().join(' ');
    await refrescarPerfilUsuario();
  }
});

// --- NOTIFICACIONES PUSH PROACTIVAS ---
function togglePushProactivo() {
  pushActivo = !pushActivo;
  localStorage.setItem('segvial_push_activo', String(pushActivo));
  document.getElementById('btnPushTool').classList.toggle('active', pushActivo);
  if (pushActivo && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  if (pushActivo) {
    desbloquearAudioNotificacion();
    verificarAlertasProximidad();
  } else {
    cerrarPushToast();
  }
}
function cerrarPushToast() { document.getElementById('pushToast').style.display = 'none'; }

async function verificarAlertasProximidad() {
  if (!pushActivo || !userCoords) return;
  const mapaModo = { driving: 'Motorizado', cycling: 'Ciclista', foot: 'Peatonal' };
  try {
    const res = await fetch(`/api/incidencias/alertas_proximidad/?lat=${userCoords.lat}&lng=${userCoords.lng}&radio_m=450&modo=${mapaModo[modoTransporte] || ''}`);
    if (!res.ok) return;
    const data = await res.json();
    const nueva = (data.alertas || []).find(a => !alertasNotificadasIds.has(a.id));
    if (!nueva) return;
    alertasNotificadasIds.add(nueva.id);
    const det = nueva.clasificacion_detalle;
    const msg = `${det.nombre_evento} (${det.tipo}) a ${nueva.distancia_metros} m de tu ubicación.`;
    document.getElementById('pushToastDist').textContent = `${nueva.distancia_metros} m`;
    document.getElementById('pushToastText').textContent = msg;
    document.getElementById('pushToast').style.display = 'block';
    document.getElementById('btnPushLocate').onclick = () => { cerrarPushToast(); verAlertaEnMapa(nueva.id, nueva.latitud, nueva.longitud); };
    reproducirSonidoAlerta();
  } catch (e) {}
}

// --- MOTOR DE RUTAS DE ALTA PRECISIÓN (VALHALLA MULTIMODAL + EXCLUDE_LOCATIONS) ---
function decodificarPolyline6(str) {
  let index = 0, lat = 0, lng = 0, coordinates = [];
  while (index < str.length) {
    let b, shift = 0, result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += ((result & 1) ? ~(result >> 1) : (result >> 1));
    shift = 0; result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += ((result & 1) ? ~(result >> 1) : (result >> 1));
    coordinates.push([lat / 1e6, lng / 1e6]);
  }
  return coordinates;
}

async function consultarValhalla(origen, destino, modo, excluirPuntos = [], alternativas = 2) {
  const costingMap = { driving: 'auto', cycling: 'bicycle', foot: 'pedestrian' };
  const body = {
    locations: [
      { lat: origen.lat, lon: origen.lng },
      { lat: destino.lat, lon: destino.lng }
    ],
    costing: costingMap[modo] || 'auto',
    alternates: alternativas,
    directions_options: { units: 'kilometers' }
  };
  if (excluirPuntos.length > 0) {
    body.exclude_locations = excluirPuntos.map(p => ({ lat: p.lat, lon: p.lng }));
  }

  const res = await fetch('https://valhalla1.openstreetmap.de/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error('Valhalla no disponible');
  const data = await res.json();

  const viajes = [data.trip, ...(data.alternates || []).map(a => a.trip)].filter(Boolean);
  return viajes.map(trip => {
    const coords = trip.legs.flatMap(leg => decodificarPolyline6(leg.shape));
    const distMeters = trip.summary.length * 1000;
    const min = Math.max(1, Math.round(trip.summary.time / 60));
    return { coords, dist: distMeters, min };
  });
}

function obtenerPeligrosEnRuta(puntosRuta) {
  const peligros = [];
  const mapaRiesgoModo = { driving: 'Motorizado', cycling: 'Ciclista', foot: 'Peatonal' };
  const riesgoObjetivo = mapaRiesgoModo[modoTransporte];

  todasLasAlertas.forEach(inc => {
    const det = inc.clasificacion_detalle;
    if (!(det.nivel_riesgo === riesgoObjetivo || det.tipo === 'Temporal' || det.riesgo_climatico)) return;
    if (puntosRuta.some(p => distanciaKm(p[0], p[1], inc.latitud, inc.longitud) < 0.085)) {
      peligros.push({ lat: inc.latitud, lng: inc.longitud, etiqueta: `${det.nombre_evento} (${det.nivel_riesgo})` });
    }
  });

  if (estaEnZonaLluviosa()) {
    todosLosReportesClimaticos.forEach(rep => {
      const radioKm = (rep.radio_metros / 1000) + 0.02;
      if (puntosRuta.some(p => distanciaKm(p[0], p[1], rep.latitud, rep.longitud) <= radioKm)) {
        peligros.push({
          lat: rep.latitud,
          lng: rep.longitud,
          etiqueta: `Inundación Tipo ${rep.nivel_inundacion} (${rep.radio_metros} m)`
        });
      }
    });
  }
  return peligros;
}

async function calcularRutas() {
  if (!origenCoords) usarGPSComoOrigen();
  try {
    const rutasBase = await consultarValhalla(origenCoords, destinoCoords, modoTransporte, [], 2);
    if (!rutasBase || rutasBase.length === 0) return;

    rutasBase.sort((a, b) => a.dist - b.dist);
    const rCorta = rutasBase[0];
    const peligrosCorta = obtenerPeligrosEnRuta(rCorta.coords);

    rutasCalculadas.principal = { ...rCorta, peligros: peligrosCorta };
    rutasCalculadas.alternativa = null;

    if (peligrosCorta.length > 0) {
      let mejorAlt = null;
      for (let i = 1; i < rutasBase.length; i++) {
        const pAlt = obtenerPeligrosEnRuta(rutasBase[i].coords);
        if (pAlt.length < peligrosCorta.length) {
          mejorAlt = { ...rutasBase[i], peligros: pAlt };
          break;
        }
      }

      if (!mejorAlt) {
        const rutasSeguras = await consultarValhalla(origenCoords, destinoCoords, modoTransporte, peligrosCorta, 1);
        if (rutasSeguras && rutasSeguras[0]) {
          const pSeg = obtenerPeligrosEnRuta(rutasSeguras[0].coords);
          if (pSeg.length < peligrosCorta.length) {
            mejorAlt = { ...rutasSeguras[0], peligros: pSeg };
          }
        }
      }

      if (mejorAlt) {
        rutasCalculadas.alternativa = mejorAlt;
        rutasCalculadas.seleccionada = 'alternativa';
      } else {
        rutasCalculadas.seleccionada = 'principal';
      }
    } else {
      rutasCalculadas.seleccionada = 'principal';
    }

    renderizarRutasEnMapaYPanel();
  } catch (e) {
    const url = `https://router.project-osrm.org/route/v1/driving/${origenCoords.lng},${origenCoords.lat};${destinoCoords.lng},${destinoCoords.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.routes && data.routes[0]) {
      const coords = data.routes[0].geometry.coordinates.map(c => [c[1], c[0]]);
      rutasCalculadas.principal = {
        coords, dist: data.routes[0].distance,
        min: Math.max(1, Math.round((data.routes[0].distance / 1000 / 30) * 60)),
        peligros: obtenerPeligrosEnRuta(coords)
      };
      rutasCalculadas.alternativa = null;
      rutasCalculadas.seleccionada = 'principal';
      renderizarRutasEnMapaYPanel();
    }
  }
}

function seleccionarOpcionRuta(tipo) {
  rutasCalculadas.seleccionada = tipo;
  renderizarRutasEnMapaYPanel();
}

function renderizarRutasEnMapaYPanel() {
  layerRutas.clearLayers();
  const { principal, alternativa, seleccionada } = rutasCalculadas;
  if (!principal) return;

  const tienePeligro = principal.peligros.length > 0;
  const boundsPoints = [...principal.coords];

  if (alternativa) {
    boundsPoints.push(...alternativa.coords);
    if (seleccionada === 'alternativa') {
      L.polyline(principal.coords, { color: '#DC2626', weight: 4, opacity: 0.45, dashArray: '6, 6' }).addTo(layerRutas);
      L.polyline(alternativa.coords, { color: '#10B981', weight: 6, opacity: 0.95 }).addTo(layerRutas);
    } else {
      L.polyline(alternativa.coords, { color: '#10B981', weight: 4, opacity: 0.45, dashArray: '6, 6' }).addTo(layerRutas);
      L.polyline(principal.coords, { color: '#DC2626', weight: 6, opacity: 0.95 }).addTo(layerRutas);
    }
  } else {
    L.polyline(principal.coords, { color: tienePeligro ? '#DC2626' : '#7AA4B5', weight: 6, opacity: 0.95 }).addTo(layerRutas);
  }

  map.fitBounds(L.latLngBounds(boundsPoints), { padding: [45, 225] });

  const area = document.getElementById('routeResultArea');
  const stack = document.getElementById('routeOptionsStack');
  area.style.display = 'block';

  let html = '';
  if (alternativa) {
    const selAlt = seleccionada === 'alternativa' ? 'selected-safe' : '';
    html += `
      <div class="route-option-card ${selAlt}" onclick="seleccionarOpcionRuta('alternativa')">
        <div>
          <div class="route-opt-label" style="color:var(--safe-emerald);">
            ${SVG.shield} <span>Ruta alternativa recomendada</span>
          </div>
          <div class="route-opt-sub">Desvío preciso por calles conectadas sin incidencias</div>
        </div>
        <div class="route-opt-metrics">
          <div class="route-opt-min">${alternativa.min} min</div>
          <div class="route-opt-km">${(alternativa.dist / 1000).toFixed(2)} km</div>
        </div>
      </div>
    `;
  }

  const selShort = seleccionada === 'principal' ? (tienePeligro ? 'selected-danger' : 'selected-short') : '';
  const nombresPeligros = [...new Set(principal.peligros.map(p => p.etiqueta))].join(' · ');
  html += `
    <div class="route-option-card ${selShort}" onclick="seleccionarOpcionRuta('principal')">
      <div>
        <div class="route-opt-label" style="color:${tienePeligro ? 'var(--danger-red)' : 'var(--brand-blue)'};">
          ${tienePeligro ? SVG.alert : SVG.check}
          <span>${tienePeligro ? 'Ruta más corta (con alerta)' : 'Ruta más corta'}</span>
        </div>
        <div class="route-opt-sub">${tienePeligro ? nombresPeligros : 'Vía despejada para tu transporte'}</div>
      </div>
      <div class="route-opt-metrics">
        <div class="route-opt-min">${principal.min} min</div>
        <div class="route-opt-km">${(principal.dist / 1000).toFixed(2)} km</div>
      </div>
    </div>
  `;
  stack.innerHTML = html;
}

// --- FLUJO "CÓMO LLEGAR" ---
function abrirComoLlegar() {
  modoRutaActivo = true;
  if (usuarioActual && usuarioActual.transporte_preferido) {
    cambiarModoTransporte(usuarioActual.transporte_preferido, false);
  }
  document.getElementById('idleActionRow').style.display = 'none';
  document.getElementById('routeCard').style.display = 'block';
  usarGPSComoOrigen();
}

function cancelarComoLlegar() {
  modoRutaActivo = false; destinoCoords = null;
  rutasCalculadas = { principal: null, alternativa: null, seleccionada: 'principal' };
  layerRutas.clearLayers();
  if (markerOrigen) { map.removeLayer(markerOrigen); markerOrigen = null; }
  if (markerDestino) { map.removeLayer(markerDestino); markerDestino = null; }
  document.getElementById('inputDestino').value = '';
  document.getElementById('suggestionsList').style.display = 'none';
  document.getElementById('routeResultArea').style.display = 'none';
  document.getElementById('routeCard').style.display = 'none';
  document.getElementById('idleActionRow').style.display = 'flex';
}

function usarGPSComoOrigen() {
  const base = userCoords || { lat: CURICO_CENTER[0], lng: CURICO_CENTER[1] };
  origenCoords = { lat: base.lat, lng: base.lng };
  document.getElementById('inputOrigen').value = userCoords ? 'Mi ubicación actual' : 'Centro de Curicó';
  document.getElementById('suggestionsList').style.display = 'none';
  if (markerOrigen) map.removeLayer(markerOrigen);
  markerOrigen = L.circleMarker([origenCoords.lat, origenCoords.lng], {
    radius: 6, color: '#7AA4B5', weight: 2.5, fillColor: '#080809', fillOpacity: 1
  }).addTo(map);
  if (destinoCoords) calcularRutas();
}

let debounceTimer;
function buscarSugerencias(texto, campo) {
  clearTimeout(debounceTimer);
  const list = document.getElementById('suggestionsList');
  const q = texto.trim();
  if (!q || q.includes('Mi ubicación actual')) {
    if (campo === 'destino' && !q) renderizarSugerencias(lugaresCurico.slice(0, 5), campo);
    else list.style.display = 'none';
    return;
  }
  const locales = lugaresCurico.filter(l => l.nombre.toLowerCase().includes(q.toLowerCase()) || l.sub.toLowerCase().includes(q.toLowerCase()));
  if (locales.length > 0) renderizarSugerencias(locales, campo);

  debounceTimer = setTimeout(async () => {
    try {
      const base = userCoords || { lat: CURICO_CENTER[0], lng: CURICO_CENTER[1] };
      const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${base.lat}&lon=${base.lng}&limit=5`);
      const geo = await res.json();
      const remotos = (geo.features || []).map(f => {
        const p = f.properties;
        return {
          nombre: p.name || p.street || q,
          sub: [p.street, p.housenumber, p.district || p.city || ''].filter(Boolean).join(', '),
          lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0]
        };
      });
      const combinados = [...locales];
      remotos.forEach(r => { if (!combinados.some(c => c.nombre.toLowerCase() === r.nombre.toLowerCase())) combinados.push(r); });
      renderizarSugerencias(combinados.slice(0, 6), campo);
    } catch (e) { if (locales.length === 0) list.style.display = 'none'; }
  }, 200);
}

function renderizarSugerencias(items, campo) {
  const list = document.getElementById('suggestionsList');
  if (!items || items.length === 0) { list.style.display = 'none'; return; }
  list.style.display = 'block';
  list.innerHTML = items.map(r => `
    <div class="suggestion-item" onclick="seleccionarLugar(${r.lat}, ${r.lng}, '${r.nombre.replace(/'/g, '')}', '${campo}')">
      ${SVG.pin}
      <div><div class="sug-title">${r.nombre}</div><div class="sug-sub">${r.sub}</div></div>
    </div>
  `).join('');
}

function seleccionarLugar(lat, lng, nombre, campo) {
  document.getElementById('suggestionsList').style.display = 'none';
  if (campo === 'origen') {
    origenCoords = { lat, lng };
    document.getElementById('inputOrigen').value = nombre;
    if (markerOrigen) map.removeLayer(markerOrigen);
    markerOrigen = L.marker([lat, lng]).addTo(map).bindPopup('Origen: ' + nombre);
    if (destinoCoords) calcularRutas();
  } else {
    fijarDestino(lat, lng, nombre);
  }
}

map.on('click', e => {
  document.getElementById('weatherDrawer').style.display = 'none';
  document.getElementById('filterPopover').style.display = 'none';
  document.getElementById('gpsDrawer').style.display = 'none';
  document.getElementById('suggestionsList').style.display = 'none';

  if (document.getElementById('modalReporteClimatico').classList.contains('open')) {
    fijarUbicacionManual(e.latlng.lat, e.latlng.lng);
    actualizarGuardiaClimaReporte();
    actualizarRadioInundacion(document.getElementById('rangeRadioInundacion').value);
    return;
  }
  if (modoFijarUbicacionManual) { fijarUbicacionManual(e.latlng.lat, e.latlng.lng); return; }
  if (modoRutaActivo) fijarDestino(e.latlng.lat, e.latlng.lng, `Punto seleccionado (${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)})`);
});

function fijarDestino(lat, lng, etiqueta) {
  destinoCoords = { lat, lng };
  document.getElementById('inputDestino').value = etiqueta;
  document.getElementById('suggestionsList').style.display = 'none';
  if (markerDestino) map.removeLayer(markerDestino);
  markerDestino = L.marker([lat, lng]).addTo(map).bindPopup('Destino');
  calcularRutas();
}

function cambiarModoTransporte(modo, recalcular = true) {
  modoTransporte = modo;
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('mode-' + modo);
  if (btn) btn.classList.add('active');
  if (recalcular && destinoCoords) calcularRutas();
}

// --- ALERTAS, VOTOS (LIKE / DISLIKE) Y MAPA ---
function distanciaKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function obtenerFechaPublicacion(inc) {
  const raw = inc.fecha_creacion;
  if (!raw) return 'Publicado recientemente';
  const d = new Date(raw);
  return isNaN(d.getTime()) ? raw : d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function cambiarVista(vista) {
  document.querySelectorAll('.main-view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('view' + vista).classList.add('active');
  document.getElementById('nav' + vista).classList.add('active');
  if (vista === 'Mapa') setTimeout(() => map.invalidateSize(), 120);
  if (vista === 'Cerca') renderAlertasCercanas();
  if (vista === 'Usuario') renderVistaUsuario();
}

function verAlertaEnMapa(id, lat, lng) {
  cambiarVista('Mapa');
  setTimeout(() => { map.setView([lat, lng], 17); if (markersPorAlertaId[id]) markersPorAlertaId[id].openPopup(); }, 150);
}

function renderHtmlVotos(inc) {
  const likes = inc.likes_count || 0;
  const dislikes = inc.dislikes_count || 0;
  const miVoto = inc.mi_voto || null;
  const likeCls = miVoto === 'like' ? 'active-like' : '';
  const dislikeCls = miVoto === 'dislike' ? 'active-dislike' : '';
  const avisoSospecha = (dislikes >= 3 || inc.sospechoso_falso)
    ? `<div class="suspect-badge">⚠️ Reporte cuestionado por la comunidad (${dislikes} dislikes)</div>`
    : '';

  return `
    ${avisoSospecha}
    <div class="vote-bar">
      <button type="button" class="btn-vote ${likeCls}" onclick="votarIncidencia(${inc.id}, 'like')">
        👍 <span>${likes}</span>
      </button>
      <button type="button" class="btn-vote ${dislikeCls}" onclick="votarIncidencia(${inc.id}, 'dislike')">
        👎 <span>${dislikes}</span>
      </button>
    </div>
  `;
}

async function votarIncidencia(incidenciaId, tipo) {
  if (!token) {
    alert('Debes iniciar sesión en tu cuenta para darle Like o Dislike a un reporte.');
    cambiarVista('Usuario');
    mostrarBannerAuth('err', 'Inicia sesión para votar si un reporte es real o falso.');
    return;
  }

  try {
    const res = await fetch(`/api/incidencias/${incidenciaId}/votar/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ tipo })
    });
    if (res.status === 401) {
      cerrarSesion();
      cambiarVista('Usuario');
      mostrarBannerAuth('err', 'Tu sesión expiró. Vuelve a iniciar sesión.');
      return;
    }
    const data = await res.json();
    if (!res.ok) {
      alert(data.detail || 'No se pudo registrar tu voto.');
      return;
    }

    const item = todasLasAlertas.find(i => i.id === incidenciaId);
    if (item) {
      item.likes_count = data.likes_count;
      item.dislikes_count = data.dislikes_count;
      item.mi_voto = data.mi_voto;
      item.sospechoso_falso = data.dislikes_count >= 3;
    }

    const estabaAbiertoPopup = markersPorAlertaId[incidenciaId] && markersPorAlertaId[incidenciaId].isPopupOpen();
    aplicarFiltrosMapa();
    renderAlertasCercanas();
    if (estabaAbiertoPopup && markersPorAlertaId[incidenciaId]) {
      markersPorAlertaId[incidenciaId].openPopup();
    }
  } catch (e) {
    console.error('Error votando incidencia:', e);
  }
}

async function cargarAlertas() {
  try {
    const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
    let res = await fetch('/api/incidencias/', { headers });
    if (res.status === 401 && token) {
      cerrarSesion();
      res = await fetch('/api/incidencias/');
    }
    if (!res.ok) return;
    const data = await res.json();
    todasLasAlertas = Array.isArray(data) ? data : (data.results || []);
    aplicarFiltrosMapa();
    renderAlertasCercanas();
    verificarAlertasProximidad();
  } catch (e) {
    console.error('Error cargando alertas:', e);
  }
}

function setFiltroRiesgo(riesgo, btn) {
  filtroRiesgo = riesgo;
  document.querySelectorAll('#riskChips .chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  aplicarFiltrosMapa();
}

function toggleSoloCercaMapa() {
  const chk = document.getElementById('chkCerca');
  chk.checked = !chk.checked;
  document.getElementById('btnNearTool').classList.toggle('active', chk.checked);
  aplicarFiltrosMapa();
}

function aplicarFiltrosMapa() {
  layerAlertas.clearLayers();
  markersPorAlertaId = {};
  if (circuloProximidad) { map.removeLayer(circuloProximidad); circuloProximidad = null; }
  const soloCerca = document.getElementById('chkCerca').checked;
  const soloClima = document.getElementById('chkClimaFiltro').checked;
  const base = userCoords || { lat: CURICO_CENTER[0], lng: CURICO_CENTER[1] };

  if (soloCerca) {
    circuloProximidad = L.circle([base.lat, base.lng], { radius: 1500, color: '#7AA4B5', fillOpacity: 0.08, weight: 1.5 }).addTo(map);
  }

  todasLasAlertas.filter(inc => {
    const det = inc.clasificacion_detalle;
    if (filtroRiesgo && det.nivel_riesgo !== filtroRiesgo) return false;
    if (soloClima && !(det.riesgo_climatico || det.tipo === 'Temporal')) return false;
    if (soloCerca && distanciaKm(base.lat, base.lng, inc.latitud, inc.longitud) > 1.5) return false;
    return true;
  }).forEach(inc => {
    const det = inc.clasificacion_detalle;
    const fotoUrl = resolverUrlRecurso(inc.fotografia);
    let color = '#F59E0B', pinSvg = SVG.pinWalk;
    if (det.riesgo_climatico || det.tipo === 'Temporal') { color = '#7AA4B5'; pinSvg = SVG.pinFlood; }
    else if (det.nivel_riesgo === 'Motorizado') { color = '#DC2626'; pinSvg = SVG.pinCar; }
    else if (det.nivel_riesgo === 'Ciclista') { color = '#EA580C'; pinSvg = SVG.pinBike; }

    const icon = L.divIcon({ className: '', html: `<div class="custom-pin" style="background:${color}">${pinSvg}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
    const marker = L.marker([inc.latitud, inc.longitud], { icon }).addTo(layerAlertas).bindPopup(`
      <div style="width:205px; font-family:'Plus Jakarta Sans',sans-serif;">
        <img src="${fotoUrl}" style="width:100%; height:88px; object-fit:cover; border-radius:2px; margin-bottom:6px;">
        <div style="font-weight:700; font-size:13px; color:#080809;">${det.nombre_evento}</div>
        <div style="font-size:11.5px; color:#475569; margin-top:2px;">Riesgo ${det.nivel_riesgo} · ${inc.estado_actual}</div>
        <div style="font-size:11px; color:#64748b; margin-top:3px;">${obtenerFechaPublicacion(inc)}</div>
        ${renderHtmlVotos(inc)}
      </div>
    `);
    markersPorAlertaId[inc.id] = marker;
  });
}

function cambiarOrdenCerca(criterio) {
  ordenCerca = criterio;
  document.getElementById('sortDistBtn').classList.toggle('active', criterio === 'distancia');
  document.getElementById('sortDateBtn').classList.toggle('active', criterio === 'fecha');
  renderAlertasCercanas();
}

function renderAlertasCercanas() {
  const cont = document.getElementById('listaAlertasCerca');
  const base = userCoords || { lat: CURICO_CENTER[0], lng: CURICO_CENTER[1] };
  const radioMaxKm = parseFloat(document.getElementById('radioCercaSelect')?.value || '999');

  const filtradas = todasLasAlertas.map(inc => ({
    ...inc,
    dist: distanciaKm(base.lat, base.lng, inc.latitud, inc.longitud),
    ts: new Date(inc.fecha_creacion).getTime() || inc.id
  })).filter(inc => inc.dist <= radioMaxKm);

  if (ordenCerca === 'fecha') filtradas.sort((a, b) => b.ts - a.ts);
  else filtradas.sort((a, b) => a.dist - b.dist);

  document.getElementById('contadorCerca').textContent = `${filtradas.length} reporte${filtradas.length === 1 ? '' : 's'}`;
  if (filtradas.length === 0) {
    cont.innerHTML = '<div class="card-box" style="font-size:13px; color:#9A9CA6;">No hay incidencias activas en este radio.</div>';
    return;
  }

  cont.innerHTML = filtradas.map(inc => {
    const det = inc.clasificacion_detalle;
    const esTemp = det.tipo === 'Temporal';
    const distTexto = inc.dist < 1 ? `${Math.round(inc.dist * 1000)} m` : `${inc.dist.toFixed(1)} km`;
    const fotoUrl = resolverUrlRecurso(inc.fotografia);
    return `
      <div class="alerta-item">
        <img src="${fotoUrl}" alt="Evidencia">
        <div style="flex:1; min-width:0;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
            <strong style="font-size:13.5px; color:#FFFFFF;">${det.nombre_evento}</strong>
            <span class="dist-badge">a ${distTexto}</span>
          </div>
          <div style="font-size:12px; color:#9A9CA6; margin-top:2px;">Riesgo ${det.nivel_riesgo} · ${inc.estado_actual}</div>
          <div class="fecha-tag">${SVG.clock} <span>${obtenerFechaPublicacion(inc)}</span></div>
          ${renderHtmlVotos(inc)}
          <div class="item-actions">
            <button class="btn-ver-mapa" onclick="verAlertaEnMapa(${inc.id}, ${inc.latitud}, ${inc.longitud})">${SVG.pin} <span>Ubicar en mapa</span></button>
            ${esTemp ? `<button class="btn-despejar" onclick="validarDespeje(${inc.id})">${SVG.check} <span>Confirmar despeje</span></button>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function validarDespeje(id) {
  if (!token) {
    cambiarVista('Usuario');
    mostrarBannerAuth('err', 'Inicia sesión para confirmar el despeje.');
    return;
  }
  const res = await fetch(`/api/incidencias/${id}/validar_despeje/`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` }
  });
  if (res.ok) cargarAlertas();
}

// --- GESTIÓN DE CUENTA, REGISTRO, VERIFICACIÓN, RECUPERACIÓN Y SANCIONES ---
function mostrarBannerAuth(tipo, htmlMsg) {
  const box = document.getElementById('authFeedback');
  box.className = 'alert-banner ' + tipo;
  box.innerHTML = htmlMsg;
  box.style.display = 'block';
}

function switchAuthTab(tab) {
  document.getElementById('formLogin').style.display = tab === 'login' ? 'block' : 'none';
  document.getElementById('formRegister').style.display = tab === 'register' ? 'block' : 'none';
  document.getElementById('formRecover').style.display = tab === 'recover' ? 'block' : 'none';
  document.getElementById('authMainTabs').style.display = tab === 'recover' ? 'none' : 'grid';
  document.getElementById('tabBtnLogin').classList.toggle('active', tab === 'login');
  document.getElementById('tabBtnReg').classList.toggle('active', tab === 'register');
  document.getElementById('authFeedback').style.display = 'none';
}

function validarRegPassVisual() {
  const p = document.getElementById('regPass').value;
  document.getElementById('prLen').classList.toggle('ok', p.length >= 8);
  document.getElementById('prUpper').classList.toggle('ok', /[A-Z]/.test(p));
  document.getElementById('prLower').classList.toggle('ok', /[a-z]/.test(p));
  document.getElementById('prNum').classList.toggle('ok', /\d/.test(p));
  document.getElementById('prSpec').classList.toggle('ok', /[^A-Za-z0-9]/.test(p));
}

document.getElementById('formRegister').addEventListener('submit', async e => {
  e.preventDefault();
  const rutVal = document.getElementById('regRut').value.trim();
  if (!/^\d{7,8}-[\dkK]$/.test(rutVal)) {
    mostrarBannerAuth('err', 'El RUT debe ingresarse sin puntos y con guión (ejemplo: 21719411-3 o 21719411-k).');
    return;
  }

  try {
    const res = await fetch('/api/auth/register/', { method: 'POST', body: new FormData(e.target) });
    const data = await res.json();
    if (!res.ok) {
      const errores = Object.values(data).flat().map(err => `<div>• ${err}</div>`).join('');
      mostrarBannerAuth('err', errores);
      return;
    }

    e.target.reset();
    validarRegPassVisual();
    switchAuthTab('login');
    let msg = `${data.mensaje} Revisa tu bandeja de entrada antes de iniciar sesión.`;
    if (data.dev_verify_url) {
      msg += `<div style="margin-top:8px;"><a href="${data.dev_verify_url}" style="color:#7AA4B5; font-weight:700;">[Modo prueba local: Clic aquí para verificar correo ahora]</a></div>`;
    }
    mostrarBannerAuth('ok', msg);
  } catch (err) {
    mostrarBannerAuth('err', `Error de red al registrar (${ACTIVE_API_URL}): ${err.message}`);
  }
});

document.getElementById('formLogin').addEventListener('submit', async e => {
  e.preventDefault();
  mostrarBannerAuth('ok', `Conectando a ${ACTIVE_API_URL}...`);
  try {
    const res = await fetch('/api/auth/login/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: document.getElementById('loginUser').value.trim(),
        password: document.getElementById('loginPass').value
      })
    });
    const data = await res.json();
    if (!res.ok) {
      let errTxt = Object.values(data).flat().filter(v => typeof v === 'string').join(' ');
      if (data.no_verificado && data.email) {
        errTxt += `<div style="margin-top:8px;"><button type="button" class="btn-link" onclick="reenviarCorreoVerificacion('${data.email}')">Reenviar correo de verificación</button></div>`;
      }
      mostrarBannerAuth('err', errTxt || `Error HTTP ${res.status}`);
      return;
    }

    token = data.access;
    usuarioActual = data.usuario;
    localStorage.setItem('ciudadano_jwt', token);
    localStorage.setItem('ciudadano_user', JSON.stringify(usuarioActual));
    if (usuarioActual.transporte_preferido) cambiarModoTransporte(usuarioActual.transporte_preferido, false);
    cargarAlertas();
    renderVistaUsuario();
  } catch (err) {
    mostrarBannerAuth(
      'err',
      `Sin conexión con el servidor (${ACTIVE_API_URL}). Verifica que el túnel esté activo o limpia los datos de la app. Detalle: ${err.message}`
    );
  }
});

async function reenviarCorreoVerificacion(email) {
  const res = await fetch('/api/auth/reenviar-verificacion/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email })
  });
  const data = await res.json();
  let msg = data.mensaje || data.detail;
  if (data.dev_verify_url) {
    msg += `<div style="margin-top:6px;"><a href="${data.dev_verify_url}" style="color:#7AA4B5; font-weight:700;">[Verificar correo ahora]</a></div>`;
  }
  mostrarBannerAuth(res.ok ? 'ok' : 'err', msg);
}

document.getElementById('formRecover').addEventListener('submit', async e => {
  e.preventDefault();
  const email = document.getElementById('recoverEmail').value.trim();
  const res = await fetch('/api/auth/recuperar-password/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email })
  });
  const data = await res.json();
  if (!res.ok) {
    mostrarBannerAuth('err', data.detail || 'No se pudo enviar el correo.');
    return;
  }
  let msg = data.mensaje;
  if (data.dev_reset_url) {
    msg += `<div style="margin-top:8px;"><a href="${data.dev_reset_url}" style="color:#7AA4B5; font-weight:700;">[Modo prueba local: Clic aquí para cambiar contraseña]</a></div>`;
  }
  mostrarBannerAuth('ok', msg);
});

async function refrescarPerfilUsuario() {
  if (!token) return;
  try {
    const res = await fetch('/api/auth/perfil/', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      usuarioActual = await res.json();
      localStorage.setItem('ciudadano_user', JSON.stringify(usuarioActual));
      mostrarEstadoSancionEnPerfil(usuarioActual);
    } else if (res.status === 401) {
      cerrarSesion();
    }
  } catch (_) {}
}

function mostrarEstadoSancionEnPerfil(userData) {
  const box = document.getElementById('sancionEstadoBox');
  if (!box) return;
  const info = userData && userData.sancion_info;
  if (!info || info.sanciones_count === 0) {
    box.style.display = 'none';
    return;
  }

  box.style.display = 'block';
  if (info.bloqueado_permanente) {
    box.innerHTML = '⛔ <strong>Acceso revocado permanentemente (3/3 sanciones):</strong> Has acumulado 3 sanciones por reportes falsos y ya no puedes crear nuevas alertas.';
  } else if (!info.puede_reportar) {
    box.innerHTML = `⚠️ <strong>Cuenta sancionada (${info.sanciones_count}/3):</strong> ${info.mensaje}`;
  } else if (info.sanciones_count === 2) {
    box.innerHTML = '⚠️ <strong>Advertencia (2/3 sanciones):</strong> Ya cumpliste tu suspensión de 24 horas. Si recibes una tercera sanción por reporte falso, perderás permanentemente el acceso para publicar reportes.';
  } else {
    box.innerHTML = `ℹ️ <strong>Historial de moderación:</strong> Registras ${info.sanciones_count} de 3 sanciones máximas permitidas.`;
  }
}

function actualizarAvatarNav() {
  const mini = document.getElementById('navAvatarMini');
  if (usuarioActual) {
    const fotoUrl = resolverUrlRecurso(usuarioActual.foto);
    mini.innerHTML = fotoUrl ? `<img src="${fotoUrl}" alt="Avatar">` : usuarioActual.username.slice(0, 2).toUpperCase();
  } else {
    mini.innerHTML = SVG.user;
  }
}

function cambiarSubTabCuenta(tab) {
  document.getElementById('subTabMiCuenta').classList.toggle('active', tab === 'micuenta');
  document.getElementById('subTabHistorial').classList.toggle('active', tab === 'historial');
  document.getElementById('panelMiCuenta').style.display = tab === 'micuenta' ? 'block' : 'none';
  document.getElementById('panelHistorialReportes').style.display = tab === 'historial' ? 'block' : 'none';
  if (tab === 'historial') cargarMisAlertas();
}

async function renderVistaUsuario() {
  actualizarAvatarNav();
  if (!token || !usuarioActual) {
    document.getElementById('authSection').style.display = 'block';
    document.getElementById('profileSection').style.display = 'none';
  } else {
    document.getElementById('authSection').style.display = 'none';
    document.getElementById('profileSection').style.display = 'block';
    await refrescarPerfilUsuario();
    if (!token || !usuarioActual) return;

    document.getElementById('profUsername').textContent = usuarioActual.nombre_completo || usuarioActual.username;
    document.getElementById('profRut').textContent = `RUT: ${usuarioActual.rut} · @${usuarioActual.username}`;
    document.getElementById('profEmail').textContent = usuarioActual.email;

    document.getElementById('inpNombreCompleto').value = usuarioActual.nombre_completo || '';
    document.getElementById('inpFechaNacimiento').value = usuarioActual.fecha_nacimiento || '';
    document.getElementById('inpTelefono').value = usuarioActual.telefono || '';
    document.getElementById('inpTransporte').value = usuarioActual.transporte_preferido || 'driving';
    document.getElementById('inpSector').value = usuarioActual.sector_habitual || '';

    const lg = document.getElementById('profileAvatarLg');
    const fotoUrl = resolverUrlRecurso(usuarioActual.foto);
    lg.innerHTML = fotoUrl ? `<img src="${fotoUrl}" alt="Perfil">` : usuarioActual.username.slice(0, 2).toUpperCase();
    cargarMisAlertas();
  }
}

document.getElementById('formPerfilDatos').addEventListener('submit', async e => {
  e.preventDefault();
  const payload = {
    nombre_completo: document.getElementById('inpNombreCompleto').value.trim(),
    fecha_nacimiento: document.getElementById('inpFechaNacimiento').value || null,
    telefono: document.getElementById('inpTelefono').value.trim(),
    transporte_preferido: document.getElementById('inpTransporte').value,
    sector_habitual: document.getElementById('inpSector').value.trim(),
  };
  const res = await fetch('/api/auth/perfil/', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    usuarioActual = await res.json();
    localStorage.setItem('ciudadano_user', JSON.stringify(usuarioActual));
    cambiarModoTransporte(usuarioActual.transporte_preferido, false);
    renderVistaUsuario();
    const banner = document.getElementById('perfilSavedBanner');
    banner.textContent = 'Datos de tu cuenta actualizados correctamente.';
    banner.style.display = 'block';
    setTimeout(() => banner.style.display = 'none', 3000);
  }
});

async function subirNuevaFotoPerfil(input) {
  if (!input.files[0]) return;
  const fd = new FormData();
  fd.append('foto', input.files[0]);
  const res = await fetch('/api/auth/perfil/', { method: 'PATCH', headers: { 'Authorization': `Bearer ${token}` }, body: fd });
  if (res.ok) {
    usuarioActual = await res.json();
    localStorage.setItem('ciudadano_user', JSON.stringify(usuarioActual));
    renderVistaUsuario();
  }
}

async function cargarMisAlertas() {
  const cont = document.getElementById('misAlertasLista');
  const res = await fetch('/api/incidencias/mis_alertas/', { headers: { 'Authorization': `Bearer ${token}` } });
  if (!res.ok) { cont.innerHTML = 'No se pudo cargar el historial.'; return; }
  const data = await res.json();
  if (data.length === 0) {
    cont.innerHTML = '<div class="card-box" style="font-size:13px; color:#9A9CA6;">Aún no has realizado reportes con esta cuenta.</div>';
    return;
  }
  cont.innerHTML = data.map(inc => {
    const fotoUrl = resolverUrlRecurso(inc.fotografia);
    return `
      <div class="alerta-item">
        <img src="${fotoUrl}" alt="Evidencia">
        <div style="flex:1;">
          <strong style="font-size:13.5px; color:#FFFFFF;">#${inc.id} · ${inc.clasificacion_detalle.nombre_evento}</strong>
          <div style="font-size:12px; color:#7AA4B5; font-weight:600; margin-top:2px;">Estado: ${inc.estado_actual}</div>
          <div style="font-size:11.5px; color:#9A9CA6;">Riesgo ${inc.clasificacion_detalle.nivel_riesgo} · 👍 ${inc.likes_count || 0} · 👎 ${inc.dislikes_count || 0}</div>
          <div class="fecha-tag">${SVG.clock} <span>${obtenerFechaPublicacion(inc)}</span></div>
          <div class="item-actions">
            <button class="btn-ver-mapa" onclick="verAlertaEnMapa(${inc.id}, ${inc.latitud}, ${inc.longitud})">${SVG.pin} <span>Ver en mapa</span></button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function cerrarSesion() {
  token = ''; usuarioActual = null;
  localStorage.removeItem('ciudadano_jwt');
  localStorage.removeItem('ciudadano_user');
  renderVistaUsuario();
}

// --- REPORTAR ---
async function abrirModalReportar() {
  if (!token) {
    cambiarVista('Usuario');
    mostrarBannerAuth('err', 'Inicia sesión o regístrate para reportar incidencias.');
    return;
  }
  await refrescarPerfilUsuario();
  const sanc = usuarioActual && usuarioActual.sancion_info;
  if (sanc && !sanc.puede_reportar) {
    cambiarVista('Usuario');
    return;
  }

  if (!userCoords) iniciarSeguimientoGPS(false);
  actualizarGuardiaGPSReporte();
  poblarSelectClasificaciones();
  document.getElementById('reporteFeedback').textContent = '';
  document.getElementById('modalReportar').classList.add('open');
}
function cerrarModalReportar() { document.getElementById('modalReportar').classList.remove('open'); }

function actualizarGuardiaGPSReporte() {
  const box = document.getElementById('gpsGuardBox');
  const btn = document.getElementById('btnEnviarReporte');
  if (userCoords) {
    box.style.background = 'rgba(16, 185, 129, 0.14)'; box.style.color = '#6EE7B7'; box.style.border = '1px solid rgba(16, 185, 129, 0.35)';
    box.innerHTML = `Ubicación verificada (${userCoords.lat.toFixed(5)}, ${userCoords.lng.toFixed(5)})`;
    btn.disabled = false;
  } else {
    box.style.background = 'rgba(220, 38, 38, 0.14)'; box.style.color = '#FCA5A5'; box.style.border = '1px solid rgba(220, 38, 38, 0.35)';
    box.innerHTML = `
      Activa tu ubicación GPS o márcala directamente en el mapa.
      <div style="margin-top:8px; display:flex; gap:6px;">
        <button type="button" onclick="iniciarSeguimientoGPS(true)" style="padding:6px 10px; border:none; border-radius:2px; background:#DC2626; color:white; font-size:11.5px; font-weight:700; cursor:pointer;">Reintentar GPS</button>
        <button type="button" onclick="cerrarModalReportar(); activarModoPinManual();" style="padding:6px 10px; border:1px solid #FCA5A5; border-radius:2px; background:transparent; color:#FCA5A5; font-size:11.5px; font-weight:600; cursor:pointer;">Marcar en mapa</button>
      </div>
    `;
    btn.disabled = true;
  }
}

document.getElementById('formNuevoReporte').addEventListener('submit', async e => {
  e.preventDefault();
  if (!userCoords) { actualizarGuardiaGPSReporte(); return; }
  const fb = document.getElementById('reporteFeedback');
  fb.style.color = '#7AA4B5';
  fb.textContent = 'Publicando reporte...';

  const fd = new FormData(e.target);
  fd.append('latitud', userCoords.lat);
  fd.append('longitud', userCoords.lng);
  const res = await fetch('/api/incidencias/', { method: 'POST', headers: { 'Authorization': `Bearer ${token}` }, body: fd });
  if (res.ok) {
    e.target.reset();
    fb.textContent = '';
    cerrarModalReportar();
    cargarAlertas();
  } else {
    let msgError = 'Error al publicar reporte.';
    try {
      const errData = await res.json();
      if (errData.detail) msgError = errData.detail;
    } catch (_) {}
    fb.style.color = '#FCA5A5';
    fb.textContent = msgError;
    await refrescarPerfilUsuario();
  }
});

function toggleWeather() { const el = document.getElementById('weatherDrawer'); el.style.display = el.style.display === 'block' ? 'none' : 'block'; }
function toggleFilters() { const el = document.getElementById('filterPopover'); el.style.display = el.style.display === 'block' ? 'none' : 'block'; }

// Arranque
actualizarAvatarNav();
iniciarSeguimientoGPS(true);
cargarClimaExacto(CURICO_CENTER[0], CURICO_CENTER[1]);
cargarAlertas();
cargarReportesClimaticos();
setInterval(() => {
  cargarAlertas();
  cargarReportesClimaticos();
}, 15000);

// === ACCESO AUTOMÁTICO Y BOTÓN AL PANEL MUNICIPAL ===
(function initAccesoMunicipalMovil() {
  const crearBotonMunicipal = () => {
    let btn = document.getElementById("btnAccesoMunicipalMovil");
    if (btn) return btn;

    btn = document.createElement("button");
    btn.id = "btnAccesoMunicipalMovil";
    btn.type = "button";
    btn.textContent = "Panel Municipal";
    Object.assign(btn.style, {
      position: "fixed",
      bottom: "82px",
      right: "14px",
      zIndex: "9999",
      background: "#7AA4B5",
      color: "#080809",
      border: "1px solid #8FB6C6",
      borderRadius: "2px",
      padding: "10px 16px",
      fontFamily: "'Space Grotesk', sans-serif",
      fontSize: "13px",
      fontWeight: "700",
      letterSpacing: "0.02em",
      boxShadow: "0 10px 28px rgba(0,0,0,0.8)",
      cursor: "pointer",
      display: "none"
    });

    btn.addEventListener("click", () => {
      sessionStorage.removeItem("ver_vista_ciudadana");
      window.location.href = "municipal.html";
    });

    document.body.appendChild(btn);
    return btn;
  };

  const verificarPermisoMunicipal = async (esLoginNuevo = false) => {
    const btn = crearBotonMunicipal();
    const jwt = localStorage.getItem("ciudadano_jwt");
    if (!jwt) {
      btn.style.display = "none";
      return;
    }

    try {
      const res = await fetch("/api/auth/perfil/", {
        method: "GET",
        headers: { Authorization: "Bearer " + jwt }
      });
      if (res.ok) {
        const perfil = await res.json();
        const esStaff = Boolean(perfil.is_staff || perfil.is_superuser || perfil.es_municipal || perfil.rol === "municipal");
        if (esStaff) {
          btn.style.display = "inline-flex";
          if (esLoginNuevo || !sessionStorage.getItem("ver_vista_ciudadana")) {
            window.location.href = "municipal.html";
          }
          return;
        }
      }
      btn.style.display = "none";
    } catch (_) {
      btn.style.display = "none";
    }
  };

  const _setItem = localStorage.setItem.bind(localStorage);
  localStorage.setItem = function (key, value) {
    _setItem(key, value);
    if (key === "ciudadano_jwt" && value) {
      sessionStorage.removeItem("ver_vista_ciudadana");
      setTimeout(() => verificarPermisoMunicipal(true), 150);
    }
  };

  const _removeItem = localStorage.removeItem.bind(localStorage);
  localStorage.removeItem = function (key) {
    _removeItem(key);
    if (key === "ciudadano_jwt") {
      sessionStorage.removeItem("ver_vista_ciudadana");
      const btn = document.getElementById("btnAccesoMunicipalMovil");
      if (btn) btn.style.display = "none";
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => verificarPermisoMunicipal(false), 500);
  });
})();