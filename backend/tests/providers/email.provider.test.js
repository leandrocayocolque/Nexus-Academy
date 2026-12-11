import { describe, expect, it, vi } from 'vitest';
import { ProveedorCorreoConsola } from '../../src/providers/email/console.adapter.js';
import { crearProveedorCorreo } from '../../src/providers/email/email.factory.js';
import {
  ProveedorCorreoMemoria,
  ProveedorCorreoNoDisponible
} from '../../src/providers/email/email.provider.js';

const CONFIGURACION_SMTP = {
  proveedor: 'nodemailer',
  smtpHost: 'smtp.example.com',
  smtpPort: 587,
  smtpSeguro: false,
  smtpUser: 'usuario',
  smtpPassword: 'secreto',
  remitente: 'NEXUS <noreply@example.com>',
  destinatarioNotificaciones: 'admin@example.com'
};

describe('Respuestas por correo', () => {
  const mensaje = {
    destinatario: 'persona@example.com',
    asunto: 'Re: Consulta',
    mensaje: '<b>texto</b>'
  };
  function crear(sendMail) {
    return crearProveedorCorreo({
      configuracion: CONFIGURACION_SMTP,
      ambiente: 'production',
      registrador: { info: vi.fn(), error: vi.fn() },
      cargarNodemailer: async () => ({ default: { createTransport: () => ({ sendMail }) } })
    });
  }
  it('exige aceptación del destinatario y envía sólo texto sin HTML', async () => {
    const sendMail = vi
      .fn()
      .mockResolvedValue({ accepted: ['persona@example.com'], messageId: 'smtp-1' });
    await expect(crear(sendMail).enviarRespuestaConsulta(mensaje)).resolves.toEqual({
      estado: 'ACEPTADA',
      id: 'smtp-1'
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: CONFIGURACION_SMTP.remitente,
      to: { address: mensaje.destinatario },
      subject: mensaje.asunto,
      text: mensaje.mensaje,
      disableFileAccess: true,
      disableUrlAccess: true
    });
  });
  it.each([
    [{ rejected: ['persona@example.com'] }, 'FALLIDA'],
    [{ messageId: 'sin-confirmacion' }, 'INCIERTA'],
    [{ accepted: ['otro@example.com'] }, 'INCIERTA']
  ])('no confunde resolución SMTP con aceptación', async (resultado, estado) => {
    await expect(
      crear(vi.fn().mockResolvedValue(resultado)).enviarRespuestaConsulta(mensaje)
    ).resolves.toMatchObject({ estado });
  });
  it.each([
    ['EAUTH', 'FALLIDA'],
    ['ETIMEDOUT', 'INCIERTA'],
    ['ECONNECTION', 'INCIERTA'],
    ['ECONNRESET', 'INCIERTA']
  ])('sanitiza %s', async (code, estado) => {
    const resultado = await crear(
      vi.fn().mockRejectedValue(Object.assign(new Error('secreto'), { code }))
    ).enviarRespuestaConsulta(mensaje);
    expect(resultado.estado).toBe(estado);
    expect(JSON.stringify(resultado)).not.toContain('secreto');
  });
  it('memoria y proveedor no disponible tampoco afirman aceptación', async () => {
    await expect(
      new ProveedorCorreoMemoria().enviarRespuestaConsulta(mensaje)
    ).resolves.toMatchObject({ estado: 'FALLIDA', errorCodigo: 'CORREO_SIMULADO' });
    await expect(
      new ProveedorCorreoNoDisponible().enviarRespuestaConsulta(mensaje)
    ).resolves.toMatchObject({ estado: 'FALLIDA', errorCodigo: 'CORREO_NO_DISPONIBLE' });
  });
  it.each([
    [{ code: 'EENVELOPE', responseCode: 550 }, 'FALLIDA'],
    [{ command: 'DATA', responseCode: 451 }, 'FALLIDA'],
    [{ command: 'DATA', code: 'ETIMEDOUT' }, 'INCIERTA']
  ])('distingue rechazo explícito de desconexión al enviar DATA', async (error, estado) => {
    await expect(
      crear(vi.fn().mockRejectedValue(error)).enviarRespuestaConsulta(mensaje)
    ).resolves.toMatchObject({ estado });
  });
  it('consola nunca simula aceptación SMTP', async () => {
    const proveedor = new ProveedorCorreoConsola({ registrador: { info: vi.fn() } });
    await expect(proveedor.enviarRespuestaConsulta(mensaje)).resolves.toMatchObject({
      estado: 'FALLIDA',
      errorCodigo: 'CORREO_SIMULADO'
    });
  });
});

describe('Proveedores de correo', () => {
  it('selecciona consola en desarrollo y no registra tokens ni enlaces completos', async () => {
    const registrador = { info: vi.fn(), error: vi.fn() };
    const proveedor = crearProveedorCorreo({
      configuracion: { proveedor: 'console' },
      ambiente: 'development',
      registrador
    });

    expect(proveedor).toBeInstanceOf(ProveedorCorreoConsola);
    await proveedor.enviarRestablecimientoContrasena({
      destinatario: 'admin@example.com',
      nombre: 'Admin',
      enlace: 'https://app.example/reset?token=token-super-secreto',
      expiraEn: new Date('2027-01-01')
    });

    const registro = JSON.stringify(registrador.info.mock.calls);
    expect(registro).not.toContain('token-super-secreto');
    expect(registro).not.toContain('https://app.example/reset');
  });

  it('degrada sin bloquear y falla de forma segura sólo al invocar', async () => {
    const proveedor = crearProveedorCorreo({
      configuracion: { proveedor: 'nodemailer' },
      ambiente: 'production',
      registrador: { info: vi.fn(), error: vi.fn() }
    });

    await expect(
      proveedor.enviarConfirmacionConsulta({
        destinatario: 'persona@example.com',
        nombre: 'Persona',
        consultaId: 'consulta-1'
      })
    ).rejects.toMatchObject({
      codigo: 'SERVICIO_EXTERNO_NO_DISPONIBLE',
      codigoEstado: 503
    });
  });

  it('carga Nodemailer una sola vez al primer envío y construye payloads seguros', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'mensaje-1' });
    const createTransport = vi.fn(() => ({ sendMail }));
    const cargarNodemailer = vi.fn(async () => ({ default: { createTransport } }));
    const proveedor = crearProveedorCorreo({
      configuracion: CONFIGURACION_SMTP,
      ambiente: 'production',
      registrador: { info: vi.fn(), error: vi.fn() },
      cargarNodemailer
    });

    expect(cargarNodemailer).not.toHaveBeenCalled();
    await proveedor.enviarRestablecimientoContrasena({
      destinatario: 'admin@example.com',
      nombre: 'Admin',
      enlace: 'https://app.example/reset?token=opaco',
      expiraEn: new Date('2027-01-01T01:00:00.000Z')
    });
    await proveedor.enviarConfirmacionConsulta({
      destinatario: 'persona@example.com',
      nombre: 'Persona',
      consultaId: 'consulta-1'
    });
    await proveedor.enviarNotificacionNuevaConsulta({
      consulta: {
        id: 'consulta-1',
        nombre: 'Persona',
        correo: 'persona@example.com',
        asunto: 'Consulta',
        mensaje: 'Contenido'
      }
    });

    expect(cargarNodemailer).toHaveBeenCalledOnce();
    expect(createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      auth: { user: 'usuario', pass: 'secreto' }
    });
    expect(sendMail).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        from: 'NEXUS <noreply@example.com>',
        to: 'admin@example.com',
        subject: expect.stringContaining('Restablecimiento')
      })
    );
    expect(sendMail).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ to: 'admin@example.com', subject: 'Nueva consulta: Consulta' })
    );
  });

  it('comparte un transporte y remitente entre notificación a Nexus y respuesta al visitante guardado', async () => {
    const consulta = {
      id: 'consulta-guardada',
      nombre: 'Visitante',
      correo: 'visitante@example.com',
      asunto: 'Cursos',
      mensaje: 'Quisiera información'
    };
    const sendMail = vi
      .fn()
      .mockResolvedValueOnce({ accepted: [CONFIGURACION_SMTP.destinatarioNotificaciones] })
      .mockResolvedValueOnce({ accepted: [consulta.correo], messageId: 'respuesta-aceptada' })
      .mockResolvedValueOnce({ messageId: 'sin-aceptacion' });
    const createTransport = vi.fn(() => ({ sendMail }));
    const cargarNodemailer = vi.fn(async () => ({ default: { createTransport } }));
    // El ambiente explícito evita consola de test; todo SMTP queda sustituido, sin red.
    const proveedor = crearProveedorCorreo({
      configuracion: CONFIGURACION_SMTP,
      ambiente: 'production',
      registrador: { info: vi.fn(), error: vi.fn() },
      cargarNodemailer
    });
    await proveedor.enviarNotificacionNuevaConsulta({ consulta });
    const respuesta = {
      destinatario: consulta.correo,
      asunto: `Re: ${consulta.asunto}`,
      mensaje: 'Te contamos'
    };
    await expect(proveedor.enviarRespuestaConsulta(respuesta)).resolves.toEqual({
      estado: 'ACEPTADA',
      id: 'respuesta-aceptada'
    });
    await expect(proveedor.enviarRespuestaConsulta(respuesta)).resolves.toMatchObject({
      estado: 'INCIERTA'
    });
    expect(cargarNodemailer).toHaveBeenCalledOnce();
    expect(createTransport).toHaveBeenCalledOnce();
    expect(sendMail).toHaveBeenCalledTimes(3);
    expect(sendMail).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        from: CONFIGURACION_SMTP.remitente,
        to: CONFIGURACION_SMTP.destinatarioNotificaciones
      })
    );
    expect(sendMail).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        from: CONFIGURACION_SMTP.remitente,
        to: { address: consulta.correo },
        text: respuesta.mensaje
      })
    );
    expect(consulta.correo).not.toBe(CONFIGURACION_SMTP.destinatarioNotificaciones);
  });

  it('sanitiza errores externos sin filtrar el detalle del proveedor', async () => {
    const registrador = { info: vi.fn(), error: vi.fn() };
    const proveedor = crearProveedorCorreo({
      configuracion: CONFIGURACION_SMTP,
      ambiente: 'production',
      registrador,
      cargarNodemailer: async () => ({
        default: {
          createTransport: () => ({
            sendMail: vi
              .fn()
              .mockRejectedValue(
                Object.assign(new Error('535 contraseña SMTP incorrecta'), { code: 'EAUTH' })
              )
          })
        }
      })
    });

    await expect(
      proveedor.enviarConfirmacionConsulta({
        destinatario: 'persona@example.com',
        nombre: 'Persona',
        consultaId: 'consulta-1'
      })
    ).rejects.toMatchObject({
      codigo: 'SERVICIO_EXTERNO_NO_DISPONIBLE',
      message: expect.not.stringContaining('contraseña SMTP')
    });
    expect(JSON.stringify(registrador.error.mock.calls)).not.toContain('contraseña SMTP');
  });
});
