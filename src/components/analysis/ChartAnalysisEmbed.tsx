/**
 * Server wrapper: compact <ChartAnalysisShow> of one asset for market pages (/bitcoin, /gold, /exchange, …),
 * with a link to the full /analysis/[asset] page. Renders nothing when the analysis is unavailable.
 */
import Link from "next/link";
import { Section } from "@/components/ui/Section";
import type { ChartAssetId } from "@/lib/analysis/chart/contracts";
import { getChartAnalysis } from "@/lib/data/chart-analysis";
import { ChartAnalysisShow } from "./ChartAnalysisShow";

export async function ChartAnalysisEmbed({ id, className = "" }: { id: ChartAssetId; className?: string }) {
  const analysis = await getChartAnalysis(id);
  if (!analysis) return null;
  const { meta } = analysis;
  return (
    <Section
      id="chart-analysis"
      className={className}
      title={`${meta.name} 차트 분석`}
      subtitle="지지선·저항선과 ICT 시장 구조를 자동으로 그린 구조 진단 (일봉 종가 기준)"
    >
      <ChartAnalysisShow
        analysis={analysis}
        compact
        footer={
          <Link href={`/analysis/${meta.id}`} className="link inline-flex min-h-11 items-center text-sm font-semibold">
            전체 차트 분석 보기 →
          </Link>
        }
      />
    </Section>
  );
}
