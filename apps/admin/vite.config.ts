import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * IP del PC en la red local (Wi-Fi o cable), para el QR de "Subir fotos desde el celular": si el PC
 * abre el admin como localhost, el celular no puede usar ese link. Prefiere 192.168.x, 10.x y 172.16-31.x.
 */
function ipLan(): string | null {
  const ips = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address);
  return ips.find((ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) ?? ips[0] ?? null;
}

export default defineConfig(({ command }) => ({
  // Solo en desarrollo; en el build queda null y el QR usa el dominio real.
  define: { __IP_LAN__: JSON.stringify(command === 'serve' ? ipLan() : null) },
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
}));
