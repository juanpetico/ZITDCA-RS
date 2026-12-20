// Puente temporal: copia apps/web/dist a ./dist para que el proyecto de Cloudflare Pages
// siga funcionando con su configuración antigua (Root directory "/", salida "dist")
// hasta que se cambie el Root directory a apps/web (ver DEPLOY.md). Luego se puede borrar.
import { cpSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('apps/web/dist', 'dist', { recursive: true });
console.log('apps/web/dist copiado a ./dist');
