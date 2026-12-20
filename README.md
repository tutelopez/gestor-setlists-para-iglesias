# Gestor de Setlists para Iglesias — Iglesia Puerta del Cielo (IPC)

Aplicación web para administrar el repertorio musical, acordes con transposición en vivo (estilo CifraClub), propuestas de canciones y cronograma dominical para grupos de alabanza.

## Funcionalidades principales
- **Ingreso por perfil**: Al entrar pregunta si eres **Administrador / Líder** o **Integrante del grupo**, con acceso mediante **Google** o **correo y contraseña**.
- **Roles y jerarquía**:
  - **Superadmin**: Control total de administradores, grupos y usuarios.
  - **Administrador / Líder**: Puede crear hasta **3 grupos de alabanza**, aprobar/rechazar integrantes, planificar cada domingo, gestionar repertorio y aceptar propuestas.
  - **Integrante (Músico)**: Vista enfocada en las **canciones del próximo domingo**, acceso al repertorio con cambio de tonalidad en vivo y envío de propuestas.
- **Visor estilo CifraClub + Analizador**: Transposición en vivo por semitonos (`−` / `+` / `Original` / `Guardar tono`), tamaño de letra (`A−` / `A+`), auto-scroll y análisis automático de acordes, tonalidad estimada y estructura.
- **Buscador gratuito de letras**: Integración con la API abierta y gratuita **LRCLIB** al cargar canciones (preparado para futuras integraciones de acordes).
- **Propuestas de canciones**: Todos los músicos ven las propuestas para el próximo domingo; solo el administrador puede aprobarlas y se suman automáticamente al setlist del domingo.
- **Todos los domingos hay servicio**: El cronograma genera automáticamente los próximos domingos con servidores, letras desplegables y exportación a PDF / impresión.

## Conectar Firebase (100% Gratis — Plan Spark)
La aplicación funciona de inmediato en **Modo Demo local** si no hay credenciales configuradas. Para activar la sincronización en la nube y el login real con Google:

1. Crea un proyecto gratis en [Firebase Console](https://console.firebase.google.com/).
2. Activa **Authentication** → Proveedores **Google** y **Correo electrónico/contraseña**.
3. En **Authentication → Settings → Authorized domains**, agrega tu dominio de Netlify (ej. `tu-sitio.netlify.app`).
4. Activa **Cloud Firestore** (modo producción) y despliega las reglas incluidas en `firestore.rules`.
5. Copia las credenciales de tu Web App de Firebase en Netlify (**Site configuration → Environment variables**) usando los nombres de `.env.example`:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_SUPERADMIN_EMAIL` (tu correo de Superadmin)
6. Vuelve a desplegar el sitio en Netlify.

## Desarrollo local
```bash
npm install
npm run dev
```
