'use client';

import { useEffect, useState } from 'react';
import {
  SourceIndex,
  VISIBLES_POR_DEFECTO,
  idDestinoFuente,
  type FuenteListado,
} from './SourceIndex';
import { SourceListItems } from './SourceListItems';
import { PoliticianMetricsCard } from './PoliticianMetricsCard';
import type { MetricasPolitico } from '@/lib/politician-metrics';

interface PoliticianSourcesPanelProps {
  politicianId: string;
  sources: FuenteListado[];
  metricas: MetricasPolitico;
}

export function PoliticianSourcesPanel({
  politicianId,
  sources,
  metricas,
}: PoliticianSourcesPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandido, setExpandido] = useState(false);
  const [resaltadoId, setResaltadoId] = useState<string | null>(null);

  const handleSelect = (sourceId: string) => {
    const indice = sources.findIndex((fuente) => fuente.id === sourceId);
    // Si el análisis estaba oculto, se expande antes de hacer scroll.
    if (indice >= VISIBLES_POR_DEFECTO) setExpandido(true);
    setSelectedId(sourceId);
    setResaltadoId(sourceId);
  };

  useEffect(() => {
    if (!selectedId) return;
    const destino = document.getElementById(idDestinoFuente(selectedId));
    if (!destino) return;
    destino.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const temporizador = window.setTimeout(() => setResaltadoId(null), 2000);
    return () => window.clearTimeout(temporizador);
  }, [selectedId, expandido]);

  return (
    <div className="grid lg:grid-cols-[320px_1fr] lg:gap-6">
      <aside className="mt-8 lg:sticky lg:top-20 lg:self-start">
        <SourceIndex
          sources={sources}
          selectedId={selectedId}
          onSelect={handleSelect}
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
