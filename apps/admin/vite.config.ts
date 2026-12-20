import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  // Escucha en todas las interfaces para probar el admin desde el celular en la misma Wi-Fi
  // (http://<IP del PC>:5173). Windows solo lo deja pasar si la red es Privada y hay regla en el firewall.
  server: { host: true },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src/client', import.meta.url)) },
  },
  plugins: [
    // Debe ir antes de react(): genera src/client/routeTree.gen.ts desde src/client/routes.
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      routesDirectory: './src/client/routes',
      generatedRouteTree: './src/client/routeTree.gen.ts',
    }),
    react(),
    tailwindcss(),
    // Lee wrangler.jsonc. El entorno de build se elige con CLOUDFLARE_ENV=staging|production.
    cloudflare(),
  ],
});
