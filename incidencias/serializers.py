import re
from django.contrib.auth import authenticate
from rest_framework import serializers
from .models import (
    Usuario,
    ClasificacionRiesgo,
    Incidencia,
    HistorialEstado,
    ReporteClimatico,
    PerfilSancionUsuario,
)


def validar_complejidad_password(password):
    errores = []
    if len(password) < 8:
        errores.append("La contraseña debe tener una extensión mínima de 8 caracteres.")
    if not any(c.isupper() for c in password):
        errores.append("La contraseña debe contener al menos una letra mayúscula.")
    if not any(c.islower() for c in password):
        errores.append("La contraseña debe contener al menos una letra minúscula.")
    if not any(c.isdigit() for c in password):
        errores.append("La contraseña debe contener al menos un número.")
    if not re.search(r'[^A-Za-z0-9]', password):
        errores.append("La contraseña debe contener al menos un carácter especial (ej. @, #, $, %, !, *).")
    if errores:
        raise serializers.ValidationError(errores)
    return password


class RegistroCiudadanoSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)
    username = serializers.CharField(validators=[])
    rut = serializers.CharField(validators=[])
    email = serializers.EmailField(validators=[])

    class Meta:
        model = Usuario
        fields = ('username', 'rut', 'email', 'password', 'foto')

    def validate_username(self, value):
        username = value.strip()
        if len(username) < 3:
            raise serializers.ValidationError("El nombre de usuario debe tener al menos 3 caracteres.")
        if Usuario.objects.filter(username__iexact=username).exists():
            raise serializers.ValidationError("Este nombre de usuario ya se encuentra utilizado.")
        return username

    def validate_rut(self, value):
        rut = value.strip()
        if '.' in rut or not re.match(r'^\d{7,8}-[\dkK]$', rut):
            raise serializers.ValidationError(
                "El RUT debe ingresarse sin puntos y con guión (ejemplo: 21719411-3 o 21719411-k)."
            )
        rut_normalizado = rut.lower()
        if Usuario.objects.filter(rut__iexact=rut_normalizado).exists():
            raise serializers.ValidationError("Este RUT ya se encuentra registrado.")
        return rut_normalizado

    def validate_email(self, value):
        email = value.strip().lower()
        if Usuario.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("Este correo electrónico ya se encuentra registrado.")
        return email

    def validate_password(self, value):
        return validar_complejidad_password(value)

    def create(self, validated_data):
        password = validated_data.pop('password')
        user = Usuario(**validated_data)
        user.email_verificado = False
        user.set_password(password)
        user.save()
        return user


class LoginCiudadanoSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        identificador = attrs.get('username', '').strip()
        password = attrs.get('password', '')

        user_obj = Usuario.objects.filter(username__iexact=identificador).first()
        if not user_obj and '@' in identificador:
            user_obj = Usuario.objects.filter(email__iexact=identificador).first()

        username_real = user_obj.username if user_obj else identificador
        user = authenticate(username=username_real, password=password)

        if not user:
            raise serializers.ValidationError({"detail": "Usuario o contraseña incorrectos."})

        if not user.email_verificado and not (user.is_staff or user.is_superuser):
            raise serializers.ValidationError({
                "detail": "Aún no has verificado tu correo electrónico. Revisa tu bandeja de entrada y haz clic en el enlace de verificación.",
                "no_verificado": True,
                "email": user.email
            })

        attrs['user'] = user
        return attrs


class NuevaPasswordSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(write_only=True)

    def validate_new_password(self, value):
        return validar_complejidad_password(value)


class PerfilUsuarioSerializer(serializers.ModelSerializer):
    sancion_info = serializers.SerializerMethodField()

    class Meta:
        model = Usuario
        fields = (
            'id', 'username', 'rut', 'email', 'foto', 'is_staff',
            'email_verificado', 'nombre_completo', 'fecha_nacimiento',
            'telefono', 'transporte_preferido', 'sector_habitual',
            'sancion_info',
        )
        read_only_fields = ('id', 'username', 'rut', 'email', 'is_staff', 'email_verificado', 'sancion_info')

    def get_sancion_info(self, obj):
        perfil = getattr(obj, 'estado_sancion', None)
        if not perfil:
            return {
                'sanciones_count': 0,
                'puede_reportar': True,
                'mensaje': '',
                'bloqueado_permanente': False,
            }
        puede, msg = perfil.puede_reportar()
        return {
            'sanciones_count': perfil.sanciones_count,
            'puede_reportar': puede,
            'mensaje': msg,
            'bloqueado_permanente': perfil.bloqueado_permanente,
        }


class ClasificacionRiesgoSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClasificacionRiesgo
        fields = '__all__'


class HistorialEstadoSerializer(serializers.ModelSerializer):
    funcionario_nombre = serializers.SerializerMethodField()

    class Meta:
        model = HistorialEstado
        fields = ('id', 'estado', 'observacion', 'fecha', 'funcionario_nombre')

    def get_funcionario_nombre(self, obj):
        return obj.funcionario.username if obj.funcionario else 'Sistema / Ciudadanía'


class IncidenciaSerializer(serializers.ModelSerializer):
    clasificacion_detalle = ClasificacionRiesgoSerializer(source='clasificacion', read_only=True)
    likes_count = serializers.SerializerMethodField()
    dislikes_count = serializers.SerializerMethodField()
    mi_voto = serializers.SerializerMethodField()
    sospechoso_falso = serializers.SerializerMethodField()

    class Meta:
        model = Incidencia
        fields = (
            'id', 'clasificacion', 'clasificacion_detalle',
            'latitud', 'longitud', 'fotografia',
            'estado_actual', 'fecha_creacion', 'fecha_expiracion',
            'likes_count', 'dislikes_count', 'mi_voto', 'sospechoso_falso',
        )
        read_only_fields = ('estado_actual', 'fecha_creacion', 'fecha_expiracion')

    def get_likes_count(self, obj):
        return obj.votos.filter(tipo='like').count()

    def get_dislikes_count(self, obj):
        return obj.votos.filter(tipo='dislike').count()

    def get_sospechoso_falso(self, obj):
        return obj.votos.filter(tipo='dislike').count() >= 3

    def get_mi_voto(self, obj):
        request = self.context.get('request')
        if request and request.user and request.user.is_authenticated:
            voto = obj.votos.filter(usuario=request.user).first()
            return voto.tipo if voto else None
        return None


class IncidenciaMunicipalSerializer(serializers.ModelSerializer):
    clasificacion_detalle = ClasificacionRiesgoSerializer(source='clasificacion', read_only=True)
    denunciante_auditoria = serializers.SerializerMethodField()
    historial = HistorialEstadoSerializer(many=True, read_only=True)
    likes_count = serializers.SerializerMethodField()
    dislikes_count = serializers.SerializerMethodField()
    sospechoso_falso = serializers.SerializerMethodField()

    class Meta:
        model = Incidencia
        fields = (
            'id', 'clasificacion', 'clasificacion_detalle',
            'latitud', 'longitud', 'fotografia',
            'estado_actual', 'fecha_creacion', 'fecha_expiracion',
            'denunciante_auditoria', 'historial',
            'likes_count', 'dislikes_count', 'sospechoso_falso',
        )

    def get_likes_count(self, obj):
        return obj.votos.filter(tipo='like').count()

    def get_dislikes_count(self, obj):
        return obj.votos.filter(tipo='dislike').count()

    def get_sospechoso_falso(self, obj):
        return obj.votos.filter(tipo='dislike').count() >= 3

    def get_denunciante_auditoria(self, obj):
        perfil = getattr(obj.usuario, 'estado_sancion', None)
        return {
            'username': obj.usuario.username,
            'rut': obj.usuario.rut,
            'email': obj.usuario.email,
            'sanciones_previas': perfil.sanciones_count if perfil else 0,
            'bloqueado_permanente': perfil.bloqueado_permanente if perfil else False,
        }


class ReporteClimaticoSerializer(serializers.ModelSerializer):
    nivel_texto = serializers.CharField(source='get_nivel_inundacion_display', read_only=True)
    usuario_nombre = serializers.CharField(source='usuario.username', read_only=True)

    class Meta:
        model = ReporteClimatico
        fields = (
            'id', 'usuario_nombre', 'latitud', 'longitud',
            'nivel_inundacion', 'nivel_texto', 'radio_metros',
            'fotografia', 'precipitacion_mm', 'activo', 'fecha_creacion'
        )
        read_only_fields = ('activo', 'fecha_creacion')

    def validate_nivel_inundacion(self, value):
        if value not in (1, 2, 3):
            raise serializers.ValidationError("El nivel de inundación debe ser Tipo 1, Tipo 2 o Tipo 3.")
        return value

    def validate_radio_metros(self, value):
        if value < 5 or value > 500:
            raise serializers.ValidationError("El radio estimado debe estar entre 5 y 500 metros.")
        return value