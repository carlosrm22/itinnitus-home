# Monolito: corregir silencio final · 2026-09-10

Solicitud explícita de Carlos: el audio del home itinnitus.com también debe usar la versión de 2:22; el archivo original tenía silencio añadido por error.

- Fuente anterior: assets/music/primates-cosmicos/primates-02.mp3, 214 s. Silencio desde 141.779615 hasta 214 s.
- Archivo reemplazado por edición MP3 192kbps de exactamente 142 s, SHA256 2e09a7c2738434119c1431d6d58a95f8e36e56d47ee40ce712b251c046286596. Audio ignorado por Git como el resto de la biblioteca; conservarlo en checkout de publicación.
- Catálogo referencia ?v=monolito-222, index referencia catálogo versionado, total Primates Cósmicos recalculado a 18:19.
- Respaldo original /home/carlos/Documentos/Repositorios/.itinnitus-deployment-backups/before-monolito-20260911T033602Z. Rollback previo Pages9a28f873-2597-421f-bd79-7d4605ab7c8e.
- Publicado Pages a44ecd82-ac68-45d1-98fc-ea958a6cabed mediante panel autenticado.134archivos (129 assets,3HTML,worker,routes), nombres y hashes de assets comparados con checkout completo: sólo cambia audio Monolito y catálogo. No configuración/bindings/credenciales alterados.
- Functions preservadas, compiladas mediante wrangler pages functions build --outdir (index.js utilizado como dist/_worker.js, no el multipart de --outfile); rutas order/download/checkout y nodejs_compat conservados. Tests 7/7 PASS y endpoints locales/públicos400(order sin datos),403(download sin autorización).
- Verificación pública con Chromium: catálogo versionado, álbum18:19 y HTMLAudioElement.duration===142. Sin push.
