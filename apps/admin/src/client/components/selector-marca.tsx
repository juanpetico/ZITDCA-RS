import { ChevronsUpDownIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { MARCAS } from '@/lib/clientes';
import { cn } from '@/lib/utils';

/**
 * Marca del vehículo: lista desplegable hacia abajo, con búsqueda y scroll, de las marcas
 * frecuentes. Si la marca no está en la lista, se puede usar lo escrito tal cual.
 */
export function SelectorMarca({
  id,
  value,
  onChange,
  autoFocus,
  className,
  ...aria
}: {
  id?: string;
  value: string;
  onChange(marca: string): void;
  autoFocus?: boolean;
  className?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const texto = busqueda.trim().slice(0, 40);
  const exacta = MARCAS.some((m) => m.toLowerCase() === texto.toLowerCase());

  function elegir(marca: string) {
    onChange(marca);
    setBusqueda('');
    setAbierto(false);
  }

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={abierto}
          autoFocus={autoFocus}
          data-empty={!value}
          className={cn(
            'w-full justify-between border-input bg-transparent px-3 font-normal data-[empty=true]:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30',
            className,
          )}
          {...aria}
        >
          <span className="truncate">{value || 'Elegir marca'}</span>
          <ChevronsUpDownIcon className="text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="start"
        avoidCollisions={false}
        className="w-(--radix-popover-trigger-width) min-w-56 p-0"
      >
        <Command>
          <CommandInput placeholder="Buscar marca…" value={busqueda} onValueChange={setBusqueda} />
          <CommandList className="max-h-64 overscroll-contain">
            <CommandEmpty className="py-3">{texto ? 'No está en la lista.' : 'Sin marcas.'}</CommandEmpty>
            {texto && !exacta && (
              <CommandGroup forceMount>
                <CommandItem value={`__usar__${texto}`} onSelect={() => elegir(texto)} forceMount>
                  <PlusIcon aria-hidden="true" />
                  Usar «{texto}»
                </CommandItem>
              </CommandGroup>
            )}
            <CommandGroup heading="Marcas frecuentes">
              {MARCAS.map((m) => (
                <CommandItem key={m} value={m} data-checked={value === m} onSelect={() => elegir(m)}>
                  {m}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
