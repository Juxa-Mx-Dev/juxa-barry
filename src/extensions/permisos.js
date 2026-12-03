"use strict";

/**
 * Registro de permisos que Barry reconoce en un manifest local.
 *
 * Los permisos son declarativos: se muestran con su etiqueta, descripción y
 * riesgo para que el usuario sepa qué pide el manifest. El runtime real es
 * Chromium (`session.loadExtension`), que aplica las APIs según el manifest y
 * la versión de Electron; este registro solo describe lo declarado.
 */

const RIESGOS = Object.freeze({ bajo: 0, medio: 1, alto: 2 });
const MAX_PERMISOS = 20;

function permiso(etiqueta, descripcion, riesgo) {
  return Object.freeze({ etiqueta, descripcion, riesgo });
}

const PERMISOS = Object.freeze({
  activeTab: permiso("Pestaña activa", "Declara acceso al DOM de la pestaña al invocar la extensión.", "bajo"),
  alarms: permiso("Alarmas", "Declara temporizadores internos de la extensión.", "bajo"),
  bookmarks: permiso("Favoritos", "Declara acceso a los favoritos del navegador.", "medio"),
  clipboardRead: permiso("Leer portapapeles", "Declara lectura del portapapeles del sistema.", "alto"),
  clipboardWrite: permiso("Escribir portapapeles", "Declara escritura en el portapapeles del sistema.", "medio"),
  contentSettings: permiso("Ajustes de contenido", "Declara control de cookies, imágenes y JavaScript por sitio.", "alto"),
  contextMenus: permiso("Menús contextuales", "Declara elementos propios en el menú contextual.", "bajo"),
  cookies: permiso("Cookies", "Declara acceso a cookies y sesiones de los sitios.", "alto"),
  debugger: permiso("Depurador", "Declara acceso al protocolo de depuración de páginas.", "alto"),
  declarativeContent: permiso("Contenido declarativo", "Declara reglas para mostrar acciones según el contenido.", "bajo"),
  declarativeNetRequest: permiso("Bloqueo declarativo", "Declara reglas de red declarativas.", "alto"),
  declarativeNetRequestWithHostAccess: permiso("Bloqueo declarativo con host", "Declara reglas de red con acceso a hosts.", "alto"),
  desktopCapture: permiso("Capturar escritorio", "Declara captura de pantalla o ventanas del sistema.", "alto"),
  downloads: permiso("Descargas", "Declara administración de descargas.", "medio"),
  fileSystem: permiso("Sistema de archivos", "Declara lectura de archivos elegidos por el usuario.", "alto"),
  fileSystemWrite: permiso("Escribir archivos", "Declara escritura de archivos elegidos por el usuario.", "alto"),
  fontSettings: permiso("Tipografías", "Declara administración de fuentes del navegador.", "medio"),
  gcm: permiso("Notificaciones push", "Declara recepción de mensajes push.", "medio"),
  geolocation: permiso("Geolocalización", "Declara acceso a la ubicación del equipo.", "alto"),
  hid: permiso("Dispositivos HID", "Declara acceso a dispositivos de entrada USB/Bluetooth.", "alto"),
  history: permiso("Historial", "Declara acceso al historial de navegación.", "alto"),
  identity: permiso("Identidad", "Declara acceso a la identidad de la cuenta del navegador.", "medio"),
  idle: permiso("Inactividad", "Declara detección de inactividad del usuario.", "bajo"),
  management: permiso("Administrar extensiones", "Declara administración de otras extensiones.", "alto"),
  mdns: permiso("mDNS", "Declara descubrimiento de servicios en la red local.", "medio"),
  microphone: permiso("Micrófono", "Declara acceso al micrófono.", "alto"),
  midi: permiso("MIDI", "Declara acceso a dispositivos MIDI.", "alto"),
  midiSysex: permiso("MIDI SysEx", "Declara acceso a mensajes MIDI del sistema.", "alto"),
  nativeMessaging: permiso("Mensajería nativa", "Declara comunicación con aplicaciones nativas externas.", "alto"),
  notifications: permiso("Notificaciones", "Declara mostrar notificaciones del sistema.", "bajo"),
  offscreen: permiso("Documentos ocultos", "Declara documentos fuera de pantalla en segundo plano.", "medio"),
  pageCapture: permiso("Capturar página", "Declara guardar páginas como MHTML.", "alto"),
  platformKeys: permiso("Claves de plataforma", "Declara acceso a certificados y claves del sistema.", "alto"),
  power: permiso("Energía", "Declara consultar el estado de energía del equipo.", "bajo"),
  printerProvider: permiso("Proveedor de impresión", "Declara implementar destinos de impresión.", "medio"),
  printing: permiso("Impresión", "Declara enviar trabajos a impresoras.", "medio"),
  privacy: permiso("Privacidad", "Declara modificar ajustes de privacidad del navegador.", "alto"),
  proxy: permiso("Proxy", "Declara configurar el proxy de red.", "alto"),
  scripting: permiso("Inyección de scripts", "Declara inyectar scripts en páginas.", "medio"),
  serial: permiso("Puertos serie", "Declara acceso a dispositivos serie.", "alto"),
  sessions: permiso("Sesiones", "Declara acceso a pestañas cerradas recientemente.", "medio"),
  signedInDevices: permiso("Dispositivos conectados", "Declara acceso a dispositivos de la misma cuenta.", "alto"),
  storage: permiso("Almacenamiento", "Declara almacenamiento propio de la extensión.", "bajo"),
  "system.cpu": permiso("CPU", "Declara información del procesador.", "alto"),
  "system.display": permiso("Pantallas", "Declara información de las pantallas conectadas.", "alto"),
  "system.memory": permiso("Memoria", "Declara información de memoria del equipo.", "alto"),
  "system.network": permiso("Red", "Declara información de la red del equipo.", "alto"),
  "system.storage": permiso("Almacenamiento del sistema", "Declara información de discos del equipo.", "alto"),
  tabCapture: permiso("Capturar pestaña", "Declara captura de audio o video de una pestaña.", "alto"),
  tabs: permiso("Pestañas", "Declara acceso a las pestañas y sus URLs.", "medio"),
  topSites: permiso("Sitios frecuentes", "Declara acceso a los sitios más visitados.", "medio"),
  tts: permiso("Texto a voz", "Declara síntesis de voz.", "bajo"),
  unlimitedStorage: permiso("Almacenamiento ilimitado", "Declara storage sin la cuota habitual.", "bajo"),
  usb: permiso("USB", "Declara acceso a dispositivos USB.", "alto"),
  vpnProvider: permiso("VPN", "Declara implementar un proveedor VPN.", "alto"),
  wallpaper: permiso("Fondo de pantalla", "Declara cambiar el fondo de pantalla.", "medio"),
  webAuthenticationProxy: permiso("Proxy de autenticación web", "Declara interceptar autenticación web.", "alto"),
  webNavigation: permiso("Navegación web", "Declara observar eventos de navegación.", "medio"),
  webRequest: permiso("Peticiones web", "Declara observar peticiones de red.", "alto"),
  webRequestBlocking: permiso("Bloquear peticiones", "Declara bloquear o modificar peticiones de red.", "alto"),
  webstore: permiso("Tienda", "Declara integración con una tienda de extensiones.", "medio"),
});

const PERMISOS_CONOCIDOS = Object.freeze(Object.keys(PERMISOS).sort());

function describirPermiso(id) {
  const clave = String(id || "");
  return PERMISOS[clave] ? { id: clave, ...PERMISOS[clave] } : null;
}

function normalizarPermisos(entrada) {
  const errores = [];
  if (entrada === undefined || entrada === null) return { ok: true, permisos: [], errores };
  if (!Array.isArray(entrada)) {
    return {
      ok: false,
      permisos: [],
      errores: [{ campo: "permissions", codigo: "permisos_tipo", mensaje: "permissions debe ser una lista de strings." }],
    };
  }
  if (entrada.length > MAX_PERMISOS) {
    errores.push({
      campo: "permissions",
      codigo: "permisos_demasiados",
      mensaje: `permissions admite como máximo ${MAX_PERMISOS} entradas.`,
    });
  }
  const vistos = new Set();
  const permisos = [];
  for (const valor of entrada) {
    if (typeof valor !== "string" || !valor.trim()) {
      errores.push({ campo: "permissions", codigo: "permiso_invalido", mensaje: "Cada permiso debe ser un string no vacío." });
      continue;
    }
    const id = valor.trim();
    if (!Object.prototype.hasOwnProperty.call(PERMISOS, id)) {
      errores.push({ campo: "permissions", codigo: "permiso_no_soportado", mensaje: `Permiso no soportado: ${id}.` });
      continue;
    }
    if (!vistos.has(id)) {
      vistos.add(id);
      permisos.push(id);
    }
  }
  return { ok: errores.length === 0, permisos, errores };
}

function riesgoMaximo(permisos) {
  let maximo = null;
  for (const id of Array.isArray(permisos) ? permisos : []) {
    const info = PERMISOS[id];
    if (!info) continue;
    if (maximo === null || RIESGOS[info.riesgo] > RIESGOS[maximo]) maximo = info.riesgo;
  }
  return maximo;
}

module.exports = {
  MAX_PERMISOS,
  PERMISOS,
  PERMISOS_CONOCIDOS,
  RIESGOS,
  describirPermiso,
  normalizarPermisos,
  riesgoMaximo,
};
