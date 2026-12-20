/**
 * Crea o restablece la cuenta única del admin (usuario + frase de contraseña).
 *
 *   pnpm --filter admin user:set                  → D1 LOCAL (SQLite en apps/admin/.wrangler, sin internet)
 *   pnpm --filter admin user:set --env staging    → D1 remota de staging (pide confirmación)
 *   pnpm --filter admin user:set --env production → D1 remota de producción (pide confirmación)
 *
 * Pide el usuario y la frase por teclado (la frase no se muestra). En local acepta contraseñas
 * cortas (p. ej. admin/admin); en staging y producción exige mínimo 14 caracteres. Para automatizar, sin TTY,
 * lee ADMIN_USERNAME y ADMIN_PASSWORD del entorno. Siempre cierra todas las sesiones abiertas.
 * La frase nunca se escribe en disco: solo su hash PBKDF2, en un SQL temporal que se borra al final.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { PASSWORD_MAX, passwordSchema, usernameSchema } from '@zitdcars/shared';
import { z } from 'zod';
import { nuevoId } from '../src/worker/auth/crypto';
import { hashPassword } from '../src/worker/auth/password';

type Entorno = 'local' | 'staging' | 'production';

function leerEntorno(): Entorno {
  const i = process.argv.indexOf('--env');
  const valor = i === -1 ? 'local' : process.argv[i + 1];
  if (valor === 'local' || valor === 'staging' || valor === 'production') return valor;
  console.error(`Entorno no válido: ${valor}. Usa local, staging o production.`);
  process.exit(1);
}

function preguntar(texto: string, oculto = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      // No repetir en pantalla lo que se escribe (solo el texto de la pregunta).
      const r = rl as unknown as { _writeToOutput: (s: string) => void };
      r._writeToOutput = (s: string) => {
        if (s.includes(texto)) process.stdout.write(texto);
      };
    }
    rl.question(texto, (respuesta) => {
      rl.close();
      if (oculto) process.stdout.write('\n');
      resolve(respuesta);
    });
  });
}

// Se ejecuta el binario de wrangler con node directamente: sin shell, los argumentos no se reinterpretan.
const WRANGLER = join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js');

function wrangler(args: string[]) {
  const r = spawnSync(process.execPath, [WRANGLER, ...args], { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`\nFalló: wrangler ${args.join(' ')}`);
    process.exit(r.status ?? 1);
  }
}

async function main() {
  const entorno = leerEntorno();
  const interactivo = process.stdin.isTTY === true;

  let username: string;
  let password: string;
  if (interactivo) {
    console.log(`Cuenta del admin · entorno ${entorno.toUpperCase()}\n`);
    username = await preguntar('Usuario: ');
    password = await preguntar(
      entorno === 'local' ? 'Contraseña: ' : 'Frase de contraseña (mín. 14 caracteres): ',
      true,
    );
    const repetida = await preguntar('Repite la frase: ', true);
    if (password !== repetida) {
      console.error('Las frases no coinciden.');
      process.exit(1);
    }
  } else {
    username = process.env.ADMIN_USERNAME ?? '';
    password = process.env.ADMIN_PASSWORD ?? '';
  }

  const u = usernameSchema.safeParse(username);
  // En LOCAL se acepta cualquier contraseña (p. ej. admin/admin para desarrollar).
  // En staging y producción se exige la frase larga (mín. 14 caracteres).
  const esquema =
    entorno === 'local' ? z.string().min(1, 'La contraseña no puede estar vacía').max(PASSWORD_MAX) : passwordSchema;
  const p = esquema.safeParse(password);
  if (!u.success || !p.success) {
    for (const e of [...(u.error?.issues ?? []), ...(p.error?.issues ?? [])]) console.error(`✗ ${e.message}`);
    process.exit(1);
  }

  if (entorno !== 'local') {
    const ok = interactivo
      ? await preguntar(`\nVas a REEMPLAZAR la cuenta en ${entorno} y cerrar todas sus sesiones. Escribe "${entorno}" para confirmar: `)
      : process.env.CONFIRMAR;
    if (ok !== entorno) {
      console.error('Cancelado.');
      process.exit(1);
    }
  }

  const h = await hashPassword(p.data);
  const lit = (v: string | number) => (typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);
  const sql = [
    'DELETE FROM sesiones;',
    'DELETE FROM intentos_login;',
    'DELETE FROM usuario;',
    `INSERT INTO usuario (id, username, password_hash, salt, iteraciones) VALUES (${[
      nuevoId(),
      u.data.toLowerCase(),
      h.hash,
      h.salt,
      h.iteraciones,
    ]
      .map(lit)
      .join(', ')});`,
  ].join('\n');

  const destino = entorno === 'local' ? ['--local'] : ['--env', entorno, '--remote'];
  const dir = mkdtempSync(join(tmpdir(), 'zr-user-'));
  const archivo = join(dir, 'usuario.sql');
  try {
    // En local se aplican primero las migraciones pendientes (es idempotente).
    if (entorno === 'local') wrangler(['d1', 'migrations', 'apply', 'DB', '--local']);
    writeFileSync(archivo, sql, { mode: 0o600 });
    wrangler(['d1', 'execute', 'DB', ...destino, `--file=${archivo}`]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  console.log(`\n✓ Cuenta "${u.data.toLowerCase()}" lista en ${entorno}. Se cerraron todas las sesiones.`);
}

await main();
