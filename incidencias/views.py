import math
from django.apps import apps
from django.conf import settings
from django.core.mail import send_mail
from django.contrib.auth.tokens import default_token_generator
from django.db import transaction
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode
from django.utils.encoding import force_bytes, force_str
from django.utils import timezone
from django.shortcuts import render, get_object_or_404
from django.http import JsonResponse
from django.middleware.csrf import get_token
from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .models import (
    Usuario,
    ClasificacionRiesgo,
    Incidencia,
    HistorialEstado,
    ReporteClimatico,
    VotoIncidencia,
    PerfilSancionUsuario,
)
from .serializers import (
    RegistroCiudadanoSerializer,
    LoginCiudadanoSerializer,
    NuevaPasswordSerializer,
    PerfilUsuarioSerializer,
    IncidenciaSerializer,
    IncidenciaMunicipalSerializer,
    ReporteClimaticoSerializer,
)


def vista_error_404(request, exception=None):
    return render(request, '404.html', status=404)


def enviar_correo_verificacion(request, user):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    enlace = request.build_absolute_uri(f"/verificar-cuenta/?uid={uid}&token={token}")

    asunto = "Verifica tu cuenta — SEG-VIAL Curicó"
    mensaje_texto = (
        f"Hola {user.username},\n\n"
        f"Tu cuenta en SEG-VIAL Curicó fue creada correctamente.\n"
        f"Para activar tu cuenta e iniciar sesión, abre el siguiente enlace:\n\n"
        f"{enlace}\n\n"
        f"Si no creaste esta cuenta, puedes ignorar este mensaje."
    )
    mensaje_html = f"""
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="color: #0f172a; margin-top: 0;">Bienvenido a SEG-VIAL Curicó</h2>
      <p style="color: #475569; font-size: 14px; line-height: 1.5;">
        Hola <strong>{user.username}</strong>, tu cuenta fue creada correctamente. Para habilitar el inicio de sesión, confirma tu dirección de correo electrónico:
      </p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="{enlace}" style="background-color: #1d4ed8; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">
          Verificar mi correo
        </a>
      </div>
      <p style="color: #64748b; font-size: 12px; word-break: break-all;">
        Si el botón no funciona, copia y pega este enlace en tu navegador:<br>{enlace}
      </p>
    </div>
    """
    send_mail(
        asunto,
        mensaje_texto,
        settings.DEFAULT_FROM_EMAIL,
        [user.email],
        html_message=mensaje_html,
        fail_silently=False,
    )
    return enlace


def enviar_correo_recuperacion(request, user):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    enlace = request.build_absolute_uri(f"/restablecer-password/?uid={uid}&token={token}")

    asunto = "Recuperación de contraseña — SEG-VIAL Curicó"
    mensaje_texto = (
        f"Hola {user.username},\n\n"
        f"Recibimos una solicitud para cambiar tu contraseña en SEG-VIAL Curicó.\n"
        f"Ingresa al siguiente enlace para definir una nueva contraseña:\n\n"
        f"{enlace}\n\n"
        f"Si no solicitaste este cambio, ignora este correo."
    )
    mensaje_html = f"""
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="color: #0f172a; margin-top: 0;">Recuperar contraseña</h2>
      <p style="color: #475569; font-size: 14px; line-height: 1.5;">
        Hola <strong>{user.username}</strong>, presiona el siguiente botón para establecer una nueva contraseña en tu cuenta de SEG-VIAL Curicó:
      </p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="{enlace}" style="background-color: #1d4ed8; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">
          Cambiar contraseña
        </a>
      </div>
      <p style="color: #64748b; font-size: 12px; word-break: break-all;">
        O copia este enlace en tu navegador:<br>{enlace}
      </p>
    </div>
    """
    send_mail(
        asunto,
        mensaje_texto,
        settings.DEFAULT_FROM_EMAIL,
        [user.email],
        html_message=mensaje_html,
        fail_silently=False,
    )
    return enlace


# --- VISTAS HTML ---
def vista_reporte_ciudadano(request):
    clasificaciones = ClasificacionRiesgo.objects.all().order_by('tipo', 'nombre_evento')
    return render(request, 'reporte_ciudadano.html', {'clasificaciones': clasificaciones})


def vista_dashboard_municipal(request):
    return render(request, 'dashboard_municipal.html')


def vista_verificar_cuenta(request):
    uidb64 = request.GET.get('uid', '')
    token = request.GET.get('token', '')
    exito = False
    mensaje = "El enlace de verificación no es válido o ya expiró."

    try:
        uid = force_str(urlsafe_base64_decode(uidb64))
        user = Usuario.objects.get(pk=uid)
        if default_token_generator.check_token(user, token):
            user.email_verificado = True
            user.save(update_fields=['email_verificado'])
            exito = True
            mensaje = f"¡Correo verificado correctamente para {user.username}! Ya puedes iniciar sesión en la aplicación."
    except Exception:
        pass

    return render(request, 'verificar_email.html', {'exito': exito, 'mensaje': mensaje})


def vista_restablecer_password(request):
    uidb64 = request.GET.get('uid', '')
    token = request.GET.get('token', '')
    valido = False

    try:
        uid = force_str(urlsafe_base64_decode(uidb64))
        user = Usuario.objects.get(pk=uid)
        if default_token_generator.check_token(user, token):
            valido = True
    except Exception:
        pass

    return render(request, 'restablecer_password.html', {
        'valido': valido,
        'uid': uidb64,
        'token': token
    })


def manifest_pwa(request):
    return JsonResponse({
        "name": "SEG-VIAL Curicó",
        "short_name": "VialCuricó",
        "start_url": "/reportar/",
        "display": "standalone",
        "background_color": "#0f172a",
        "theme_color": "#0f172a",
        "icons": []
    })


# --- API AUTENTICACIÓN Y PERFIL ---
class RegistroCiudadanoView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = RegistroCiudadanoSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        try:
            with transaction.atomic():
                user = serializer.save()
                enlace = enviar_correo_verificacion(request, user)
        except Exception as e:
            return Response(
                {"detail": f"No se pudo enviar el correo de verificación. Revisa tu conexión o configuración SMTP ({str(e)})."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        respuesta = {
            "mensaje": f"Cuenta creada correctamente. Se envió un correo de verificación a {user.email}.",
            "email": user.email,
        }
        if not getattr(settings, 'EMAIL_HOST_USER', ''):
            respuesta["dev_verify_url"] = enlace

        return Response(respuesta, status=status.HTTP_201_CREATED)


class ReenviarVerificacionView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        email = request.data.get('email', '').strip().lower()
        user = Usuario.objects.filter(email__iexact=email).first()
        if not user:
            return Response({"detail": "No existe una cuenta asociada a ese correo."}, status=status.HTTP_404_NOT_FOUND)
        if user.email_verificado:
            return Response({"mensaje": "Este correo ya se encuentra verificado. Puedes iniciar sesión."})

        try:
            enlace = enviar_correo_verificacion(request, user)
        except Exception as e:
            return Response({"detail": f"Error al reenviar el correo: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        resp = {"mensaje": f"Se reenvió el correo de verificación a {user.email}."}
        if not getattr(settings, 'EMAIL_HOST_USER', ''):
            resp["dev_verify_url"] = enlace
        return Response(resp)


class LoginCiudadanoView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = LoginCiudadanoSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        user = serializer.validated_data['user']
        refresh = RefreshToken.for_user(user)
        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "usuario": PerfilUsuarioSerializer(user, context={'request': request}).data
        })


class RecuperarPasswordView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        email = request.data.get('email', '').strip().lower()
        if not email:
            return Response({"detail": "Ingresa tu correo electrónico."}, status=status.HTTP_400_BAD_REQUEST)

        user = Usuario.objects.filter(email__iexact=email).first()
        if not user:
            return Response({"detail": "No encontramos ninguna cuenta registrada con ese correo."}, status=status.HTTP_404_NOT_FOUND)

        try:
            enlace = enviar_correo_recuperacion(request, user)
        except Exception as e:
            return Response({"detail": f"No se pudo enviar el correo de recuperación: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        resp = {"mensaje": f"Se envió un correo a {user.email} con el enlace para restablecer tu contraseña."}
        if not getattr(settings, 'EMAIL_HOST_USER', ''):
            resp["dev_reset_url"] = enlace
        return Response(resp)


class ConfirmarPasswordView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = NuevaPasswordSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        try:
            uid = force_str(urlsafe_base64_decode(serializer.validated_data['uid']))
            user = Usuario.objects.get(pk=uid)
        except Exception:
            return Response({"detail": "Enlace de recuperación inválido."}, status=status.HTTP_400_BAD_REQUEST)

        if not default_token_generator.check_token(user, serializer.validated_data['token']):
            return Response({"detail": "El enlace de recuperación ha expirado o ya fue utilizado."}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(serializer.validated_data['new_password'])
        user.email_verificado = True
        user.save()
        return Response({"mensaje": "Contraseña actualizada correctamente. Ya puedes iniciar sesión."})


class PerfilUsuarioView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(PerfilUsuarioSerializer(request.user, context={'request': request}).data)

    def patch(self, request):
        serializer = PerfilUsuarioSerializer(request.user, data=request.data, partial=True, context={'request': request})
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# --- API INCIDENCIAS CIUDADANAS Y MUNICIPALES ---
def distancia_metros(lat1, lon1, lat2, lon2):
    R = 6371000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def verificar_permiso_publicar(usuario):
    perfil = getattr(usuario, 'estado_sancion', None)
    if perfil:
        puede, mensaje = perfil.puede_reportar()
        if not puede:
            raise PermissionDenied(detail=mensaje)


class IncidenciaViewSet(viewsets.ModelViewSet):
    serializer_class = IncidenciaSerializer

    def get_permissions(self):
        if self.action in ['create', 'mis_alertas', 'validar_despeje']:
            return [permissions.IsAuthenticated()]
        if self.action in ['update', 'partial_update', 'destroy']:
            return [permissions.IsAdminUser()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        ahora = timezone.now()
        Incidencia.objects.filter(
            estado_actual__in=['Reportado', 'Verificado'],
            fecha_expiracion__isnull=False,
            fecha_expiracion__lte=ahora
        ).update(estado_actual='Expirado')

        return Incidencia.objects.exclude(
            estado_actual__in=['Solucionado', 'Expirado']
        ).select_related('clasificacion').prefetch_related('votos').order_by('-fecha_creacion')

    def perform_create(self, serializer):
        verificar_permiso_publicar(self.request.user)
        inc = serializer.save(usuario=self.request.user)
        HistorialEstado.objects.create(
            incidencia=inc,
            estado='Reportado',
            funcionario=self.request.user,
            observacion='Reporte ciudadano ingresado desde aplicación móvil.'
        )

    @action(detail=False, methods=['get'])
    def mis_alertas(self, request):
        qs = (
            Incidencia.objects.filter(usuario=request.user)
            .select_related('clasificacion')
            .prefetch_related('votos')
            .order_by('-fecha_creacion')
        )
        return Response(IncidenciaSerializer(qs, many=True, context={'request': request}).data)

    @action(detail=True, methods=['post'])
    def validar_despeje(self, request, pk=None):
        inc = self.get_object()
        inc.estado_actual = 'Solucionado'
        inc.save(update_fields=['estado_actual'])
        HistorialEstado.objects.create(
            incidencia=inc,
            estado='Solucionado',
            funcionario=request.user,
            observacion=f'Despeje de vía confirmado por validación ciudadana (@{request.user.username}).'
        )
        return Response({'status': 'Despejado'})

    @action(detail=False, methods=['get'])
    def alertas_proximidad(self, request):
        try:
            lat = float(request.query_params.get('lat'))
            lng = float(request.query_params.get('lng'))
            radio_m = float(request.query_params.get('radio_m', 450))
        except (TypeError, ValueError):
            return Response({'alertas': []})

        modo = request.query_params.get('modo', '')
        cercanas = []
        for inc in self.get_queryset():
            if modo and inc.clasificacion.nivel_riesgo != modo and inc.clasificacion.tipo != 'Temporal':
                continue
            dist = round(distancia_metros(lat, lng, inc.latitud, inc.longitud))
            if dist <= radio_m:
                data = IncidenciaSerializer(inc, context={'request': request}).data
                data['distancia_metros'] = dist
                cercanas.append(data)

        cercanas.sort(key=lambda x: x['distancia_metros'])
        return Response({'alertas': cercanas})


class IncidenciaMunicipalViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = IncidenciaMunicipalSerializer
    permission_classes = [permissions.IsAdminUser]

    def get_queryset(self):
        return (
            Incidencia.objects.all()
            .select_related('clasificacion', 'usuario')
            .prefetch_related('historial', 'votos')
            .order_by('-fecha_creacion')
        )

    @action(detail=True, methods=['post'])
    def cambiar_estado(self, request, pk=None):
        inc = self.get_object()
        nuevo_estado = request.data.get('estado')
        observacion = request.data.get('observacion', '')

        if nuevo_estado not in dict(Incidencia.ESTADO_CHOICES):
            return Response({'error': 'Estado inválido'}, status=status.HTTP_400_BAD_REQUEST)

        inc.estado_actual = nuevo_estado
        inc.save(update_fields=['estado_actual'])
        HistorialEstado.objects.create(
            incidencia=inc,
            estado=nuevo_estado,
            funcionario=request.user,
            observacion=observacion
        )
        return Response(IncidenciaMunicipalSerializer(inc, context={'request': request}).data)


class ReporteClimaticoViewSet(viewsets.ModelViewSet):
    serializer_class = ReporteClimaticoSerializer

    def get_permissions(self):
        if self.action == 'create':
            return [permissions.IsAuthenticated()]
        if self.action in ['update', 'partial_update', 'destroy', 'desactivar']:
            return [permissions.IsAdminUser()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        return ReporteClimatico.objects.filter(activo=True).select_related('usuario').order_by('-fecha_creacion')

    def perform_create(self, serializer):
        verificar_permiso_publicar(self.request.user)
        serializer.save(usuario=self.request.user)

    @action(detail=True, methods=['post', 'patch'])
    def desactivar(self, request, pk=None):
        reporte = self.get_object()
        reporte.activo = False
        reporte.save(update_fields=['activo'])
        return Response({'status': 'Desactivado', 'id': reporte.id})


def api_clasificaciones(request):
    Clasificacion = None
    for model in apps.get_app_config("incidencias").get_models():
        field_names = {f.name for f in model._meta.get_fields()}
        if "nombre_evento" in field_names:
            Clasificacion = model
            break

    if Clasificacion is None:
        return JsonResponse(
            {"error": "Modelo de clasificaciones no encontrado"},
            status=500,
        )

    items = list(
        Clasificacion.objects.all().values(
            "id", "tipo", "nombre_evento", "nivel_riesgo"
        )
    )
    return JsonResponse(
        {
            "csrfToken": get_token(request),
            "clasificaciones": items,
        }
    )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def votar_incidencia(request, pk):
    incidencia = get_object_or_404(Incidencia, pk=pk)
    tipo = request.data.get('tipo')
    if tipo not in ('like', 'dislike'):
        return Response({'detail': 'Tipo de voto inválido.'}, status=status.HTTP_400_BAD_REQUEST)

    voto_existente = VotoIncidencia.objects.filter(usuario=request.user, incidencia=incidencia).first()
    if voto_existente:
        if voto_existente.tipo == tipo:
            voto_existente.delete()
            mi_voto = None
        else:
            voto_existente.tipo = tipo
            voto_existente.save()
            mi_voto = tipo
    else:
        VotoIncidencia.objects.create(usuario=request.user, incidencia=incidencia, tipo=tipo)
        mi_voto = tipo

    return Response({
        'likes_count': incidencia.votos.filter(tipo='like').count(),
        'dislikes_count': incidencia.votos.filter(tipo='dislike').count(),
        'mi_voto': mi_voto
    })


@api_view(['POST'])
@permission_classes([IsAdminUser])
def sancionar_reporte_falso(request, pk):
    incidencia = get_object_or_404(Incidencia, pk=pk)
    autor = incidencia.usuario
    motivo = request.data.get('motivo', '').strip() or 'Publicación de reporte falso verificada por el equipo municipal.'

    incidencia_id = incidencia.id
    username_autor = autor.username if autor else 'Desconocido'
    sanciones_count = 0
    detalle_sancion = "Reporte falso eliminado."

    with transaction.atomic():
        if autor:
            perfil, _ = PerfilSancionUsuario.objects.get_or_create(usuario=autor)
            perfil.aplicar_sancion(motivo=motivo)
            sanciones_count = perfil.sanciones_count
            if perfil.bloqueado_permanente:
                detalle_sancion = "3ª sanción aplicada: acceso revocado permanentemente."
            elif perfil.sanciones_count == 2:
                detalle_sancion = "2ª sanción aplicada: suspensión de 24 horas + advertencia de bloqueo definitivo."
            else:
                detalle_sancion = "1ª sanción aplicada: suspensión de 2 horas."
        incidencia.delete()

    return Response({
        'eliminado_id': incidencia_id,
        'usuario': username_autor,
        'sanciones_count': sanciones_count,
        'detalle': detalle_sancion
    })