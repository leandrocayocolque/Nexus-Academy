import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const fuente = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('registro existe sólo como ruta hija del panel protegido', () => {
  const app = fuente('../src/App.jsx');
  assert.doesNotMatch(app, /<Route\s+path="\/registro"/);
  const panel = app.match(/<Route path="\/admin" element=\{<AdminLayout \/>\}>([\s\S]*?)<\/Route>/)?.[1];
  assert.ok(panel, 'debe conservar el layout privado');
  assert.match(panel, /<Route path="registro" element=\{<Registro \/>\}/);
  assert.equal((app.match(/element=\{<Registro \/>\}/g) || []).length, 1);
});

test('sidebar apunta al registro privado y el layout protege el Outlet', () => {
  const layout = fuente('../src/components/AdminLayout.jsx');
  assert.match(layout, /\['\/admin\/registro', 'Crear administrador'\]/);
  assert.doesNotMatch(layout, /\['\/registro'/);
  assert.match(layout, /if \(estado === 'cargando'\) return/);
  assert.match(layout, /if \(estado !== 'autenticada'\)\s*\{\s*return <Navigate to="\/login"/);
  assert.ok(layout.indexOf("estado !== 'autenticada'") < layout.indexOf('<Outlet />'));
  // The provider only publishes authenticated state after checking the ADMIN identity.
  const sesion = fuente('../src/auth/sesion.js');
  assert.match(sesion, /usuario\.rol === 'ADMIN' && usuario\.activo === true/);
  assert.match(sesion, /if \(!identidadValida\(usuario\) \|\| usuario\.id !== respuesta\.usuario\.id\)/);
});

test('formulario no ofrece bootstrap anónimo ni reemplaza la sesión', () => {
  const registro = fuente('../src/components/Registro.jsx');
  assert.doesNotMatch(registro, /primer administrador|alta sin sesión|Iniciá sesión con tu correo|const autenticada/);
  assert.match(registro, /Solo un administrador autenticado/);
  assert.match(registro, /Tu sesión sigue siendo la del administrador que la creó/);
  assert.doesNotMatch(registro, /\blogin\(|localStorage|sessionStorage/);
  assert.match(registro, /<Link to="\/admin">Volver al panel/);
});
