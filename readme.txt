## 1. Clonar y preparar el backend Django

```bash
git clone [https://github.com/Bastianoxs/SEG-VIAL.git](https://github.com/Bastianoxs/SEG-VIAL.git)
cd SEG-VIAL

## 2. Crear t activar entrono
Windows:
python -m venv venv
.\venv\Scripts\Activate.ps1

Linux:
python3 -m venv venv
source venv/bin/activate

## 3. descargar dependencias
pip install -r requirements.txt

## 4 aplicar migraciones
python manage.py makemigrations
python manage.py migrate

## 5. crear superusuario
python manage.py createsuperuser

## 6. iniciar django
python manage.py runserver 0.0.0.0:8000

## 7. Abrir tunnel cloudflare en una terminal
cloudflared tunnel --url [http://127.0.0.1:8000](http://127.0.0.1:8000)

## 8. dentro de la aplicacion cambiar url de servidor/tuner
https://<subdominio>.trycloudflare.com

o 

## 9. url fija 
cd mobile_app
## pegar url de cloudflare al inicio de los js dentro de www/js/
npx cap sync android
## moverse a andorid
cd andorid
## aplicar cambios al apk
.\gradlew assembleDebug  

## descargar la apk con las modificaciones
