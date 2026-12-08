import type { CalculatorSlug } from "@/lib/analysis/calculators";
import { AveragePriceCalculator, AveragingDownCalculator } from "@/components/tools/calc/AveragingCalculator";
import { CompoundCalculator, DcaCalculator } from "@/components/tools/calc/GrowthCalculators";
import { LeverageCalculator, LossRecoveryCalculator } from "@/components/tools/calc/RiskCalculators";
import { DividendCalculator, FeeCalculator, ProfitCalculator, UsStockCalculator } from "@/components/tools/calc/TradeCalculators";

/** Server-side switch from slug → client calculator (each takes only an optional title). */
export function CalculatorWidget({ slug, title }: { slug: CalculatorSlug; title: string }) {
  switch (slug) {
    case "averaging-down":
      return <AveragingDownCalculator title={title} />;
    case "average-price":
      return <AveragePriceCalculator title={title} />;
    case "compound-interest":
      return <CompoundCalculator title={title} />;
    case "dca":
      return <DcaCalculator title={title} />;
    case "dividend":
      return <DividendCalculator title={title} />;
    case "loss-recovery":
      return <LossRecoveryCalculator title={title} />;
    case "profit-rate":
      return <ProfitCalculator title={title} />;
    case "us-stock-profit":
      return <UsStockCalculator title={title} />;
    case "trading-fee":
      return <FeeCalculator title={title} />;
    case "leverage-liquidation":
      return <LeverageCalculator title={title} />;
  }
}
