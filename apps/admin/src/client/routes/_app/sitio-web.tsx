import { createFileRoute } from '@tanstack/react-router';
import { EnConstruccion } from '@/components/en-construccion';

export const Route = createFileRoute('/_app/sitio-web')({
  component: () => <EnConstruccion to="/sitio-web" />,
});
