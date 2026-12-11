import * as respuestasConsulta from '../src/utils/respuestasConsulta.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearBorrador, editarBorrador, iniciarIntento, confirmarIntento, nuevoIntento, validarMensaje, errorRespuesta } from '../src/utils/respuestasConsulta.js';

test('almacén conserva snapshots inmutables, suscripciones y borradores al reabrir', () => {
  const almacen = respuestasConsulta.crearAlmacenRespuestas();
  almacen.abrir('a');
  const inicial = almacen.obtener('a');
  const cambios = [];
  const salir = almacen.suscribir('a', () => cambios.push(almacen.obtener('a')));
  const bloqueado = iniciarIntento(editarBorrador(inicial.borrador, 'Hola'));
  almacen.actualizar('a', { borrador: bloqueado, pendiente: true, cargando: false });
  assert.equal(inicial.borrador.mensaje, '');
  assert.equal(inicial.pendiente, false);
  assert.notEqual(almacen.obtener('a'), inicial);
  assert.equal(cambios.length, 1);
  salir();
  almacen.abrir('b');
  almacen.actualizar('a', { borrador: confirmarIntento(bloqueado, { estado: 'ACEPTADA' }), pendiente: false });
  assert.equal(cambios.length, 1);
  almacen.abrir('a');
  assert.equal(almacen.obtener('a').borrador.estado, 'ACEPTADA');
  assert.equal(almacen.obtener('a').borrador.mensaje, '');
  assert.equal(almacen.obtener('b').borrador.estado, null);
});

test('revisiones invalidan lecturas tardías por consulta sin perder intento incierto', () => {
  const almacen = respuestasConsulta.crearAlmacenRespuestas();
  almacen.abrir('a');
  const lectura = almacen.nuevaRevision('a');
  const otraConsulta = almacen.nuevaRevision('b');
  const envio = almacen.nuevaRevision('a');
  assert.equal(almacen.esActual('a', lectura), false);
  assert.equal(almacen.esActual('a', envio), true);
  assert.equal(almacen.esActual('b', otraConsulta), true);
  const borrador = iniciarIntento(editarBorrador(almacen.obtener('a').borrador, 'Mensaje'));
  almacen.actualizar('a', { borrador });
  almacen.abrir('a');
  assert.equal(almacen.obtener('a').borrador, borrador);
  assert.equal(almacen.obtener('a').borrador.bloqueado, true);
});

test('borrador genera clave segura y estable; envío bloquea edición incluso sin confirmación', () => {
  const inicial = crearBorrador();
  assert.match(inicial.claveIdempotencia, /^[A-Za-z0-9_-]{16,100}$/);
  const editado = editarBorrador(inicial, 'Hola');
  assert.equal(editado.claveIdempotencia, inicial.claveIdempotencia);
  const enviado = iniciarIntento(editado);
  assert.equal(editarBorrador(enviado, 'Otro'), enviado);
  assert.equal(nuevoIntento(enviado), enviado);
  for (const estado of ['ENVIANDO', 'INCIERTA']) {
    const incierto = confirmarIntento(enviado, { estado });
    assert.equal(nuevoIntento(incierto), incierto);
    assert.equal(editarBorrador(incierto, 'Otro'), incierto);
    assert.equal(incierto.claveIdempotencia, inicial.claveIdempotencia);
    assert.equal(incierto.mensaje, 'Hola');
  }
});

test('solo FALLIDA confirmada permite nueva clave explícita; ACEPTADA limpia sin depender de recarga', () => {
  const enviado = iniciarIntento(editarBorrador(crearBorrador(), 'Hola'));
  const fallido = confirmarIntento(enviado, { estado: 'FALLIDA' });
  assert.equal(editarBorrador(fallido, 'Otro'), fallido);
  const nuevo = nuevoIntento(fallido);
  assert.notEqual(nuevo.claveIdempotencia, enviado.claveIdempotencia);
  assert.equal(nuevo.mensaje, 'Hola');
  assert.equal(nuevo.bloqueado, false);
  const aceptado = confirmarIntento(enviado, { estado: 'ACEPTADA' });
  assert.equal(aceptado.mensaje, '');
  assert.equal(aceptado.estado, 'ACEPTADA');
  assert.notEqual(aceptado.claveIdempotencia, enviado.claveIdempotencia);
});

test('estados usan etiquetas breves sin afirmar entrega ni ocultar fallos', () => {
  assert.deepEqual(respuestasConsulta.estadosRespuesta, {
    ENVIANDO: 'Enviando', ACEPTADA: 'Correo enviado',
    FALLIDA: 'No se pudo enviar', INCIERTA: 'Envío sin confirmar',
  });
});

test('presentación simplifica éxito y distingue fallo e incertidumbre sin diagnósticos externos', () => {
  assert.equal(typeof respuestasConsulta.presentarRespuesta, 'function');
  const presentar = respuestasConsulta.presentarRespuesta;
  const aceptada = presentar({ estado: 'ACEPTADA' });
  assert.equal(aceptada.tipoAviso, 'success');
  assert.equal(aceptada.etiqueta, 'Correo enviado');
  assert.equal(aceptada.aviso, 'Correo enviado');
  assert.doesNotMatch(JSON.stringify(aceptada), /SMTP|garantiza|lectura/i);
  for (const errorCodigo of ['SMTP_RECHAZADO', 'SMTP_NO_ACEPTADO', 'CORREO_NO_DISPONIBLE', 'CORREO_SIMULADO', 'password SMTP raw']) {
    const fallida = presentar({ estado: 'FALLIDA', errorCodigo, errorMensaje: 'password SMTP raw' });
    assert.equal(fallida.tipoAviso, 'error');
    assert.equal(fallida.aviso, errorRespuesta(errorCodigo));
    assert.equal(fallida.etiqueta, respuestasConsulta.estadosRespuesta.FALLIDA);
    assert.doesNotMatch(JSON.stringify(fallida), /password/);
  }
  for (const estado of ['ENVIANDO', 'INCIERTA', 'DESCONOCIDO', undefined, null, 'toString']) {
    const feedback = presentar({ estado, errorCodigo: 'SMTP_RECHAZADO' });
    assert.equal(feedback.tipoAviso, 'warning');
    assert.match(feedback.aviso, /No pudimos confirmar/);
    assert.ok(feedback.etiqueta);
    const borrador = iniciarIntento(editarBorrador(crearBorrador(), 'Texto original'));
    const confirmado = confirmarIntento(borrador, { estado });
    assert.equal(confirmado.mensaje, borrador.mensaje);
    assert.equal(confirmado.claveIdempotencia, borrador.claveIdempotencia);
    assert.equal(confirmado.bloqueado, true);
    assert.equal(nuevoIntento(confirmado), confirmado);
  }
  assert.equal(presentar().tipoAviso, 'warning');
});

test('validación refleja texto plano de backend y errores nunca exponen detalles SMTP', () => {
  for (const valor of ['', '   ', 'a'.repeat(5001), 'hola\u0000', 'hola\u007f']) assert.ok(validarMensaje(valor));
  for (const valor of ['Hola', 'a'.repeat(5000), 'Hola\n\tchau']) assert.equal(validarMensaje(valor), '');
  for (const codigo of ['SMTP_RECHAZADO', 'SMTP_NO_ACEPTADO', 'CORREO_NO_DISPONIBLE', 'CORREO_SIMULADO']) {
    assert.equal(errorRespuesta(codigo), 'No se pudo enviar.');
  }
  assert.equal(errorRespuesta('RESULTADO_DESCONOCIDO'), 'No pudimos confirmar el envío.');
  assert.equal(validarMensaje('hola\u0000'), 'Revisá el mensaje: hay caracteres no permitidos.');
  assert.equal(errorRespuesta('password SMTP raw'), errorRespuesta('RESULTADO_DESCONOCIDO'));
});
