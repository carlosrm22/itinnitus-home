# itinnitus-home

Landing "link-in-bio" para [itinnitus.com](https://itinnitus.com) — una página
estática con los enlaces de Carlos Alfonso Romero Muñoz (GitHub y libros).

## Estructura
- `index.html` — la página completa (HTML + CSS embebido, sin dependencias ni build).
- `assets/logo.svg` — logo tricolor de itinnitus.
- `assets/planck/planck-games-play-v1.webp` — acuarela aprobada de Planck para la
  tarjeta destacada de PlanckGames (70 KB). Copia exacta de la ilustración pública
  `planck-2048-play-v1.webp` del proyecto Planck Games; no contiene fotos originales.

## Editar
Todo vive en `index.html`. Para añadir un enlace, copia un bloque `<a class="link ...">`
dentro de la `<nav class="links">` correspondiente. Los acentos de color disponibles son
`accent-blue`, `accent-red` y `accent-yellow`.

> **Pendiente:** reemplazar los `href="#"` de la sección *Libros* por las URLs reales
> de Amazon (`https://www.amazon.com/dp/ASIN`) o la página de Author Central.

## Vista previa local
```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

## PlanckGames destacado

La primera tarjeta de **Novedades** enlaza a `https://planckgames.itinnitus.com`,
con los cinco juegos disponibles y una invitación grande a jugar. Se abre en otra
pestaña para conservar la página y su reproductor. El acceso **Jugar con Planck**
de la navegación lleva a esa tarjeta. La mascota animada original es independiente
y no se reemplaza. El enlace no necesita JavaScript ni dependencias nuevas.

## Deploy (Cloudflare Pages)

Publicar únicamente un directorio de archivos públicos, nunca la raíz del repo:
`wrangler.toml` apunta a `dist/`; `functions/` queda fuera y Wrangler empaqueta las
Pages Functions por separado desde la raíz del proyecto.

**Antes de publicar desde un worktree nuevo:** los audios de `assets/music/` son
ignorados por Git y no se copian al crear el worktree. Usar sólo los archivos
versionados eliminaría esos audios del nuevo despliegue. Integrar primero los
cambios en el checkout de publicación que ya conserva todos los assets públicos,
o preparar un directorio temporal copiando su carpeta `assets/` completa y
superponiendo únicamente los nuevos archivos revisados. No copiar archivos de
configuración, variables locales, documentación ni `functions/` a los estáticos.

Desde el checkout completo, con todos los audios presentes:

```bash
bash scripts/build-dist.sh
npx wrangler pages deploy dist --project-name itinnitus-home --branch main
```

Conservar el deployment anterior para reversión y comprobar después la portada,
la nueva imagen, un audio de cada álbum, los enlaces y las rutas de las Functions.
El proyecto existente ya tiene `itinnitus.com` configurado; no recrearlo ni
modificar sus dominios, bindings o secretos para actualizar la portada.

### Publicación PlanckGames · 2026-09-06

Tarjeta y navegación publicadas en https://9a28f873.itinnitus-home.pages.dev y
https://itinnitus.com, build ee043a2. El nombre visible del quinto juego es
Planckgammon, conservando su ruta de juego. Sólo se subieron HTML y la nueva copia
del WebP público aprobado; 130 archivos reutilizados. Functions compiladas con su
configuración existente, sin cambios a endpoints, bindings, música ni credenciales.

Verificación: siete tests y seis tamaños/temas locales; 132 archivos públicos
preparados con hashes de assets iguales a la fuente completa, incluidos los audios
ignorados por Git. Página pública, título de tarjeta, enlace y WebP SHA-256 verificados
por HTTPS. Captura pública /tmp/itinnitus-planckgames-qa/public-home.png.

Rollback público anterior: 2a3fca62-6974-4c73-bef1-4b5954bf064f en el historial Pages.
Artefactos previos intactos en
/home/carlos/Documentos/Repositorios/.itinnitus-deployment-backups/before-planck-20260907T000053Z.
