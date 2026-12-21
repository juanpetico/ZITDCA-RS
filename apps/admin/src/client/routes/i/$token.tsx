import { linkWhatsApp } from '@zitdcars/shared';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { MessageCircleIcon, PrinterIcon, XCircleIcon } from 'lucide-react';
import { useEffect } from 'react';
import { DocumentoInforme } from '@/components/informes/documento-informe';
import { Marca } from '@/components/marca';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { mensajeDeError } from '@/lib/api';
import { informePublicoQuery, urlFotoPublica } from '@/lib/informes';

/**
 * Lo que abre el cliente desde WhatsApp: /i/<token>. Sin sesión ni menú del admin.
 * Muestra el informe como hoja, con un botón para guardarlo en PDF.
 */
export const Route = createFileRoute('/i/$token')({
  head: () => ({ meta: [{ title: "Informe · ZIT'DCA RS" }] }),
  component: PaginaInforme,
});

function PaginaInforme() {
  const { token } = Route.useParams();
  const { data, isPending, isError, error } = useQuery(informePublicoQuery(token));

  useEffect(() => {
    document.title = data
      ? `${data.tipo === 'entrega' ? 'Informe de entrega' : 'Historial'} · ZIT'DCA RS`
      : "Informe · ZIT'DCA RS";
  }, [data]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[860px] flex-col gap-5 px-3 py-6 sm:px-4 sm:py-10 print:p-0">
      {isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Cargando informe">
          <Marca subtitulo="Taller mecánico" />
          <Skeleton className="h-[480px] w-full rounded-xl" />
        </div>
      )}
      {isError && (
        <>
          <Marca subtitulo="Taller mecánico" />
          <section className="flex flex-col items-center gap-3 rounded-2xl border border-sidebar-border bg-card px-6 py-10 text-center">
            <XCircleIcon className="size-10 text-muted-foreground" aria-hidden="true" />
            <h1 className="font-heading text-2xl font-bold tracking-wide">No pudimos abrir el informe</h1>
            <p className="text-sm text-muted-foreground">{mensajeDeError(error)}</p>
          </section>
        </>
      )}
      {data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <p className="text-sm text-muted-foreground">
              {data.tipo === 'entrega' ? 'Tu informe de entrega' : 'Tu historial de mantenciones'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <PrinterIcon aria-hidden="true" /> Guardar PDF
              </Button>
            </div>
          </div>
          <DocumentoInforme informe={data} urlFoto={urlFotoPublica(token)} />
          <a
            href={linkWhatsApp(data.taller.whatsapp, data.tipo === 'entrega' ? 'Hola, tengo una consulta sobre el informe de entrega.' : 'Hola, tengo una consulta sobre mi historial.')}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 text-sm text-link hover:underline print:hidden"
          >
            <MessageCircleIcon className="size-4 text-whatsapp" aria-hidden="true" /> ¿Dudas? Escríbenos por WhatsApp
          </a>
        </>
      )}
    </main>
  );
}
