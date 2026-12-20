import { createFileRoute } from '@tanstack/react-router';
import { EnConstruccion } from '@/components/en-construccion';

export const Route = createFileRoute('/_app/clientes')({
  component: () => <EnConstruccion to="/clientes" />,
});
