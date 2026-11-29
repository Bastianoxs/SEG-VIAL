from django.urls import path, include
from django.views.generic import RedirectView
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from .views import (
    vista_reporte_ciudadano,
    vista_dashboard_municipal,
    vista_verificar_cuenta,
    vista_restablecer_password,
    manifest_pwa,
    api_clasificaciones,
    votar_incidencia,
    sancionar_reporte_falso,
    RegistroCiudadanoView,
    ReenviarVerificacionView,
    LoginCiudadanoView,
    RecuperarPasswordView,
    ConfirmarPasswordView,
    PerfilUsuarioView,
    IncidenciaViewSet,
    ReporteClimaticoViewSet,
    IncidenciaMunicipalViewSet,
)

router = DefaultRouter()
router.register(r'incidencias', IncidenciaViewSet, basename='incidencia')
router.register(r'reportes-climaticos', ReporteClimaticoViewSet, basename='reporte-climatico')
router.register(r'municipal/incidencias', IncidenciaMunicipalViewSet, basename='municipal-incidencia')

urlpatterns = [
    path('', vista_reporte_ciudadano, name='home'),
    path('reportar/', RedirectView.as_view(url='/', permanent=False), name='reportar'),
    path('municipal/', vista_dashboard_municipal, name='municipal'),
    path('verificar-cuenta/', vista_verificar_cuenta, name='verificar_cuenta'),
    path('restablecer-password/', vista_restablecer_password, name='restablecer_password'),
    path('manifest.json', manifest_pwa, name='manifest_pwa'),

    # Autenticación y gestión de cuenta
    path('api/auth/register/', RegistroCiudadanoView.as_view(), name='api_register'),
    path('api/auth/reenviar-verificacion/', ReenviarVerificacionView.as_view(), name='api_reenviar_verificacion'),
    path('api/auth/login/', LoginCiudadanoView.as_view(), name='api_login'),
    path('api/auth/recuperar-password/', RecuperarPasswordView.as_view(), name='api_recuperar_password'),
    path('api/auth/confirmar-password/', ConfirmarPasswordView.as_view(), name='api_confirmar_password'),
    path('api/auth/perfil/', PerfilUsuarioView.as_view(), name='api_perfil'),

    # Votos comunitarios y sanciones por reporte falso
    path('api/incidencias/<int:pk>/votar/', votar_incidencia, name='api_votar_incidencia'),
    path('api/municipal/incidencias/<int:pk>/sancionar_falso/', sancionar_reporte_falso, name='api_sancionar_reporte_falso'),

    # JWT estándar (compatibilidad dashboard municipal)
    path('api/token/', TokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('api/clasificaciones/', api_clasificaciones, name='api_clasificaciones'),

    path('api/', include(router.urls)),
]