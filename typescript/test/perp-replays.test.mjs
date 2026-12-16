import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { backtestDataframe, parseDataframe } from "../dist/index.js";

const fixtures = JSON.parse(readFileSync(new URL("../../fixtures/perp-replays.json", import.meta.url)));
const rows = bars => bars.map((bar, i) => ({ ts: Date.UTC(2026, 0, 1, i * 8), open: 100, close: 100, ...bar }));
const near = (value, want, field) => assert.ok(Math.abs(value - want) < 1e-8, field + " expected " + want + ", got " + value);

for (const f of fixtures) {
  test(f.name, () => {
    const { stats, trades, interval } = backtestDataframe(rows(f.bars), { pair: "TEST", signalColumn: "sig", feeBps: 0, ...f.options });
    assert.equal(trades.length, f.exits.length);
    trades.forEach((t, i) => {
      const [reason, price, pct] = f.exits[i];
      assert.equal(t.exitReason, reason);
      near(t.exitPrice, price, "exitPrice");
      near(t.closedPct, pct, "closedPct");
    });
    for (const [key, expected] of Object.entries(f.stats)) near(stats[key], expected, key);
    for (const [field, summary] of [["pnlUsd", "pnlUsd"], ["feesUsd", "totalFeesUsd"], ["fundingUsd", "totalFundingUsd"]]) {
      near(trades.reduce((n, t) => n + t[field], 0), stats[summary], field);
    }
    assert.equal(stats.winRate, stats.winRatePct);
    assert.equal(interval, "8h");
  });
}

test("partial exit allocates paid funding and later charges just the remaining units", () => {
  const res = backtestDataframe(rows([{}, {}, {}, {}]), {
    pair: "PERP", leverage: 10, feeBps: 0, fundingRateBps: 1,
    strategy: (_, ctx) => ["long", { side: "reduce", pct: 30, reason: "TP1 hit" }, "close"][ctx.index],
  });
  const [first, last] = res.trades;
  near(first.fundingUsd, 3, "funding");
  near(last.fundingUsd, 14, "funding");
  near(res.stats.pnlUsd, -17, "net");
  assert.equal(first.triggerReason, "TP1 hit");
});

test("a stop update only uses the decision ATR and respects delayed activation", () => {
  const seen = [];
  const res = backtestDataframe(rows([{atr:1}, {atr:1}, {low:96, atr:1}, {high:111, close:110, atr:1}, {open:110, low:109, close:110, atr:8}]), {
    pair: "PERP", atrColumn: "atr", feeBps: 0,
    strategy: (_, ctx) => {
      if (ctx.index === 0) return "long";
      if (ctx.index === 1) return {side:"update", trailingStopAtr:2, trailingActivationPct:10};
      seen.push(ctx.position);
    },
  });
  assert.equal(seen[0].trailingActive, false);
  assert.equal(seen[1].currentStopPrice, 109);
  assert.equal(res.trades[0].exitReason, "trailing_stop");
  assert.equal(res.trades[0].exitPrice, 109);
});

test("win rate aliases agree with 34% card, HTML and serialized stats, including windows", () => {
  const input = rows(Array.from({length:100}, (_, i) => ({
    sig: i % 2 ? 0 : 1, close: i % 2 ? (i < 34 ? 102 : 99) : 100,
  })));
  const res = backtestDataframe(input, {pair:"PERP", fillOn:"close", signalColumn:"sig", feeBps:0});
  assert.equal(res.stats.wins, 17);
  assert.equal(res.stats.closedTrades, 50);
  assert.equal(JSON.parse(JSON.stringify(res)).stats.winRate, 34);
  assert.equal(res.stats.winRate, res.stats.winRatePct);
  for (const fold of res.walkForwardFolds) assert.equal(fold.winRate, fold.winRatePct);
  assert.match(res.toSvg(), />34%<\/text>/);
  assert.match(res.toHtml(), /Win rate<\/span><span class="kpi-v">34%/);
  const empty = backtestDataframe(input, {pair:"PERP", strategy:()=>null});
  assert.equal(empty.stats.winRate, null);
  assert.equal(empty.stats.positionWinRatePct, null);
  assert.equal(empty.walkForwardFolds[0].winRate, null);
  assert.doesNotMatch(empty.toHtml().split("<script>")[0], /NaN|Infinity/);
});

test("average leverage counts entries and fold boundaries retain every return and drawdown", () => {
  const input = rows([{sig:1, lev:10}, {high:106}, {sig:0}, {}, {open:90,close:90,sig:1,lev:2}, {}, {}, {}]);
  const r = backtestDataframe(input, {pair:"PERP", signalColumn:"sig", leverageColumn:"lev", fillOn:"close",
    walkForwardFolds:2, feeBps:3, takeProfitTargets:[{profitPct:5,closePct:50}]});
  assert.equal(r.stats.avgLeverage, 6);
  assert.equal(r.stats.completedPositions, 2);
  assert.ok(r.walkForwardFolds[1].maxDrawdownPct > 0);
  for (const key of ["returnPct","buyHoldPct"]) {
    near(r.walkForwardFolds.reduce((v, f) => v * (1 + f[key] / 100), 1), 1 + r.stats[key] / 100, key);
  }
});

test("naive ISO is UTC, missing signals hold, explicit invalid inputs never silently resize or exit", () => {
  const bars = [{ts:"2026-01-01T00:00:00",sig:1,close:100},{ts:"2026-01-01 08:00:00",sig:NaN,close:100},{ts:"2026-01-01T16:00:00",sig:null,close:90}];
  const run = (overrides = {}, input=bars) => backtestDataframe(input, {pair:"PERP",signalColumn:"sig",...overrides});
  assert.equal(run().trades[0].exitReason,"end_of_data");
  assert.equal(run().bars[1].ts, Date.UTC(2026,0,1,8));
  assert.throws(() => run({}, [bars[0],bars[0]]), /uplicate/);
  assert.throws(() => run({}, [bars[0],{...bars[1],low:101}]), /OHLC/);
  assert.throws(() => run({fundingRateColumn:"missing"}), /column/);
  assert.throws(() => run({fundingRateColumn:"fr"}, rows([{sig:1},{fr:1},{}])), /funding rate/);
  assert.throws(() => run({leverageColumn:"lev"}, rows([{sig:1},{lev:10},{}])), /leverage/);
  assert.throws(() => run({stopLossAtr:2}), /ATR/);
  assert.throws(() => run({strategy:()=>null}), /exactly one/);
  assert.throws(() => run({rule:{column:"close",operator:">",threshold:1,exitColumn:"close"},signalColumn:undefined}),/exit/);
  for (const bad of [{leverage:0},{leverage:201},{feeBps:NaN},{initialCash:Infinity},{sizeUsd:-1},{sizePct:0},
    {takeProfitTargets:[{closePct:100}]},{takeProfitTargets:[{closePct:0,price:2}]},{atrPeriod:1.5}]) {
    assert.throws(() => run(bad), RangeError);
  }
  assert.throws(() => run({signalColumn:undefined,strategy:(_,c)=>c.index===0?"long":{side:"reduce",pct:0}}), /pct/);
});

test("parsed bars are valid backtest input and preserve sub-minute timestamps and features", () => {
  const source = [{ts:1,close:2,sig:1,lev:2},{ts:2,close:2},{ts:3,close:2.2}];
  const opts = {pair:"PERP",signalColumn:"sig",leverageColumn:"lev",feeBps:0};
  const bars = parseDataframe(source);
  assert.deepEqual(parseDataframe(bars), bars);
  assert.deepEqual(backtestDataframe(bars, opts).trades, backtestDataframe(source, opts).trades);
  near(backtestDataframe(bars, opts).stats.returnPct, 20, "leveraged gain");
});

const prompts = JSON.parse(readFileSync(new URL("../../fixtures/perp-prompts.json", import.meta.url)));
test("shared prompts preserve sizing, signal clocks and actual costs", () => {
  for (const { prompt, stats } of prompts.valid) {
    const res = backtestDataframe(prompts.rows, { pair: "TEST", prompt });
    for (const [key, value] of Object.entries(stats)) near(res.stats[key], value, prompt + " " + key);
  }
  for (const prompt of prompts.invalid) assert.throws(() => backtestDataframe(prompts.rows, { pair: "TEST", prompt }), prompt);
});

test("explicit defaults override prompt leverage, costs, funding and size", () => {
  const res = backtestDataframe(prompts.rows, {
    pair: "TEST", prompt: "Long when score > 1, leverage from lev, 1 bps 4h funding, 5 bps fees, size $500",
    leverage: 1, feeBps: 0, fundingIntervalHours: 8, sizePct: 100,
  });
  near(res.stats.pnlUsd, 500, "net");
});

test("invalid callback actions never become implicit holds or full exits", () => {
  for (const order of ["lonng", {side:"reduce"}, {side:"reduc", pct:30}]) {
    assert.throws(() => backtestDataframe(prompts.rows, {pair:"TEST", strategy: (_, ctx) => ctx.index ? order : "long"}));
  }
  const res = backtestDataframe(rows([{sig:true}, {sig:false}, {open:101, close:101}]), {pair:"TEST", signalColumn:"sig", feeBps:0});
  near(res.stats.returnPct, 1, "boolean signal");
});
