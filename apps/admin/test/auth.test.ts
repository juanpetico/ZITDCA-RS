import { env, exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { FRASE, USUARIO, api, cookieDe, crearUsuario, login } from './helpers';

beforeAll(async () => {
  await crearUsuario();
});

describe('protección de /api/*', () => {
  it('sin sesión todo responde 401, incluso rutas inexistentes', async () => {
    for (const path of ['/api/auth/me', '/api/auth/sesiones', '/api/no-existe']) {
      const res = await api(path);
      expect(res.status, path).toBe(401);
      expect(await res.json()).toEqual({ error: 'no_autenticado' });
    }
  });

  it('con sesión una ruta inexistente responde 404', async () => {
    const cookie = cookieDe(await login('10.0.0.1'));
    expect((await api('/api/no-existe', { cookie })).status).toBe(404);
  });

  it('una cookie inventada no sirve', async () => {
    const res = await api('/api/auth/me', { cookie: '__Host-zr_sid=inventada' });
    expect(res.status).toBe(401);
  });

  it('rechaza POST sin Origin o con otro Origin (CSRF)', async () => {
    const body = { username: USUARIO, password: FRASE };
    const sinOrigen = await api('/api/auth/login', { method: 'POST', body, origin: null });
    expect(sinOrigen.status).toBe(403);
    const otro = await api('/api/auth/login', { method: 'POST', body, origin: 'https://evil.example' });
    expect(otro.status).toBe(403);
    expect(await otro.json()).toEqual({ error: 'origen_invalido' });
  });
});

describe('POST /api/auth/login', () => {
  it('con datos mal formados responde 400', async () => {
    const res = await api('/api/auth/login', { method: 'POST', body: { username: 'x' }, ip: '10.0.1.1' });
    expect(res.status).toBe(400);
  });

  it('con frase incorrecta o usuario inexistente responde 401 genérico', async () => {
    const mala = await login('10.0.1.2', { password: 'no es la frase correcta' });
    expect(mala.status).toBe(401);
    expect(await mala.json()).toEqual({ error: 'credenciales_invalidas' });

    const inexistente = await api('/api/auth/login', {
      method: 'POST',
      ip: '10.0.1.2',
      body: { username: 'otro', password: FRASE },
    });
    expect(inexistente.status).toBe(401);
    expect(inexistente.headers.get('set-cookie')).toBeNull();
  });

  it('el usuario no distingue mayúsculas', async () => {
    const res = await api('/api/auth/login', {
      method: 'POST',
      ip: '10.0.1.3',
      body: { username: 'TALLER', password: FRASE },
    });
    expect(res.status).toBe(200);
  });

  it('crea una cookie segura de 30 días y /me la reconoce', async () => {
    const res = await login('10.0.1.4');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ username: USUARIO });

    const set = res.headers.get('set-cookie') ?? '';
    expect(set).toMatch(/^__Host-zr_sid=/);
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/Secure/i);
    expect(set).toMatch(/SameSite=Lax/i);
    expect(set).toMatch(/Path=\//);
    const expira = /Expires=([^;]+)/i.exec(set)?.[1];
    expect(expira).toBeDefined();
    const dias = (Date.parse(expira!) - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(29);
    expect(dias).toBeLessThanOrEqual(30);

    const me = await api('/api/auth/me', { cookie: cookieDe(res) });
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ username: USUARIO });
  });

  it('sin "mantener sesión" la cookie es de navegador (sin Expires)', async () => {
    const res = await login('10.0.1.5', { remember: false });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).not.toMatch(/Expires|Max-Age/i);
  });

  it('en la base solo se guarda el hash del token', async () => {
    const cookie = cookieDe(await login('10.0.1.6'));
    const token = cookie.split('=')[1]!;
    const { results } = await env.DB.prepare('select token_hash from sesiones').all<{ token_hash: string }>();
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(r.token_hash).not.toBe(token);
      expect(r.token_hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('5 fallos bloquean la IP 15 minutos, incluso con la frase correcta', async () => {
    const ip = '10.0.2.1';
    for (let i = 1; i <= 4; i++) expect((await login(ip, { password: 'equivocada!!!!' })).status).toBe(401);
    const quinto = await login(ip, { password: 'equivocada!!!!' });
    expect(quinto.status).toBe(429);
    const retry = Number(quinto.headers.get('retry-after'));
    expect(retry).toBeGreaterThan(14 * 60);
    expect(retry).toBeLessThanOrEqual(15 * 60);

    expect((await login(ip)).status).toBe(429);
    // Otra IP no está bloqueada.
    expect((await login('10.0.2.2')).status).toBe(200);
  });

  it('un login exitoso reinicia el contador de fallos', async () => {
    const ip = '10.0.2.3';
    for (let i = 0; i < 4; i++) await login(ip, { password: 'equivocada!!!!' });
    expect((await login(ip)).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await login(ip, { password: 'equivocada!!!!' })).status).toBe(401);
  });

  it('registra los inicios de sesión exitosos y fallidos', async () => {
    const cookie = cookieDe(await login('10.0.3.1'));
    const res = await api('/api/auth/inicios', { cookie });
    const { inicios } = (await res.json()) as { inicios: { exito: boolean; ip: string }[] };
    expect(inicios.length).toBeGreaterThan(0);
    expect(inicios.length).toBeLessThanOrEqual(20);
    expect(inicios[0]).toMatchObject({ exito: true, ip: '10.0.3.1' });
    expect(inicios.some((i) => !i.exito)).toBe(true);
  });
});

describe('sesiones', () => {
  it('logout cierra la sesión actual', async () => {
    const cookie = cookieDe(await login('10.0.4.1'));
    expect((await api('/api/auth/logout', { method: 'POST', cookie })).status).toBe(204);
    expect((await api('/api/auth/me', { cookie })).status).toBe(401);
  });

  it('lista las sesiones activas y cierra las de otros dispositivos', async () => {
    const celular = cookieDe(await login('10.0.4.2'));
    const pc = cookieDe(await login('10.0.4.3'));

    const lista = await api('/api/auth/sesiones', { cookie: pc });
    const { sesiones } = (await lista.json()) as { sesiones: { actual: boolean }[] };
    expect(sesiones.filter((s) => s.actual)).toHaveLength(1);
    expect(sesiones.length).toBeGreaterThanOrEqual(2);

    expect((await api('/api/auth/sesiones/cerrar-otras', { method: 'POST', cookie: pc })).status).toBe(204);
    expect((await api('/api/auth/me', { cookie: celular })).status).toBe(401);
    expect((await api('/api/auth/me', { cookie: pc })).status).toBe(200);

    const despues = (await (await api('/api/auth/sesiones', { cookie: pc })).json()) as { sesiones: unknown[] };
    expect(despues.sesiones).toHaveLength(1);
  });
});

describe('POST /api/auth/password', () => {
  it('exige la frase actual y una nueva de al menos 14 caracteres', async () => {
    const cookie = cookieDe(await login('10.0.5.1'));
    const corta = await api('/api/auth/password', {
      method: 'POST',
      cookie,
      ip: '10.0.5.1',
      body: { actual: FRASE, nueva: 'corta' },
    });
    expect(corta.status).toBe(400);

    const mala = await api('/api/auth/password', {
      method: 'POST',
      cookie,
      ip: '10.0.5.1',
      body: { actual: 'no es la actual', nueva: 'otra frase bien larga' },
    });
    expect(mala.status).toBe(400);
    expect(await mala.json()).toEqual({ error: 'password_actual_incorrecta' });
  });

  it('cambia la frase y cierra las demás sesiones', async () => {
    const otra = cookieDe(await login('10.0.5.2'));
    const cookie = cookieDe(await login('10.0.5.3'));
    const nueva = 'la nueva frase del taller';

    const res = await api('/api/auth/password', {
      method: 'POST',
      cookie,
      ip: '10.0.5.3',
      body: { actual: FRASE, nueva },
    });
    expect(res.status).toBe(204);

    expect((await api('/api/auth/me', { cookie })).status).toBe(200);
    expect((await api('/api/auth/me', { cookie: otra })).status).toBe(401);
    expect((await login('10.0.5.4')).status).toBe(401);
    expect((await login('10.0.5.4', { password: nueva })).status).toBe(200);

    await crearUsuario(); // deja la frase original para el resto de los tests
  });
});

describe('rutas públicas', () => {
  it('/api/auth/config no expone secretos', async () => {
    const res = await api('/api/auth/config');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ turnstileSiteKey: null });
  });

  it('las respuestas de la API traen encabezados de seguridad', async () => {
    const res = await api('/api/health');
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('cookie en la red local (celular por http://<IP>)', () => {
  it('por HTTP con IP usa una cookie sin Secure y la sesión funciona', async () => {
    await crearUsuario();
    const base = 'http://192.168.1.50:5173';
    const res = await exports.default.fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json', 'cf-connecting-ip': '10.9.0.1' },
      body: JSON.stringify({ username: USUARIO, password: FRASE, remember: true }),
    });
    expect(res.status).toBe(200);
    const set = res.headers.get('set-cookie') ?? '';
    expect(set).toMatch(/^zr_sid=/);
    expect(set).not.toContain('Secure');
    const cookie = set.split(';')[0]!;
    const me = await exports.default.fetch(`${base}/api/auth/me`, { headers: { cookie } });
    expect(me.status).toBe(200);
    // La cookie sin prefijo no sirve en localhost: ahí solo vale __Host-zr_sid.
    expect((await api('/api/auth/me', { cookie })).status).toBe(401);
  });
});
