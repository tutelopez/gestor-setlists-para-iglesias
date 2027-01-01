# Gestor de Setlists para Iglesias — Iglesia Puerta del Cielo (IPC)

Aplicación web **mobile-first (PWA)** para administrar el repertorio musical, acordes con transposición en vivo (estilo CifraClub), modo escenario sincronizado en tiempo real (*Atril*), cronograma de cultos dominicales y eventos especiales, ensayos semanales con estudio previo de canciones nuevas, propuestas colaborativas de canciones/arreglos y notificaciones push móviles inteligentes.

Desarrollada inicialmente para **Iglesia Puerta del Cielo (IPC)** y estructurada con configuración de marca (*branding*) personalizable para escalar como plataforma SaaS para cualquier iglesia.

---

## Enlaces de Producción y Repositorio

- **App en producción (Frontend limpio, sin banners — Firebase Hosting)**: https://ipc-ministerio-alabanza.web.app
- **Backend Serverless & Cron Push (Netlify Functions)**: https://ipc-setlists-iglesia.netlify.app (`siteId: 04bbdd51-5f23-48a6-8f8d-81f2b1a717e4`)
- **Proyecto Firebase**: `ipc-ministerio-alabanza` (Plan Spark 100% gratis)
- **Repositorio GitHub**: https://github.com/tutelopez/gestor-setlists-para-iglesias (rama `main`)

> **Por qué arquitectura híbrida 100% gratuita:**
> El frontend se aloja en **Firebase Hosting** para evitar el banner *"Powered by Netlify"* del plan gratuito de Netlify y contar con dominio limpio. Las funciones serverless (`send-push.mts` y `scheduled-reminders.mts` cada 15 min) viven en **Netlify Functions** para mantener Firebase en el plan **Spark gratuito** (sin tarjeta de crédito / Blaze).

---

## De qué trata la App y Roles

### Jerarquía de Usuarios
1. **Superadmin**: Control total de la iglesia, branding visual (nombre, subtítulo, logo, color de acento), cambio de roles (`admin` / `musician` / `superadmin`), grupos ilimitados y respaldo total.
2. **Administrador / Líder de Alabanza**:
   - Puede crear hasta **3 grupos de alabanza** (`MAX_GROUPS_PER_ADMIN = 3`).
   - Aprueba o rechaza solicitudes de acceso y pre-autoriza integrantes.
   - Gestiona el repertorio completo (CRUD, importación masiva, respaldo JSON).
   - Planifica cultos dominicales y eventos especiales (incluyendo eventos de varios días).
   - Configura el día semanal fijo de ensayo y cambios excepcionales por única vez.
   - Dirige el **Atril en Vivo** sincronizando en tiempo real a los músicos conectados.
   - Decide qué propuestas van al ensayo, arma la setlist de cualquier servicio con lo ensayado y acepta arreglos de tono/acordes/letra propuestos por músicos.
   - Envía notificaciones push personalizadas y configura los **12 avisos automáticos + horario silencioso**.
3. **Integrante (Músico)**:
   - Al entrar elige perfil (Líder o Músico) e ingresa con **Google** o **Correo/Contraseña** (con recuperación de clave).
   - **Inicio** centrado en el próximo servicio (setlist en orden, botón directo al Atril, confirmación personal de rol `Sí, voy` / `No puedo`) y próximo ensayo (asistencia `Voy` / `Llego tarde` / `No puedo` + canciones nuevas para estudiar en casa con check *"Ya la estudié"*).
   - Propone canciones nuevas para ensayar, canciones del repertorio para repasar o para el domingo, y **arreglos** (cambio de tonalidad, acordes, notas o letra) sobre cualquier canción del repertorio.

---

## Funcionalidades Implementadas hasta ahora

### 1. Repertorio Musical (`SongsView.tsx` + `lib/chords.ts`)
- División del repertorio en **Rápidas (Alabanza)** y **Lentas (Adoración)** + buscador instantáneo.
- CRUD completo de canciones con título, artista, tonalidad original, tempo, BPM, enlace de YouTube, notas de ensayo y letra con acordes.
- **Buscador en internet** al cargar o proponer una canción nueva: datos de **iTunes** y letra de **LRCLIB** (gratis y sin clave). Los acordes se copian de Cifra Club o La Cuerda, que no ofrecen API, y se pegan con un botón.
- **Limpiador automático de CifraClub / LaCuerda** (pasa DO, REm a C, Dm) e importador de archivos `.cho`, `.chopro`, `.crd`, `.txt`.
- **Importación en bloque** (múltiples canciones separadas por `---`) y **Respaldo / Restauración total JSON** (canciones, grupos, servicios, propuestas, ensayos y arreglos).
- **Analizador armónico**: detecta acordes únicos, tonalidad estimada, secciones y duración aproximada.

### 2. Atril / Modo Escenario (`SongDetail.tsx` + `ChordSheet.tsx`)
- Visor a pantalla completa estilo CifraClub con barra inferior al alcance del pulgar.
- **Transposición en vivo** por semitonos (`−` / `+` / `Original` / `Guardar tono` para líderes).
- **Resaltado de acordes con bajo invertido (slash chords)**: en acordes tipo `A/C#` o `D/F#`, la nota del bajo (`/C#`, `/F#`) se destaca en **verde esmeralda** (`--bass`) para lectura rápida del bajista.
- **Calculadora de Capo local** para guitarra sin alterar la tonalidad de la banda.
- **Notas dentro de la letra**: el líder las agrega desde el Atril (`⋯` → *Notas en la letra*) tocando la línea donde van. Se guardan en `lyricsChords` como una línea `{nota: Hacer arreglo A-B-C}`, así que viajan con la canción (vivo, sin conexión, propuestas, impresión y respaldo) sin cambios en las reglas. Sus acordes cambian con el tono, salvo en `{nota fija: ...}`. Los músicos las proponen con **Proponer un arreglo** → *Insertar nota*.
- **Hoja original** (`SongSheet.tsx`, `lib/sheetStore.ts`): la foto o el PDF del papel, dentro de la canción. Se abre desde `⋯`, con zoom; el líder la agrega, gira o quita, y al editar la canción la ve al lado de la letra. Cada página se achica en el dispositivo a un JPEG de 1600 px (unos 170 KB). `pdfjs-dist` pasa los PDF a imagen y solo se descarga al agregar uno.
  - Están en Firestore porque Cloud Storage exige el plan Blaze. Cada dispositivo lee cada página una sola vez y la guarda en IndexedDB (`ipc-hojas`); las de los servicios de los próximos 10 días se descargan solas, para tenerlas sin conexión.
  - Las copias automáticas no incluyen las imágenes. Al eliminar una canción sus páginas quedan, para que vuelvan si se la recupera.
- **Metrónomo visual + Tap Tempo + clic de audio opcional (Web Audio API)**.
- **Contar entrada** (`useCountIn.ts`): un compás contado en voz alta y en pantalla antes de empezar. Cae en los pulsos del reloj compartido (`sharedClock.ts`), así que sigue a tiempo con la luz de los demás dispositivos. La cuenta es de cada dispositivo; los tiempos del compás se guardan en el dispositivo por canción.
- **Dar el tono**: tocar la nota del tono en el Atril hace sonar la tónica del tono elegido (`sound.ts`), sin contar el capo.
- **Cómo se toca cada acorde**: tocando un acorde de la letra o desde `⋯`. `chordShapes.ts` lee el nombre del acorde, usa las posiciones conocidas de guitarra y calcula las demás. Con capo, la guitarra muestra el acorde escrito y el piano el que suena.
- Tamaño de letra (`A−` / `A+`), **auto-scroll**, vista **2 columnas para tablet**, y **gesto swipe horizontal** para pasar a la canción anterior/siguiente de la setlist.
- **Seguir la voz** (`lib/voiceFollow.ts`, `lib/voiceEngine.ts`): escucha el micrófono, marca la línea que se canta y desliza la hoja. Reconoce en el propio dispositivo con **Vosk** (`vosk-browser` y el modelo `vosk-model-small-es-0.42`, unos 40 MB que se descargan una vez, con permiso de la persona y mostrando el avance): gratis, sin internet y sin enviar audio. El modelo no está en el repositorio ni en Firebase Hosting (si se agota su transferencia mensual gratis, se detiene toda la app): se descarga del sitio de Netlify `ipc-alabanza-voz`. La entrada (`lib/audioInput.ts`) es automática o se elige, por ejemplo una interfaz USB, y queda guardada en cada dispositivo. Con la banda sonando cerca, un micrófono de ambiente casi no distingue palabras: la hoja se queda en su lugar y un aviso sobre los controles lo dice; ahí hace falta la voz sola, desde la consola. `/__voz/worker.js` tiene su propia `Content-Security-Policy` en `firebase.json`.
- **Dirigir en vivo / Seguir (`liveSessions`)**: el líder y quien tenga el rol **Sonidista / Multimedia** pueden dirigir a la vez, cada uno en su propia sesión (`{groupId}` y `{groupId}_media`), y cada dispositivo elige a quién seguir. Los que siguen cambian solos de canción y de lugar en la letra: quien dirige toca una parte (intro, estrofa, coro), desliza la hoja o usa *Seguir la voz*. El lugar viaja como línea de la canción (`lib/live.ts`), porque cada pantalla tiene su tamaño de letra. El tono es siempre el del líder si está en vivo en la misma canción. El líder puede dirigir y seguir a multimedia a la vez. Cada uno puede preferir su micrófono o mover la letra a mano. Mientras alguien transmite, la app también pregunta por su cuenta cada pocos segundos (`lib/liveCheck.ts`), por si la conexión en tiempo real queda abierta sin entregar cambios.
- **Setlist a la vista**: tocar el título abre el orden completo del servicio (`LiveSetlistSheet.tsx`) con la canción actual destacada; tocar otra la abre, igual que las flechas. La lista es siempre la guardada en el servicio (`lib/stageQueue.ts`), así que los cambios hechos durante el vivo aparecen solos.
- **Proponer arreglo desde el Atril**: cualquier músico puede tocar **Proponer arreglo** sobre una canción del repertorio; si ya transportó la canción en el Atril, el formulario pre-carga la nueva tonalidad y transpone los acordes automáticamente para enviar la propuesta al líder.

### 3. Agenda Dominical y Eventos Especiales (`ScheduleView.tsx`)
- Genera automáticamente los próximos domingos (`Culto Dominical`), con horario configurable (`HH:mm`).
- Creación de **Eventos Especiales** (ej. *Semana Santa*, *Pentecostés*) con soporte para **varios días** (crea 1 setlist independiente por día o un evento de rango).
- Planificador de setlist (ordenar canciones, elegir tonalidad específica del servicio) y asignación de servidores (`Piano`, `Bajo`, `Guitarra eléctrica`, `Guitarra acústica`, `Batería`, `Voz principal`, `Voz de apoyo`, `Segunda voz de apoyo`).
- **Fechas en que no puedo**: cada integrante marca un día o un rango en Agenda, con motivo opcional. El líder lo ve en la lista de la agenda, en el detalle del servicio y al escribir un nombre en el equipo. Si la persona ya estaba asignada, la app le ofrece avisar a los líderes (`lib/unavailability.ts`).
- Confirmación de asistencia por rol (`Sí, voy` / `No puedo`), canción final elegida en el momento y cierre del servicio (botón del líder o automático 3 horas después del inicio), que suma las canciones tocadas (`timesPlayed` / `lastPlayedAt`), exportación/impresión en PDF y mensaje formateado listo para compartir por **WhatsApp** (`lib/whatsapp.ts`).
- **Proyectar con FreeShow** (`lib/freeshow.ts`): descarga la setlist como proyecto `.project` de [FreeShow](https://freeshow.app), con la letra en diapositivas, sin acordes ni notas y en el orden de partes del servicio. Volver a importarla actualiza las canciones en lugar de repetirlas.

### 4. Flujo de Ensayos Semanales y Estudio Previo (`RehearsalDetail.tsx` + `ProposalsView.tsx`)
- **Día de ensayo semanal fijo** configurado por el líder (ej. todos los sábados 18:30 hs) + **cambio excepcional por única vez** con motivo que revierte automáticamente al día fijo una vez pasada la fecha.
- **Asistencia al ensayo (`Voy` / `Llego tarde` / `No puedo`)** con resumen y lista de integrantes por instrumento visible en **Inicio** y en **Agenda → Ensayo**.
- **Pipeline de canciones nuevas para estudiar en casa**:
  - Los músicos proponen y el líder acepta: recién ahí la canción entra al ensayo y se avisa a todos. Lo que agrega el líder entra directo.
  - Aparecen en **Inicio** de todos los músicos y del líder antes del ensayo.
  - Check personal **"Ya la estudié"** por músico con contador y nombres de quienes ya la prepararon.
  - El líder puede **Editar letra y acordes**, **dejarla para el próximo ensayo** (`postponedCount`) o **quitarla**.
- **Del ensayo a la setlist (`BuildSetlistSheet.tsx`)**: terminado el ensayo, el líder marca las canciones que quedaron listas y las pasa a cualquier servicio por venir de sus grupos (domingo o evento), o a uno que crea ahí mismo. Las nuevas entran al repertorio; las demás quedan para el próximo ensayo o para otro servicio. Todo se guarda en un solo lote. Las reglas de fechas están en `src/lib/rehearsal.ts`.

### 5. Propuestas y Arreglos Colaborativos (`ProposalsView.tsx`)
En **Canciones → Nuevas**, por secciones:
- **Propuestas**: canciones nuevas o del repertorio, con votos. El líder las manda al ensayo o las descarta.
- **Para ensayar**: las aceptadas para el próximo ensayo, y aparte las que quedaron para otro.
- **Arreglos**: cambios de tonalidad, acordes, notas de ensayo o letra sobre canciones existentes del repertorio. El líder ve una vista previa formateada con `<ChordSheet />` y al tocar **Aceptar cambio** actualiza `songs/{songId}` (y las próximas setlists afectadas si cambió el tono) en tiempo real para todos los dispositivos.

### 6. Sistema de Notificaciones Push (15 Flujos + Preferencias + Horario Silencioso)
Combina **notificaciones en la campana en tiempo real** (`notifications/{notifId}` + Service Worker `showNotification`) y **push móvil en segundo plano vía FCM HTTP v1** (`netlify/functions/send-push.mts` y `netlify/functions/scheduled-reminders.mts` cada 15 min):

- **3 flujos base**:
  - Recordatorio automático **1 hora antes** de cada servicio dominical o evento especial (con preview de la setlist).
  - Recordatorio automático **2 horas antes** de cada ensayo (avisando a todos + líder de no faltar y recordar estudiar canciones nuevas).
  - **Aviso manual personalizado del líder** (a toda la iglesia o a un grupo específico, con plantillas rápidas).
- **4 exclusivos para el Líder (`targetAudience: 'leaders'`)**:
  1. Alerta inmediata de baja (*"No puedo"*) en domingo o ensayo.
  2. Nueva solicitud de ingreso al grupo.
  3. Nueva propuesta recibida (canción para el ensayo o arreglo de canción).
  4. Resumen automático **24h antes** del servicio y del ensayo (confirmados, bajas y pendientes).
- **3 dirigidos a cada Músico (`targetAudience: 'uids'`)**:
  5. Asignación de servicio (*"Te toca servir"* al asignar un rol en Agenda).
  6. Respuesta cuando el líder aprueba su propuesta, incorpora su canción nueva o acepta su arreglo.
  7. Recordatorio **48h antes** solo a músicos asignados sin confirmar + botón manual **Recordar a pendientes** en Agenda.
- **5 para Todos (`targetAudience: 'all'`)**:
  8. Setlist del domingo publicada o modificada (controlable con casilla al guardar en Agenda).
  9. Cambio excepcional de día u horario de ensayo.
  10. Canción nueva aceptada para estudiar en casa.
  11. *"El líder inició el Atril en Vivo"* (solo al iniciar transmisión, sin spam al cambiar de canción).
  12. Arreglo o tonalidad actualizada en una canción programada para esta semana.
- **Control y anti-spam**:
  - **`Líder → Avisos automáticos`**: 12 interruptores por grupo (`notificationPrefs/{groupId}`) + **Horario silencioso nocturno** configurable (por defecto `23:00–08:00`).
  - **`Este dispositivo`**: interruptor personal **Silenciar avisos automáticos aquí** (mantiene siempre los avisos manuales del líder y el Atril en vivo).

### 7. Copias Automáticas (`AutoBackups.tsx` + `lib/backups.ts`)
- `netlify/functions/scheduled-backup.mts` guarda cada 6 horas grupos, canciones, servicios, propuestas, ensayos y arreglos en **Netlify Blobs** (almacén `backups`), fuera de Firebase y sin dirección pública. Quedan todas las de 7 días, una por día hasta los 30 y una por mes hasta el año.
- No incluyen cuentas, correos, dispositivos, notas ni dibujos personales ni fechas no disponibles.
- En **Respaldo e importación**, el líder abre una copia, ve qué se eliminó o cambió desde entonces y lo recupera de a uno. Recuperar una setlist trae también sus canciones eliminadas.
- La copia programada de Firestore no se usa porque requiere el plan Blaze (de pago).

### 8. PWA Instalable (Android & iOS) y Diseño Mobile-First
- **Opción Instalar App** en Configuración (`AdminDashboard.tsx` + `lib/pwa.ts`): instalación nativa en 1 toque en Android (`beforeinstallprompt`) y guía paso a paso para iPhone/iPad (Safari → Compartir → Agregar a inicio).
- Service Worker (`public/sw.js`, actualmente `CACHE_NAME = 'ipc-setlists-v10'`) y `public/manifest.webmanifest`.
- Modo Oscuro (Escenario) / Claro (Día) / Auto, sincronizado con `<meta name="color-scheme">`.
- Sistema visual documentado en `DESIGN.md`: celulares y tablets (vertical y horizontal) como dispositivos principales.

---

## Stack Tecnológico

- **Frontend**: React 19, TypeScript 5.8, Vite 6, Lucide React (íconos), CSS tokens nativos (`light-dark()`, OKLCH, `src/index.css`).
- **Backend / Datos / Auth**: Firebase Web SDK v11 (Authentication Google + Email/Password, Cloud Firestore real-time `onSnapshot`, Firebase Cloud Messaging).
- **Serverless / Cron**: Netlify Functions v2 (`netlify/functions/*.mts`) con Web Crypto puro para firmar JWT OAuth2 de Google y llamar a Firestore REST API + FCM HTTP v1; `@netlify/blobs` para las copias.

---

## Estructura del Proyecto

```text
├── firebase.json                     # Configuración Firebase Hosting (dist/) + firestore.rules
├── .firebaserc                       # Proyecto activo: ipc-ministerio-alabanza
├── firestore.rules                   # Reglas de seguridad Firestore con validación estricta de esquemas
├── netlify.toml                      # Build & SPA redirects para Netlify
├── PRODUCT.md / DESIGN.md            # Especificación de producto y sistema de diseño
├── public/
│   ├── ipc-logo.jpg                  # Logo original, con fondo (avisos y ajustes viejos aún lo usan)
│   ├── logo.webp, logo-*.png         # Logo recortado, sin fondo
│   ├── icon-*.png, badge-96.png      # Ícono de la app y de los avisos
│   ├── manifest.webmanifest          # Manifiesto PWA
│   └── sw.js                         # Service Worker (caché offline + receptor FCM push)
├── netlify/functions/
│   ├── send-push.mts                 # Endpoint CORS POST para envío FCM dirigido por audiencia/UID + quiet hours
│   ├── scheduled-reminders.mts       # Cron cada 15 min (1h servicio, 2h ensayo, 24h líder, 48h pendientes)
│   ├── scheduled-backup.mts          # Cron cada 6 h: copia de canciones, setlists y ensayos en Netlify Blobs
│   └── backups.mts                   # Endpoint CORS GET, solo líderes: lista las copias y entrega una
└── src/
    ├── types.ts                      # Todos los tipos TS del dominio
    ├── index.css                     # Sistema de diseño (sin Tailwind, con tokens CSS)
    ├── context/AppContext.tsx        # Estado global, listeners Firestore, CRUD, live stage y motor push
    ├── lib/
    │   ├── firebase.ts               # Inicialización Firebase Auth, Firestore y GoogleAuthProvider
    │   ├── chords.ts                 # Transposición, ChordPro, slash chords, analizador
    │   ├── songSearch.ts             # Búsqueda en iTunes y LRCLIB, y acordes pegados
    │   ├── dates.ts                  # Fechas en español, próximos domingos y cálculo de próximo ensayo
    │   ├── push.ts                   # Permisos Notification API, registro token FCM y showDeviceNotification
    │   ├── pwa.ts                    # Hook usePwaInstall (Android native prompt + detección iOS/standalone)
    │   ├── whatsapp.ts               # Generación de mensajes formateados para WhatsApp (setlist y ensayo)
    │   └── seed.ts                   # Datos iniciales de ejemplo + email de Superadmin
    └── components/
        ├── AuthGate.tsx              # Pantalla de ingreso por perfil (Líder / Músico) + Google/Email
        ├── Header.tsx                # Topbar compacta, selector de grupo, campana de avisos y navegación (4 pestañas)
        ├── HomeView.tsx              # Pestaña "Inicio": próximo servicio, pendientes, ensayo y estudio
        ├── SongsView.tsx             # Pestaña "Canciones": Repertorio (filtros, editor con LRCLIB/CifraClub) y Nuevas
        ├── SongDetail.tsx            # Modo Escenario / Atril + Live Sync + modal "Proponer arreglo"
        ├── ChordSheet.tsx            # Renderizado de cifra con bajos invertidos en verde (--bass)
        ├── ScheduleView.tsx          # Pestaña "Agenda": un renglón por fecha y su detalle
        ├── ServiceDetail.tsx         # Un servicio: canciones, equipo y acciones del líder
        ├── ServicePlanner.tsx        # Hoja para preparar canciones, voces, tonos y equipo
        ├── NewServiceSheet.tsx       # Hoja para agregar un domingo o evento (uno o varios días)
        ├── RehearsalDetail.tsx       # Ensayo: asistencia y canciones (RehearsalConfigSheet: día y hora)
        ├── ProposalsView.tsx         # Canciones → Nuevas: para estudiar, repasar, domingo y arreglos
        ├── AdminDashboard.tsx        # Pestaña "Equipo" o "Perfil": avisos, avisos automáticos, equipo, grupos, backup, branding, instalar app
        └── ToolsView.tsx             # Herramientas rápidas auxiliares
```

---

## Modelo de Datos en Cloud Firestore

Existen **16 colecciones** protegidas por `firestore.rules` (todas con default-deny en `/{document=**}`):

1. `users/{uid}` — Perfil, `role` (`superadmin | admin | musician`), `status` (`approved | pending | rejected`), `instrument`, `groupIds`, `requestedGroupId`.
2. `groups/{groupId}` — Grupos de alabanza (`adminId`, `memberIds`, límite de 3 por admin).
3. `songs/{songId}` — Repertorio oficial (`originalKey`, `tempo: 'lenta' | 'rapida'`, `bpm`, `lyricsChords`, `rehearsalNotes`, `youtubeUrl` (audio de referencia, de cualquier sitio), `vocalists: [{ name, key }]` con la voz habitual primero, `tags`, `timesPlayed`).
4. `services/{serviceId}` — Cultos dominicales y eventos especiales (`type: 'sunday' | 'event'`, `date`, `endDate`, `time`, `items: [{ songId, key, leadVocal, order, notes }]`, donde `order` es el orden de las partes solo para ese servicio, ej. `['Verso 1', 'Coro', 'Coro']`, `crew`, `crewConfirmations`, `autoNotifyEnabled`, `reminderSentAt`, `leaderSummarySentAt`, `pendingNudgeSentAt`, `vocalWarmupSentAt`, y del cierre: `finishedAt`, `reopenedAt`, `countedSongIds`; en cada canción, `final` y `skipped`).
5. `proposals/{proposalId}` — Propuestas del formulario anterior ("para el domingo"). Ya no se crean; las pendientes se ven como propuestas para el ensayo.
6. `liveSessions/{groupId}` y `liveSessions/{groupId}_media` — Sesiones en vivo del Atril, del líder y de multimedia (`active`, `leaderUid`, `device`, `songId`, `songKey`, `songIndex`, `line`, `nth`, `via: 'section' | 'scroll' | 'voice'`).
7. `churchSettings/{settingId}` — Branding público (`default`: `churchName`, `subtitle`, `logoUrl`, `accentColor`; lectura pública para pantalla de login).
8. `notifications/{notifId}` — Historial de avisos (`groupId`, `targetAudience: 'all' | 'leaders' | 'uids'`, `targetUids`, `category`, `senderUid`, `senderName`).
9. `pushTokens/{tokenId}` — Un documento por dispositivo de cada persona (`uid`, `token`, `groupId`, `platform`, `muteReminders`). El ID es `{uid}_{huella del token}`; los `{uid}_web` son de cuando se guardaba uno solo y se reemplazan al abrir la app. El servidor borra los dispositivos que Google da por inexistentes.
10. `rehearsalConfigs/{groupId}` — Día semanal fijo (`weekday: 0..6`, `time`), cambio por única vez (`overrideOriginalDate`, `overrideNewDate`, `overrideNewTime`, `overrideReason`), `attendanceDate`, `attendance` map y dedupe de recordatorios (`lastReminderForDate`, `lastLeaderSummaryForDate`).
11. `rehearsalSongs/{itemId}` — Canciones nuevas en estudio (`kind: 'new_song'`) y repasos (`kind: 'repertoire_practice'`), con `votes`, `studiedByUids`, `postponedCount` y `status: 'proposed' | 'studying' | 'promoted' | 'practiced' | 'rejected'`.
12. `songEdits/{editId}` — Propuestas de arreglo sobre canciones del repertorio (`songId`, `originalKey`, `proposedKey`, `originalLyricsChords`, `proposedLyricsChords`, `summaryNote`, `status: 'pending' | 'accepted' | 'rejected'`).
13. `notificationPrefs/{groupId}` — Preferencias del grupo para los 12 avisos automáticos + `quietHoursEnabled`, `quietStart`, `quietEnd`.
14. `unavailability/{entryId}` — Fechas en que un integrante no puede servir (`uid`, `startDate`, `endDate`, `reason`). Solo las leen esa persona y los líderes: un músico debe consultar con `where('uid', '==', suUid)`.
15. `personalNotes/{uid}_{songId}` — Notas personales sobre una canción y lo que dibuja sobre la letra (`uid`, `songId`, `notes: [{ id, text, fixed, key, line, anchor }]`, `strokes: [{ id, color, width, runs }]`). Solo las lee y escribe su autor, ni siquiera los líderes; por eso no entran en el respaldo JSON. `anchor` son las palabras de la línea, para volver a encontrarla si cambia la letra (`src/lib/personalNotes.ts`). Cada trazo se guarda en tamaños de letra respecto de su línea, para dibujarlo en su lugar con otro tamaño, tono u orden (`src/lib/drawing.ts`).
16. `songSheets/{pageId}` — Una página de la hoja original de una canción (`songId`, `image` en bytes JPEG, `createdBy`, `createdAt`). No cambia nunca: girarla crea otra. El orden está en `songs.sheetPages`. Solo se leen de a una.

---

## Variables de Entorno y Configuración Local

### Frontend (`.env.local` — gitignored, necesario antes de `npm run build` para Firebase Hosting)
Ver `.env.example` para los nombres exactos:
```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=ipc-ministerio-alabanza.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=ipc-ministerio-alabanza
VITE_FIREBASE_STORAGE_BUCKET=ipc-ministerio-alabanza.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_VAPID_KEY=...          # Opcional: habilita tokens FCM en segundo plano
VITE_PUSH_API_URL=https://ipc-setlists-iglesia.netlify.app/.netlify/functions/send-push
VITE_BACKUPS_API_URL=https://ipc-setlists-iglesia.netlify.app/.netlify/functions/backups   # Opcional
```
> Sin `.env.local`, la app arranca automáticamente en **Modo Demo local** (`localStorage`).

### Backend Serverless (Variables en Netlify Site `04bbdd51-5f23-48a6-8f8d-81f2b1a717e4`)
- `FIREBASE_SERVICE_ACCOUNT_JSON`: JSON de cuenta de servicio de Firebase Admin para enviar FCM HTTP v1 y consultar/actualizar Firestore desde `send-push.mts` y `scheduled-reminders.mts`.
- `CHURCH_TZ_OFFSET_HOURS`: desfase horario local de la iglesia (por defecto `-3`, Argentina/Sudamérica).

---

## Instrucciones Importantes para Claude / Agentes de IA

Si vas a realizar cambios o nuevas funciones en este repositorio, sigue estas reglas para mantener todo estable y coherente:

### 1. Desarrollo y Validación Obligatoria
```bash
npm install
npm run dev       # Servidor local en http://localhost:5173
npm run build     # Ejecuta `tsc -b && vite build` (debe pasar con 0 errores)
```

### 2. Sistema de Diseño **Impeccable** (Obligatorio en cambios de UI)
- Lee `PRODUCT.md` y `DESIGN.md` antes de modificar estilos o pantallas.
- **Reglas estrictas de diseño**:
  - **Cero tarjetas anidadas** (no colocar `.surface-panel` dentro de `.surface-panel`; usar divisores `border-top: 1px solid var(--border)` o `.list-group`).
  - **Cero barras laterales de acento** (`border-left` / `border-inline-start` decorativas).
  - **Cero eyebrow kickers** (etiquetas en mayúsculas sobre `<h1>`/`<h2>`).
  - **Cero emojis como íconos de UI** en botones/encabezados (usar siempre `lucide-react`).
  - Usa `<dialog>` nativo para bottom sheets y `src/index.css` tokens (`--bg`, `--surface`, `--accent`, `--bass`, etc.).
- Tras editar UI, ejecuta el detector de Impeccable si está disponible en el entorno y verifica que devuelva `[]`:
  ```bash
  .gemini/skills/impeccable/scripts/impeccable detect --json --changed
  ```

### 3. Reglas de Firestore y Escrituras Seguras
- **Nunca envíes campos `undefined` a Firestore**: usa siempre el helper `stripUndefined()` de `src/context/AppContext.tsx` antes de `setDoc`.
- **Si agregas cualquier campo nuevo o colección nueva**, actualiza obligatoriamente `firestore.rules` (los validadores usan `hasOnlyAllowedFields`, por lo que Firestore rechazará cualquier campo no declarado en las reglas).
- Verifica las reglas antes de desplegar:
  ```bash
  npx -y firebase-tools@latest deploy --only firestore:rules --project ipc-ministerio-alabanza --dry-run --non-interactive
  ```

### Seguridad
- Los permisos reales están en `firestore.rules`: ocultar un botón no protege nada. El rol sale solo del perfil (`users/{uid}`).
- Una cuenta nueva necesita el correo confirmado para tener perfil y pedir entrar.
- `firebase.json` limita con qué sitios habla la app (`Content-Security-Policy`). Si agregas un servicio externo, súmalo a `connect-src`; si cambias el script de `index.html`, cambia su hash (lo avisa `headers.test.mts`).
- `send-push` cuenta los avisos de cada cuenta en `pushLimits` (solo el servidor puede verlo).

### 4. Caché PWA (Service Worker)
- Cada versión publicada aparece al abrir la app: `firebase.json` hace que la página se pida siempre de nuevo. Si la app quedó abierta, `UpdateBar` ofrece actualizar; nunca recarga sola ni aparece en el atril.
- Incrementa `CACHE_NAME` en `public/sw.js` solo si cambia una imagen guardada (el logo o el ícono de avisos).
- La app abre sin conexión: `sw.js` guarda la página y sus archivos, y Firestore guarda los datos en el dispositivo (`src/lib/firebase.ts`).
- Para guardar datos usa `setDoc`, `updateDoc` y `deleteDoc` de `src/lib/firestoreWrites.ts`, no los de Firebase: sin conexión, los de Firebase dejan la pantalla esperando.
- Un cambio hecho sin conexión puede llegar horas después. Guarda solo el campo que cambió (`FieldPath`, `arrayUnion`), no el mapa o la lista completos, para no borrar lo que otros guardaron mientras tanto.

### 5. Despliegue a Producción
1. **Frontend + Reglas Firestore (Firebase)**:
   ```bash
   npm run build
   npx -y firebase-tools@latest deploy --only firestore:rules,hosting --project ipc-ministerio-alabanza --non-interactive
   ```
2. **Funciones Push / Cron (Netlify)** — solo necesario si modificas `netlify/functions/*.mts`:
   - Desplegar al sitio `04bbdd51-5f23-48a6-8f8d-81f2b1a717e4` (vía Netlify CLI autenticado o despliegue automático desde la rama `main` en GitHub).
   - `send-push.mts` exige el token de sesión de Firebase (`Authorization: Bearer`) y aplica los permisos de `netlify/lib/push-auth.mts`, equivalentes a los de `notifications` en `firestore.rules`. Si agregas una categoría de aviso que dispare un músico, decláralo también ahí. Pruebas: `npm test` (Node 22.18 o superior).
   - Mantener `ALLOWED_ORIGINS` en `netlify/functions/send-push.mts` incluyendo `https://ipc-ministerio-alabanza.web.app`.

### 6. Idioma y Convenciones
- Toda la interfaz de usuario, mensajes toast y notificaciones push están en **español**.
- Mantener soporte completo del **Modo Demo** (`mode === 'demo'`) en `AppContext.tsx` como fallback cuando Firebase no está configurado.
