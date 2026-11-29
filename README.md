# SEG-VIAL — Sistema de Reporte Vial y Monitoreo Ciudadano

Plataforma web y aplicación móvil híbrida (Django + Capacitor/Android) orientada al reporte geolocalizado de incidencias viales, alertas de proximidad, cálculo de rutas considerando riesgos/inundaciones y gestión municipal.

## Arquitectura del proyecto

- **Backend (Django + DRF + SimpleJWT):** API REST, autenticación/gestión de usuarios, incidencias viales, votaciones, reportes climáticos/inundaciones y vistas web/municipales.
- **Aplicación móvil (`mobile_app/`):** Interfaz web empaquetada con **Capacitor** para Android (`reporte_ciudadano.html`, `municipal.html`, JS y CSS), con geolocalización y conexión configurable mediante túnel HTTPS.

---

## Requisitos previos (Notebook)

- **Python 3.11+** y `pip`
- **Git**
- **Cloudflared** (`cloudflared` instalado en el sistema) para exponer el servidor local por HTTPS durante la presentación
- **Node.js / npm** y **Android SDK / Android Studio** (solo si vas a sincronizar o compilar el APK de Android)

---

## 1. Clonar el repositorio

```bash
git clone https://github.com/Bastianoxs/SEG-VIAL.git
cd SEG-VIAL