// Aplica el tema guardado ANTES de pintar la página, para que no parpadee.
// Archivo aparte (no inline) porque la CSP solo permite scripts propios.
// Misma lógica que src/client/lib/tema.ts.
(function () {
  var pref = 'oscuro';
  try {
    pref = localStorage.getItem('zr_tema') || 'oscuro';
  } catch (e) {}
  var oscuro = pref === 'sistema' ? window.matchMedia('(prefers-color-scheme: dark)').matches : pref !== 'claro';
  var html = document.documentElement;
  html.classList.add(oscuro ? 'dark' : 'light');
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', oscuro ? '#0A0B0D' : '#F4F5F7');
})();
