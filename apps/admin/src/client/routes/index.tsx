import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { healthQuery } from '../api';

export const Route = createFileRoute('/')({
  component: Inicio,
});

function Inicio() {
  const { data, isPending, isError } = useQuery(healthQuery);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <h1 className="font-heading text-4xl font-bold uppercase tracking-wide">
        ZIT'DCA <span className="text-blue">RS</span>
      </h1>
      <p className="text-text-dim">Sistema de administración del taller (en construcción).</p>

      <section className="rounded-xl border border-white/10 bg-surface p-4 text-sm">
        <h2 className="mb-2 font-heading text-lg uppercase tracking-wide">Estado</h2>
        {isPending && <p className="text-text-dim">Consultando /api/health…</p>}
        {isError && <p className="text-red">No se pudo contactar la API.</p>}
        {data && (
          <dl className="grid grid-cols-2 gap-y-1">
            <dt className="text-text-dim">API</dt>
            <dd>{data.status === 'ok' ? 'OK' : 'Con problemas'}</dd>
            <dt className="text-text-dim">Base de datos</dt>
            <dd>{data.db ? 'Conectada' : 'Sin conexión'}</dd>
            <dt className="text-text-dim">Entorno</dt>
            <dd>{data.env}</dd>
          </dl>
        )}
      </section>
    </main>
  );
}
