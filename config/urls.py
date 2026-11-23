from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.conf.urls.static import static
from incidencias.views import vista_error_404

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', include('incidencias.urls')),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# Muestra el 404 personalizado en cualquier ruta inexistente incluso con DEBUG = True
urlpatterns += [
    re_path(r'^(?!static/|media/).*$', vista_error_404),
]

handler404 = 'incidencias.views.vista_error_404'