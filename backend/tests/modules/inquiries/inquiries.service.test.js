import { describe, expect, it, vi } from 'vitest';
import { crearServicioConsultas } from '../../../src/modules/inquiries/inquiries.service.js';

const CONSULTA_VALIDA = {
  cursoId: 'curso-1',
  nombre: ' Ana Pérez ',
  correo: ' ANA@Example.COM ',
  telefono: null,
  asunto: ' Información del curso ',
  mensaje: 'Quisiera conocer los horarios disponibles.'
};

function crearContexto() {
  const repositorioConsultas = {
    buscarPorId: vi.fn(),
    listar: vi.fn(),
    crear: vi.fn(),
    actualizarEstado: vi.fn(),
    eliminar: vi.fn(),
    reservarRespuesta: vi.fn(),
    finalizarRespuesta: vi.fn()
  };
  const repositorioCursos = { buscarPorId: vi.fn().mockResolvedValue({ id: 'curso-1' }) };
  const proveedorCorreo = {
    enviarNotificacionNuevaConsulta: vi.fn(),
    enviarRespuestaConsulta: vi.fn()
  };
  const registrador = { warn: vi.fn() };
  return {
    repositorioConsultas,
    repositorioCursos,
    proveedorCorreo,
    registrador,
    servicio: crearServicioConsultas({
      repositorioConsultas,
      repositorioCursos,
      proveedorCorreo,
      registrador
    })
  };
}

describe('Respuestas de consultas', () => {
  const entrada = { mensaje: 'Respuesta en texto plano.', claveIdempotencia: 'clave-segura-001' };
  function preparar() {
    const contexto = crearContexto();
    contexto.repositorioConsultas.buscarPorId.mockResolvedValue({
      id: 'q1',
      correo: 'persona@example.com',
      asunto: 'Horarios\r\nBcc: otro',
      respuestas: []
    });
    contexto.repositorioConsultas.reservarRespuesta.mockImplementation(async (datos) => ({
      creada: true,
      respuesta: { id: 'r1', estado: 'ENVIANDO', ...datos }
    }));
    contexto.repositorioConsultas.finalizarRespuesta.mockImplementation(async (id, datos) => ({
      id,
      ...datos
    }));
    contexto.proveedorCorreo.enviarRespuestaConsulta.mockResolvedValue({
      estado: 'ACEPTADA',
      id: 'smtp-1'
    });
    return contexto;
  }

  it('reserva antes de enviar; deriva destinatario/asunto y finaliza aceptación', async () => {
    const c = preparar();
    await expect(c.servicio.responderConsulta('q1', entrada, 'admin-1')).resolves.toMatchObject({
      repetida: false,
      respuesta: { estado: 'ACEPTADA', proveedorId: 'smtp-1' }
    });
    expect(c.repositorioConsultas.reservarRespuesta).toHaveBeenCalledWith(
      expect.objectContaining({
        consultaId: 'q1',
        actorId: 'admin-1',
        destinatario: 'persona@example.com',
        asunto: 'Re: Horarios Bcc: otro'
      })
    );
    expect(c.repositorioConsultas.reservarRespuesta.mock.invocationCallOrder[0]).toBeLessThan(
      c.proveedorCorreo.enviarRespuestaConsulta.mock.invocationCallOrder[0]
    );
  });

  it('devuelve duplicados sin reenviar y rechaza reutilizar clave con otro texto', async () => {
    const c = preparar();
    c.repositorioConsultas.reservarRespuesta.mockResolvedValue({
      creada: false,
      respuesta: { ...entrada, estado: 'ENVIANDO' }
    });
    await expect(c.servicio.responderConsulta('q1', entrada, 'admin-1')).resolves.toMatchObject({
      repetida: true
    });
    expect(c.proveedorCorreo.enviarRespuestaConsulta).not.toHaveBeenCalled();
    await expect(
      c.servicio.responderConsulta('q1', { ...entrada, mensaje: 'Otro texto' }, 'admin-1')
    ).rejects.toMatchObject({ codigoEstado: 409 });
  });

  it.each(['FALLIDA', 'INCIERTA'])('persiste %s sin afirmar RESPONDIDA', async (estado) => {
    const c = preparar();
    c.proveedorCorreo.enviarRespuestaConsulta.mockResolvedValue({
      estado,
      errorCodigo: 'SMTP_NO_ACEPTADO'
    });
    await expect(c.servicio.responderConsulta('q1', entrada, 'admin-1')).resolves.toMatchObject({
      respuesta: { estado }
    });
  });

  it.each(['ENVIANDO', 'ACEPTADA', 'FALLIDA', 'INCIERTA'])(
    'no reenvía un duplicado %s',
    async (estado) => {
      const c = preparar();
      c.repositorioConsultas.reservarRespuesta.mockResolvedValue({
        creada: false,
        respuesta: { ...entrada, estado }
      });
      await expect(c.servicio.responderConsulta('q1', entrada, 'admin-1')).resolves.toMatchObject({
        repetida: true,
        respuesta: { estado }
      });
      expect(c.proveedorCorreo.enviarRespuestaConsulta).not.toHaveBeenCalled();
    }
  );

  it('no envía si falla la reserva y clasifica errores inesperados como inciertos', async () => {
    const c = preparar();
    c.repositorioConsultas.reservarRespuesta.mockRejectedValueOnce(new Error('sin DB'));
    await expect(c.servicio.responderConsulta('q1', entrada, 'admin-1')).rejects.toThrow('sin DB');
    expect(c.proveedorCorreo.enviarRespuestaConsulta).not.toHaveBeenCalled();
    c.proveedorCorreo.enviarRespuestaConsulta.mockRejectedValue(new Error('credencial secreta'));
    await expect(c.servicio.responderConsulta('q1', entrada, 'admin-1')).resolves.toMatchObject({
      respuesta: { estado: 'INCIERTA', errorCodigo: 'RESULTADO_DESCONOCIDO' }
    });
    expect(JSON.stringify(c.repositorioConsultas.finalizarRespuesta.mock.calls)).not.toContain(
      'credencial'
    );
  });

  it('traduce la restricción de borrado con historial a conflicto', async () => {
    const c = preparar();
    c.repositorioConsultas.eliminar.mockRejectedValue({ codigo: 'REFERENCIA_INVALIDA' });
    await expect(c.servicio.eliminarConsulta('q1')).rejects.toMatchObject({ codigoEstado: 409 });
  });

  it('conserva reserva ante aceptación seguida de fallo de persistencia', async () => {
    const c = preparar();
    c.repositorioConsultas.finalizarRespuesta.mockRejectedValue(new Error('DB caída'));
    await expect(c.servicio.responderConsulta('q1', entrada, 'admin-1')).rejects.toMatchObject({
      codigoEstado: 503,
      codigo: 'RESPUESTA_NO_CONFIRMADA'
    });
    expect(c.proveedorCorreo.enviarRespuestaConsulta).toHaveBeenCalledOnce();
  });

  it('rechaza entradas no acotadas, destinatarios arbitrarios y actor ausente antes de reservar', async () => {
    const c = preparar();
    for (const datos of [
      { ...entrada, mensaje: ' ' },
      { ...entrada, mensaje: 'x'.repeat(5001) },
      { ...entrada, claveIdempotencia: 'x' },
      { ...entrada, destinatario: 'otro@example.com' }
    ]) {
      await expect(c.servicio.responderConsulta('q1', datos, 'admin-1')).rejects.toBeDefined();
    }
    await expect(c.servicio.responderConsulta('q1', entrada, '')).rejects.toBeDefined();
    expect(c.repositorioConsultas.reservarRespuesta).not.toHaveBeenCalled();
  });
});

describe('Servicio de consultas', () => {
  it('persiste antes de enviar el correo y normaliza la entrada', async () => {
    const contexto = crearContexto();
    contexto.repositorioConsultas.crear.mockImplementation(async (datos) => ({
      id: 'consulta-1',
      ...datos
    }));

    const consulta = await contexto.servicio.crearConsulta(CONSULTA_VALIDA);

    expect(contexto.repositorioConsultas.crear).toHaveBeenCalledWith({
      cursoId: 'curso-1',
      nombre: 'Ana Pérez',
      correo: 'ana@example.com',
      telefono: null,
      asunto: 'Información del curso',
      mensaje: 'Quisiera conocer los horarios disponibles.',
      estado: 'PENDIENTE'
    });
    expect(contexto.repositorioConsultas.crear.mock.invocationCallOrder[0]).toBeLessThan(
      contexto.proveedorCorreo.enviarNotificacionNuevaConsulta.mock.invocationCallOrder[0]
    );
    expect(consulta.id).toBe('consulta-1');
  });

  it('conserva la consulta y registra un fallo de correo', async () => {
    const contexto = crearContexto();
    contexto.repositorioConsultas.crear.mockResolvedValue({
      id: 'consulta-1',
      estado: 'PENDIENTE'
    });
    contexto.proveedorCorreo.enviarNotificacionNuevaConsulta.mockRejectedValue(
      new Error('proveedor caído')
    );

    await expect(contexto.servicio.crearConsulta(CONSULTA_VALIDA)).resolves.toMatchObject({
      id: 'consulta-1'
    });
    expect(contexto.registrador.warn).toHaveBeenCalledWith(
      expect.objectContaining({ consultaId: 'consulta-1' }),
      expect.stringContaining('se guardó')
    );
  });

  it('admite consulta sin curso y rechaza una referencia inexistente', async () => {
    const contexto = crearContexto();
    contexto.repositorioConsultas.crear.mockImplementation(async (datos) => ({
      id: 'consulta-1',
      ...datos
    }));

    await contexto.servicio.crearConsulta({ ...CONSULTA_VALIDA, cursoId: null });
    expect(contexto.repositorioCursos.buscarPorId).not.toHaveBeenCalled();
    expect(contexto.repositorioConsultas.crear).toHaveBeenCalledWith(
      expect.objectContaining({ cursoId: null })
    );

    contexto.repositorioCursos.buscarPorId.mockResolvedValue(null);
    await expect(contexto.servicio.crearConsulta(CONSULTA_VALIDA)).rejects.toMatchObject({
      codigo: 'CURSO_NO_ENCONTRADO'
    });
  });

  it('lista con filtros, rango y paginación predeterminada', async () => {
    const contexto = crearContexto();
    contexto.repositorioConsultas.listar.mockResolvedValue({ datos: [], paginacion: {} });

    await contexto.servicio.listarConsultas({
      estado: 'PENDIENTE',
      correo: ' PERSONA@Example.COM ',
      fechaDesde: '2027-01-01',
      fechaHasta: '2027-01-31'
    });

    expect(contexto.repositorioConsultas.listar).toHaveBeenCalledWith(
      expect.objectContaining({
        estado: 'PENDIENTE',
        correo: 'persona@example.com',
        pagina: 1,
        limite: 12,
        fechaDesde: expect.any(Date),
        fechaHasta: expect.any(Date)
      })
    );
  });

  it('obtiene, cambia estado y elimina con errores específicos', async () => {
    const contexto = crearContexto();
    contexto.repositorioConsultas.buscarPorId.mockResolvedValue({ id: 'consulta-1' });
    contexto.repositorioConsultas.actualizarEstado.mockResolvedValue({
      id: 'consulta-1',
      estado: 'RESPONDIDA'
    });

    await expect(contexto.servicio.obtenerConsulta('consulta-1')).resolves.toEqual({
      id: 'consulta-1'
    });
    await contexto.servicio.cambiarEstadoConsulta('consulta-1', { estado: 'RESPONDIDA' });
    await contexto.servicio.eliminarConsulta('consulta-1');
    expect(contexto.repositorioConsultas.actualizarEstado).toHaveBeenCalledWith(
      'consulta-1',
      'RESPONDIDA'
    );

    contexto.repositorioConsultas.buscarPorId.mockResolvedValue(null);
    await expect(contexto.servicio.obtenerConsulta('ausente')).rejects.toMatchObject({
      codigo: 'CONSULTA_NO_ENCONTRADA'
    });
  });
});
