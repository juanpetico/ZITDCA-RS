import { asc, eq, presupuestoItems, presupuestos, type Db } from '@zitdcars/db';
import { PRESUPUESTO_ABIERTO, TALLER, decisionClienteSchema, totalItems, type PresupuestoPublico } from '@zitdcars/shared';
import { Hono, type Context } from 'hono';
import { sha256Hex } from '../auth/crypto';
import { validarJson } from '../lib/http';
import { dentroDelLimite } from '../lib/limite';
import { ipCliente, type AppEnv } from '../middleware';
import { aplicarDecision } from './presupuestos';

/**
 * Link público del presupuesto: /api/p/:token, SIN sesión.
 * - El token (128 bits) solo se compara por su hash.
 * - Vence a los 15 días; después responde 410.
 * - Rate limit por IP (en D1), aparte del que se configure en el WAF al desplegar.
 * - Solo muestra lo necesario: nombre de pila, vehículo e ítems. Nada de teléfonos ni ids internos.
 */
export const publicoRoutes = new Hono<AppEnv>();

const DIEZ_MIN = 10 * 60 * 1000;

async function buscar(db: Db, token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  return db.query.presupuestos.findFirst({
    where: eq(presupuestos.tokenHash, await sha256Hex(token)),
    with: {
      cliente: { columns: { nombre: true, tipo: true } },
      vehiculo: { columns: { patente: true, marca: true, modelo: true, anio: true } },
      items: { orderBy: asc(presupuestoItems.createdAt) },
    },
  });
}

type Encontrado = NonNullable<Awaited<ReturnType<typeof buscar>>>;

function vistaPublica(p: Encontrado): PresupuestoPublico {
  return {
    numero: p.numero,
    estado: p.estado,
    // Una persona aparece solo con su nombre de pila; una empresa, con su nombre.
    clienteNombre: p.cliente.tipo === 'empresa' ? p.cliente.nombre : (p.cliente.nombre.split(/\s+/)[0] ?? ''),
    vehiculo: p.vehiculo ?? null,
    items: p.items.map((i) => ({
      id: i.id,
      tipo: i.tipo,
      descripcion: i.descripcion,
      cantidad: i.cantidad,
      precioUnitario: i.precioUnitario,
      aprobado: i.aprobado,
    })),
    total: totalItems(p.items),
    notas: p.notas,
    fecha: p.enviadoAt ?? p.createdAt,
    expiraAt: p.tokenExpiraAt!,
    decididoAt: p.decididoAt,
    taller: TALLER,
  };
}

/** Busca el presupuesto del token, o responde 404/410/429. */
async function resolver(c: Context<AppEnv>, accion: 'ver' | 'decidir'): Promise<Encontrado | Response> {
  const [max, clave] = accion === 'ver' ? [60, 'p:ver'] : [10, 'p:decidir'];
  if (!(await dentroDelLimite(c.get('db'), `${clave}:${ipCliente(c)}`, max, DIEZ_MIN))) {
    return c.json({ error: 'demasiadas_solicitudes' }, 429, { 'Retry-After': '600' });
  }
  const p = await buscar(c.get('db'), c.req.param('token') ?? '');
  if (!p || !p.tokenExpiraAt) return c.json({ error: 'enlace_invalido' }, 404);
  if (Date.parse(p.tokenExpiraAt) <= Date.now()) return c.json({ error: 'enlace_vencido' }, 410);
  return p;
}

publicoRoutes.get('/:token', async (c) => {
  const p = await resolver(c, 'ver');
  return p instanceof Response ? p : c.json(vistaPublica(p));
});

publicoRoutes.post('/:token/decision', async (c) => {
  const p = await resolver(c, 'decidir');
  if (p instanceof Response) return p;
  if (!PRESUPUESTO_ABIERTO.includes(p.estado)) return c.json({ error: 'presupuesto_decidido' }, 409);
  const v = await validarJson(c, decisionClienteSchema);
  if (!v.ok) return v.res;
  const error = await aplicarDecision(c.get('db'), p, {
    ...v.data,
    medio: 'link',
    fecha: new Date().toISOString(),
    nota: null,
    userAgent: c.req.header('user-agent') ?? null,
  });
  if (error) return c.json(error, error.error === 'datos_invalidos' ? 400 : 409);
  const actualizado = await buscar(c.get('db'), c.req.param('token'));
  return c.json(vistaPublica(actualizado!));
});
