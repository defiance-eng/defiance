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
