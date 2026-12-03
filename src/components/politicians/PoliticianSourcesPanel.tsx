'use client';

import { useState } from 'react';
import { SourceIndex, type FuenteListado } from './SourceIndex';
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

  return (
    <div className="grid lg:grid-cols-[320px_1fr] lg:gap-6">
      <aside className="mt-8 lg:sticky lg:top-20 lg:self-start">
        <SourceIndex
          sources={sources}
          selectedId={selectedId}
          onSelect={setSelectedId}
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
          resaltadoId={null}
        />
      </div>
    </div>
  );
}
