import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Structural checks only: this project has no declared DOM/browser runner.
const fuente = readFileSync(new URL('../src/components/GestionConsultas.jsx', import.meta.url), 'utf8');
const recuperacion = fuente.slice(fuente.indexOf('if (confirmado &&'), fuente.indexOf('if (detalle.respuestas.length)'));
const envio = fuente.slice(fuente.indexOf('const enviar = async'), fuente.indexOf('const { borrador, respuestas }'));

test('recuperación y POST presentan estado real, nunca éxito HTTP incondicional', () => {
  assert.match(recuperacion, /presentarRespuesta\(confirmado\)/);
  assert.match(recuperacion, /presentarRespuesta\(sinResolver\)/);
  assert.match(envio, /presentarRespuesta\(respuesta\)/);
  assert.match(envio, /toast\[feedback.tipoAviso\]\(feedback.aviso\)/);
  assert.doesNotMatch(recuperacion + envio, /Consulta respondida correctamente|toast\.success/);
  for (const bloque of [recuperacion, envio]) {
    assert.match(bloque, /if \((?:confirmado|respuesta)\.estado === 'ACEPTADA'\) registrarAceptacion\(id\)/);
  }
});

test('fallo de red no niega persistencia y conserva bloqueo sin reenvío automático', () => {
  assert.doesNotMatch(envio, /No se pudo guardar/);
  assert.match(envio, /catch \{\s*actualizar\(\{[^}]*presentarRespuesta\(\)/);
  assert.match(envio, /borrador: iniciarIntento\(borrador\)/);
  assert.equal((envio.match(/academia\.responderConsultaAdmin\(/g) ?? []).length, 1);
  assert.match(envio, /responderConsultaAdmin\(id, borrador\)/);
});

test('historial ordena estado, fecha y cuerpo persistido; solo fallos e incertidumbre tienen detalle', () => {
  const historial = fuente.slice(fuente.indexOf('{respuestas.map'), fuente.indexOf('</ol>'));
  assert.match(historial, /presentarRespuesta\(respuesta\)/);
  assert.match(historial, /<strong>\{feedback\.etiqueta\}<\/strong>\s*<p><time dateTime=\{respuesta\.creadaEn\}>\{fechaRespuesta\(respuesta\.creadaEn\)\}<\/time><\/p>\s*<div className="admin-reply-body">\{respuesta\.mensaje\}<\/div>/);
  assert.match(historial, /\{respuesta\.estado !== 'ACEPTADA' && <p>\{feedback\.aviso\}<\/p>\}/);
  assert.doesNotMatch(historial, /respuesta\.error(?:Codigo|Mensaje)|dangerouslySetInnerHTML/);
});

test('formulario omite aviso exitoso duplicado y mantiene errores y advertencias accesibles', () => {
  const formulario = fuente.slice(fuente.indexOf('<form onSubmit={enviar}'), fuente.indexOf('</form>'));
  assert.match(formulario, /\{vista\.aviso && vista\.tipoAviso !== 'success' && <p role=\{vista\.tipoAviso === 'error' \? 'alert' : 'status'\}>\{vista\.aviso\}<\/p>\}/);
  assert.match(envio, /if \(invalidacion\) \{ actualizar\(\{ aviso: invalidacion, tipoAviso: 'error' \}\)/);
  assert.doesNotMatch(formulario, /admin-success/);
});
