import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSesion } from '../src/auth/sesion.js';
import { registrarAdministrador } from '../src/auth/registro.js';

const creador = { id: 'admin-1', rol: 'ADMIN', activo: true };
const datos = {
  nombre: 'Nueva', apellido: 'Persona', correo: 'nueva@example.com', telefono: '123456789',
  contrasena: 'ClaveSegura123', confirmarContrasena: 'ClaveSegura123',
};
const json = body => new Response(JSON.stringify(body));

test('crear administrador envía el Bearer del creador sin reemplazar su identidad ni token', async () => {
  const llamadas = [];
  const sesion = crearSesion({ baseUrl: '/api', fetchImpl: async (url, opciones) => {
    llamadas.push({ url, opciones });
    if (url.endsWith('/login')) return json({ tokenAcceso: 'token-creador', usuario: creador });
    if (url.endsWith('/registro')) return json({ id: 'admin-nuevo', rol: 'ADMIN' });
    return json(creador);
  } });
  assert.equal(await sesion.login({ correo: 'admin@example.com', contrasena: 'clave' }), true);
  const snapshot = sesion.getSnapshot();
  await registrarAdministrador(sesion.solicitar, datos);
  assert.equal(sesion.getSnapshot(), snapshot);
  const registro = llamadas.find(llamada => llamada.url.endsWith('/registro'));
  assert.equal(registro.opciones.method, 'POST');
  assert.equal(registro.opciones.headers.get('Authorization'), 'Bearer token-creador');
  assert.deepEqual(JSON.parse(registro.opciones.body), datos);
  await sesion.solicitar('/usuarios/me');
  assert.equal(llamadas.at(-1).opciones.headers.get('Authorization'), 'Bearer token-creador');
  assert.equal(llamadas.filter(llamada => llamada.url.endsWith('/login')).length, 1);
});
