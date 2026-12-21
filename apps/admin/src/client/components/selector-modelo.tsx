import { useQuery } from '@tanstack/react-query';
import { ChevronsUpDownIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { api } from '@/lib/api';
import { modelosDeMarca } from '@/lib/modelos';
import { cn } from '@/lib/utils';

const modelosResponseSchema = z.object({ modelos: z.array(z.string()) });

/** Modelos ya registrados en el taller para la marca. */
const modelosRegistradosQuery = (marca: string) => ({
  queryKey: ['clientes', 'modelos', marca.trim().toLowerCase()] as const,
  queryFn: () => api(`/api/vehiculos/modelos?${new URLSearchParams({ marca: marca.trim() })}`, modelosResponseSchema),
  enabled: marca.trim().length > 0,
  staleTime: 5 * 60_000,
});

/**
 * Modelo del vehículo: lista desplegable de los modelos de la marca elegida, sumando los que
 * ya se registraron en el taller. Si el modelo no está, se usa lo escrito tal cual.
 */
export function SelectorModelo({
  id,
  marca,
  value,
  onChange,
  className,
  ...aria
}: {
  id?: string;
  marca: string;
  value: string;
  onChange(modelo: string): void;
  className?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const registrados = useQuery(modelosRegistradosQuery(marca));

  const conocidos = modelosDeMarca(marca);
  const claves = new Set(conocidos.map((m) => m.toLowerCase()));
  const propios = (registrados.data?.modelos ?? []).filter((m) => !claves.has(m.toLowerCase()));
  const todos = [...conocidos, ...propios];

  const texto = busqueda.trim().slice(0, 60);
  const exacta = todos.some((m) => m.toLowerCase() === texto.toLowerCase());

  function elegir(modelo: string) {
    onChange(modelo);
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
          data-empty={!value}
          className={cn(
            'w-full justify-between border-input bg-transparent px-3 font-normal data-[empty=true]:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30',
            className,
          )}
          {...aria}
        >
          <span className="truncate">{value || 'Elegir modelo'}</span>
          <ChevronsUpDownIcon className="text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" avoidCollisions={false} className="w-(--radix-popover-trigger-width) min-w-56 p-0">
        <Command>
          <CommandInput placeholder={marca ? `Buscar modelo de ${marca}…` : 'Escribe el modelo…'} value={busqueda} onValueChange={setBusqueda} />
          <CommandList className="max-h-64 overscroll-contain">
            <CommandEmpty className="py-3">
              {texto ? 'No está en la lista.' : marca ? 'Sin modelos sugeridos: escríbelo.' : 'Elige primero la marca o escribe el modelo.'}
            </CommandEmpty>
            {texto && !exacta && (
              <CommandGroup forceMount>
                <CommandItem value={`__usar__${texto}`} onSelect={() => elegir(texto)} forceMount>
                  <PlusIcon aria-hidden="true" />
                  Usar «{texto}»
                </CommandItem>
              </CommandGroup>
            )}
            {conocidos.length > 0 && (
              <CommandGroup heading={`Modelos de ${marca}`}>
                {conocidos.map((m) => (
                  <CommandItem key={m} value={m} data-checked={value === m} onSelect={() => elegir(m)}>
                    {m}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {propios.length > 0 && (
              <CommandGroup heading="Registrados en el taller">
                {propios.map((m) => (
                  <CommandItem key={m} value={`registrado ${m}`} data-checked={value === m} onSelect={() => elegir(m)}>
                    {m}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
