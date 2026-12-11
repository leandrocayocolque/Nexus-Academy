# Backend de NEXUS Academy

Backend modular en Node.js, Express, Prisma y PostgreSQL. La API REST se publica bajo `/api` con el flujo Route -> Middleware -> Controller -> Service -> Repository. La documentación interactiva está en `GET /api/docs` (Swagger UI) y la especificación OpenAPI en `GET /api/docs.json`.

La inteligencia artificial está deliberadamente fuera del proceso principal y no forma parte de esta base.

## Inicio rápido para evaluación

Siga primero el [README principal](../README.md): se usa la base **existente y compartida en Supabase**, con `backend/.env` suministrado privadamente por el responsable y credenciales ADMIN entregadas por separado. Requiere Node.js 24, npm e Internet; **no requiere PostgreSQL local, crear una base, migrar, resetear ni ejecutar seed**.

Desde la raíz del repositorio, en una terminal exclusiva:

```bash
cd backend
npm install
npm run prisma:generate
npm run dev
```

La generación actualiza Prisma Client local; no aplica SQL. Evita errores por cliente desactualizado al consultar el historial. Los cambios de datos realizados en la evaluación persisten en la base compartida.

Verifique `http://localhost:3000/api/health`.

Respuesta esperada:

```json
{ "estado": "ok", "servicio": "nexus-api" }
```

## Requisitos

| Recurso    | Uso                                                          |
| ---------- | ------------------------------------------------------------ |
| Node.js    | Runtime ESM de la aplicación y herramientas.                 |
| Supabase/PostgreSQL | Base remota ya preparada para la evaluación. |
| npm        | Instalación reproducible mediante `package-lock.json`.       |

SMTP y Cloudinary no son necesarios para iniciar el proceso, pero sí para entrega real de correo y subida de imágenes. El `.env` privado puede incluir estos ajustes: consérvelos. El frontend necesita además `frontend/.env.local` con `VITE_API_URL=http://localhost:3000/api`; reinicie Vite tras modificarlo. CORS permite por defecto exactamente `http://localhost:5173`.

## Configuración

### Variables obligatorias fuera de pruebas

| Variable       | Descripción                                                       |
| -------------- | ----------------------------------------------------------------- |
| `DATABASE_URL` | URL PostgreSQL.                                                   |
| `JWT_SECRET`   | Secreto aleatorio de al menos 32 caracteres.                      |
| `CORS_ORIGIN`  | Orígenes explícitos separados por comas; predeterminado `http://localhost:5173`. No admite `*`. |

### Acceso administrativo

Use la cuenta de evaluación recibida por separado. No hay alta pública: registrar otro ADMIN requiere token ADMIN desde `/admin/registro`. No ejecute seed para recuperar el acceso; consulte al responsable.

### Correo

| Variable                                | Descripción                                                         |
| --------------------------------------- | ------------------------------------------------------------------- |
| `EMAIL_PROVIDER`                        | `console` o `nodemailer`. En desarrollo, SMTP requiere `nodemailer` explícito; pruebas siempre usan consola. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Conexión SMTP para Nodemailer.                                      |
| `SMTP_USER`, `SMTP_PASS`                | Credenciales SMTP.                                                  |
| `EMAIL_FROM`                            | Remitente visible.                                                  |
| `EMAIL_NOTIFICATION_TO`                 | Destino interno para nuevas consultas.                              |

El proveedor de consola no entrega correo. Registra metadatos y, si `NODE_ENV=development`, puede imprimir el enlace completo de recuperación: trátelo como secreto y no comparta logs completos.

`FRONTEND_URL` define el destino de los enlaces de recuperación; por defecto se usa el primer origen CORS. La recuperación por correo requiere un proveedor operativo y acceso al buzón de la cuenta.

#### Activar notificaciones reales y diagnosticar

1. Configure `EMAIL_PROVIDER=nodemailer` para habilitar SMTP también en desarrollo. Sin proveedor explícito, desarrollo usa consola; `EMAIL_PROVIDER=console` usa consola en cualquier ambiente y pruebas siempre usan consola, aunque se configure SMTP.
2. Complete `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` y `EMAIL_NOTIFICATION_TO` con los valores de su proveedor. El último es el buzón interno que recibirá las consultas. Configure `SMTP_SECURE` según el proveedor: `true` para TLS implícito (habitualmente puerto 465); `false` para conexiones con STARTTLS (habitualmente 587). Si se omite, se deriva del puerto 465. No publique credenciales ni las incluya en registros.
3. Reinicie el backend tras cambiar la configuración. El transporte se carga recién al primer envío, no al arrancar: iniciar correctamente no comprueba SMTP.

SMTP explícito incompleto queda no disponible; nunca se sustituye silenciosamente por consola. Producción sin configuración SMTP completa también queda no disponible. Si no llega una notificación, verifique proveedor seleccionado, configuración completa, autenticación y remitente permitido en su proveedor; revise los registros seguros del backend y los eventos del proveedor, además de spam, cuarentena y rebotes del buzón interno.

Una consulta exitosa confirma que quedó guardada, no que llegó un correo. El servicio intenta notificar sólo al buzón interno después de persistir; si SMTP falla, registra una advertencia y conserva la consulta para su gestión administrativa. La aceptación por el transporte SMTP tampoco garantiza entrega en bandeja de entrada; esa comprobación requiere una prueba real autorizada y acceso al buzón/proveedor.

### Imágenes

Cloudinary requiere `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` y `CLOUDINARY_API_SECRET`. Sin esas credenciales no se pueden subir imágenes nuevas. `CLOUDINARY_FOLDER` controla la carpeta remota.

Sólo se aceptan JPEG, PNG y WebP de hasta 5 MB. Los nombres se normalizan y cada recurso recibe un identificador aleatorio seguro.

## Base de datos: solo responsables de mantenimiento

**Esta sección no es parte de la evaluación.** Supabase compartido ya tiene el esquema de la entrega, incluido el historial de respuestas. El evaluador solo regenera Prisma Client; no aplica migraciones ni semilla.

Para un despliegue autorizado en una base nueva, el responsable debe preparar conexión/secretos, revisar las migraciones versionadas y aplicarlas según su procedimiento de despliegue. La provisión del primer administrador y la decisión de cargar datos iniciales son tareas separadas. No copie este procedimiento sobre la base compartida.

Los scripts de migración y seed listados abajo son herramientas de mantenimiento, no pasos de arranque. Incluso una semilla idempotente puede cambiar datos: requiere revisar destino, permisos y respaldo antes de ejecutarla.

## Decisiones de dominio

- La disponibilidad de un curso se deriva como `activo && cuposDisponibles > 0`; nunca se almacena.
- El dinero se persiste como `Decimal` y se serializa como texto para evitar pérdida de precisión.
- Una categoría con cursos no puede eliminarse y produce `CATEGORIA_EN_USO`.
- Al eliminar un curso, sus imágenes de base de datos se eliminan por cascada; consultas y promociones conservan su historial con `cursoId = null`.
- La limpieza de imágenes externas ocurre después del borrado persistente y es best-effort: un fallo se registra sin restaurar referencias ya eliminadas.
- Las consultas se guardan antes de enviar correo; una caída de SMTP no pierde la consulta.
- Los restablecimientos guardan sólo SHA-256 del token, expiran, son de un solo uso y se consumen en transacción.

## Comandos

| Comando                         | Acción                                 |
| ------------------------------- | -------------------------------------- |
| `npm run dev`                   | Inicia con recarga por cambios.        |
| `npm start`                     | Inicia el servidor.                    |
| `npm test`                      | Ejecuta toda la suite una vez.         |
| `npm run test:watch`            | Ejecuta Vitest en modo observación.    |
| `npm run lint`                  | Ejecuta ESLint.                        |
| `npm run format`                | Formatea el proyecto con Prettier.     |
| `npm run format:check`          | Verifica formato sin modificar.        |
| `npm run prisma:format`         | Formatea el schema Prisma.             |
| `npm run prisma:validate`       | Valida el schema Prisma.               |
| `npm run prisma:generate`       | Genera Prisma Client.                  |
| `npm run prisma:migrate`        | Solo mantenimiento: crea/aplica migraciones de desarrollo. |
| `npm run prisma:migrate:deploy` | Solo despliegue autorizado: aplica migraciones existentes. |
| `npm run prisma:seed`           | Solo mantenimiento autorizado: carga datos iniciales. |
| `npm run prisma:studio`         | Abre Prisma Studio.                    |

## Estructura

```text
prisma/                 schema, migración inicial y seed
src/
  config/               entorno, seguridad, logger, CORS y Prisma
  database/             repositorios agregados y transacciones
  modules/              schemas, repositorios y servicios de dominio
  providers/            correo y almacenamiento reemplazables
  shared/               errores, seguridad, mappers y middleware
tests/
  integration/prisma/   validaciones estáticas y pruebas condicionadas por DB
  modules/              servicios de identidad y negocio
  providers/            adaptadores sin red real
  repositories/         contratos de persistencia con cliente simulado
  api/                  pruebas HTTP con supertest por módulo
  runtime/              health, defensas, configuración y apagado
```

## API HTTP

Cada módulo expone `*.controller.js` y `*.routes.js`; `src/routes.js` los agrega bajo `/api`. Las rutas públicas y las de administración (`/api/admin/*`) se separan: todo `/api/admin/*` y `/api/usuarios/*` exige `Authorization: Bearer <jwt>` con rol `ADMIN`.

| Módulo        | Públicas                                                                                      | Administración (`/api/admin`)                                                                      |
| ------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Autenticación | `POST /api/autenticacion/{login,recuperar-contrasena,restablecer-contrasena}`; `POST /api/autenticacion/logout` (token), `POST /api/autenticacion/registro` (token ADMIN) | —                                                                                                  |
| Usuario       | `GET/PATCH /api/usuarios/me` (requiere token)                                                 | —                                                                                                  |
| Academia      | `GET /api/academia`                                                                           | `PUT /academia`                                                                                    |
| Categorías    | `GET /api/categorias` (sólo activas)                                                          | `GET, POST /categorias`, `PATCH, DELETE /categorias/:id`                                           |
| Cursos        | `GET /api/cursos`, `GET /api/cursos/:id` (sólo activos)                                       | `GET, POST /cursos`, `GET, PATCH, DELETE /cursos/:id`, `PATCH /cursos/:id/{estado,destacado}`      |
| Imágenes      | —                                                                                             | `POST /cursos/:id/imagenes` (multipart, campo `imagenes`), `DELETE /cursos/:id/imagenes/:imagenId` |
| Consultas     | `POST /api/consultas`                                                                         | `GET /consultas`, `GET, DELETE /consultas/:id`, `PATCH /consultas/:id/estado`, `POST /consultas/:id/respuestas`                      |
| Promociones   | `GET /api/promociones` (sólo vigentes)                                                        | `GET, POST /promociones`, `GET, PATCH, DELETE /promociones/:id`                                    |
| Dashboard     | —                                                                                             | `GET /dashboard?desde&hasta&limite&umbral`                                                         |

Decisiones de la capa HTTP:

- **Registro:** `POST /api/autenticacion/registro` siempre exige un token válido de ADMIN, incluso si no existe ningún administrador. El alta se realiza desde `/admin/registro`, dentro del panel autenticado, sin reemplazar la sesión del creador. No hay registro público ni alta inicial anónima; la provisión del primer administrador queda fuera de este flujo.
- **Respuestas:** el detalle de consulta incluye historial. El envío requiere `mensaje` y `claveIdempotencia`; repetir la misma intención con la misma clave no reenvía. `ACEPTADA` no garantiza entrega; consola produce `FALLIDA / CORREO_SIMULADO`. No hay reintentos automáticos y no se eliminan consultas con historial. Véase el [contrato de correo](../docs/CONFIGURAR_CORREO.md).
- **Logout:** los JWT no tienen estado; el endpoint valida el token y el cliente lo descarta.
- **Visibilidad pública:** los cursos inactivos no aparecen en `/api/cursos` y su detalle responde 404; las categorías públicas son sólo las activas.
- **Límites de solicitudes:** login y registro usan el limitador de inicio de sesión; recuperación/restablecimiento, el de restablecimiento; `POST /api/consultas`, el de consultas.
- **Imágenes:** hasta 5 archivos por solicitud y 10 por curso. Se verifica la firma binaria además del MIME declarado. Si falla una subida o la persistencia, se eliminan las imágenes externas ya subidas.
- **Validación:** los services validan con Zod; los errores se responden como `400 DATOS_INVALIDOS` con `detalles`.

## Comprobaciones opcionales para desarrollo

Desde `backend/`, después de instalar dependencias y generar el cliente:

```bash
npm run format:check
npm run lint
npm test
```

No son requisitos del evaluador ni prueban el recorrido completo en navegador. `npm run format` modifica archivos; úselo solo al desarrollar. Las pruebas de proveedores usan adaptadores sin red real; las comprobaciones de integración que requieran PostgreSQL deben ejecutarse únicamente contra una base de pruebas autorizada, nunca contra Supabase compartido. Esta guía no afirma que toda la suite esté aprobada.
