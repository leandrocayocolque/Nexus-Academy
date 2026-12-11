# NEXUS Academy

Aplicación web para consultar la oferta de una academia y administrar cursos, categorías, promociones y consultas. El sitio público consume una API REST; el panel administrativo requiere una cuenta con rol `ADMIN`.

## Evaluación: empezar aquí

La entrega usa **la base PostgreSQL existente y compartida en Supabase**. El responsable entrega **`backend/.env` por un canal privado** y las **credenciales de evaluación de administrador por separado**. No hay credenciales públicas en esta guía.

> No instale PostgreSQL local, no cree otra base y no ejecute migraciones, reset ni seed para evaluar. Los cambios realizados desde el panel persisten y afectan los datos compartidos: evalúe responsablemente, sin borrados masivos ni cambios de cuentas ajenas.

### 1. Requisitos y descarga

- **Node.js 24**, npm y conexión a Internet (dependencias, Supabase y proveedores externos).
- Descargue el ZIP de la rama **`main`** del repositorio compartido para la entrega, o clone ese repositorio y use esa rama. Extraiga el ZIP antes de continuar.
- Abra una terminal en la raíz de la carpeta que contiene `backend/` y `frontend/`.
- Solicite al responsable el archivo de entorno y el acceso administrativo si aún no los recibió.

### 2. Configuración local

1. Coloque el archivo privado recibido en **`backend/.env`**. Conserve su configuración: además de la conexión compartida y JWT, puede incluir los proveedores necesarios para correo SMTP y carga de imágenes.
2. Cree **`frontend/.env.local`** con este valor público (el sufijo **`/api` es obligatorio**):

```dotenv
VITE_API_URL=http://localhost:3000/api
```

El entorno del backend **no configura el frontend**. Nunca copie secretos a variables `VITE_*`: se exponen al navegador. No publique archivos de entorno ni credenciales.

El origen local predeterminado permitido por CORS es exactamente **`http://localhost:5173`**. Abra esa dirección, no `127.0.0.1` ni otro puerto. Si necesita otro origen, coordine su autorización en `CORS_ORIGIN` del backend. Reinicie Vite después de modificar `.env.local` y el backend después de modificar su `.env`.

### 3. Arranque en dos terminales independientes

En ambas terminales, comience desde la raíz del repositorio. No existe un `npm run dev` en la raíz.

**Terminal 1 — backend:**

```bash
cd backend
npm install
npm run prisma:generate
npm run dev
```

`prisma:generate` genera el cliente local de Prisma correspondiente al esquema del proyecto; **no aplica SQL ni modifica la base**.

**Terminal 2 — frontend:**

```bash
cd frontend
npm install
npm run dev
```

Mantenga ambas terminales abiertas. Si Vite ofrece otro puerto porque 5173 está ocupado, libere el puerto previsto o coordine el cambio de CORS antes de continuar.

### 4. Direcciones y recorrido breve

| Recurso | Dirección local |
| --- | --- |
| Sitio público | http://localhost:5173 |
| Acceso administrativo | http://localhost:5173/login |
| Panel | http://localhost:5173/admin |
| Estado de la API | http://localhost:3000/api/health |
| Swagger UI | http://localhost:3000/api/docs |
| OpenAPI JSON | http://localhost:3000/api/docs.json |

1. Abra el estado de la API: debe devolver `{"estado":"ok","servicio":"nexus-api"}`. No es una prueba de entrega de correo ni de todas las funciones.
2. Recorra inicio, catálogo y detalle de un curso; revise categorías y promociones disponibles.
3. Inicie sesión con el administrador recibido por separado y consulte el dashboard y los listados del panel.
4. Para probar Contacto, envíe **una sola consulta identificable como evaluación**, con una dirección que controle. Esto escribe en la base compartida y puede notificar al buzón interno.
5. En **Consultas**, abra su detalle y el historial de respuestas. Si hay un envío autorizado, puede responder una vez; revise el estado del intento, sin repetir automáticamente ante un resultado incierto. Guardar una consulta no garantiza recibir un correo.

No hace falta registrar usuarios, borrar datos ni restablecer la contraseña del administrador compartido para completar este recorrido.

## Funcionalidad

| Área | Disponible |
| --- | --- |
| Pública | Inicio con información de la academia, catálogo y detalle de cursos, categorías, promociones y formulario de contacto. |
| Administración | Dashboard; gestión de cursos e imágenes, categorías y promociones; consultas con detalle, estados, respuestas e historial; configuración de la academia y perfil. |
| Acceso | Inicio/cierre de sesión con JWT, recuperación y restablecimiento de contraseña; alta de administradores desde `/admin/registro`. |

El único rol administrativo es `ADMIN`. **No hay registro público**: crear otra cuenta requiere un administrador autenticado y no sustituye su sesión. La recuperación por email depende del proveedor configurado y del acceso al buzón de la cuenta; su respuesta genérica no confirma existencia de usuario ni entrega.

## Arquitectura y tecnologías

- **Frontend:** React 19, React Router 7, Vite 8 y CSS; cliente HTTP con `fetch` y `VITE_API_URL`.
- **Backend:** Node.js 24, Express 4 (ES modules), validación Zod, JWT/bcrypt y documentación OpenAPI/Swagger.
- **Persistencia:** Prisma 6 y PostgreSQL alojado en Supabase para esta evaluación.
- **Adaptadores externos:** Nodemailer para SMTP y Cloudinary para imágenes.

```text
backend/
  prisma/          Esquema, migraciones y semilla para mantenimiento
  src/config/      Entorno, seguridad, CORS y conexión Prisma
  src/modules/     Rutas, controladores, servicios y repositorios
  src/providers/   Correo y almacenamiento de imágenes
  src/shared/      Middleware, errores y utilidades
  tests/           Pruebas de API, servicios y persistencia
frontend/
  src/api/         Cliente HTTP e integración con la API
  src/auth/        Sesión y reglas de acceso
  src/components/  Páginas públicas y panel administrativo
  src/utils/       Presentación y gestión de intentos de respuesta
  tests/           Pruebas con el runner de Node
docs/              Guías complementarias
```

Flujo: navegador → API `/api` → middleware → controlador → servicio → repositorio → Prisma/PostgreSQL. Las operaciones administrativas verifican JWT y rol en el servidor.

## Correo e imágenes: límites de la evaluación

- En desarrollo, el correo usa consola salvo selección explícita de `EMAIL_PROVIDER=nodemailer`. **Consola no entrega correos**; con `NODE_ENV=development` puede imprimir enlaces sensibles de recuperación. No comparta logs completos, capturas ni esos enlaces.
- SMTP requiere configuración completa y válida. Una consulta se guarda aunque falle la notificación interna. Las respuestas registran intentos; `ACEPTADA` significa aceptación SMTP, no entrega ni lectura. No hay reintentos automáticos ni sincronización de respuestas entrantes.
- Sin credenciales Cloudinary no está disponible la subida de imágenes nuevas. Poder iniciar el servidor no demuestra que correo o almacenamiento funcionen.
- La [guía de correo](docs/CONFIGURAR_CORREO.md) amplía configuración y diagnóstico para responsables del entorno; no exige migrar la base compartida.

## Documentación académica

Esta guía es la referencia vigente para evaluar con la base compartida existente en Supabase. Los documentos académicos originales pueden incluir instrucciones para crear una base nueva; ese procedimiento no corresponde a esta evaluación.

## Comprobaciones opcionales para desarrollo

No son necesarias para arrancar la evaluación ni constituyen una garantía de calidad total. Ejecútelas desde la carpeta indicada; las pruebas automatizadas no cubren el recorrido completo en un navegador.

| Carpeta | Comandos |
| --- | --- |
| `backend/` | `npm test`, `npm run lint`, `npm run format:check` |
| `backend/` | `npm run format` **modifica archivos**; solo para desarrollo. |
| `frontend/` | `node --test tests/*.test.js`, `npm run lint`, `npm run build` |

Consulte la [documentación del backend](backend/README.md) para API/configuración y la [del frontend](frontend/README.md) para scripts y estructura de la interfaz. El mantenimiento de un esquema en una base nueva es una tarea separada del responsable del despliegue, no del evaluador.
