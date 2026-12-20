import { createFileRoute } from '@tanstack/react-router';
import { EnConstruccion } from '@/components/en-construccion';

export const Route = createFileRoute('/_app/presupuestos')({
  component: () => <EnConstruccion to="/presupuestos" />,
});
