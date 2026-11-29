from django.db import models
from django.contrib.auth.models import AbstractUser
from django.utils import timezone
from datetime import timedelta
from django.conf import settings


class Usuario(AbstractUser):
    TRANSPORTE_CHOICES = [
        ('driving', 'Vehículo'),
        ('cycling', 'Bicicleta'),
        ('foot', 'Peatonal'),
    ]

    rut = models.CharField(max_length=12, unique=True, null=True, blank=True)
    email = models.EmailField(unique=True)
    foto = models.ImageField(upload_to='perfiles/', null=True, blank=True)
    email_verificado = models.BooleanField(default=False)

    # Datos complementarios en "Mi cuenta"
    nombre_completo = models.CharField(max_length=150, blank=True, default='')
    fecha_nacimiento = models.DateField(null=True, blank=True)
    telefono = models.CharField(max_length=20, blank=True, default='')
    transporte_preferido = models.CharField(max_length=20, choices=TRANSPORTE_CHOICES, default='driving')
    sector_habitual = models.CharField(max_length=100, blank=True, default='')

    def __str__(self):
        return f"{self.username} ({self.rut})"


class ClasificacionRiesgo(models.Model):
    TIPO_CHOICES = [
        ('Persistente', 'Persistente'),
        ('Temporal', 'Temporal'),
        ('Infraestructura', 'Infraestructura'),
        ('Ciclovía', 'Ciclovía'),
        ('Peatonal', 'Peatonal'),
    ]
    RIESGO_CHOICES = [
        ('Motorizado', 'Motorizado'),
        ('Ciclista', 'Ciclista'),
        ('Peatonal', 'Peatonal'),
    ]

    tipo = models.CharField(max_length=30, choices=TIPO_CHOICES, default='Persistente')
    nombre_evento = models.CharField(max_length=120)
    nivel_riesgo = models.CharField(max_length=20, choices=RIESGO_CHOICES, default='Motorizado')
    riesgo_climatico = models.BooleanField(default=False)
    duracion_horas = models.PositiveIntegerField(default=24)
    unidad_responsable = models.CharField(max_length=100, default='Dirección de Obras Municipales (DOM)')

    def save(self, *args, **kwargs):
        if not self.unidad_responsable:
            if self.tipo in ['Temporal'] or 'Semáforo' in self.nombre_evento or 'Accidente' in self.nombre_evento:
                self.unidad_responsable = 'Dirección de Tránsito'
            else:
                self.unidad_responsable = 'Dirección de Obras Municipales (DOM)'
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.tipo} - {self.nombre_evento} ({self.nivel_riesgo})"


class Incidencia(models.Model):
    ESTADO_CHOICES = [
        ('Reportado', 'Reportado'),
        ('Verificado', 'Verificado'),
        ('En Reparación', 'En Reparación'),
        ('Solucionado', 'Solucionado'),
        ('Expirado', 'Expirado'),
    ]

    usuario = models.ForeignKey(Usuario, on_delete=models.CASCADE, related_name='incidencias')
    clasificacion = models.ForeignKey(ClasificacionRiesgo, on_delete=models.PROTECT)
    latitud = models.FloatField()
    longitud = models.FloatField()
    fotografia = models.ImageField(upload_to='incidencias/')
    estado_actual = models.CharField(max_length=20, choices=ESTADO_CHOICES, default='Reportado')
    fecha_creacion = models.DateTimeField(auto_now_add=True)
    fecha_expiracion = models.DateTimeField(null=True, blank=True)

    def save(self, *args, **kwargs):
        if not self.pk and not self.fecha_expiracion and self.clasificacion.tipo == 'Temporal':
            self.fecha_expiracion = timezone.now() + timedelta(hours=self.clasificacion.duracion_horas)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"#{self.id} {self.clasificacion.nombre_evento} - {self.estado_actual}"


class HistorialEstado(models.Model):
    incidencia = models.ForeignKey(Incidencia, on_delete=models.CASCADE, related_name='historial')
    estado = models.CharField(max_length=20)
    funcionario = models.ForeignKey(Usuario, on_delete=models.SET_NULL, null=True, blank=True)
    observacion = models.TextField(blank=True, default='')
    fecha = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-fecha']

class ReporteClimatico(models.Model):
    NIVEL_CHOICES = [
        (1, 'Tipo 1 - Cubre los pies'),
        (2, 'Tipo 2 - Bajo las rodillas'),
        (3, 'Tipo 3 - Sobre las rodillas'),
    ]

    usuario = models.ForeignKey(Usuario, on_delete=models.CASCADE, related_name='reportes_climaticos')
    latitud = models.FloatField()
    longitud = models.FloatField()
    nivel_inundacion = models.PositiveSmallIntegerField(choices=NIVEL_CHOICES, default=1)
    radio_metros = models.PositiveIntegerField(default=35)
    fotografia = models.ImageField(upload_to='inundaciones/')
    precipitacion_mm = models.FloatField(default=0.0)
    activo = models.BooleanField(default=True)
    fecha_creacion = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-fecha_creacion']

    def __str__(self):
        return f"Inundación Tipo {self.nivel_inundacion} ({self.radio_metros}m) - #{self.id}"

class VotoIncidencia(models.Model):
    TIPO_CHOICES = (
        ('like', 'Like'),
        ('dislike', 'Dislike'),
    )
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='votos_incidencias')
    incidencia = models.ForeignKey('Incidencia', on_delete=models.CASCADE, related_name='votos')
    tipo = models.CharField(max_length=10, choices=TIPO_CHOICES)
    fecha = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('usuario', 'incidencia')


class PerfilSancionUsuario(models.Model):
    usuario = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='estado_sancion')
    sanciones_count = models.PositiveIntegerField(default=0)
    suspendido_hasta = models.DateTimeField(null=True, blank=True)
    bloqueado_permanente = models.BooleanField(default=False)
    ultimo_motivo = models.TextField(blank=True, default='')

    def puede_reportar(self):
        if self.bloqueado_permanente:
            return False, "Tu cuenta tiene 3 sanciones acumuladas y se ha revocado permanentemente el acceso para publicar reportes."
        if self.suspendido_hasta and timezone.now() < self.suspendido_hasta:
            restante = self.suspendido_hasta - timezone.now()
            horas = int(restante.total_seconds() // 3600)
            minutos = int((restante.total_seconds() % 3600) // 60)
            aviso_extra = ""
            if self.sanciones_count == 2:
                aviso_extra = " ADVERTENCIA: Esta es tu segunda sanción; si recibes una tercera sanción perderás el acceso a reportar."
            return False, f"No puedes publicar reportes por sanción activa (tiempo restante: {horas}h {minutos}m).{aviso_extra}"
        return True, ""

    def aplicar_sancion(self, motivo="Reporte falso confirmado por la Municipalidad"):
        self.sanciones_count += 1
        self.ultimo_motivo = motivo
        if self.sanciones_count == 1:
            self.suspendido_hasta = timezone.now() + timedelta(hours=2)
        elif self.sanciones_count == 2:
            self.suspendido_hasta = timezone.now() + timedelta(hours=24)
        else:
            self.suspendido_hasta = None
            self.bloqueado_permanente = True
        self.save()