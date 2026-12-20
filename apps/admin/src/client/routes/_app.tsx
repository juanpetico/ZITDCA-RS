import { createFileRoute, redirect } from '@tanstack/react-router';
import { AppShell } from '@/components/app-shell';
import { sesionQuery } from '@/lib/api';

/** Layout de todas las pantallas que exigen sesión. Sin sesión → /login. */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location }) => {
    const sesion = await context.queryClient.ensureQueryData(sesionQuery);
    if (!sesion) {
      throw redirect({ to: '/login', search: { redirect: location.href }, replace: true });
    }
    return { sesion };
  },
  component: Layout,
});

function Layout() {
  const { sesion } = Route.useRouteContext();
  return <AppShell username={sesion.username} />;
}
