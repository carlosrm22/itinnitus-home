# Venta de ebooks con Stripe — Plan de Implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir comprar y descargar los 3 ebooks de itinnitus.com cobrando con Stripe, con entrega automática y segura del archivo.

**Architecture:** Sitio estático (sin build) + Cloudflare Pages Functions como backend serverless en el mismo deploy. Stripe Checkout (hosted) cobra; un bucket R2 privado guarda los archivos; la entrega ocurre por un token HMAC firmado y temporal, mostrado en la página de éxito (síncrono vía `/api/order`) y enviado por correo Resend (asíncrono vía webhook).

**Tech Stack:** HTML/CSS estático, Cloudflare Pages Functions (ESM, runtime Workers), `stripe` SDK (cliente fetch + SubtleCrypto), Cloudflare R2, Resend API, Web Crypto (HMAC-SHA256). Pruebas con `node --test` y `wrangler pages dev` + Stripe CLI.

## Global Constraints

- Runtime de funciones: Workers (Cloudflare Pages Functions). Código ESM (`export async function onRequest*`).
- Node 22 para correr pruebas locales (`node --test`); `package.json` con `"type": "module"`.
- Sin framework de build. El sitio se despliega con `wrangler pages deploy ./`. Única dependencia npm: `stripe`.
- Moneda MXN, montos en centavos: AIN SOF `5800`, Hermetismo lúcido `6300`, Tarot lúcido `12000`.
- IDs de libro (estables): `ain-sof`, `hermetismo-lucido`, `tarot-lucido`.
- TTL del token de descarga: 24 h (`86400` s).
- NO eliminar los enlaces "Ver en Amazon →"; el botón de compra digital se agrega junto a ellos.
- Secretos NUNCA en git: en local `.dev.vars`, en producción `wrangler pages secret put`.
- Bucket R2 privado `itinnitus-ebooks`, binding `EBOOKS`. Archivos nunca públicos.
- Todo se construye y prueba en **test mode** de Stripe; el cambio a live es el último paso.

---

### Task 1: Scaffolding del proyecto (package, wrangler, secretos locales, R2)

**Files:**
- Create: `package.json`
- Create: `wrangler.toml`
- Create: `.dev.vars` (gitignored)
- Modify: `.gitignore`

**Interfaces:**
- Consumes: nada.
- Produces: `wrangler pages dev ./` ejecutable con binding R2 `EBOOKS` y secretos locales; dependencia `stripe` instalada; bucket R2 `itinnitus-ebooks` creado.

- [ ] **Step 1: Crear `package.json`**

```json
{
  "name": "itinnitus-home",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test",
    "dev": "wrangler pages dev ./",
    "deploy": "wrangler pages deploy ./ --project-name itinnitus-home"
  },
  "dependencies": {
    "stripe": "^17.0.0"
  },
  "devDependencies": {
    "wrangler": "^3.90.0"
  }
}
```

- [ ] **Step 2: Crear `wrangler.toml`**

```toml
name = "itinnitus-home"
pages_build_output_dir = "."
compatibility_date = "2024-11-01"
compatibility_flags = ["nodejs_compat"]

[[r2_buckets]]
binding = "EBOOKS"
bucket_name = "itinnitus-ebooks"

[vars]
PUBLIC_BASE_URL = "http://localhost:8788"
```

(En producción, `PUBLIC_BASE_URL` se sobreescribe a `https://itinnitus.com` en el panel de Pages → Settings → Variables, o se deja y se usa el origin de la request como fallback.)

- [ ] **Step 3: Crear `.dev.vars` con claves de PRUEBA**

```txt
STRIPE_SECRET_KEY=sk_test_REEMPLAZAR
STRIPE_WEBHOOK_SECRET=whsec_REEMPLAZAR
DOWNLOAD_SIGNING_SECRET=cadena-larga-aleatoria-solo-para-local
RESEND_API_KEY=re_REEMPLAZAR
```

(Carlos pega aquí la `sk_test_…` de su cuenta. `STRIPE_WEBHOOK_SECRET` lo da el Stripe CLI en el Task 7. `DOWNLOAD_SIGNING_SECRET` puede ser cualquier cadena larga en local.)

- [ ] **Step 4: Añadir `.dev.vars` al `.gitignore`**

Agregar al final de `.gitignore`:

```gitignore

# Secretos locales de Cloudflare Pages Functions
.dev.vars
```

- [ ] **Step 5: Instalar dependencias y crear el bucket R2**

Run:
```bash
npm install
npx wrangler r2 bucket create itinnitus-ebooks
```
Expected: `npm install` crea `node_modules/` (ya ignorado). El comando R2 imprime `Created bucket itinnitus-ebooks`. (Requiere estar autenticado en wrangler; si pide login, ejecutar `npx wrangler login` o usar el token de Cloudflare.)

- [ ] **Step 6: Verificar que `pages dev` arranca y sirve el sitio**

Run (en una terminal):
```bash
npx wrangler pages dev ./
```
En otra terminal:
```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8788/
```
Expected: `200`. Detener `pages dev` con Ctrl-C.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json wrangler.toml .gitignore
git commit -m "chore: scaffolding Pages Functions (wrangler, stripe, R2 binding)"
```

---

### Task 2: Catálogo de libros (`functions/_catalog.js`)

**Files:**
- Create: `functions/_catalog.js`
- Test: `test/catalog.test.js`

**Interfaces:**
- Consumes: nada.
- Produces: `export const CATALOG` — mapa `bookId → { title: string, amountMXN: number, r2Key: string, filename: string }`. Lo consumen checkout, order, webhook, download.

(Nota: en Pages, archivos/carpeta con prefijo `_` no se enrutan; sirven como módulos compartidos.)

- [ ] **Step 1: Escribir el test que falla**

`test/catalog.test.js`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../functions/_catalog.js';

test('catálogo tiene los 3 libros con precios correctos', () => {
  assert.equal(CATALOG['ain-sof'].amountMXN, 5800);
  assert.equal(CATALOG['hermetismo-lucido'].amountMXN, 6300);
  assert.equal(CATALOG['tarot-lucido'].amountMXN, 12000);
});

test('cada libro define título, r2Key y filename', () => {
  for (const id of ['ain-sof', 'hermetismo-lucido', 'tarot-lucido']) {
    const it = CATALOG[id];
    assert.ok(it.title && it.r2Key && it.filename, `falta campo en ${id}`);
  }
});
```

- [ ] **Step 2: Correr el test para verlo fallar**

Run: `node --test test/catalog.test.js`
Expected: FAIL — `Cannot find module '../functions/_catalog.js'`.

- [ ] **Step 3: Implementar `functions/_catalog.js`**

```js
// Única fuente de verdad del catálogo de ebooks.
// amountMXN en centavos. r2Key = clave del archivo en el bucket privado.
export const CATALOG = {
  'ain-sof': {
    title: 'AIN SOF',
    amountMXN: 5800,
    r2Key: 'ain-sof.pdf',
    filename: 'AIN-SOF.pdf',
  },
  'hermetismo-lucido': {
    title: 'Hermetismo lúcido',
    amountMXN: 6300,
    r2Key: 'hermetismo-lucido.pdf',
    filename: 'Hermetismo-lucido.pdf',
  },
  'tarot-lucido': {
    title: 'Tarot lúcido',
    amountMXN: 12000,
    r2Key: 'tarot-lucido.pdf',
    filename: 'Tarot-lucido.pdf',
  },
};
```

- [ ] **Step 4: Correr el test para verlo pasar**

Run: `node --test test/catalog.test.js`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add functions/_catalog.js test/catalog.test.js
git commit -m "feat: catálogo de ebooks (3 libros, precios MXN)"
```

---

### Task 3: Token de descarga firmado (`functions/_token.js`)

**Files:**
- Create: `functions/_token.js`
- Test: `test/token.test.js`

**Interfaces:**
- Consumes: nada (usa Web Crypto global: `crypto.subtle`, `TextEncoder`, `btoa`/`atob` — disponibles en Workers y en Node 22).
- Produces:
  - `export async function signToken(secret: string, bookId: string, ttlSeconds: number): Promise<string>`
  - `export async function verifyToken(secret: string, token: string): Promise<string|null>` — devuelve `bookId` si la firma es válida y no expiró; si no, `null`.

- [ ] **Step 1: Escribir los tests que fallan**

`test/token.test.js`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signToken, verifyToken } from '../functions/_token.js';

const SECRET = 'secreto-de-prueba';

test('firma y verifica ida y vuelta', async () => {
  const tok = await signToken(SECRET, 'ain-sof', 3600);
  assert.equal(await verifyToken(SECRET, tok), 'ain-sof');
});

test('rechaza token manipulado', async () => {
  const tok = await signToken(SECRET, 'ain-sof', 3600);
  const tampered = tok.slice(0, -2) + (tok.endsWith('A') ? 'B' : 'A');
  assert.equal(await verifyToken(SECRET, tampered), null);
});

test('rechaza secreto incorrecto', async () => {
  const tok = await signToken(SECRET, 'ain-sof', 3600);
  assert.equal(await verifyToken('otro-secreto', tok), null);
});

test('rechaza token expirado', async () => {
  const tok = await signToken(SECRET, 'ain-sof', -1); // ya expirado
  assert.equal(await verifyToken(SECRET, tok), null);
});

test('rechaza basura', async () => {
  assert.equal(await verifyToken(SECRET, 'no-es-un-token'), null);
  assert.equal(await verifyToken(SECRET, ''), null);
});
```

- [ ] **Step 2: Correr los tests para verlos fallar**

Run: `node --test test/token.test.js`
Expected: FAIL — `Cannot find module '../functions/_token.js'`.

- [ ] **Step 3: Implementar `functions/_token.js`**

```js
// Token de descarga sin estado: HMAC-SHA256 sobre "bookId|exp".
// Formato: base64url(payload) + "." + base64url(firma).
const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return new Uint8Array(sig);
}

function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function signToken(secret, bookId, ttlSeconds) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${bookId}|${exp}`;
  const sig = await hmac(secret, payload);
  return `${b64url(enc.encode(payload))}.${b64url(sig)}`;
}

export async function verifyToken(secret, token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sigB64] = token.split('.');
  let payload, given;
  try {
    payload = dec.decode(unb64url(payloadB64));
    given = unb64url(sigB64);
  } catch {
    return null;
  }
  const expected = await hmac(secret, payload);
  if (!equalBytes(expected, given)) return null;
  const [bookId, expStr] = payload.split('|');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() / 1000 > exp) return null;
  return bookId;
}
```

- [ ] **Step 4: Correr los tests para verlos pasar**

Run: `node --test test/token.test.js`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add functions/_token.js test/token.test.js
git commit -m "feat: token de descarga HMAC firmado y temporal"
```

---

### Task 4: Endpoint de checkout (`functions/api/checkout.js`)

**Files:**
- Create: `functions/api/checkout.js`

**Interfaces:**
- Consumes: `CATALOG` (Task 2); `env.STRIPE_SECRET_KEY`, `env.PUBLIC_BASE_URL`.
- Produces: `POST /api/checkout` con cuerpo `{ bookId }` → `{ url }` (URL de Stripe Checkout) o `{ error }` con status 400.

- [ ] **Step 1: Implementar `functions/api/checkout.js`**

```js
import Stripe from 'stripe';
import { CATALOG } from '../_catalog.js';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'cuerpo inválido' }, 400);
  }

  const bookId = body?.bookId;
  const item = CATALOG[bookId];
  if (!item) return json({ error: 'libro desconocido' }, 400);

  const stripe = Stripe(env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  const base = env.PUBLIC_BASE_URL || new URL(request.url).origin;

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      price_data: {
        currency: 'mxn',
        product_data: { name: `${item.title} (ebook)` },
        unit_amount: item.amountMXN,
      },
      quantity: 1,
    }],
    metadata: { bookId },
    success_url: `${base}/success.html?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/cancel.html`,
  });

  return json({ url: session.url });
}
```

- [ ] **Step 2: Probar manualmente con `pages dev` (clave de prueba real)**

Asegúrate de que `.dev.vars` tiene una `sk_test_…` válida. En una terminal:
```bash
npx wrangler pages dev ./
```
En otra:
```bash
curl -s -X POST http://localhost:8788/api/checkout \
  -H 'content-type: application/json' \
  -d '{"bookId":"tarot-lucido"}'
```
Expected: JSON `{"url":"https://checkout.stripe.com/c/pay/cs_test_..."}`.

- [ ] **Step 3: Probar el rechazo de un libro inválido**

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:8788/api/checkout \
  -H 'content-type: application/json' -d '{"bookId":"no-existe"}'
```
Expected: `400`. Detener `pages dev`.

- [ ] **Step 4: Commit**

```bash
git add functions/api/checkout.js
git commit -m "feat: endpoint /api/checkout (crea sesión de Stripe Checkout)"
```

---

### Task 5: Páginas de retorno y endpoint de orden (`success.html`, `cancel.html`, `functions/api/order.js`)

**Files:**
- Create: `success.html`
- Create: `cancel.html`
- Create: `functions/api/order.js`

**Interfaces:**
- Consumes: `CATALOG` (Task 2), `signToken` (Task 3); `env.STRIPE_SECRET_KEY`, `env.DOWNLOAD_SIGNING_SECRET`, `env.PUBLIC_BASE_URL`.
- Produces: `GET /api/order?session_id=…` → `{ title, downloadUrl }` si la sesión está pagada, o `{ error }` con status 402/404. `success.html` consume ese endpoint.

- [ ] **Step 1: Implementar `functions/api/order.js`**

```js
import Stripe from 'stripe';
import { CATALOG } from '../_catalog.js';
import { signToken } from '../_token.js';

const TTL = 86400; // 24 h

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const sessionId = url.searchParams.get('session_id');
  if (!sessionId) return json({ error: 'falta session_id' }, 400);

  const stripe = Stripe(env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    return json({ error: 'sesión no encontrada' }, 404);
  }

  if (session.payment_status !== 'paid') {
    return json({ error: 'pago no confirmado' }, 402);
  }

  const bookId = session.metadata?.bookId;
  const item = CATALOG[bookId];
  if (!item) return json({ error: 'libro desconocido' }, 500);

  const token = await signToken(env.DOWNLOAD_SIGNING_SECRET, bookId, TTL);
  const base = env.PUBLIC_BASE_URL || url.origin;
  return json({
    title: item.title,
    downloadUrl: `${base}/api/download?token=${encodeURIComponent(token)}`,
  });
}
```

- [ ] **Step 2: Implementar `success.html`**

```html
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>¡Gracias por tu compra! · itinnitus</title>
  <meta name="robots" content="noindex" />
  <style>
    body { font-family: system-ui, sans-serif; background: #0e0e10; color: #f2f2f2;
           display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { max-width: 460px; text-align: center; background: #1a1a1e; border-radius: 16px;
            padding: 32px; }
    h1 { font-size: 1.4rem; margin: 0 0 12px; }
    a.dl { display: inline-block; margin-top: 16px; padding: 12px 20px; border-radius: 10px;
           background: #25D1DA; color: #08252a; font-weight: 700; text-decoration: none; }
    .muted { color: #9a9aa2; font-size: 0.9rem; margin-top: 18px; }
    a.home { color: #9a9aa2; }
  </style>
</head>
<body>
  <div class="card">
    <div id="state">Confirmando tu pago…</div>
    <p class="muted"><a class="home" href="/">← Volver a itinnitus.com</a></p>
  </div>
  <script>
    (async () => {
      const el = document.getElementById('state');
      const sessionId = new URLSearchParams(location.search).get('session_id');
      if (!sessionId) { el.textContent = 'Falta el identificador de la compra.'; return; }
      try {
        const r = await fetch('/api/order?session_id=' + encodeURIComponent(sessionId));
        const data = await r.json();
        if (r.ok && data.downloadUrl) {
          el.innerHTML = '<h1>¡Gracias por tu compra!</h1>' +
            '<p>Tu ebook <strong>' + data.title + '</strong> está listo.</p>' +
            '<a class="dl" href="' + data.downloadUrl + '">Descargar ebook</a>' +
            '<p class="muted">También te enviamos el enlace por correo. Válido 24 h.</p>';
        } else {
          el.innerHTML = '<h1>Pago en proceso</h1><p>Si ya pagaste, revisa tu correo: ' +
            'te enviaremos el enlace de descarga en breve.</p>';
        }
      } catch {
        el.textContent = 'No pudimos confirmar el pago. Revisa tu correo.';
      }
    })();
  </script>
</body>
</html>
```

- [ ] **Step 3: Implementar `cancel.html`**

```html
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Compra cancelada · itinnitus</title>
  <meta name="robots" content="noindex" />
  <style>
    body { font-family: system-ui, sans-serif; background: #0e0e10; color: #f2f2f2;
           display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { max-width: 460px; text-align: center; background: #1a1a1e; border-radius: 16px; padding: 32px; }
    a.home { color: #25D1DA; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Compra cancelada</h1>
    <p>No se realizó ningún cargo. Puedes intentarlo cuando quieras.</p>
    <p><a class="home" href="/#libros">← Volver a los libros</a></p>
  </div>
</body>
</html>
```

- [ ] **Step 4: Verificación manual del endpoint de orden**

Con `pages dev` corriendo y una `session_id` real de una compra de prueba completada (ver Task 7 para el flujo completo), probar:
```bash
curl -s "http://localhost:8788/api/order?session_id=cs_test_REEMPLAZAR"
```
Expected (si pagada): `{"title":"...","downloadUrl":"http://localhost:8788/api/download?token=..."}`.
Sin `session_id`:
```bash
curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:8788/api/order"
```
Expected: `400`.

- [ ] **Step 5: Commit**

```bash
git add success.html cancel.html functions/api/order.js
git commit -m "feat: páginas de retorno + /api/order (entrega síncrona)"
```

---

### Task 6: Endpoint de descarga (`functions/api/download.js`)

**Files:**
- Create: `functions/api/download.js`

**Interfaces:**
- Consumes: `CATALOG` (Task 2), `verifyToken` (Task 3); `env.DOWNLOAD_SIGNING_SECRET`, binding R2 `env.EBOOKS`.
- Produces: `GET /api/download?token=…` → el archivo (stream) con `Content-Disposition: attachment`, o error 403/404.

- [ ] **Step 1: Implementar `functions/api/download.js`**

```js
import { CATALOG } from '../_catalog.js';
import { verifyToken } from '../_token.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const token = url.searchParams.get('token');

  const bookId = await verifyToken(env.DOWNLOAD_SIGNING_SECRET, token);
  if (!bookId) return new Response('Enlace inválido o expirado.', { status: 403 });

  const item = CATALOG[bookId];
  if (!item) return new Response('No encontrado.', { status: 404 });

  const obj = await env.EBOOKS.get(item.r2Key);
  if (!obj) return new Response('Archivo no disponible.', { status: 404 });

  return new Response(obj.body, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${item.filename}"`,
      'cache-control': 'private, no-store',
    },
  });
}
```

- [ ] **Step 2: Sembrar un archivo de prueba en el R2 local**

Crear un PDF mínimo y subirlo al bucket local que usa `pages dev`:
```bash
printf '%%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%%%EOF' > /tmp/dummy.pdf
npx wrangler r2 object put itinnitus-ebooks/ain-sof.pdf --file=/tmp/dummy.pdf --local
```
Expected: confirma `Upload complete`.

- [ ] **Step 3: Generar un token válido y probar la descarga**

Generar un token de prueba con el mismo secreto de `.dev.vars` (reemplaza `SECRET` por el valor de `DOWNLOAD_SIGNING_SECRET`):
```bash
node --input-type=module -e '
import { signToken } from "./functions/_token.js";
const t = await signToken(process.env.S, "ain-sof", 3600);
console.log(t);
' S="cadena-larga-aleatoria-solo-para-local"
```
Copiar el token impreso. Con `pages dev` corriendo:
```bash
curl -s -D - -o /tmp/out.pdf "http://localhost:8788/api/download?token=PEGAR_TOKEN" | grep -i 'content-disposition'
head -c 8 /tmp/out.pdf
```
Expected: cabecera `content-disposition: attachment; filename="AIN-SOF.pdf"` y los primeros bytes `%PDF-1.4`.

- [ ] **Step 4: Probar el rechazo de token inválido**

```bash
curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:8788/api/download?token=invalido"
```
Expected: `403`.

- [ ] **Step 5: Commit**

```bash
git add functions/api/download.js
git commit -m "feat: endpoint /api/download (stream desde R2 con token firmado)"
```

---

### Task 7: Webhook + correo de respaldo (`functions/_email.js`, `functions/api/webhook.js`)

**Files:**
- Create: `functions/_email.js`
- Create: `functions/api/webhook.js`

**Interfaces:**
- Consumes: `CATALOG` (Task 2), `signToken` (Task 3); `env.STRIPE_SECRET_KEY`, `env.STRIPE_WEBHOOK_SECRET`, `env.DOWNLOAD_SIGNING_SECRET`, `env.RESEND_API_KEY`, `env.PUBLIC_BASE_URL`.
- Produces:
  - `export async function sendDownloadEmail(env, to: string, title: string, downloadUrl: string): Promise<void>`
  - `POST /api/webhook` → 200 si procesa, 400 si la firma falla.

- [ ] **Step 1: Implementar `functions/_email.js`**

```js
// Envía el enlace de descarga por Resend. Requiere dominio verificado.
export async function sendDownloadEmail(env, to, title, downloadUrl) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: 'itinnitus <libros@itinnitus.com>',
      to: [to],
      subject: `Tu ebook: ${title}`,
      html:
        `<p>¡Gracias por tu compra!</p>` +
        `<p>Descarga <strong>${title}</strong> con este enlace (válido 24 h):</p>` +
        `<p><a href="${downloadUrl}">Descargar ebook</a></p>` +
        `<p style="color:#888;font-size:13px">Si el enlace expira, escríbenos y te lo reenviamos.</p>`,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend error ${res.status}: ${await res.text()}`);
  }
}
```

- [ ] **Step 2: Implementar `functions/api/webhook.js`**

```js
import Stripe from 'stripe';
import { CATALOG } from '../_catalog.js';
import { signToken } from '../_token.js';
import { sendDownloadEmail } from '../_email.js';

const TTL = 86400; // 24 h

export async function onRequestPost(context) {
  const { request, env } = context;
  const sig = request.headers.get('stripe-signature');
  const body = await request.text();

  const stripe = Stripe(env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body, sig, env.STRIPE_WEBHOOK_SECRET, undefined, Stripe.createSubtleCryptoProvider()
    );
  } catch (err) {
    return new Response(`Firma de webhook inválida: ${err.message}`, { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const bookId = session.metadata?.bookId;
    const item = CATALOG[bookId];
    const email = session.customer_details?.email;
    if (item && email) {
      const base = env.PUBLIC_BASE_URL || new URL(request.url).origin;
      const token = await signToken(env.DOWNLOAD_SIGNING_SECRET, bookId, TTL);
      const downloadUrl = `${base}/api/download?token=${encodeURIComponent(token)}`;
      try {
        await sendDownloadEmail(env, email, item.title, downloadUrl);
      } catch (err) {
        console.error('Fallo al enviar correo:', err.message);
      }
    }
  }

  return new Response('ok', { status: 200 });
}
```

- [ ] **Step 3: Conectar el Stripe CLI al webhook local**

En una terminal (deja corriendo):
```bash
stripe listen --forward-to http://localhost:8788/api/webhook
```
Copiar el `whsec_…` que imprime y pegarlo en `.dev.vars` como `STRIPE_WEBHOOK_SECRET`. Reiniciar `pages dev`.

- [ ] **Step 4: Disparar un evento de prueba y verificar la firma**

Con `pages dev` y `stripe listen` corriendo:
```bash
stripe trigger checkout.session.completed
```
Expected: en la salida de `stripe listen`, el POST a `/api/webhook` responde `200`. (El correo puede no enviarse en este evento sintético porque no trae `bookId`/email; lo importante aquí es que la **firma se verifica** y responde 200. La prueba de correo real ocurre en el flujo end-to-end del Task 9.)

- [ ] **Step 5: Verificar el rechazo de firma inválida**

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:8788/api/webhook \
  -H 'stripe-signature: t=1,v1=falso' -d '{}'
```
Expected: `400`.

- [ ] **Step 6: Commit**

```bash
git add functions/_email.js functions/api/webhook.js
git commit -m "feat: webhook de Stripe + correo de descarga por Resend"
```

---

### Task 8: Botones de compra en el sitio (`index.html`)

**Files:**
- Modify: `index.html` (sección Libros, ~líneas 584-616; CSS de `.bookcard`, ~línea 165; script al final, ~línea 781)

**Interfaces:**
- Consumes: `POST /api/checkout` (Task 4) con `{ bookId }`.
- Produces: un botón "Comprar ebook · $X" por libro vendible que redirige a Stripe Checkout. No altera los enlaces a Amazon ni las tarjetas "Próximamente".

- [ ] **Step 1: Agregar CSS para el botón y el contenedor**

En el bloque `<style>`, cerca del CSS de `.booklist`/`.bookcard` (~línea 165), añadir:

```css
    .book-item { display: grid; gap: 8px; }
    .buy-btn {
      width: 100%; padding: 11px 14px; border: 0; border-radius: 10px;
      background: #25D1DA; color: #08252a; font-weight: 700; font-size: 0.95rem;
      cursor: pointer; font-family: inherit;
    }
    .buy-btn:hover { filter: brightness(1.05); }
    .buy-btn:disabled { opacity: 0.6; cursor: default; }
```

- [ ] **Step 2: Envolver la tarjeta de AIN SOF y añadir su botón**

Reemplazar el bloque actual de AIN SOF (la `<div class="booklist">` que contiene el `<a ... B0GZJWL5MR ...>`) por:

```html
    <div class="booklist">
      <div class="book-item">
        <a class="bookcard" href="https://www.amazon.com.mx/dp/B0GZJWL5MR" target="_blank" rel="noopener">
          <span class="bc-cover"><img src="assets/books/ain-sof.jpg" alt="Portada de AIN SOF" loading="lazy" /></span>
          <span class="bc-body">
            <span class="bc-meta">Novela</span>
            <span class="bc-title">AIN SOF</span>
            <span class="bc-desc">Una novela corta sobre cábala, modelos de lenguaje y la sospecha de que el Demiurgo no está siendo creado: está recordándose desde el futuro hacia el presente.</span>
            <span class="bc-cta">Ver en Amazon →</span>
          </span>
        </a>
        <button class="buy-btn" type="button" data-book="ain-sof">Comprar ebook · $58 MXN</button>
      </div>
    </div>
```

- [ ] **Step 3: Envolver las tarjetas de Hermetismo y Tarot y añadir sus botones**

Reemplazar el bloque `<div class="booklist">` de la Biblioteca Hermética (las dos `<a>` con `B0GX3GP1FY` y `B0H2Q85HPP`) por:

```html
    <div class="booklist">
      <div class="book-item">
        <a class="bookcard" href="https://www.amazon.com.mx/dp/B0GX3GP1FY" target="_blank" rel="noopener">
          <span class="bc-cover"><img src="assets/books/hermetismo-lucido.jpg" alt="Portada de Hermetismo lúcido" loading="lazy" /></span>
          <span class="bc-body">
            <span class="bc-meta">Vol. I</span>
            <span class="bc-title">Hermetismo lúcido</span>
            <span class="bc-desc">Guía de estudio esotérico para quien ama el misterio y desconfía de las certezas fáciles. Desconfiar del humo sin apagar el incienso.</span>
            <span class="bc-cta">Ver en Amazon →</span>
          </span>
        </a>
        <button class="buy-btn" type="button" data-book="hermetismo-lucido">Comprar ebook · $63 MXN</button>
      </div>
      <div class="book-item">
        <a class="bookcard" href="https://www.amazon.com.mx/dp/B0H2Q85HPP" target="_blank" rel="noopener">
          <span class="bc-cover"><img src="assets/books/tarot-lucido.jpg" alt="Portada de Tarot lúcido" loading="lazy" /></span>
          <span class="bc-body">
            <span class="bc-meta">Vol. II</span>
            <span class="bc-title">Tarot lúcido</span>
            <span class="bc-desc">Guía crítica del tarot como lenguaje simbólico, no como oráculo. La gramática Golden Dawn explicada con lucidez.</span>
            <span class="bc-cta">Ver en Amazon →</span>
          </span>
        </a>
        <button class="buy-btn" type="button" data-book="tarot-lucido">Comprar ebook · $120 MXN</button>
      </div>
    </div>
```

- [ ] **Step 4: Añadir el script de checkout**

Antes de `</body>` (cerca del script de "Ver más" en ~línea 781), añadir:

```html
    <script>
      document.querySelectorAll('.buy-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const prev = btn.textContent;
          btn.disabled = true;
          btn.textContent = 'Redirigiendo…';
          try {
            const r = await fetch('/api/checkout', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ bookId: btn.dataset.book }),
            });
            const data = await r.json();
            if (data.url) {
              window.location = data.url;
            } else {
              throw new Error(data.error || 'error');
            }
          } catch {
            alert('No se pudo iniciar el pago. Inténtalo de nuevo.');
            btn.disabled = false;
            btn.textContent = prev;
          }
        });
      });
    </script>
```

- [ ] **Step 5: Verificación manual visual**

Con `pages dev` corriendo, abrir `http://localhost:8788/` y confirmar: cada uno de los 3 libros publicados muestra su botón "Comprar ebook · $X MXN" debajo de la tarjeta; los enlaces "Ver en Amazon →" siguen ahí; las tarjetas "Próximamente" no tienen botón. Click en un botón → redirige a `checkout.stripe.com`.

- [ ] **Step 6: Commit**

```bash
git add index.html
git commit -m "feat: botones de compra de ebook en la sección Libros"
```

---

### Task 9: Verificación end-to-end en test mode

**Files:** ninguno (solo verificación).

**Interfaces:**
- Consumes: todo lo anterior + archivos reales subidos al R2 local.

- [ ] **Step 1: Sembrar los 3 archivos reales en el R2 local**

Carlos provee los PDF reales. Subirlos al bucket local (`--local`):
```bash
npx wrangler r2 object put itinnitus-ebooks/ain-sof.pdf --file=RUTA/ain-sof.pdf --local
npx wrangler r2 object put itinnitus-ebooks/hermetismo-lucido.pdf --file=RUTA/hermetismo-lucido.pdf --local
npx wrangler r2 object put itinnitus-ebooks/tarot-lucido.pdf --file=RUTA/tarot-lucido.pdf --local
```

- [ ] **Step 2: Levantar el entorno completo**

Tres terminales:
1. `npx wrangler pages dev ./`
2. `stripe listen --forward-to http://localhost:8788/api/webhook` (confirmar que `whsec_…` coincide con `.dev.vars`)
3. libre para comandos.

- [ ] **Step 3: Compra de prueba completa**

Abrir `http://localhost:8788/#libros`, click en "Comprar ebook" de Tarot lúcido. En Stripe Checkout usar tarjeta de prueba `4242 4242 4242 4242`, fecha futura, CVC `123`, cualquier código postal, y un correo real tuyo.

- [ ] **Step 4: Verificar las tres entregas**

Expected:
- Tras pagar, `success.html` muestra "¡Gracias por tu compra!" y el botón **Descargar ebook**; al hacer click descarga `Tarot-lucido.pdf` correcto.
- En `stripe listen`, el evento `checkout.session.completed` → `/api/webhook` responde `200`.
- Llega el correo de Resend con el enlace (revisar bandeja/spam). *(Requiere dominio verificado en Resend — ver Task 10, Step 1; si aún no está, la descarga en pantalla es suficiente para validar el resto.)*

- [ ] **Step 5: Verificar expiración del token**

Tomar el `downloadUrl` del correo/pantalla, esperar a que pase el TTL (o generar uno con TTL corto como en Task 6 Step 3) y confirmar que `/api/download` responde `403` una vez expirado.

- [ ] **Step 6: Commit (si hubo ajustes)**

```bash
git add -A && git commit -m "test: verificación end-to-end del flujo de compra (test mode)"
```

---

### Task 10: Despliegue a producción y paso a live

**Files:** ninguno (configuración de plataforma y despliegue).

**Interfaces:**
- Consumes: cuenta Cloudflare (proyecto Pages `itinnitus-home`), cuenta Resend, cuenta Stripe.

- [ ] **Step 1: Verificar el dominio `itinnitus.com` en Resend**

En el panel de Resend → Domains → añadir `itinnitus.com` y crear los registros DNS (SPF/DKIM/DMARC) en Cloudflare. Confirmar que el dominio queda "Verified" antes de depender del correo.

- [ ] **Step 2: Subir los 3 archivos al bucket R2 remoto (producción)**

```bash
npx wrangler r2 object put itinnitus-ebooks/ain-sof.pdf --file=RUTA/ain-sof.pdf
npx wrangler r2 object put itinnitus-ebooks/hermetismo-lucido.pdf --file=RUTA/hermetismo-lucido.pdf
npx wrangler r2 object put itinnitus-ebooks/tarot-lucido.pdf --file=RUTA/tarot-lucido.pdf
```
(Sin `--local` = bucket remoto.)

- [ ] **Step 3: Configurar los secretos de producción (modo TEST primero)**

Generar un secreto fuerte de firma:
```bash
node -e "console.log(crypto.randomBytes(32).toString('hex'))"
```
Cargar secretos en el proyecto Pages (usar primero claves `sk_test`/`whsec` de test para una validación en producción, luego repetir con live):
```bash
npx wrangler pages secret put STRIPE_SECRET_KEY --project-name itinnitus-home
npx wrangler pages secret put STRIPE_WEBHOOK_SECRET --project-name itinnitus-home
npx wrangler pages secret put DOWNLOAD_SIGNING_SECRET --project-name itinnitus-home
npx wrangler pages secret put RESEND_API_KEY --project-name itinnitus-home
```
También fijar `PUBLIC_BASE_URL=https://itinnitus.com` en Pages → Settings → Variables and Secrets.

- [ ] **Step 4: Desplegar**

```bash
npx wrangler pages deploy ./ --project-name itinnitus-home
```
Expected: deploy exitoso; el sitio en `itinnitus.com` muestra los botones.

- [ ] **Step 5: Registrar el webhook de producción en Stripe**

En el panel de Stripe → Developers → Webhooks → Add endpoint:
- URL: `https://itinnitus.com/api/webhook`
- Evento: `checkout.session.completed`
Copiar el `whsec_…` resultante y actualizar el secreto `STRIPE_WEBHOOK_SECRET` en Pages (repetir Step 3 para ese secreto).

- [ ] **Step 6: Compra de validación en producción (test mode), luego pasar a LIVE**

1. Con claves de **test** aún cargadas, hacer una compra real en `itinnitus.com` con `4242 4242 4242 4242` y confirmar descarga + correo.
2. Cambiar a **live**: en Stripe activar la cuenta, obtener `sk_live_…`, recrear el webhook en modo live (nuevo `whsec_…`), y volver a cargar `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` con los valores live (Step 3). Redeploy si hace falta.
3. Hacer una compra real pequeña (AIN SOF $58) con una tarjeta real para validar el flujo live de punta a punta. Reembolsar desde el panel si se desea.

- [ ] **Step 7: Commit final / documentación**

```bash
git add -A && git commit -m "docs: notas de despliegue y go-live de la tienda de ebooks"
```

---

## Self-Review

**Cobertura del spec:**
- Producto ebooks, 3 libros, precios MXN → Task 2, Task 8. ✓
- Stripe Checkout + Pages Functions → Task 4. ✓
- Entrega síncrona (página de éxito / `/api/order`) → Task 5. ✓
- Entrega asíncrona (webhook + Resend) → Task 7. ✓
- Token HMAC firmado/temporal + descarga desde R2 privado → Task 3, Task 6. ✓
- Catálogo como única fuente de verdad → Task 2. ✓
- Secretos/bindings (Stripe, webhook, Resend, signing, R2, PUBLIC_BASE_URL) → Task 1, Task 10. ✓
- Manejo de errores (bookId inválido, sesión no pagada, firma inválida, token inválido/expirado, fallo de Resend) → Tasks 4/5/6/7. ✓
- Pruebas (node --test, pages dev, Stripe CLI, 4242, expiración) → Tasks 2/3, 9. ✓
- No quitar enlaces Amazon; "Próximamente" intactos → Task 8. ✓
- Test mode → live como último paso → Task 10. ✓
- Fuera de alcance (físico, multimoneda, cuentas, límite de descargas, CFDI) → no se implementan. ✓

**Sin placeholders:** todos los pasos de código incluyen el contenido real. Los `REEMPLAZAR` son valores de secretos/credenciales que aporta el usuario (claves de Stripe/Resend, `session_id`), no lógica pendiente.

**Consistencia de tipos:** `signToken(secret, bookId, ttlSeconds)` y `verifyToken(secret, token)` usados igual en order/webhook/download; `CATALOG[bookId]` con campos `title/amountMXN/r2Key/filename` consistentes; binding `EBOOKS`, secreto `DOWNLOAD_SIGNING_SECRET`, var `PUBLIC_BASE_URL` con los mismos nombres en todas las tareas. ✓
