import Image from 'next/image';
import { cn } from '@/lib/utils';

// Paleta determinista: el mismo nombre siempre recibe el mismo color, sin
// aleatoriedad entre el servidor y el cliente.
const COLORES_AVATAR = [
  'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
  'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200',
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200',
  'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-200',
  'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950/60 dark:text-fuchsia-200',
  'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200',
] as const;

// Iniciales de las dos primeras palabras. "Pedro Araya Guerrero" => "PA", no
// "PG"; un nombre de una sola palabra devuelve una sola letra.
export function inicialesNombre(nombre: string): string {
  return nombre
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((palabra) => palabra[0])
    .join('')
    .toUpperCase();
}

export function colorAvatar(nombre: string): string {
  const normalizado = nombre.trim().toLowerCase();
  if (normalizado.length === 0) return COLORES_AVATAR[0];

  let suma = 0;
  for (let indice = 0; indice < normalizado.length; indice += 1) {
    suma += normalizado.charCodeAt(indice);
  }
  return COLORES_AVATAR[suma % COLORES_AVATAR.length];
}

interface PoliticianAvatarProps {
  name: string;
  imageUrl?: string | null;
  size?: number;
  className?: string;
}

export function PoliticianAvatar({
  name,
  imageUrl,
  size = 64,
  className,
}: PoliticianAvatarProps) {
  const iniciales = inicialesNombre(name) || '?';

  return (
    <div
      className={cn(
        'relative shrink-0 overflow-hidden rounded-full border border-border bg-muted',
        className
      )}
      style={{ width: size, height: size }}
    >
      {imageUrl ? (
        <Image
          src={imageUrl}
          alt={name}
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          role="img"
          aria-label={name}
          className={cn(
            'flex h-full w-full items-center justify-center font-bold',
            colorAvatar(name)
          )}
          style={{ fontSize: Math.max(12, Math.round(size * 0.34)) }}
        >
          {iniciales}
        </div>
      )}
    </div>
  );
}
