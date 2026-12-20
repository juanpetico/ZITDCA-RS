import { EraserIcon } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Button } from '@/components/ui/button';

export interface FirmaHandle {
  /** La firma como imagen (WebP o JPEG), o null si está en blanco. */
  imagen(): Promise<Blob | null>;
}

/** Firma con el dedo o el mouse sobre fondo blanco (para que se lea al imprimir). */
export function Firma({ ref, onCambio }: { ref: Ref<FirmaHandle>; onCambio?(firmado: boolean): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const [firmado, setFirmado] = useState(false);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    // Resolución real del dispositivo para que el trazo no salga borroso.
    const escala = window.devicePixelRatio || 1;
    c.width = c.clientWidth * escala;
    c.height = c.clientHeight * escala;
    const ctx = c.getContext('2d')!;
    ctx.scale(escala, escala);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111';
  }, []);

  useEffect(() => onCambio?.(firmado), [firmado, onCambio]);

  useImperativeHandle(ref, () => ({
    imagen: () =>
      new Promise((resolve) => {
        if (!firmado || !canvas.current) return resolve(null);
        canvas.current.toBlob(
          (b) => (b?.type === 'image/webp' ? resolve(b) : canvas.current!.toBlob((j) => resolve(j), 'image/jpeg', 0.9)),
          'image/webp',
          0.9,
        );
      }),
  }));

  function punto(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function limpiar() {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.restore();
    setFirmado(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <canvas
        ref={canvas}
        aria-label="Espacio para firmar"
        className="h-40 w-full touch-none rounded-lg border border-border bg-white"
        onPointerDown={(e) => {
          dibujando.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const ctx = e.currentTarget.getContext('2d')!;
          const { x, y } = punto(e);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 0.1, y + 0.1);
          ctx.stroke();
          setFirmado(true);
        }}
        onPointerMove={(e) => {
          if (!dibujando.current) return;
          const ctx = e.currentTarget.getContext('2d')!;
          const { x, y } = punto(e);
          ctx.lineTo(x, y);
          ctx.stroke();
        }}
        onPointerUp={() => (dibujando.current = false)}
        onPointerCancel={() => (dibujando.current = false)}
      />
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Que el cliente firme con el dedo.</span>
        <Button type="button" variant="ghost" size="sm" onClick={limpiar} disabled={!firmado}>
          <EraserIcon aria-hidden="true" /> Borrar firma
        </Button>
      </div>
    </div>
  );
}
