# Diseño: venta de ebooks con Stripe en itinnitus.com

Fecha: 2026-06-23
Estado: aprobado para planeación

## Objetivo

Permitir comprar y descargar los ebooks de Carlos directamente desde
itinnitus.com, cobrando con Stripe y entregando el archivo de forma automática y
segura. Hoy las tarjetas de la sección *Libros* solo enlazan a Amazon; este
diseño agrega venta digital directa **sin quitar** los enlaces a Amazon (impreso
y digital conviven).

## Decisiones tomadas

- **Producto:** ebooks (PDF/EPUB). No hay venta de físico ni envíos.
- **Catálogo inicial (3 libros, precio en MXN):**
  - `ain-sof` — AIN SOF — **$58**
  - `hermetismo-lucido` — Hermetismo lúcido — **$63**
  - `tarot-lucido` — Tarot lúcido — **$120**
- **Exclusividad:** ninguno está en KDP Select, por lo que vender el PDF fuera de
  Amazon está permitido.
- **Entrega:** automática (enlace de descarga seguro + correo de respaldo).
- **Arquitectura:** Stripe Checkout (hosted) + Cloudflare Pages Functions.
- **Correo:** Resend (requiere verificar el dominio itinnitus.com en DNS de Cloudflare).
- **Moneda:** MXN. Stripe usa centavos: $58 = `5800`, $63 = `6300`, $120 = `12000`.
- **Modo:** se construye y prueba en **test mode** (claves de prueba ya creadas);
  el cambio a **live** es el último paso.

## Arquitectura

El sitio sigue siendo estático (`index.html`, sin build). Se agrega una carpeta
`functions/` que Cloudflare Pages ejecuta como backend serverless en el mismo
deploy (`wrangler pages deploy ./`). El archivo del ebook vive en un bucket
**R2 privado**; nunca tiene URL pública. Solo se entrega mediante un token
firmado y temporal.

```
Comprador → [Comprar $X] → POST /api/checkout → Stripe Checkout (hosted)
                                                      │ paga (tarjeta)
                       ┌──────────────────────────────┴───────────────┐
              success.html?session_id=…                        webhook (Stripe→/api/webhook)
                       │ GET /api/order                                │ verifica firma
              muestra enlace de descarga                       envía correo Resend con enlace
                       └───────────────→ /api/download?token=… ←───────┘
                                          valida HMAC+expiración, transmite el PDF desde R2
```

### Por qué dos caminos de entrega

- **`/api/order`** (síncrono, en la página de éxito): da descarga **instantánea
  en pantalla** sin depender del timing del webhook. Consulta la sesión a Stripe
  y confirma `payment_status === 'paid'`.
- **webhook** (asíncrono, durable): envía el correo de respaldo y es el registro
  fiable de la venta. Resistente a que el comprador cierre la pestaña.

## Componentes

Cada pieza es pequeña, con un propósito y una interfaz claros.

### `functions/_catalog.js`
Única fuente de verdad del catálogo. Exporta un mapa `bookId → metadatos`:

```js
export const CATALOG = {
  'ain-sof':           { title: 'AIN SOF',           amountMXN: 5800,  r2Key: 'ain-sof.pdf',           filename: 'AIN-SOF.pdf' },
  'hermetismo-lucido': { title: 'Hermetismo lúcido', amountMXN: 6300,  r2Key: 'hermetismo-lucido.pdf', filename: 'Hermetismo-lucido.pdf' },
  'tarot-lucido':      { title: 'Tarot lúcido',      amountMXN: 12000, r2Key: 'tarot-lucido.pdf',      filename: 'Tarot-lucido.pdf' },
}
```

El precio se define aquí (Stripe `price_data` inline), no en el panel de Stripe.
**Depende de:** nada. **Lo consumen:** checkout, order, webhook, download.

### `functions/api/checkout.js` — `POST /api/checkout`
- Entrada: `{ bookId }`.
- Valida `bookId` contra `CATALOG` (rechaza ids desconocidos → 400).
- Crea sesión de Stripe Checkout: `mode: 'payment'`, `currency: 'mxn'`,
  `line_items` con `price_data` (nombre = título, `unit_amount = amountMXN`),
  `metadata.bookId`, `success_url = .../success.html?session_id={CHECKOUT_SESSION_ID}`,
  `cancel_url = .../cancel.html`. Recolecta el email del comprador.
- Salida: `{ url }`. El frontend hace `window.location = url`.
- **Depende de:** `STRIPE_SECRET_KEY`, `_catalog.js`.

### `functions/api/order.js` — `GET /api/order?session_id=…`
- Recupera la sesión de Stripe; si `payment_status === 'paid'`, lee
  `metadata.bookId`, genera el token firmado y devuelve
  `{ title, downloadUrl }`. Si no está pagada → 402/403.
- **Depende de:** `STRIPE_SECRET_KEY`, `DOWNLOAD_SIGNING_SECRET`, `_catalog.js`.

### `functions/api/webhook.js` — `POST /api/webhook`
- Verifica la firma con `stripe.webhooks.constructEventAsync` y
  `STRIPE_WEBHOOK_SECRET` (rechaza llamadas no firmadas → 400).
- En `checkout.session.completed`: genera el token de descarga y envía el correo
  de respaldo vía Resend (título + enlace de descarga). Devuelve 200 rápido.
- **Depende de:** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `DOWNLOAD_SIGNING_SECRET`, `RESEND_API_KEY`, `_catalog.js`.

### `functions/api/download.js` — `GET /api/download?token=…`
- Valida el token: HMAC-SHA256 sobre `bookId|exp`, comparado en tiempo constante;
  rechaza si está expirado o la firma no cuadra (→ 403/410).
- Lee el objeto desde el binding R2 `EBOOKS` (`env.EBOOKS.get(r2Key)`) y lo
  transmite con `Content-Type` y `Content-Disposition: attachment; filename=…`.
- **Depende de:** `DOWNLOAD_SIGNING_SECRET`, binding R2 `EBOOKS`, `_catalog.js`.

### Utilidad de token (`functions/_token.js`)
- `sign(bookId, ttlSeconds)` → `base64url(payload).base64url(hmac)`.
- `verify(token)` → `bookId` o `null`. Usa `crypto.subtle` (Web Crypto), sin
  dependencias de Node. **Lo consumen:** order, webhook, download.

### `success.html` y `cancel.html`
Páginas de retorno con el estilo del sitio. `success.html` lee `session_id` de la
URL, llama a `/api/order` y muestra el botón de descarga (o un mensaje de error
si la sesión no está pagada). `cancel.html` invita a reintentar.

### Frontend (`index.html`)
En cada `bookcard` vendible se agrega un botón **"Comprar ebook · $X"** junto al
"Ver en Amazon →". Un pequeño script hace `POST /api/checkout` con el `bookId` del
botón y redirige a la URL devuelta. Las tarjetas "Próximamente" no cambian.

## Datos y almacenamiento

- **Bucket R2 privado** `itinnitus-ebooks` con los 3 archivos. Subida con
  `wrangler r2 object put`. Carlos provee los PDF/EPUB.
- **Sin base de datos** en v1: el token es stateless (HMAC + expiración).
- Opcional v2: KV `ORDERS` para registrar ventas y limitar nº de descargas.

## Secretos y bindings

Configurados con `wrangler pages secret put …` y en `wrangler.toml`:

| Nombre | Tipo | Uso |
|---|---|---|
| `STRIPE_SECRET_KEY` | secret | crear sesiones, leer sesión, verificar webhook |
| `STRIPE_WEBHOOK_SECRET` | secret | verificar firma del webhook |
| `RESEND_API_KEY` | secret | enviar correo de respaldo |
| `DOWNLOAD_SIGNING_SECRET` | secret | firmar/verificar tokens de descarga |
| `EBOOKS` | binding R2 | leer los archivos privados |

`PUBLIC_BASE_URL` (p.ej. `https://itinnitus.com`) como variable para construir
`success_url`/`cancel_url`/enlaces.

## Manejo de errores

- `bookId` inválido en checkout → 400 con mensaje claro.
- Sesión no pagada en `/api/order` → no se entrega enlace; la página de éxito
  muestra "pago no confirmado, revisa tu correo".
- Firma de webhook inválida → 400, sin efectos secundarios.
- Token de descarga inválido/expirado → 403/410 con instrucción de re-solicitar
  por el enlace del correo (mientras siga vigente) o contacto.
- Fallo de Resend en el webhook → se registra; la descarga en pantalla
  (`/api/order`) sigue funcionando como respaldo principal.

## Pruebas

1. `wrangler pages dev ./` para correr Functions localmente.
2. `stripe listen --forward-to localhost:8788/api/webhook` para el webhook.
3. Compra de prueba con tarjeta `4242 4242 4242 4242`.
4. Verificar: redirección a Checkout → pago → success.html muestra descarga →
   el archivo descargado es correcto → llega el correo de Resend → token expira
   tras el TTL → `bookId` falso o token manipulado son rechazados.
5. Paso final: cambiar claves test → live, deploy, compra real de validación.

## Fuera de alcance (v1)

- Venta de libros físicos / envíos.
- Multi-moneda (solo MXN).
- Cuentas de usuario / biblioteca persistente del comprador.
- Límite de número de descargas (queda como posible v2 con KV).
- Facturación CFDI (se evalúa aparte si se requiere).

## Pasos de implementación (alto nivel)

1. Crear bucket R2 privado y subir los 3 archivos.
2. `functions/_catalog.js` y `functions/_token.js`.
3. `functions/api/checkout.js` + botones en `index.html`.
4. `success.html` / `cancel.html` + `functions/api/order.js`.
5. `functions/api/download.js`.
6. `functions/api/webhook.js` + verificar dominio en Resend.
7. Configurar secretos y binding; pruebas end-to-end en test mode.
8. Cambio a live y validación.
