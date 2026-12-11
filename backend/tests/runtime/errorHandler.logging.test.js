import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { manejarError } from '../../src/shared/errors/errorHandler.js';

describe('Registro de errores inesperados', () => {
  it('conserva mensaje y stack en Pino sin exponerlos en la respuesta HTTP', () => {
    const lineas = [];
    const registrador = pino(
      { level: 'error' },
      { write: (linea) => lineas.push(linea) }
    );
    const error = new Error('fallo-interno-solo-para-el-registro');
    const solicitud = {
      log: registrador.child({ requestId: 'solicitud-prueba' }),
      method: 'GET',
      path: '/api/consultas',
      id: 'solicitud-prueba'
    };
    const respuesta = { status: vi.fn().mockReturnThis(), json: vi.fn() };

    manejarError(error, solicitud, respuesta, vi.fn());

    expect(respuesta.status).toHaveBeenCalledExactlyOnceWith(500);
    expect(respuesta.json).toHaveBeenCalledExactlyOnceWith({
      error: { codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error interno.' }
    });
    const cuerpo = JSON.stringify(respuesta.json.mock.calls[0][0]);
    expect(cuerpo).not.toContain(error.message);
    expect(cuerpo).not.toContain(error.stack);

    expect(lineas).toHaveLength(1);
    const entrada = JSON.parse(lineas[0]);
    expect(entrada).toMatchObject({
      level: 50,
      requestId: solicitud.id,
      codigo: 'ERROR_INTERNO',
      metodo: solicitud.method,
      ruta: solicitud.path,
      idSolicitud: solicitud.id,
      msg: 'Error no controlado durante la solicitud',
      err: { type: 'Error', message: error.message, stack: error.stack }
    });
  });
});
