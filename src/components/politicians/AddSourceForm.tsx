"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface AddSourceFormProps {
  politicianId: string;
  onSuccess?: (sourceId: string | null) => void;
  onCancel?: () => void;
}

export function AddSourceForm({ politicianId, onSuccess, onCancel }: AddSourceFormProps) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url) return;
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url, politicianId }),
      });

      const data = (await response.json().catch(() => null)) as {
        error?: string;
        source?: { id?: string };
      } | null;

      if (!response.ok) {
        throw new Error(data?.error || 'Error al añadir la fuente');
      }

      setUrl("");
      // El panel escucha este resultado para cerrar el formulario, refrescar la
      // lista y seleccionar la fuente recién añadida.
      onSuccess?.(typeof data?.source?.id === 'string' ? data.source.id : null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al añadir la fuente');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-lg border bg-background p-3" data-testid="formulario-anadir-fuente">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Añadir Nueva Fuente</h4>
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancelar
          </Button>
        ) : null}
      </div>
      <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="url"
          placeholder="https://ejemplo.com/noticia"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          disabled={loading}
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={loading}>
          {loading ? "Añadiendo..." : "Añadir Fuente"}
        </Button>
      </form>
      {error && <p className="mt-2 text-sm text-red-500">{error}</p>}
    </div>
  );
}
