import {
  NOMBRE_ESTADO,
  NOMBRE_TIPO_ITEM,
  formatearCLP,
  formatearNumeroOrden,
  formatearPatente,
  formatearTelefono,
  type Informe,
  type OrdenInforme,
} from '@zitdcars/shared';
import { CalendarClockIcon } from 'lucide-react';
import logo from '@/assets/logo.webp';
import type { UrlFotoInforme } from '@/lib/informes';
import { cn } from '@/lib/utils';

/**
 * El informe como hoja: fondo blanco y colores fijos, igual en modo claro, oscuro e impreso.
 * Lo usan la vista del admin, el informe de entrega y el link público /i/<token>.
 * Para PDF se usa "Imprimir → Guardar como PDF" del navegador (ver @media print en styles.css).
 */
export function DocumentoInforme({ informe: inf, urlFoto, className }: { informe: Informe; urlFoto: UrlFotoInforme; className?: string }) {
  const entrega = inf.tipo === 'entrega';
  const titulo = entrega ? 'Informe de entrega' : 'Historial de mantenciones';

  return (
    <article
      className={cn(
        'hoja-informe @container mx-auto flex w-full max-w-[820px] flex-col gap-6 rounded-xl bg-white p-5 text-[13px] text-zinc-900 shadow-lg ring-1 ring-black/5 sm:p-8',
        'print:max-w-none print:rounded-none print:p-0 print:shadow-none print:ring-0',
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-zinc-900 pb-4">
        <div className="flex items-center gap-3">
          <img src={logo} alt="" width={256} height={256} className="size-12 rounded-full object-cover" />
          <div className="flex flex-col leading-tight">
            <span className="font-heading text-xl font-bold tracking-wide">ZIT'DCA RS</span>
            <span className="text-xs text-zinc-500">Taller mecánico · WhatsApp {formatearTelefono(inf.taller.whatsapp)}</span>
          </div>
        </div>
        <div className="flex flex-col items-end text-right">
          <h1 className="font-heading text-2xl font-bold tracking-wide">{titulo}</h1>
          <span className="text-xs text-zinc-500">Emitido el {fecha(inf.generadoAt)}</span>
        </div>
      </header>

      <section className="grid gap-x-8 gap-y-3 @lg:grid-cols-2">
        <Dato termino={inf.cliente.tipo === 'empresa' ? 'Empresa' : 'Cliente'}>
          {inf.cliente.nombre}
          {inf.cliente.telefono && <span className="text-zinc-500"> · {formatearTelefono(inf.cliente.telefono)}</span>}
        </Dato>
        <Dato termino={inf.vehiculos.length === 1 ? 'Vehículo' : 'Vehículos'}>
          {inf.vehiculos.length === 0
            ? '—'
            : inf.vehiculos.map((v) => (
                <span key={v.patente} className="block">
                  <span className="font-mono font-semibold tracking-wider">{formatearPatente(v.patente)}</span> {v.marca} {v.modelo}
                  {v.anio && ` ${v.anio}`}
                </span>
              ))}
        </Dato>
        {!entrega && (
          <Dato termino="Período">
            {inf.desde || inf.hasta
              ? `${inf.desde ? `Desde el ${fecha(inf.desde)}` : 'Hasta'}${inf.hasta ? `${inf.desde ? ' hasta el' : ''} ${fecha(inf.hasta)}` : ''}`
              : 'Todos los trabajos registrados'}
          </Dato>
        )}
        {!entrega && <Dato termino="Trabajos">{inf.ordenes.length === 1 ? '1 orden' : `${inf.ordenes.length} órdenes`}</Dato>}
      </section>

      {inf.ordenes.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 px-4 py-10 text-center text-zinc-500">
          No hay trabajos en el período elegido.
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          {inf.ordenes.map((o) => (
            <OrdenDelInforme key={o.numero} orden={o} entrega={entrega} precios={inf.opciones.precios} varios={inf.vehiculos.length > 1} urlFoto={urlFoto} />
          ))}
        </div>
      )}

      {!entrega && inf.total !== null && inf.ordenes.length > 1 && (
        <div className="flex items-baseline justify-between border-t-2 border-zinc-900 pt-3 font-semibold">
          <span>Total de los trabajos</span>
          <span className="font-heading text-2xl tracking-wide tabular-nums">{formatearCLP(inf.total)}</span>
        </div>
      )}

      <footer className="flex flex-col gap-1 border-t border-zinc-200 text-xs text-zinc-500">
        <span>
          ¿Dudas? Escríbenos por WhatsApp al {formatearTelefono(inf.taller.whatsapp)}.
          {inf.expiraAt && ` Este link funciona hasta el ${fecha(inf.expiraAt)}.`}
        </span>
      </footer>
    </article>
  );
}

function OrdenDelInforme({
  orden: o,
  entrega,
  precios,
  varios,
  urlFoto,
}: {
  orden: OrdenInforme;
  entrega: boolean;
  precios: boolean;
  varios: boolean;
  urlFoto: UrlFotoInforme;
}) {
  const antes = o.fotos.filter((f) => f.tipo === 'antes');
  const despues = o.fotos.filter((f) => f.tipo === 'despues');

  return (
    <section className={cn('flex flex-col gap-3', !entrega && 'rounded-lg border border-zinc-200 p-4 break-inside-avoid-page')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-heading text-lg font-semibold tracking-wide">
          {formatearNumeroOrden(o.numero)}
          {varios && (
            <span className="font-sans text-sm font-normal text-zinc-600">
              {' '}
              · <span className="font-mono font-semibold tracking-wider">{formatearPatente(o.vehiculo.patente)}</span> {o.vehiculo.marca} {o.vehiculo.modelo}
            </span>
          )}
        </h2>
        <span className="text-xs text-zinc-500">
          Ingreso {fecha(o.ingresoAt)}
          {o.entregadoAt ? ` · Entrega ${fecha(o.entregadoAt)}` : ` · ${NOMBRE_ESTADO[o.estado]}`}
          {o.km !== null && ` · ${o.km.toLocaleString('es-CL')} km`}
        </span>
      </div>
      {o.motivoCliente && (
        <p className="text-zinc-600">
          <span className="font-medium text-zinc-900">Motivo de la visita:</span> {o.motivoCliente}
        </p>
      )}

      {o.items.length === 0 ? (
        <p className="text-zinc-500">Sin trabajos registrados.</p>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-zinc-300 text-left text-[11px] tracking-wide text-zinc-500 uppercase">
              <th className="py-1.5 pr-2 font-medium">{entrega ? 'Trabajos realizados' : 'Trabajo o repuesto'}</th>
              <th className="py-1.5 pr-2 text-right font-medium">Cant.</th>
              {precios && <th className="hidden py-1.5 pr-2 text-right font-medium @lg:table-cell print:table-cell">Precio</th>}
              {precios && <th className="py-1.5 text-right font-medium">Subtotal</th>}
            </tr>
          </thead>
          <tbody>
            {o.items.map((i, n) => (
              <tr key={n} className="border-b border-zinc-100 align-top">
                <td className="py-1.5 pr-2">
                  {i.descripcion}
                  <span className="block text-[11px] text-zinc-500">{NOMBRE_TIPO_ITEM[i.tipo]}</span>
                </td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{i.cantidad.toLocaleString('es-CL')}</td>
                {precios && (
                  <td className="hidden py-1.5 pr-2 text-right tabular-nums @lg:table-cell print:table-cell">{formatearCLP(i.precioUnitario ?? 0)}</td>
                )}
                {precios && <td className="py-1.5 text-right tabular-nums">{formatearCLP(Math.round(i.cantidad * (i.precioUnitario ?? 0)))}</td>}
              </tr>
            ))}
          </tbody>
          {precios && o.total !== null && (
            <tfoot>
              <tr className="font-semibold">
                <td className="pt-2" colSpan={2}>
                  Total
                </td>
                <td className="hidden @lg:table-cell print:table-cell" />
                <td className="pt-2 text-right font-heading text-lg tracking-wide tabular-nums">{formatearCLP(o.total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {(antes.length > 0 || despues.length > 0) && (
        <div className="grid gap-3 @lg:grid-cols-2 print:grid-cols-2">
          {antes.length > 0 && <Fotos titulo="Antes" fotos={antes} urlFoto={urlFoto} />}
          {despues.length > 0 && <Fotos titulo="Después" fotos={despues} urlFoto={urlFoto} />}
        </div>
      )}

      {o.proximaRevision && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 break-inside-avoid">
          <CalendarClockIcon className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] font-semibold tracking-wide text-amber-800 uppercase">Recomendación para la próxima visita</span>
            <p className="whitespace-pre-line text-zinc-900">{o.proximaRevision}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function Fotos({ titulo, fotos, urlFoto }: { titulo: string; fotos: OrdenInforme['fotos']; urlFoto: UrlFotoInforme }) {
  return (
    <figure className="flex flex-col gap-1.5 break-inside-avoid">
      <figcaption className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">{titulo}</figcaption>
      <div className="grid grid-cols-3 gap-1.5">
        {fotos.map((f) => (
          <a key={f.id} href={urlFoto(f.id)} target="_blank" rel="noopener noreferrer" className="block aspect-square overflow-hidden rounded-md bg-zinc-100">
            <img src={urlFoto(f.id, true)} alt={`Foto ${titulo.toLowerCase()}`} loading="lazy" className="size-full object-cover" />
          </a>
        ))}
      </div>
    </figure>
  );
}

function Dato({ termino, children }: { termino: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">{termino}</span>
      <span>{children}</span>
    </div>
  );
}

/** "2026-12-21" (día) o ISO → "21 de diciembre de 2026", en Chile. */
function fecha(valor: string): string {
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(valor);
  const d = dia ? new Date(`${valor}T12:00:00Z`) : new Date(valor);
  return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' }).format(d);
}
