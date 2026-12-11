import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const { scripts } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
);

describe('Confianza TLS del runtime SMTP', () => {
  it.each([
    ['dev', ['node', '--use-system-ca', '--watch', 'src/server.js']],
    ['start', ['node', '--use-system-ca', 'src/server.js']]
  ])('%s usa las CA del sistema y conserva el arranque del servidor', (nombre, argumentos) => {
    expect(scripts[nombre].split(/\s+/)).toEqual(argumentos);
  });

  it.each(['dev', 'start'])('%s no desactiva la validación TLS', (nombre) => {
    expect(scripts[nombre]).not.toMatch(
      /NODE_TLS_REJECT_UNAUTHORIZED|--insecure|--tls-reject-unauthorized|rejectUnauthorized/i
    );
  });
});
