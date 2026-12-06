import { getCryptoData, getFxData, getGoldData, getLongHistory, getMarketCapData, getStockData, getTrendingData } from "@/lib/data/market";
import { computeSignal } from "@/lib/analysis/signal";
import { PriceHero } from "@/components/market/PriceHero";
import { SignalCard } from "@/components/market/SignalCard";
import { PriceChart } from "@/components/market/PriceChart";
import { fmtKrw, fmtUsd } from "@/lib/format";

// TEMPORARY foundation smoke-test page — replaced by the real home page.
export default async function Home() {
  const [gold, fx, crypto, stocks, caps, trending, btc10y] = await Promise.all([
    getGoldData(),
    getFxData(),
    getCryptoData(),
    getStockData(),
    getMarketCapData(),
    getTrendingData(),
    getLongHistory("btc"),
  ]);
  const signal = computeSignal(gold?.donHistory, { subject: "금값" });
  return (
    <div className="space-y-4">
      <PriceHero
        title="오늘 금시세"
        kicker="국제 금시세 환산"
        priceLabel="순금 1돈(3.75g)"
        price={gold?.krwPerDon}
        changePct={gold?.donChangePct}
        subs={[
          { label: "국제 금", value: fmtUsd(gold?.intl.price), pct: gold?.intl.changePct },
          { label: "원/달러", value: fmtKrw(fx?.usd.price), pct: fx?.usd.changePct },
        ]}
        status={gold?.status}
      />
      <SignalCard signal={signal} />
      <div className="card">
        <PriceChart points={gold?.donHistory ?? []} currency="KRW" title="금 1돈 환산가" />
      </div>
      <pre className="card overflow-auto text-xs">
        {JSON.stringify(
          {
            coins: crypto?.coins.length,
            btcKimchi: crypto?.coins[0]?.kimchiPct,
            fng: crypto?.fearGreed?.value,
            indices: stocks?.indices.map((i) => `${i.name} ${i.price}`),
            kr: stocks?.kr.slice(0, 3).map((s) => `${s.name} ${s.marketCapKrw}`),
            world: caps?.world.slice(0, 8).map((a) => `${a.name} ${(a.marketCapUsd / 1e12).toFixed(2)}T`),
            trending: trending?.cryptoTrending.slice(0, 5).map((t) => t.symbol),
            btc10y: btc10y?.points.length,
            fxRates: fx?.rates.map((r) => `${r.code} ${r.price.toFixed(2)}`),
          },
          null,
          2,
        )}
      </pre>
    </div>
  );
}
