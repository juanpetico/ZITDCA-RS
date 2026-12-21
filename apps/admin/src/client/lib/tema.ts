import { useCallback, useEffect, useSyncExternalStore } from 'react';

/** Preferencia de tema. "sistema" sigue la configuración del celular o del PC. */
export type PreferenciaTema = 'claro' | 'oscuro' | 'sistema';

const CLAVE = 'zr_tema';
const POR_DEFECTO: PreferenciaTema = 'oscuro';
const consulta = () => window.matchMedia('(prefers-color-scheme: dark)');

function leer(): PreferenciaTema {
  try {
    const v = localStorage.getItem(CLAVE);
    return v === 'claro' || v === 'oscuro' || v === 'sistema' ? v : POR_DEFECTO;
  } catch {
    return POR_DEFECTO;
  }
}

const esOscuro = (pref: PreferenciaTema) => (pref === 'sistema' ? consulta().matches : pref === 'oscuro');

/** Pone la clase en <html> y el color de la barra del navegador (igual que public/tema.js). */
function aplicar(pref: PreferenciaTema) {
  const oscuro = esOscuro(pref);
  const html = document.documentElement;
  html.classList.toggle('dark', oscuro);
  html.classList.toggle('light', !oscuro);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#0A0B0D' : '#F4F5F7');
}

const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

function suscribir(f: () => void) {
  oyentes.add(f);
  // Otra pestaña cambió el tema.
  const alGuardar = (e: StorageEvent) => {
    if (e.key === CLAVE) {
      aplicar(leer());
      f();
    }
  };
  window.addEventListener('storage', alGuardar);
  return () => {
    oyentes.delete(f);
    window.removeEventListener('storage', alGuardar);
  };
}

/** Tema actual y cómo cambiarlo. `oscuro` es el resultado efectivo (resuelve "sistema"). */
export function useTema() {
  const preferencia = useSyncExternalStore(suscribir, leer, () => POR_DEFECTO);

  // Con "sistema", seguir los cambios del sistema operativo (p. ej. modo oscuro automático de noche).
  useEffect(() => {
    if (preferencia !== 'sistema') return;
    const mq = consulta();
    const cambio = () => {
      aplicar('sistema');
      avisar();
    };
    mq.addEventListener('change', cambio);
    return () => mq.removeEventListener('change', cambio);
  }, [preferencia]);

  const cambiar = useCallback((pref: PreferenciaTema) => {
    try {
      localStorage.setItem(CLAVE, pref);
    } catch {
      // Navegación privada sin almacenamiento: se aplica igual hasta recargar.
    }
    aplicar(pref);
    avisar();
  }, []);

  return { preferencia, oscuro: typeof window !== 'undefined' && esOscuro(preferencia), cambiar };
}
