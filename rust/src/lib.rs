//! # Defiance
//!
//! The Rust framework for agentic finance. Pull live market and alternative data, run causal
//! offline simulations with real perpetual mechanics and Quiet Ledger charts, validate strategies,
//! and route guarded live execution from one codebase.
//!
//! ## Offline dataframe backtest
//!
//! ```rust,no_run
//! use defiance_ai::{backtest_dataframe, BacktestCardOptions, BacktestOptions, DataframeInput};
//!
//! let csv = "\
//! ts,open,high,low,close,signal
//! 2026-01-01T00:00:00Z,100,102,99,101,1
//! 2026-01-01T08:00:00Z,101,106,100,105,1
//! 2026-01-01T16:00:00Z,105,109,104,108,0
//! 2026-01-02T00:00:00Z,108,109,107,108,0";
//!
//! let res = backtest_dataframe(
//!     &DataframeInput::Csv(csv.to_string()),
//!     BacktestOptions::new("SOL-PERP")
//!         .signal_column("signal")
//!         .leverage(5.0)
//!         .maker_fee_bps(2.0)
//!         .taker_fee_bps(4.0)
//!         .funding_rate_bps(1.0),
//! )
//! .unwrap();
//!
//! println!("Return {:.2}% | Win rate {:?}", res.stats.return_pct, res.stats.win_rate);
//! res.save_svg("card.svg", BacktestCardOptions::default()).unwrap();
//! ```

pub mod contracts;
pub mod dataframe;
pub mod dataframe_visuals;
pub mod error;
pub mod flow;
pub mod live;
pub mod prompt;
pub mod routes;
pub mod streams;

#[cfg(feature = "client")]
pub mod client;
#[cfg(feature = "client")]
pub mod dee;
#[cfg(feature = "client")]
pub mod mcp;
#[cfg(feature = "client")]
pub mod strategies;

pub use contracts::{
    defiance_funding_forwarder_domain, defiance_house_domain, defiance_nvda_close_domain,
    defiance_rolling_close_domain, defiance_vault_domain, format_usdc_units, parse_usdc_units,
    Eip712Domain, HyperEvmDeployment, HyperEvmSigningRoles, HYPEREVM_CHAIN_ID, HYPEREVM_DEPLOYMENT,
    HYPEREVM_SIGNING_ROLES, ROBINHOOD_RETIRED_CHAIN_ID, USDC_DECIMALS,
};
pub use dataframe::{
    backtest_dataframe, parse_dataframe, BacktestOptions, CellValue, DataframeBacktestResult,
    DataframeBacktestStats, DataframeBar, DataframeInput, DataframeRow, DataframeRuleSpec,
    DataframeTrade, FeeTier, FillOn, FlowBlockSummary, FundingRateUnit, OpenPositionState,
    OrderType, RuleOperator, SignalAction, SignalOrder, StrategyCallback, StrategyContext,
    TakeProfitTarget, TradeExitReason, TradeSide, WalkForwardFold,
};
pub use dataframe_visuals::{
    render_backtest_card_svg, render_backtest_report_html, BacktestCardFormat, BacktestCardOptions,
    BacktestCardTheme, BacktestHtmlOptions,
};
pub use error::{
    error_advice, is_empty_error_body, retry_after_ms, DefianceApiError, DefianceError,
    ErrorAdvice, Result,
};
pub use flow::{
    is_stored_template_report, validate_flow_graph, without_template_id, FlowBuilder,
    FlowCatalogDescriptor, FlowEdge, FlowFamily, FlowGraph, FlowMarketRole, FlowNode, FlowParam,
    FlowReference, CUSTOM_MODEL_ALLOWED_FUNCTIONS, CUSTOM_MODEL_FORMULA_VARS, FLOW_CATALOG_NODES,
};
pub use live::{check_live_action, live_action_body, LiveActionParams};
pub use prompt::{compile_prompt, CompiledPromptPlan, PromptCondition, PromptEntryRule};
pub use routes::{lookup_route, Credential, RouteSpec, Surface};
pub use streams::{parse_sse_text, SseEvent, SseParser};

#[cfg(feature = "client")]
pub use client::{
    authenticate_with_wallet, AuthClient, ClientOptions, DefianceClient, EndpointClient,
    MarketsClient, RequestOptions, RunBacktestOptions, StudioClient, TokenProvider,
    WalletChallenge, WalletSession, WalletSessionManager, WalletSigner, CORE_URL, STUDIO_URL,
};
#[cfg(feature = "client")]
pub use dee::{core_plan, dee_views_market, DeeClient, DeeMarket};
#[cfg(feature = "client")]
pub use mcp::{McpCallResult, McpClient, McpContentBlock, McpTool, MCP_URL};
#[cfg(feature = "client")]
pub use strategies::{StrategiesClient, StrategyReplayWaitOptions};
#[cfg(feature = "client")]
pub use streams::live::{stream_account, stream_dee, stream_studio_chat, StudioChatResult};
