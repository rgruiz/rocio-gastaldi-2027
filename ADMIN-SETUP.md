# Guía de configuración — Panel Admin (`/admin/`) y Preview (`develop` → `main`)

Esta guía explica cómo dejar funcionando el sitio en **Cloudflare Workers & Pages** (formato actual **Workers con Static Assets**, con costo **US$ 0/mes** de hosting) y el panel privado `/admin/` para que Rocío actualice su portfolio por chat IA.

---

## 1. Conectar el repositorio a Cloudflare (Workers & Pages)

1. Entrar a [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Compute → Workers & Pages → Create application**.
2. Elegir conectar el repositorio Git `rgruiz/rocio-gastaldi-2027` (o **Import a repository**).
3. En la configuración de **Build**:
   - **Project name:** `rocio-gastaldi` (queda `rocio-gastaldi.<tu-subdominio>.workers.dev`).
   - **Production branch:** `main`.
   - **Build command:** *(vacío)* — los HTML, CSS y WebP ya vienen compilados en el repo.
   - **Deploy command:** `npx wrangler deploy` *(Cloudflare suele prellenar `npx wrangler deploy`; lee automáticamente `wrangler.jsonc`, `worker.js` y `.assetsignore`)*.
4. En **Settings → Build → Branch control** (o **Builds**), asegurarse de que las **Preview URLs / Branch builds** estén activadas para `develop`.
   - En la pestaña **Deployments** vas a ver cada deploy de `main` (Production) y de `develop` (Preview), con su URL exacta (`https://develop-rocio-gastaldi.<tu-subdominio>.workers.dev` o similar según tu cuenta).
5. Para conectar el dominio propio (`rociogastaldi.com`), ir a **`rocio-gastaldi` → Domains → + Add Domain** y seguir los pasos DNS (SSL automático y gratuito).

---

## 2. Crear el token de GitHub (`GITHUB_TOKEN`)

1. Ir a **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Configurar:
   - **Token name:** `rocio-gastaldi-admin`
   - **Repository access:** **Only select repositories** → `rgruiz/rocio-gastaldi-2027`
   - **Repository permissions:**
     - **Contents:** Read and write *(para leer/guardar `content/*.json`, imágenes y combinar `develop` → `main`)*
     - **Actions:** Read-only *(para ver si la preview de `develop` terminó de compilar)*
3. Copiar el token generado.

---

## 3. Crear la clave de Gemini (`GEMINI_API_KEY`)

1. Ir a [Google AI Studio](https://aistudio.google.com/apikey) con tu cuenta de Google.
2. Hacer clic en **Create API key**, crear/seleccionar un proyecto de Google Cloud (ej. `rocio-gastaldi-admin`) y copiar la clave.
   - Con el **Free Tier** el costo es **US$ 0** (límites de uso diario más que suficientes para actualizaciones de portfolio).
   - Si más adelante preferís privacidad total (sin entrenamiento) y límites altos, podés asociar facturación en Google Cloud (~US$ 0.01–0.02 por actualización con `gemini-2.5-flash`).

---

## 4. Configurar variables de entorno en Cloudflare

En **`rocio-gastaldi` → Settings → Variables and Secrets** agregar (marcando como **Secret** las claves privadas; si tu vista separa Production/Preview, cargarlas en ambos):

| Variable | Tipo | Valor |
|---|---|---|
| `ADMIN_PASSWORD` | Secret | Contraseña que usará Rocío para entrar a `/admin/` |
| `SESSION_SECRET` | Secret | Cadena aleatoria larga (ej. salida de `openssl rand -hex 32`) |
| `GITHUB_TOKEN` | Secret | El token Fine-grained de GitHub del paso 2 |
| `GEMINI_API_KEY` | Secret | La API key de Google AI Studio del paso 3 |
| `GITHUB_OWNER` | Text | `rgruiz` |
| `GITHUB_REPO` | Text | `rocio-gastaldi-2027` |
| `GEMINI_MODEL` | Text | `gemini-2.5-flash` *(opcional; ese es el default)* |
| `PREVIEW_URL` | Text | URL exacta de preview de `develop` que muestra **Deployments** (ej. `https://develop-rocio-gastaldi.<subdominio>.workers.dev`) |
| `PROD_URL` | Text | `https://rociogastaldi.com` |

*(Nota: tras guardar variables nuevas, hacer clic en **Deploy** / redeploy para que la versión activa tome las variables).*

---

## 5. Proteger la rama `main` en GitHub (recomendado)

En **GitHub → Settings → Branches → Branch protection rules** para `main`:
- Activar **Require status checks to pass before merging** y seleccionar el check `verify` (de `.github/workflows/verify.yml`).

---

## 6. Cómo lo usa Rocío

1. Entra a `https://rociogastaldi.com/admin/` (o en la URL de preview `.../admin/`) e ingresa con `ADMIN_PASSWORD`.
2. Arrastra las fotos nuevas (se redimensionan y optimizan en su navegador antes de subir) y escribe su pedido en español.
3. Revisa el resumen de cambios propuesto por la IA y hace clic en **Aplicar a preview (develop)**.
4. En ~15 segundos GitHub Actions genera las páginas HTML + WebPs y Cloudflare actualiza la preview; Rocío hace clic en **Ver Preview ↗**.
5. Si le gusta como quedó, hace clic en **Publicar en el sitio** para combinar `develop` en `main`.
