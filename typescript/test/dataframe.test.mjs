import assert from "node:assert/strict";
import test from "node:test";
import {
  backtestDataframe,
  parseDataframe,
  renderBacktestCardSvg,
  renderBacktestReportHtml,
} from "../dist/index.js";

function syntheticDailyBars(count = 60) {
  const start = Date.parse("2026-01-01T00:00:00Z");
  const rows = [];
  let price = 100;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i / 2.2) * 5.5;
    const trend = i * 0.25;
    const nextClose = Math.max(20, 100 + trend + wave);
    const open = i === 0 ? 100 : price;
    const high = Math.max(open, nextClose) * 1.015;
    const low = Math.min(open, nextClose) * 0.985;
    const momentum = nextClose - open;
    rows.push({
      ts: start + i * 86_400_000,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(nextClose.toFixed(2)),
      volume: 1000 + i * 15,
      momentum: Number(momentum.toFixed(3)),
      signal: momentum > 1.2 ? 1 : momentum < -1.2 ? -1 : 0,
    });
    price = nextClose;
  }
  return rows;
}

test("parseDataframe accepts row arrays, columnar objects, and CSV strings identically", () => {
  const rows = syntheticDailyBars(10);
  const fromRows = parseDataframe(rows);

  const columnar = {
    ts: rows.map(r => r.ts),
    open: rows.map(r => r.open),
    high: rows.map(r => r.high),
    low: rows.map(r => r.low),
    close: rows.map(r => r.close),
    volume: rows.map(r => r.volume),
    momentum: rows.map(r => r.momentum),
  };
  const fromColumnar = parseDataframe(columnar);

  const csv = [
    "ts,open,high,low,close,volume,momentum",
    ...rows.map(r => `${new Date(r.ts).toISOString()},${r.open},${r.high},${r.low},${r.close},${r.volume},${r.momentum}`),
  ].join("\n");
  const fromCsv = parseDataframe(csv);

  assert.equal(fromRows.length, 10);
  assert.equal(fromColumnar.length, 10);
  assert.equal(fromCsv.length, 10);
  assert.equal(fromRows[5].close, fromColumnar[5].close);
  assert.equal(fromRows[5].close, fromCsv[5].close);
  assert.equal(fromRows[5].features.momentum, fromCsv[5].features.momentum);
});

test("backtestDataframe runs strictly causal next_open fills for callback, signalColumn, and rule strategies", () => {
  const rows = syntheticDailyBars(60);

  let maxSeenHistoryLen = 0;
  const cbRes = backtestDataframe(rows, {
    pair: "NVDA",
    name: "NVDA Custom Momentum",
    feeBps: 5,
    takeProfitPct: 8,
    stopLossPct: 4,
    strategy: (bar, ctx) => {
      assert.equal(ctx.history.length, ctx.index + 1, "callback must never see future bars");
      maxSeenHistoryLen = Math.max(maxSeenHistoryLen, ctx.history.length);
      const mom = Number(bar.features.momentum ?? 0);
      if (!ctx.position && mom > 1.2) return { side: "long", reason: "Momentum breakout" };
      if (ctx.position && mom < -1.2) return { side: "close", reason: "Momentum fade" };
      return null;
    },
  });

  assert.equal(maxSeenHistoryLen, 60);
  assert.equal(cbRes.pair, "NVDA");
  assert.equal(cbRes.interval, "1d");
  assert.equal(cbRes.fillOn, "next_open");
  assert.equal(cbRes.equityCurve.length, 60);
  assert.ok(cbRes.trades.length >= 2, "expected multiple closed trades");
  assert.equal(cbRes.walkForwardFolds.length, 4);
  assert.ok(cbRes.stats.totalFeesUsd > 0);
  assert.equal(cbRes.trades[0].triggerReason, "Momentum breakout");

  const colRes = backtestDataframe(rows, {
    pair: "SOL-PERP",
    signalColumn: "signal",
    feeBps: 4.5,
  });
  assert.ok(colRes.trades.length >= 2);
  assert.ok(colRes.trades.some(t => t.side === "long"));
  assert.ok(colRes.trades.some(t => t.side === "short"));

  const ruleRes = backtestDataframe(rows, {
    pair: "BTC-PERP",
    rule: {
      column: "momentum",
      operator: "cross_above",
      threshold: 0.8,
      exitColumn: "momentum",
      exitOperator: "cross_below",
      exitThreshold: -0.8,
    },
  });
  assert.ok(ruleRes.trades.length >= 1);
  assert.equal(ruleRes.flow.strategyTitle, "momentum crosses above 0.8");
});

test("toSvg and toHtml render Defiance Quiet Ledger 16:9, 4:5, Paper, and interactive HTML outputs", () => {
  const rows = syntheticDailyBars(48);
  const res = backtestDataframe(rows, {
    pair: "ETH-PERP",
    name: "ETH Mean Reversion",
    description: "Buys ETH when custom momentum turns positive and exits on reversal.",
    signalColumn: "signal",
    flow: {
      modelTitle: "Custom Ridge",
      modelSubtitle: "20d walk-forward",
    },
  });

  const svg16 = res.toSvg({ format: "16:9", theme: "dark" });
  assert.match(svg16, /viewBox="0 0 1200 675"/);
  assert.match(svg16, /width="2400" height="1350"/);
  assert.match(svg16, /ETH Mean Reversion/);
  assert.match(svg16, /Custom Ridge/);
  assert.match(svg16, /defiance\.so/);
  assert.ok(!svg16.includes("·"), "SVG card should omit middots");

  const svg45 = renderBacktestCardSvg(res, { format: "4:5", theme: "paper" });
  assert.match(svg45, /viewBox="0 0 720 900"/);
  assert.match(svg45, /width="1440" height="1800"/);
  assert.match(svg45, /#f6f5f0/);

  const html = renderBacktestReportHtml(res, { theme: "dark" });
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /ETH Mean Reversion/);
  assert.match(html, /Download 2x PNG/);
  assert.match(html, /Walk-forward folds/);
  assert.match(html, /Trade tape/);
});

test("leverage, leverageColumn, liquidation, and exact margin/fee accounting work accurately", () => {
  const start = Date.parse("2026-01-01T00:00:00Z");
  const trendBars = [
    { ts: start + 0 * 86_400_000, open: 100, high: 101, low: 99, close: 100, lev: 10, sig: 1 },
    { ts: start + 1 * 86_400_000, open: 100, high: 104, low: 99.5, close: 103, lev: 10, sig: 1 },
    { ts: start + 2 * 86_400_000, open: 103, high: 108, low: 102, close: 107, lev: 10, sig: 1 },
    { ts: start + 3 * 86_400_000, open: 107, high: 112, low: 106, close: 110, lev: 10, sig: 0 },
    { ts: start + 4 * 86_400_000, open: 110, high: 111, low: 109, close: 110, lev: 10, sig: 0 },
  ];

  const oneX = backtestDataframe(trendBars, {
    pair: "BTC-PERP",
    signalColumn: "sig",
    leverage: 1,
    feeBps: 0,
  });
  const tenX = backtestDataframe(trendBars, {
    pair: "BTC-PERP",
    signalColumn: "sig",
    leverage: 10,
    feeBps: 0,
  });
  const colLev = backtestDataframe(trendBars, {
    pair: "BTC-PERP",
    signalColumn: "sig",
    leverageColumn: "lev",
    feeBps: 0,
  });

  // +10% spot move: 1x returns +10%, 10x returns +100%
  assert.ok(Math.abs(oneX.stats.returnPct - 10) < 0.01);
  assert.ok(Math.abs(tenX.stats.returnPct - 100) < 0.01);
  assert.ok(Math.abs(colLev.stats.returnPct - 100) < 0.01);
  assert.equal(colLev.stats.avgLeverage, 10);
  assert.equal(colLev.stats.maxLeverage, 10);
  assert.equal(colLev.stats.winRate, colLev.stats.winRatePct);
  assert.equal(colLev.stats.winRate, 100);

  // Isolated margin liquidation at 10x when bar.low breaches -9.5% (0.5% maintenance margin)
  const crashBars = [
    { ts: start + 0 * 86_400_000, open: 100, high: 101, low: 99, close: 100, sig: 1 },
    { ts: start + 1 * 86_400_000, open: 100, high: 101, low: 88, close: 99, sig: 1 },
    { ts: start + 2 * 86_400_000, open: 99, high: 105, low: 98, close: 105, sig: 0 },
  ];
  const liqRes = backtestDataframe(crashBars, {
    pair: "ETH-PERP",
    signalColumn: "sig",
    leverage: 10,
    feeBps: 4,
  });
  assert.equal(liqRes.stats.liquidations, 1);
  assert.equal(liqRes.trades[0].exitReason, "liquidation");
  assert.equal(liqRes.stats.endEquity, 0);
});

test("partial exits (imperative reduce and declarative takeProfitTargets) preserve exact PnL conservation", () => {
  const start = Date.parse("2026-01-01T00:00:00Z");
  const rows = [
    { ts: start + 0 * 3_600_000, open: 100, high: 101, low: 99, close: 100 },
    { ts: start + 1 * 3_600_000, open: 100, high: 106, low: 99.5, close: 105 },
    { ts: start + 2 * 3_600_000, open: 105, high: 112, low: 104, close: 111 },
    { ts: start + 3 * 3_600_000, open: 111, high: 116, low: 110, close: 115 },
    { ts: start + 4 * 3_600_000, open: 115, high: 116, low: 107, close: 108 },
    { ts: start + 5 * 3_600_000, open: 108, high: 109, low: 106, close: 107 },
  ];

  // Imperative partial exit via callback: reduce 30% on bar 1, reduce 30% of initial on bar 2, close rest on bar 3
  const impRes = backtestDataframe(rows, {
    pair: "SOL-PERP",
    leverage: 5,
    feeBps: 4,
    fillOn: "close",
    strategy: (_bar, ctx) => {
      if (ctx.index === 0) return { side: "long", reason: "Entry" };
      if (ctx.index === 1) return { side: "reduce", pctOfInitial: 30, moveStopToBreakeven: true, reason: "TP1 hit" };
      if (ctx.index === 2) return { side: "reduce", pctOfInitial: 30, reason: "TP2 hit" };
      if (ctx.index === 3) return { side: "close", reason: "Final exit" };
      return null;
    },
  });
  assert.equal(impRes.trades.length, 3);
  assert.equal(impRes.stats.partialExits, 2);
  assert.equal(impRes.stats.completedPositions, 1);
  assert.equal(impRes.trades[0].isPartial, true);
  assert.equal(impRes.trades[0].exitReason, "partial_exit");
  assert.equal(impRes.trades[0].triggerReason, "TP1 hit");
  assert.ok(Math.abs(impRes.trades[0].closedPct - 30) < 0.1);
  assert.ok(Math.abs(impRes.trades[1].closedPct - 30) < 0.1);
  assert.ok(Math.abs(impRes.trades[2].closedPct - 40) < 0.1);
  // Conservation of money: sum of trade net PnLs == portfolio PnL
  const sumPnl = impRes.trades.reduce((s, t) => s + t.pnlUsd, 0);
  assert.ok(Math.abs(sumPnl - impRes.stats.pnlUsd) < 0.01, `sum ${sumPnl} !== portfolio ${impRes.stats.pnlUsd}`);

  // Declarative TP1 (30%) + TP2 (30%) + trailing stop (remaining 40%)
  const declRes = backtestDataframe(rows, {
    pair: "SOL-PERP",
    leverage: 2,
    makerFeeBps: 2,
    takerFeeBps: 4,
    takeProfitTargets: [
      { profitPct: 5, closePct: 30, ofInitial: true, moveStopToBreakeven: true, reason: "TP1 5%" },
      { profitPct: 10, closePct: 30, ofInitial: true, reason: "TP2 10%" },
    ],
    trailingStopPct: 5,
    strategy: (_bar, ctx) => (ctx.index === 0 ? { side: "long", orderType: "limit", reason: "Limit entry" } : null),
  });
  assert.equal(declRes.trades.length, 3);
  assert.equal(declRes.trades[0].exitReason, "partial_exit");
  assert.equal(declRes.trades[0].exitFeeTier, "maker");
  assert.equal(declRes.trades[0].entryFeeTier, "maker");
  assert.equal(declRes.trades[1].exitReason, "partial_exit");
  assert.equal(declRes.trades[2].exitReason, "trailing_stop");
  assert.equal(declRes.trades[2].exitFeeTier, "taker");
  const declSum = declRes.trades.reduce((s, t) => s + t.pnlUsd, 0);
  assert.ok(Math.abs(declSum - declRes.stats.pnlUsd) < 0.01);
});

test("dynamic stops (breakeven, ATR stop, update), perpetual funding cost, and maker vs taker fee tiers", () => {
  const start = Date.parse("2026-01-01T00:00:00Z");
  // 8-hour bars so each bar crosses 1 funding boundary (00:00 / 08:00 / 16:00 UTC)
  const bars = [];
  for (let i = 0; i < 20; i++) {
    const px = i < 15 ? 100 + i * 0.2 : 103 - (i - 15) * 1.5;
    bars.push({
      ts: start + i * 8 * 3_600_000,
      open: px,
      high: px + 1.5,
      low: px - 1.5,
      close: px,
      funding_rate: 0.001, // 10 bps per 8h
    });
  }

  // Funding rate cost reduces long PnL and increases short PnL
  const noFunding = backtestDataframe(bars, {
    pair: "BTC-PERP",
    leverage: 5,
    feeBps: 0,
    strategy: (_b, ctx) => (ctx.index === 0 ? "long" : ctx.index === 10 ? "close" : null),
  });
  const withFunding = backtestDataframe(bars, {
    pair: "BTC-PERP",
    leverage: 5,
    feeBps: 0,
    fundingRateColumn: "funding_rate",
    fundingRateUnit: "decimal",
    fundingIntervalHours: 8,
    strategy: (_b, ctx) => (ctx.index === 0 ? "long" : ctx.index === 10 ? "close" : null),
  });
  assert.ok(withFunding.stats.totalFundingUsd > 0, "long must pay positive funding");
  assert.ok(withFunding.stats.endEquity < noFunding.stats.endEquity);
  assert.ok(Math.abs((noFunding.stats.pnlUsd - withFunding.stats.pnlUsd) - withFunding.stats.totalFundingUsd) < 0.5);

  // Maker vs Taker fee tiers: limit entry/exit pays 2 bps vs 4 bps market
  const makerRes = backtestDataframe(bars, {
    pair: "BTC-PERP",
    makerFeeBps: 2,
    takerFeeBps: 4,
    strategy: (_b, ctx) => (ctx.index === 0 ? { side: "long", orderType: "limit" } : ctx.index === 5 ? { side: "close", orderType: "limit" } : null),
  });
  const takerRes = backtestDataframe(bars, {
    pair: "BTC-PERP",
    makerFeeBps: 2,
    takerFeeBps: 4,
    strategy: (_b, ctx) => (ctx.index === 0 ? { side: "long", orderType: "market" } : ctx.index === 5 ? { side: "close", orderType: "market" } : null),
  });
  assert.ok(makerRes.stats.totalFeesUsd < takerRes.stats.totalFeesUsd * 0.6);
  assert.equal(makerRes.trades[0].entryFeeTier, "maker");
  assert.equal(makerRes.trades[0].exitFeeTier, "maker");
  assert.equal(takerRes.trades[0].entryFeeTier, "taker");

  // Breakeven stop + ATR availability in StrategyContext
  const beBars = [
    { ts: start + 0 * 86_400_000, open: 100, high: 101, low: 99, close: 100 },
    { ts: start + 1 * 86_400_000, open: 100, high: 106, low: 99.5, close: 105 },
    { ts: start + 2 * 86_400_000, open: 105, high: 105.5, low: 99, close: 99.5 },
    { ts: start + 3 * 86_400_000, open: 99.5, high: 100, low: 98, close: 98 },
  ];
  const beRes = backtestDataframe(beBars, {
    pair: "ETH-PERP",
    feeBps: 0,
    atrPeriod: 2,
    breakevenTriggerPct: 4,
    stopLossPct: 10,
    strategy: (_b, ctx) => {
      if (ctx.index === 0) return { side: "long" };
      if (ctx.index === 2) assert.ok(ctx.atr !== null && ctx.atr > 0);
      return null;
    },
  });
  assert.equal(beRes.trades[0].exitReason, "breakeven_stop");
  assert.equal(beRes.trades[0].exitPrice, 100);
});

test("backtestDataframe compiles natural-language prompt against custom columns and derived dips", () => {
  const start = Date.UTC(2026, 0, 1);
  const bars = [
    { ts: start + 0 * 8 * 3_600_000, open: 100, high: 101, low: 99, close: 100, score: 1.5 },
    { ts: start + 1 * 8 * 3_600_000, open: 100, high: 103.5, low: 99.5, close: 102, score: 0.4 },
    { ts: start + 2 * 8 * 3_600_000, open: 102, high: 110, low: 101, close: 109, score: 0.3 },
    { ts: start + 3 * 8 * 3_600_000, open: 109, high: 109.5, low: 106, close: 107, score: -0.2 },
  ];
  const res = backtestDataframe(bars, {
    pair: "SOL-PERP",
    prompt: "Long 10x when score > 1.0, scale out 30% at +3% move stop to breakeven, 30% at +6% activate trailing stop, trail remaining by 2%, 2 bps maker, 4 bps taker, 1 bps 8h funding",
  });
  assert.equal(res.compiledPrompt?.leverage, 10);
  assert.equal(res.compiledPrompt?.makerFeeBps, 2);
  assert.equal(res.compiledPrompt?.takerFeeBps, 4);
  assert.equal(res.compiledPrompt?.fundingRateBps, 1);
  assert.equal(res.compiledPrompt?.takeProfitTargets.length, 2);
  assert.equal(res.stats.partialExits, 2);
  assert.equal(res.trades.length, 3);
  assert.equal(res.trades[2].exitReason, "trailing_stop");
  assert.ok(res.stats.returnPct > 50);

  const dip = backtestDataframe(
    [
      { ts: start + 0 * 8 * 3_600_000, open: 100, high: 100, low: 100, close: 100 },
      { ts: start + 1 * 8 * 3_600_000, open: 100, high: 100, low: 94, close: 94 },
      { ts: start + 2 * 8 * 3_600_000, open: 94, high: 98, low: 94, close: 97 },
      { ts: start + 3 * 8 * 3_600_000, open: 97, high: 102, low: 97, close: 101 },
      { ts: start + 4 * 8 * 3_600_000, open: 101, high: 102, low: 100, close: 101 },
    ],
    { pair: "ETH-PERP", prompt: "Buy after a 5% drop and hold 16 hours, 0 bps fee" },
  );
  assert.equal(dip.compiledPrompt?.holdBars, 2);
  assert.equal(dip.trades[0].exitReason, "hold_limit");
  assert.ok(dip.stats.returnPct > 7);
});
