# Frontend de NEXUS Academy

Interfaz en React 19, React Router 7 y Vite 8. Incluye sitio público (inicio, catálogo, detalle de curso y contacto) y panel ADMIN (dashboard, cursos, categorías, promociones, consultas con respuestas e historial, academia, perfil y alta de administradores).

## Evaluación local

Siga el [README principal](../README.md) para obtener el repositorio, el entorno privado del backend y las credenciales administrativas. La base Supabase ya existe: no debe crearla, migrarla ni ejecutar seed.

Requiere Node.js 24, npm, Internet y el backend iniciado en otra terminal. Cree `frontend/.env.local` con:

```dotenv
VITE_API_URL=http://localhost:3000/api
```

La URL incluye **`/api`**, como espera `src/api/cliente.js`. Es configuración pública del navegador; nunca coloque contraseñas, JWT secretos ni credenciales SMTP/Cloudinary en `VITE_*`. El archivo privado `backend/.env` no reemplaza esta configuración.

Desde la raíz, en una terminal independiente de la del backend:

```bash
cd frontend
npm install
npm run dev
```

Abra **http://localhost:5173**, origen exacto permitido por defecto en CORS. Otro host o puerto requiere coordinar `CORS_ORIGIN` del backend. Si cambia `.env.local`, reinicie Vite. No hay comando de arranque npm en la raíz del repositorio.

El acceso está en `/login`; `/admin` requiere sesión ADMIN. `/admin/registro` permite a un administrador crear otros administradores: no existe registro público. La recuperación por email depende del proveedor del backend; consola no entrega mensajes y puede mostrar enlaces sensibles en desarrollo.

## Scripts y comprobaciones opcionales

Todos estos comandos se ejecutan desde `frontend/`; no son requisitos para el recorrido de evaluación.

| Comando | Uso |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga. |
| `npm run build` | Genera el bundle en `dist/`. |
| `npm run preview` | Sirve localmente el build previo; no despliega el backend. |
| `npm run lint` | Análisis estático con Oxlint. |
| `node --test tests/*.test.js` | Pruebas con el runner de Node; no hay script npm `test`. |

Estas pruebas no cubren el flujo completo en navegador. Compruebe manualmente catálogo, login, contacto y detalle/historial de consultas según el README principal, recordando que los datos compartidos persisten y que SMTP/Cloudinary dependen de sus proveedores.

## Organización

`src/App.jsx` define las rutas; `src/components/` contiene páginas públicas y administración; `src/api/` integra la API mediante `fetch`; `src/auth/` gestiona la sesión; `src/utils/` contiene presentación y control de intentos de respuesta. Los estilos están en `src/index.css` y junto a los componentes.
