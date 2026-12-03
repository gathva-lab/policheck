import { supabase } from "@/lib/supabase";
import { SourceListItems, type FuenteListado } from "./SourceListItems";

interface SourceListProps {
  politicianId: string;
}

export async function SourceList({ politicianId }: SourceListProps) {
  const { data: sources, error } = await supabase
    .from("sources")
    .select("*")
    .eq("politician_id", politicianId)
    .order("created_at", { ascending: false });

  if (error) {
    return <p className="text-red-500">Error al cargar las fuentes.</p>;
  }

  return (
    <SourceListItems
      politicianId={politicianId}
      sources={(sources ?? []) as FuenteListado[]}
    />
  );
}
