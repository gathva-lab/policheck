import Link from "next/link";
import { Card } from "@/components/ui/card";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import { ShieldCheck, AlertTriangle, HelpCircle } from "lucide-react";

interface Politician {
    id: string;
    full_name: string;
    // La base permite NULL: el WS de la Cámara no publica el partido de los diputados.
    political_party: string | null;
    position: string;
    profile_image_url: string | null;
    image_source?: string | null;
    image_credit_url?: string | null;
    veracity_score?: number | null;
}

interface PoliticianCardProps {
    politician: Politician;
}

function VeracityBadge({ score }: { score: number | null | undefined }) {
    if (score === null || score === undefined) {
        return (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <HelpCircle className="h-3.5 w-3.5" />
                <span>Sin análisis</span>
            </div>
        );
    }
    if (score >= 70) {
        return (
            <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{score.toFixed(0)}% veracidad</span>
            </div>
        );
    }
    if (score >= 40) {
        return (
            <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-medium">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{score.toFixed(0)}% veracidad</span>
            </div>
        );
    }
    return (
        <div className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>{score.toFixed(0)}% veracidad</span>
        </div>
    );
}

// Color neutro para partidos no reconocidos o para el dato faltante.
export const NEUTRAL_PARTY_COLOR =
    "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200";

// Estilo más discreto para «Sin partido»: dato faltante, no una tienda política.
const MISSING_PARTY_COLOR =
    "bg-muted text-muted-foreground border border-dashed border-border italic";

export function getPartyColor(party: string | null | undefined): string {
    // Un partido nulo o vacío es información faltante, no una excepción.
    if (!party || party.trim().length === 0) {
        return NEUTRAL_PARTY_COLOR;
    }
    const lower = party.toLowerCase();
    if (lower.includes("udi") || lower.includes("renovación") || lower.includes("evópoli") || lower.includes("republicano")) {
        return "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300";
    }
    if (lower.includes("socialista") || lower.includes("comunista") || lower.includes("frente amplio") || lower.includes("convergencia")) {
        return "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300";
    }
    if (lower.includes("democracia cristiana") || lower.includes("ppd") || lower.includes("demócratas") || lower.includes("liberal")) {
        return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300";
    }
    return NEUTRAL_PARTY_COLOR;
}

export function PoliticianCard({ politician }: PoliticianCardProps) {
    const showAttribution =
        politician.image_source === "wikidata" && politician.image_credit_url;
    const partyName = politician.political_party?.trim();
    const partyLabel = partyName?.split("(")[0].trim() || "Sin partido";
    const partyColor = partyName
        ? getPartyColor(partyName)
        : MISSING_PARTY_COLOR;

    return (
        <div className="group block">
            <Card className="overflow-hidden border border-border/60 bg-card hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5 transition-all duration-300 group-hover:-translate-y-0.5">
                <div className="flex items-start gap-4 p-5">
                    <div className="flex shrink-0 flex-col items-center gap-1">
                        <Link
                            href={`/politicos/${politician.id}`}
                            className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                        >
                            <PoliticianAvatar
                                name={politician.full_name}
                                imageUrl={politician.profile_image_url}
                                size={64}
                                className="border-2"
                            />
                        </Link>
                        {showAttribution ? (
                            <a
                                href={politician.image_credit_url!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="max-w-[80px] text-center text-[10px] leading-tight text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                            >
                                Imagen: Wikimedia Commons
                            </a>
                        ) : null}
                    </div>

                    {/* Info */}
                    <Link
                        href={`/politicos/${politician.id}`}
                        className="flex-1 min-w-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                    >
                        <h3 className="font-semibold text-base leading-tight truncate group-hover:text-primary transition-colors">
                            {politician.full_name}
                        </h3>
                        <p className="text-sm text-muted-foreground mt-0.5 truncate">
                            {politician.position}
                        </p>
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                            <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full truncate max-w-[160px] ${partyColor}`}>
                                {partyLabel}
                            </span>
                            <VeracityBadge score={politician.veracity_score} />
                        </div>
                    </Link>
                </div>
            </Card>
        </div>
    );
}
