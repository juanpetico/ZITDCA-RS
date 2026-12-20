import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { api, mensajeDeError } from './api';

/** Cierra la sesión en el servidor, limpia la caché del cliente y vuelve al login. */
export function useCerrarSesion() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api('/api/auth/logout', undefined, { method: 'POST' }),
    onSuccess: async () => {
      queryClient.clear();
      queryClient.setQueryData(['sesion'], null);
      await navigate({ to: '/login' });
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  });
}

/** Solo rutas internas como destino después del login (evita redirecciones abiertas). */
export function destinoSeguro(redirect: string | undefined): string {
  if (!redirect || !redirect.startsWith('/') || redirect.startsWith('//') || redirect.startsWith('/\\')) return '/';
  if (redirect.startsWith('/login')) return '/';
  return redirect;
}
