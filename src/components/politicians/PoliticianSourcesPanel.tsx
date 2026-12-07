'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  SourceIndex,
  VISIBLES_POR_DEFECTO,
  idDestinoFuente,
  type FuenteListado,
} from './SourceIndex';
import { SourceListItems } from './SourceListItems';
import { PoliticianMetricsCard } from './PoliticianMetricsCard';
import { ID_ANCLA_ANADIR_FUENTE } from './source-index-anchor';
import type { MetricasPolitico } from '@/lib/politician-metrics';

interface PoliticianSourcesPanelProps {
  politicianId: string;
  sources: FuenteListado[];
  metricas: MetricasPolitico;
  isAuthenticated: boolean;
}

export function PoliticianSourcesPanel({
  politicianId,
  sources,
  metricas,
  isAuthenticated,
}: PoliticianSourcesPanelProps) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandido, setExpandido] = useState(false);
  const [resaltadoId, setResaltadoId] = useState<string | null>(null);
  const [zonaAnadirAbierta, setZonaAnadirAbierta] = useState(false);

  const handleSelect = (sourceId: string) => {
    const indice = sources.findIndex((fuente) => fuente.id === sourceId);
    // Si el análisis estaba oculto, se expande antes de hacer scroll.
    if (indice >= VISIBLES_POR_DEFECTO) setExpandido(true);
    setSelectedId(sourceId);
    setResaltadoId(sourceId);
  };

  const handleSourceAdded = useCallback(
    (sourceId: string | null) => {
      setZonaAnadirAbierta(false);
      router.refresh();
      if (!sourceId) return;
      const indice = sources.findIndex((fuente) => fuente.id === sourceId);
      if (indice >= VISIBLES_POR_DEFECTO) setExpandido(true);
      setSelectedId(sourceId);
      setResaltadoId(sourceId);
    },
    [router, sources]
  );

  // El botón móvil del encabezado enlaza con el ancla; al detectarla se abre el
  // bloque y se limpia el hash para que un segundo toque vuelva a funcionar.
  useEffect(() => {
    const abrirDesdeAncla = () => {
      if (window.location.hash !== `#${ID_ANCLA_ANADIR_FUENTE}`) return;
      setZonaAnadirAbierta(true);
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`
      );
    };

    abrirDesdeAncla();
    window.addEventListener('hashchange', abrirDesdeAncla);
    return () => window.removeEventListener('hashchange', abrirDesdeAncla);
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    const destino = document.getElementById(idDestinoFuente(selectedId));
    if (!destino) return;
    destino.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const temporizador = window.setTimeout(() => setResaltadoId(null), 2000);
    return () => window.clearTimeout(temporizador);
  }, [selectedId, expandido, sources.length]);

  return (
    <div className="grid lg:grid-cols-[320px_1fr] lg:gap-6">
      <aside className="mt-8 lg:sticky lg:top-20 lg:self-start">
        <SourceIndex
          politicianId={politicianId}
          sources={sources}
          selectedId={selectedId}
          onSelect={handleSelect}
          isAuthenticated={isAuthenticated}
          zonaAnadirAbierta={zonaAnadirAbierta}
          onToggleAnadir={() => setZonaAnadirAbierta((abierta) => !abierta)}
          onSourceAdded={handleSourceAdded}
        />
      </aside>
      <div className="min-w-0">
        <PoliticianMetricsCard metricas={metricas} />
        <SourceListItems
          politicianId={politicianId}
          sources={sources}
          expandido={expandido}
          onToggleExpand={() => setExpandido((valor) => !valor)}
          selectedId={selectedId}
          resaltadoId={resaltadoId}
        />
      </div>
    </div>
  );
}
