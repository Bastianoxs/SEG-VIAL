# SEG-VIALProyecto Vial Curicó

Aplicación web para el reporte ciudadano de incidencias viales y gestión operativa municipal (DOM y Dirección de Tránsito).

Requisitos

Python 3.11 o superior

pip

Instalación y ejecución local

Clonar el repositorio y entrar a la carpeta del proyecto:

git clone <url-del-repositorio>
cd proyecto_vial


Crear y activar el entorno virtual:

En Windows (PowerShell):

python -m venv venv
.\venv\Scripts\Activate.ps1


En Linux / macOS:

python3 -m venv venv
source venv/bin/activate


Instalar las dependencias:

pip install -r requirements.txt


Aplicar las migraciones de la base de datos:

python manage.py migrate


Crear un usuario administrador (necesario para ingresar al panel municipal):

python manage.py createsuperuser


Cargar el catálogo inicial de incidencias:

python manage.py shell -c "from incidencias.models import ClasificacionRiesgo; datos=[('Persistente','Bache profundo en calzada','Motorizado',False,24),('Persistente','Ciclovía obstruida o dañada','Ciclista',False,24),('Persistente','Vereda rota o hundida','Peatonal',False,24),('Persistente','Semáforo apagado o desincronizado','Motorizado',False,12),('Temporal','Calle inundada por lluvias','Motorizado',True,6),('Temporal','Corte de tránsito / desvío temporal','Motorizado',False,4),('Temporal','Árbol o rama caída en vía','Peatonal',True,6)]; [ClasificacionRiesgo.objects.get_or_create(tipo=t,nombre_evento=n,nivel_riesgo=r,riesgo_climatico=c,duracion_horas=h) for t,n,r,c,h in datos]"


Iniciar el servidor:

python manage.py runserver 0.0.0.0:8000


Rutas principales

App ciudadana: http://127.0.0.1:8000/reportar/

Panel municipal: http://127.0.0.1:8000/municipal/

Administrador Django: http://127.0.0.1:8000/admin/

Pruebas de GPS desde celular

Los navegadores móviles bloquean la geolocalización si se accede por http:// desde una IP local. Para probar el GPS en tiempo real desde un teléfono, abre otra terminal y expón el puerto 8000 mediante un túnel HTTPS:

ssh -R 80:localhost:8000 nokey@localhost.run