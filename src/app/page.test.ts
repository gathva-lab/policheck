import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const h = vi.hoisted(() => {
  const rows = Array.from({ length: 30 }, (_, indice) => ({
    id: `politico-${indice + 1}`,
    full_name: `Político ${String(indice + 1).padStart(2, '0')}`,
    political_party: 'Partido de Prueba',
    position: 'Diputado',
    profile_image_url: null,
  }));
  return { rows };
});

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: unknown }) =>
    createElement('a', { href, ...props }, children),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => createElement('img', props),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from(table: string) {
      if (table === 'politicians') {
        return {
          select: () => ({
            order: () => ({
              range: async (desde: number, hasta: number) => ({
                data: h.rows.slice(desde, hasta + 1),
                error: null,
                count: h.rows.length,
              }),
            }),
          }),
        };
      }
      if (table === 'sources') {
        return {
          select: () => ({
            in: () => ({
              eq: () => ({
                not: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`tabla no esperada: ${table}`);
    },
  },
}));

import Home from './page';

async function renderizarHome(pagina?: string) {
  const elemento = await Home({
    searchParams: Promise.resolve(pagina ? { pagina } : {}),
  });
  return renderToStaticMarkup(elemento);
}

describe('Home', () => {
  it('renderiza como máximo 24 tarjetas en la primera página', async () => {
    const html = await renderizarHome();

    expect((html.match(/Sin análisis/g) ?? []).length).toBe(24);
    expect(html).toContain('Político 01');
    expect(html).toContain('Político 24');
    expect(html).not.toContain('Político 25');
  });

  it('la segunda página muestra el resto y el total correcto', async () => {
    const html = await renderizarHome('2');

    expect((html.match(/Sin análisis/g) ?? []).length).toBe(6);
    expect(html).toContain('Político 25');
    expect(html).toContain('Político 30');
    expect(html).toContain('Página');
    expect(html).toContain('de');
  });

  it('una página fuera de rango se ajusta a la última existente', async () => {
    const html = await renderizarHome('99');

    expect(html).toContain('Político 25');
    expect(html).not.toContain('Político 01');
    expect((html.match(/Sin análisis/g) ?? []).length).toBe(6);
  });
});
