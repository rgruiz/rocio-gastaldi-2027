# Guía de configuración — Panel Admin (`/admin/`) y Preview (`develop` → `main`)

Esta guía explica cómo dejar funcionando el sitio en **Cloudflare Pages** con costo **US$ 0/mes** de hosting y el panel privado `/admin/` para que Rocío actualice su portfolio por chat IA.

---

## 1. Conectar el repositorio a Cloudflare Pages

1. Entrar a [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create → Pages → Connect to Git**.
2. Elegir el repositorio `rgruiz/rocio-gastaldi-2027`.
3. Configurar los ajustes de build:
   - **Production branch:** `main`
   - **Build command:** *(dejar vacío)* — los HTML, CSS y WebP ya vienen compilados en el repo.
   - **Build output directory:** `.` (o `/` según la pantalla).
4. En **Settings → Builds & deployments → Branch deployments**, asegurarse de que las previews de ramas estén activadas (`All non-production branches` o incluir `develop`).
   - Cada push a `develop` generará automáticamente la preview en `https://develop.<proyecto>.pages.dev`.
   - Cada merge a `main` publicará producción en `https://rociogastaldi.com` (una vez conectado el dominio en **Custom domains**).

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
2. Hacer clic en **Create API key** y copiar la clave.
   - Con el **Free Tier** el costo es **US$ 0** (límites de uso diario más que suficientes para actualizaciones de portfolio).
   - Si más adelante preferís privacidad total (sin entrenamiento) y límites altos, podés asociar facturación en Google Cloud (~US$ 0.01–0.02 por actualización con `gemini-2.5-flash`).

---

## 4. Configurar variables de entorno en Cloudflare Pages

En **Cloudflare Pages → tu proyecto → Settings → Variables and Secrets** agregar (tanto en **Production** como en **Preview**, marcando como **Secret** las claves):

| Variable | Tipo | Valor |
|---|---|---|
| `ADMIN_PASSWORD` | Secret | Contraseña que usará Rocío para entrar a `/admin/` |
| `SESSION_SECRET` | Secret | Cadena aleatoria larga (ej. salida de `openssl rand -hex 32`) |
| `GITHUB_TOKEN` | Secret | El token Fine-grained de GitHub del paso 2 |
| `GEMINI_API_KEY` | Secret | La API key de Google AI Studio del paso 3 |
| `GITHUB_OWNER` | Variable | `rgruiz` |
| `GITHUB_REPO` | Variable | `rocio-gastaldi-2027` |
| `GEMINI_MODEL` | Variable | `gemini-2.5-flash` *(opcional; ese es el default)* |
| `PREVIEW_URL` | Variable | URL de preview de `develop`, ej. `https://develop.<tu-proyecto>.pages.dev` |
| `PROD_URL` | Variable | `https://rociogastaldi.com` |

*(Nota: tras guardar variables nuevas en Cloudflare Pages, hacé un redeploy o push para que las Functions las tomen.)*

---

## 5. Proteger la rama `main` en GitHub (recomendado)

En **GitHub → Settings → Branches → Branch protection rules** para `main`:
- Activar **Require status checks to pass before merging** y seleccionar el check `verify` (de `.github/workflows/verify.yml`).

---

## 6. Cómo lo usa Rocío

1. Entra a `https://rociogastaldi.com/admin/` (o en local/preview) e ingresa con `ADMIN_PASSWORD`.
2. Arrastra las fotos nuevas (se redimensionan y optimizan en su navegador antes de subir) y escribe su pedido en español.
3. Revisa el resumen de cambios propuesto por la IA y hace clic en **Aplicar a preview (develop)**.
4. En ~15 segundos GitHub Actions genera las páginas HTML + WebPs y Cloudflare actualiza la preview; Rocío hace clic en **Ver Preview ↗**.
5. Si le gusta como quedó, hace clic en **Publicar en el sitio** para combinar `develop` en `main`.
