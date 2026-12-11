import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { crearServicioConsultas } from '../../src/modules/inquiries/inquiries.service.js';
import { crearServicioDashboard } from '../../src/modules/dashboard/dashboard.service.js';
import {
  ErrorConsultaNoEncontrada,
  ErrorPromocionNoEncontrada
} from '../../src/shared/errors/AppError.js';
import { crearLimitador } from '../../src/shared/middlewares/rateLimiters.js';
import { crearAppPrueba, crearServiciosSimulados, tokenAdmin } from './helpers.js';

const CONSULTA = {
  nombre: 'Persona',
  correo: 'persona@example.com',
  asunto: 'Información',
  mensaje: 'Quisiera recibir más información.'
};

describe('API de consultas', () => {
  it('protege respuestas y toma el actor del token, nunca del cuerpo', async () => {
    const servicios = crearServiciosSimulados();
    const resultado = { repetida: false, respuesta: { id: 'r1', estado: 'ACEPTADA' } };
    servicios.consultas.responderConsulta.mockResolvedValue(resultado);
    const app = crearAppPrueba(servicios);
    const datos = { mensaje: 'Respuesta.', claveIdempotencia: 'clave-segura-001' };
    await request(app).post('/api/admin/consultas/q1/respuestas').send(datos).expect(401);
    await request(app)
      .post('/api/admin/consultas/q1/respuestas')
      .set('Authorization', tokenAdmin())
      .send(datos)
      .expect(200, resultado);
    expect(servicios.consultas.responderConsulta).toHaveBeenCalledExactlyOnceWith(
      'q1',
      datos,
      'admin-1'
    );
  });

  it('valida el contrato real y expone historial sin reenviar duplicados', async () => {
    const datos = { mensaje: 'Respuesta de NEXUS.', claveIdempotencia: 'clave-segura-001' };
    let guardada;
    const repositorioConsultas = {
      buscarPorId: vi.fn(async () => ({
        id: 'q1',
        correo: CONSULTA.correo,
        asunto: CONSULTA.asunto,
        respuestas: guardada ? [guardada] : []
      })),
      listar: vi.fn(),
      crear: vi.fn(),
      actualizarEstado: vi.fn(),
      eliminar: vi.fn(),
      reservarRespuesta: vi.fn(async (entrada) => {
        if (guardada) return { creada: false, respuesta: guardada };
        guardada = { id: 'r1', estado: 'ENVIANDO', ...entrada };
        return { creada: true, respuesta: guardada };
      }),
      finalizarRespuesta: vi.fn(async (id, resultado) => {
        guardada = { ...guardada, ...resultado };
        return guardada;
      })
    };
    const proveedorCorreo = {
      enviarNotificacionNuevaConsulta: vi.fn(),
      enviarRespuestaConsulta: vi.fn(async () => ({ estado: 'ACEPTADA', id: 'smtp-1' }))
    };
    const servicios = crearServiciosSimulados({
      consultas: crearServicioConsultas({
        repositorioConsultas,
        proveedorCorreo,
        repositorioCursos: { buscarPorId: vi.fn() }
      })
    });
    const app = crearAppPrueba(servicios);
    const ruta = '/api/admin/consultas/q1/respuestas';
    await request(app)
      .post(ruta)
      .set('Authorization', 'Bearer token-invalido')
      .send(datos)
      .expect(401);
    for (const entrada of [
      { ...datos, destinatario: 'otro@example.com' },
      { ...datos, actorId: 'otro' },
      { ...datos, mensaje: '' },
      { ...datos, claveIdempotencia: 'corta' }
    ]) {
      await request(app).post(ruta).set('Authorization', tokenAdmin()).send(entrada).expect(400);
    }
    expect(repositorioConsultas.reservarRespuesta).not.toHaveBeenCalled();
    const primera = await request(app)
      .post(ruta)
      .set('Authorization', tokenAdmin())
      .send(datos)
      .expect(200);
    expect(primera.body).toMatchObject({
      repetida: false,
      respuesta: { estado: 'ACEPTADA', actorId: 'admin-1', proveedorId: 'smtp-1' }
    });
    const repetida = await request(app)
      .post(ruta)
      .set('Authorization', tokenAdmin())
      .send(datos)
      .expect(200);
    expect(repetida.body.repetida).toBe(true);
    expect(proveedorCorreo.enviarRespuestaConsulta).toHaveBeenCalledOnce();
    await request(app)
      .post(ruta)
      .set('Authorization', tokenAdmin())
      .send({ ...datos, mensaje: 'Texto diferente' })
      .expect(409);
    const detalle = await request(app)
      .get('/api/admin/consultas/q1')
      .set('Authorization', tokenAdmin())
      .expect(200);
    expect(detalle.body.respuestas).toEqual([primera.body.respuesta]);
    repositorioConsultas.buscarPorId.mockResolvedValue(null);
    await request(app).post(ruta).set('Authorization', tokenAdmin()).send(datos).expect(404);
  });

  it('recibe consultas públicas', async () => {
    const servicios = crearServiciosSimulados();
    servicios.consultas.crearConsulta.mockResolvedValue({ id: 'q1', estado: 'PENDIENTE' });

    await request(crearAppPrueba(servicios))
      .post('/api/consultas')
      .send(CONSULTA)
      .expect(201, { id: 'q1', estado: 'PENDIENTE' });
    expect(servicios.consultas.crearConsulta).toHaveBeenCalledWith(CONSULTA);
  });

  it('limita el envío de consultas', async () => {
    const aplicacion = crearAppPrueba(crearServiciosSimulados(), {
      limitadorConsulta: crearLimitador({ ventanaMs: 60_000, maximo: 1 })
    });

    await request(aplicacion).post('/api/consultas').send(CONSULTA).expect(201);
    await request(aplicacion).post('/api/consultas').send(CONSULTA).expect(429);
  });

  it('gestiona las consultas como administrador', async () => {
    const servicios = crearServiciosSimulados();
    servicios.consultas.cambiarEstadoConsulta.mockResolvedValue({ id: 'q1', estado: 'LEIDA' });
    const aplicacion = crearAppPrueba(servicios);
    const autorizacion = tokenAdmin();

    await request(aplicacion)
      .get('/api/admin/consultas?estado=PENDIENTE')
      .set('Authorization', autorizacion)
      .expect(200);
    await request(aplicacion)
      .get('/api/admin/consultas/q1')
      .set('Authorization', autorizacion)
      .expect(200);
    await request(aplicacion)
      .patch('/api/admin/consultas/q1/estado')
      .set('Authorization', autorizacion)
      .send({ estado: 'LEIDA' })
      .expect(200, { id: 'q1', estado: 'LEIDA' });
    await request(aplicacion)
      .delete('/api/admin/consultas/q1')
      .set('Authorization', autorizacion)
      .expect(200);

    expect(servicios.consultas.listarConsultas).toHaveBeenCalledWith({ estado: 'PENDIENTE' });
    expect(servicios.consultas.obtenerConsulta).toHaveBeenCalledWith('q1');
    expect(servicios.consultas.cambiarEstadoConsulta).toHaveBeenCalledWith('q1', {
      estado: 'LEIDA'
    });
    expect(servicios.consultas.eliminarConsulta).toHaveBeenCalledWith('q1');
  });

  it('no expone el listado sin autenticación y traduce 404', async () => {
    const servicios = crearServiciosSimulados();
    servicios.consultas.obtenerConsulta.mockRejectedValue(new ErrorConsultaNoEncontrada());
    const aplicacion = crearAppPrueba(servicios);

    await request(aplicacion).get('/api/admin/consultas').expect(401);
    await request(aplicacion)
      .get('/api/admin/consultas/nada')
      .set('Authorization', tokenAdmin())
      .expect(404);
  });
});

describe('API de promociones', () => {
  it('lista públicamente sólo las promociones vigentes', async () => {
    const servicios = crearServiciosSimulados();
    servicios.promociones.listarPromocionesActivas.mockResolvedValue({ datos: [] });

    await request(crearAppPrueba(servicios))
      .get('/api/promociones?buscar=verano')
      .expect(200, { datos: [] });
    expect(servicios.promociones.listarPromocionesActivas).toHaveBeenCalledWith({
      buscar: 'verano'
    });
    expect(servicios.promociones.listarPromocionesAdministracion).not.toHaveBeenCalled();
  });

  it('administra promociones', async () => {
    const servicios = crearServiciosSimulados();
    servicios.promociones.crearPromocion.mockResolvedValue({ id: 'p1' });
    servicios.promociones.eliminarPromocion.mockRejectedValue(new ErrorPromocionNoEncontrada());
    const aplicacion = crearAppPrueba(servicios);
    const autorizacion = tokenAdmin();
    const promocion = { titulo: 'Verano', porcentajeDescuento: 20 };

    await request(aplicacion)
      .get('/api/admin/promociones?estado=INACTIVA')
      .set('Authorization', autorizacion)
      .expect(200);
    await request(aplicacion)
      .post('/api/admin/promociones')
      .set('Authorization', autorizacion)
      .send(promocion)
      .expect(201, { id: 'p1' });
    await request(aplicacion)
      .patch('/api/admin/promociones/p1')
      .set('Authorization', autorizacion)
      .send({ porcentajeDescuento: 30 })
      .expect(200);
    await request(aplicacion)
      .delete('/api/admin/promociones/p1')
      .set('Authorization', autorizacion)
      .expect(404);

    expect(servicios.promociones.crearPromocion).toHaveBeenCalledWith(promocion);
    expect(servicios.promociones.actualizarPromocion).toHaveBeenCalledWith('p1', {
      porcentajeDescuento: 30
    });
  });
});

describe('API de dashboard', () => {
  it('arma el período desde los query params y devuelve las métricas', async () => {
    const repositorioDashboard = {
      obtenerResumen: async () => ({ cursos: 24 }),
      obtenerConsultasPorEstado: async () => [],
      obtenerConsultasPorMes: async (periodo) => [periodo],
      obtenerCursosMasConsultados: async () => [],
      obtenerCategoriasMasConsultadas: async () => [],
      obtenerCursosConBajaDisponibilidad: async () => []
    };
    const servicios = crearServiciosSimulados({
      dashboard: crearServicioDashboard({ repositorioDashboard })
    });
    const aplicacion = crearAppPrueba(servicios);

    const respuesta = await request(aplicacion)
      .get('/api/admin/dashboard?desde=2027-01-01&hasta=2027-06-30&limite=5')
      .set('Authorization', tokenAdmin())
      .expect(200);

    expect(respuesta.body.resumen).toEqual({ cursos: 24 });
    expect(respuesta.body.consultasPorMes[0]).toEqual({
      desde: '2027-01-01T00:00:00.000Z',
      hasta: '2027-06-30T00:00:00.000Z'
    });

    await request(aplicacion)
      .get('/api/admin/dashboard?desde=2027-06-30&hasta=2027-01-01')
      .set('Authorization', tokenAdmin())
      .expect(400);
    await request(aplicacion).get('/api/admin/dashboard').expect(401);
  });
});
