import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError, sesionQuery } from './lib/api';
import { routeTree } from './routeTree.gen';
import './styles.css';

/** Si la API responde 401 (sesión vencida o cerrada en otro equipo), se vuelve al login. */
function alPerderSesion(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 401) return;
  const { pathname, href } = router.state.location;
  if (pathname === '/login' || pathname.startsWith('/p/') || pathname.startsWith('/i/')) return;
  queryClient.setQueryData(sesionQuery.queryKey, null);
  void router.navigate({ to: '/login', search: { redirect: href }, replace: true });
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: alPerderSesion }),
  mutationCache: new MutationCache({ onError: alPerderSesion }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Los errores 4xx no se arreglan reintentando.
      retry: (intentos, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && intentos < 1,
    },
  },
});

const router = createRouter({ routeTree, context: { queryClient }, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró #root');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
