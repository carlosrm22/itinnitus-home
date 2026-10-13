# Novedad Guitarra con Planck — 13 de octubre de 2026

Publicado https://itinnitus.com/#guitarra con enlace a https://guitarra.itinnitus.com.
Pages: https://dbbd2ac3.itinnitus-home.pages.dev. Commit de contenido: 3f03d96.

Cambios: nueva tarjeta en Novedades y arte optimizado `assets/planck/planck-guitarra-v1.webp`. Se mantienen la tarjeta de ukulele, las demás secciones y todas las Functions/bindings.

Verificado:

- 7/7 pruebas existentes.
- 131 assets del directorio fuente copiados y comparados byte a byte, incluyendo audios ignorados por Git.
- Navegador 390/1280 px: arte visible, sin overflow ni errores JavaScript.
- Producción: ambas tarjetas presentes; imagen cargada y clic real abre Guitarra con Planck en otra pestaña.
- Cloudflare subió sólo dos archivos nuevos y reutilizó 132.

Rollback: despliegue anterior https://f7f48813.itinnitus-home.pages.dev; `index-before-guitarra.html` preserva el HTML anterior. Dist previo conservado fuera del directorio público en `../.itinnitus-deployment-backups/before-guitar-20261013-134051`.

Publicación por Wrangler OAuth existente sin leer/cambiar secretos. No push de Git. Documentos y copias de seguridad no se incluyeron como assets públicos; se desplegó sólo `dist/`.
