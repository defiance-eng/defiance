// Generated from the public Defiance API specifications by scripts/generate.mjs.
export interface paths {
    "/api/dee/allocation-policy/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read the Top 10 allocation policy
         * @description Read the current funded and research selections. policy.digest identifies the allocation reviewed by the account holder.
         */
        get: operations["getAllocationPolicy"];
        put?: never;
        /** Re-pick the Top 10 */
        post: operations["repickAllocation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/alt-feed/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read a Studio data feed
         * @description Defaults to trends. Feed-specific filters are optional. Custom series require a wallet session.
         */
        get: operations["getAltFeed"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/backtest/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Run or read a backtest
         * @description Create one UUID v4 for each run. Submit a graph alone with its id, or submit a prompt and an optional earlier job as parent. To poll, send only the same id in the same session. An immediate result or existing job returns 200. A newly queued prompt returns 202. Guests retain their browser identity and cannot select an AI provider/model. Graph bodies allow 256,000 bytes and prompt bodies 12,000 bytes.
         */
        post: operations["backtest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/callouts-directory/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Look up a caller */
        get: operations["listCallers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/chat/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send a message to Dee
         * @description Account chat for Dee. Supply text and the displayed markets. Account chat and Studio quant research use separate protocols. A message quota can be reported as a 200 response with a reply.
         */
        post: operations["chatWithDee"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/chat/ticket/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Request a one-use chat ticket
         * @description A ticket binds the exact body bytes, account, origin and stream instance. A null ticket indicates the site can use regular chat. Quota feedback may instead arrive as a reply.
         */
        post: operations["createChatTicket"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/ct-accounts/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Search CT accounts */
        get: operations["listCtAccounts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/custom-models/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List your models and community models
         * @description Anonymous callers receive an empty mine array. isMine identifies models owned by the signed-in account.
         */
        get: operations["listCustomModels"];
        put?: never;
        /**
         * Save a custom model
         * @description Save a named causal formula with up to six configurable fields. The default visibility is private. A public save can make the model visible to the community.
         */
        post: operations["saveCustomModel"];
        /** Delete a saved model */
        delete: operations["deleteCustomModel"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/custom-models/generate/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Generate a causal model
         * @description Returns a candidate model to review. Save it separately to keep it in the account.
         */
        post: operations["generateCustomModel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/flow-markets/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List Studio markets
         * @description Without a kind the response is an array of candle instruments. A reference page returns items and a nullable next cursor. Empty filtered pages can still have a continuation.
         */
        get: operations["listFlowMarkets"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/live-monitor/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read a live signal and order book
         * @description The signal asset may differ from the traded asset. Missing prices and order books are nullable. A custom feed requires a wallet session.
         */
        get: operations["getLiveMonitor"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/memecoin-paper/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Run a Solana paper scan or swap preview
         * @description evaluate_scan updates the account’s paper state with archived observations. quote_swap returns a quote. prepare_user_swap prepares a transaction for a user wallet to sign and may reserve its daily SOL allowance.
         */
        post: operations["runMemecoinDesk"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/move/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Submit an authorized Dee cash move
         * @description The live site relays an already signed Privy wallet batch for the same amount across withdraw, approve and depositFor. Requires sponsorship. Reconcile the original provider transaction after an ambiguous result. This credential is distinct from the core wallet session. This is a site-wallet integration for the Defiance Privy app.
         */
        post: operations["relayDeeCashMove"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/optimize/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Optimize a candle strategy
         * @description Candle flows run on the optimizer: only the training winner has holdout and full-period metrics, and fallbackNote says when other data was used. Other flows Studio can study return ok and study. A guest run allows up to 500 trials and two CPU seconds.
         */
        post: operations["optimizeFlow"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/pm-registry/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List the Kalshi and Polymarket registry
         * @description The prediction markets Studio tracks on Kalshi and Polymarket, the events listed on both venues with the spread between their books, and Polymarket negative-risk events. Each list holds up to limit entries. When the registry cannot be read the response is still 200, with ok false and empty lists.
         */
        get: operations["listPredictionMarketRegistry"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/poly-markets/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Polymarket markets */
        get: operations["listPolymarketMarkets"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/poly-markets/request/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Request coverage of a market
         * @description Submit a ticker, slug or search phrase for review. This can notify the team. A successful response reports delivery; it does not establish coverage.
         */
        post: operations["requestPolymarketMarket"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/portfolio/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read your agent portfolio */
        get: operations["getAgentPortfolio"];
        put?: never;
        /**
         * Set the portfolio budget
         * @description A live allocation change. Read the current plan revision and policy digest before the person confirms. Use six-decimal USDC base units. A nonzero budget requires the current rule. A withdrawal may assess a fee.
         */
        post: operations["setAgentBudget"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/publish/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Browse published strategies
         * @description Rules and research metrics follow the listing’s privacy settings. Check privacy.hideMetrics and periodLabel before displaying returns. An unverified listing can have zeroes in the numeric fields.
         */
        get: operations["listPublishedStrategies"];
        put?: never;
        /**
         * Manage published strategy listings
         * @description A publish action makes the listing public. Supply the matching completed jobId to attach verified metrics. Update an owned listing with existingId. settle_preview calculates an estimate. Only authorized accounts may publish an official template.
         */
        post: operations["managePublishedStrategies"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/strategies/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read the strategy shelf or workspace
         * @description Omit view for the full workspace. The shelf and legacy listing views require the account session. Use GET /api/dee/publish/ to browse public flow listings.
         */
        get: operations["getStrategyWorkspace"];
        put?: never;
        /**
         * Act on a strategy or agent
         * @description Each action has a distinct payload and result. A money action can first return confirmation.id, expires (Unix milliseconds) and summary. Show the terms to the account holder before sending confirm_live with previewId. A 409 awaiting_reconciliation means the original submission is still unresolved. Read its status before taking further action. start_run and follow return venue_executor_required on live deployments. Other actions include saved research, paper and live hosted runners, notifications, end-of-day reviews, venue orders and transfers. The preview is valid for at most 120 seconds. A bridge quote can shorten that window. An expired confirmation returns HTTP 410 with code preview_expired.
         */
        post: operations["strategyAction"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/strategies/report/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read a saved HTML report
         * @description Returns a sandboxed HTML report belonging to the wallet. Use a report link supplied by the strategy result.
         */
        get: operations["getStrategyReport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/studio-chat/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read Studio research progress
         * @description The poll is scoped to the guest cookie or wallet session that started the job. While status is running, read currentStep and steps. A done job can include result. The error state ends the job.
         */
        get: operations["getStudioResearch"];
        put?: never;
        /**
         * Ask Studio to research a strategy
         * @description Studio keeps the last six history messages and bounds the body to 32,000 bytes. On an unbuffered host, request SSE with stream=1 or Accept: text/event-stream. On buffered hosting the response is JSON. Check Content-Type. For JSON, preserve the complete server-issued jobId and poll in the same browser or wallet session.
         */
        post: operations["startStudioResearch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/tested/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Save or read tested strategies
         * @description Save a completed replay under the signed-in wallet. The server reads the report for the job. Use the first saved job ID as strategyId to append a version descended from that strategy. List returns up to 24 strategies and next is the following offset. Read returns the latest version and up to 200 steps.
         */
        post: operations["manageTestedStrategies"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/vault-curve/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read a strategy equity curve
         * @description Each point pairs a Unix timestamp in seconds with cumulative percentage return. An empty points array can mean that verified, public curve data is unavailable.
         */
        get: operations["getStudioVaultCurve"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/vault-stats/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read strategy vault statistics
         * @description Assets and activity for strategy vaults and the Top 10. The core LP vault has a separate contract and endpoint.
         */
        get: operations["getStudioVaultStats"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/dee/workspace/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read your saved workspace
         * @description workspace is null when this wallet has no saved workspace. The site verifies the wallet session against the request origin and uses the public host when the Origin header is absent. Cross-site requests return HTTP 403.
         */
        get: operations["getStudioWorkspace"];
        /**
         * Save your workspace
         * @description Replaces the wallet’s workspace snapshot. The server adds syncedAt. The site accepts at most 512 Ki characters of JSON. The site verifies the wallet session against the request origin and uses the public host when the Origin header is absent. Cross-site requests return HTTP 403.
         */
        put: operations["saveStudioWorkspace"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/perp-prices/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read active product prices
         * @description Only available prices appear. Each reading includes its own timestamp and market identity.
         */
        get: operations["getPerpPrices"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/strategy-card-metrics/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read strategy card figures
         * @description Returns readings keyed by strategy card.
         */
        get: operations["getStrategyCardMetrics"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        AccountPortfolio: {
            execution?: {
                [key: string]: unknown;
            } | null;
            fleet?: {
                [key: string]: unknown;
            } | null;
            message?: string | null;
            plan?: {
                budget: string;
                revision: number;
                rule?: string;
            };
        };
        ActionConfirmation: {
            confirmation: {
                expires: number;
                id: string;
                summary: string;
            };
        };
        AllocationRanking: {
            authority?: {
                [key: string]: unknown;
            };
            catalog: {
                [key: string]: unknown;
            }[];
            draft?: {
                [key: string]: unknown;
            } | null;
            mode: string;
            policy: {
                [key: string]: unknown;
            };
            requiresApproval?: boolean;
            scope?: string;
            selection: components["schemas"]["Selection"];
        };
        BacktestExecutionAssumptions: {
            account_tier: string;
            cancel_latency_ms: number;
            maker_fee_bps: number;
            rate_limited_reprices?: number;
            reprice_ticks?: number;
            sl_slippage_bps: number;
            stale_cancel_fills?: number;
            taker_fee_bps: number;
            taker_latency_ms: number;
            use_modify_order?: boolean;
            writes_per_min: number;
            writes_used?: number;
        };
        BacktestFill: {
            /** @enum {string} */
            book_outcome?: "YES" | "NO";
            decision?: {
                at: string;
                edges: string[];
                nodes: {
                    [key: string]: string;
                };
            };
            dex_url?: string;
            entry: string;
            entry_price?: number;
            /** @description Per-venue legs of a hedged fill. */
            execution_legs?: {
                entry_price?: number;
                exit_price?: number;
                fee?: number;
                funding?: number;
                qty?: number;
                /** @enum {string} */
                side?: "long" | "short";
                venue?: string;
            }[];
            exit: string;
            exit_price?: number;
            fee?: number;
            funding?: number;
            held_days?: number;
            instrument?: string;
            leg?: string;
            leverage?: number;
            mint?: string;
            order_node_id?: string;
            pnl: number;
            price?: number;
            qty?: number;
            reason?: string;
            return_pct?: number;
            side?: string;
            source_at?: string;
            source_handle?: string;
            source_text?: string;
            source_url?: string;
            timestamp?: string;
            venue?: string;
        };
        BacktestHedgeReport: {
            combined_pnl_usd: number;
            duplicate_hedge_prevented?: boolean;
            hedge_fees_usd: number;
            hedge_funding_usd: number;
            hedge_leg_pnl_usd: number;
            hedge_venue: string;
            max_unhedged_usd: number;
            primary_fees_usd: number;
            primary_funding_usd: number;
            primary_leg_pnl_usd: number;
            primary_venue: string;
            timeline: components["schemas"]["BacktestHedgeTimeline"][];
            timeout_triggered?: boolean;
            unhedged_seconds: number;
        };
        BacktestHedgeTimeline: {
            combined_exposure_usd: number;
            event: string;
            hedge_pnl: number;
            hedge_qty: number;
            hedge_venue: string;
            primary_pnl: number;
            primary_qty: number;
            primary_venue: string;
            timestamp: string;
            unhedged_usd: number;
        };
        BacktestMarkoutCurve: {
            all: number[];
            buy: number[];
            horizons: string[];
            sell: number[];
            /** @enum {string} */
            unit?: "bps" | "pbps";
        };
        BacktestMmMetrics: {
            account_tier?: string;
            cancel_latency_ms?: number;
            executions?: number;
            extreme_obi_tilts?: number;
            hawkes_burst_widens?: number;
            inventory_pnl_usd: number;
            inventory_series?: [
                string,
                number,
                number,
                number
            ][];
            latency_ms?: number;
            latency_sensitivity_bps_per_100ms?: number;
            markout_1s_bps: number;
            markout_10s_bps: number;
            markout_60s_bps: number;
            markout_curve?: components["schemas"]["BacktestMarkoutCurve"];
            /** @enum {string} */
            markout_resolution?: "1s" | "trade" | "coarse";
            markout_samples?: {
                [key: string]: number;
            };
            merged_pairs?: number;
            optimistic_pnl_usd?: number;
            own_fill_toxicity_bps?: number;
            partial_fills: number;
            pessimistic_pnl_usd?: number;
            pnl_decomp_series?: [
                string,
                number,
                number,
                number
            ][];
            post_only_rejects?: number;
            queue_blocked_touches?: number;
            queue_position_preserved_pct?: number;
            rate_limited_reprices?: number;
            reward_ev_usd?: number;
            sl_slippage_bps?: number;
            spread_earned_usd: number;
            stale_cancel_fills?: number;
            taker_override_fills?: number;
            taker_override_pnl_usd?: number;
            tick_size?: number;
            total_quotes?: number;
            vertox_guards_enabled?: boolean;
            whipsaw_pauses?: number;
            writes_per_min?: number;
            writes_used?: number;
        };
        BacktestPairBreakdown: {
            asset: string;
            fees: number;
            open_lots: number;
            pnl: number;
            return_contribution_pct: number;
            /** @enum {string} */
            role: "traded" | "signal";
            trades: number;
            wins: number;
        };
        /** @description Engine-specific replay evidence. Read the window, costs, data hash and fills before comparing results across runs. */
        BacktestReport: {
            alternatives: {
                closed?: number;
                days: number;
                equity?: number;
                error?: string;
                max_drawdown_pct?: number;
                return_pct?: number;
                rule: string;
                wins?: number;
            }[];
            benchmark_curve?: [
                string,
                number
            ][];
            benchmark_label?: string | null;
            benchmark_weights?: {
                [key: string]: number;
            };
            /** @enum {string} */
            bollinger_basis?: "window_mean";
            /** @description The order books a prediction-market replay read: mode, outcome, markets, observed and synchronized minutes. */
            book_evidence?: {
                [key: string]: unknown;
            };
            buy_hold: number;
            buy_hold_pct?: number | null;
            caller_breakdown?: components["schemas"]["CallerAttributionRow"][];
            carry_apr_pct?: number;
            cash_curve?: [
                string,
                number,
                number
            ][];
            closed: number;
            curve: [
                string,
                number
            ][];
            data_hash: string;
            days: number;
            /** @description Meteora DLMM or DAMM v2 liquidity-position metrics. */
            dlmm_metrics?: {
                [key: string]: unknown;
            };
            engine_version?: string;
            equity: number;
            execution_assumptions?: components["schemas"]["BacktestExecutionAssumptions"];
            export_bundle?: {
                [key: string]: unknown;
            };
            fill_model_version?: string;
            fills: components["schemas"]["BacktestFill"][];
            flow?: components["schemas"]["FlowGraph"];
            from: string;
            funding_evidence?: {
                carry_assets: string[];
                execution_venue: string;
                signal_asset: string;
                signal_venue: string;
            };
            funding_pnl?: number;
            /** @enum {string} */
            funding_price_basis?: "settlement_candle_open";
            hedge_report?: components["schemas"]["BacktestHedgeReport"];
            hyperliquid_prices_verified?: boolean;
            indicator_by_asset?: {
                [key: string]: {
                    data: [
                        string,
                        number | null
                    ][];
                    label: string;
                    overlay: boolean;
                    threshold?: number;
                    upperThreshold?: number;
                };
            };
            indicator_plot?: {
                data: [
                    string,
                    number | null
                ][];
                label: string;
                overlay: boolean;
                threshold?: number;
                upperThreshold?: number;
            };
            interval?: string;
            /** @description Lighter maker ladder replay details. */
            ladder?: {
                [key: string]: unknown;
            };
            matched_posts?: number;
            max_drawdown_pct: number;
            memecoin_summary?: components["schemas"]["MemecoinSummary"];
            mm_metrics?: components["schemas"]["BacktestMmMetrics"];
            model_benchmark?: components["schemas"]["ModelBenchmarkMetrics"];
            next_experiments?: components["schemas"]["NextExperimentChip"][];
            node_series?: {
                [key: string]: number[];
            };
            ohlcv?: [
                string,
                number,
                number,
                number,
                number,
                number
            ][];
            ohlcv_by_asset?: {
                [key: string]: [
                    string,
                    number,
                    number,
                    number,
                    number,
                    number
                ][];
            };
            open: number;
            order_priority?: string[];
            pair_breakdown?: components["schemas"]["BacktestPairBreakdown"][];
            /** @description A parameter study: the parameter searched, the training and validation windows, and the value selected. */
            parameter_search?: {
                no_executions?: boolean;
                parameter?: string;
                selected?: number;
                train_from?: string;
                validation_from?: string;
                validation_through?: string;
            } & {
                [key: string]: unknown;
            };
            plan: {
                cost_bps: number;
                hold_days: number;
                initial_cash: number;
                instrument: string;
                market: string;
            };
            pnl: number;
            price_pnl?: number;
            proposals?: components["schemas"]["StrategyProposal"][];
            replay_evidence?: components["schemas"]["TradeReplayEvidence"];
            report_html?: string;
            report_html_key?: string;
            return_ex_best_day_pct?: number;
            return_pct: number;
            rule: string;
            /** @description Per series: first and last bar and how many bars were observed. */
            series_coverage?: {
                [key: string]: {
                    first?: string;
                    last?: string;
                    observed_bars?: number;
                    price_bars?: number;
                };
            };
            signal_assets?: string[];
            signals: number;
            skipped: number;
            source: string;
            strategy_version?: string;
            through: string;
            total_bars?: number;
            traded_assets?: string[];
            wins: number;
            worst_day_pct?: number;
        };
        CallerAttributionRow: {
            avg_delay_sec: number;
            avg_entry_mcap_usd: number;
            caller: string;
            calls: number;
            pnl_usd: number;
            return_pct: number;
            rug_rate_pct: number;
            /** @enum {string} */
            source: "fomo" | "pumpfun_wallets" | "x_callers";
            win_rate_pct: number;
            wins: number;
        };
        CallerDirectoryProfile: {
            avatar?: string | null;
            badge: string;
            displayName: string;
            followers?: number;
            graduations?: number;
            handle: string;
            id: string;
            pnlUsd?: number;
            /** @enum {string} */
            source: "fomo" | "pumpfun_wallets" | "x_callers";
            statLine: string;
            tokens?: number;
            trades?: number;
            twitter?: string | null;
            views?: number;
            volumeUsd?: number;
            wallet?: string | null;
            winRatePct?: number;
        };
        CallerDirectoryResponse: {
            coverage?: {
                lastTradeAt?: string;
                tokens: number;
                traders: number;
                trades: number;
            };
            profiles: components["schemas"]["CallerDirectoryProfile"][];
            sources: {
                fomo: {
                    asOf?: string;
                    count: number;
                    ok: boolean;
                    stale?: boolean;
                    staleReason?: string;
                    /** @enum {string} */
                    via: "fomoapi" | "fomoscan" | "unavailable";
                };
                pumpfun_wallets: {
                    count: number;
                    ok: boolean;
                };
                x_callers: {
                    count: number;
                    ok: boolean;
                };
            };
            updatedAt: string;
            window: components["schemas"]["DirectoryWindow"];
        };
        CardFigures: {
            detail: string;
            primary: string;
            primaryValue: string;
            receipt?: components["schemas"]["CardReceipt"];
            secondary: string;
            secondaryValue: string;
            source: string;
        };
        CardReceipt: {
            closed: number;
            returnPct: number;
            window: string;
        };
        ChatBody: {
            available?: string;
            history?: {
                /** @enum {string} */
                role: "user" | "assistant";
                text: string;
            }[];
            markets: {
                /** @enum {string} */
                kind: "views" | "compute" | "mindshare";
                marketId: string;
                name: string;
            }[];
            planCosts?: {
                [key: string]: unknown;
            };
            state?: {
                [key: string]: unknown;
            } | null;
            text: string;
            trades?: {
                [key: string]: unknown;
            }[];
        };
        CtAccountSummary: {
            bear: number;
            bull: number;
            calls: number;
            categories: string[];
            displayName: string;
            handle: string;
            scrapeOnly: boolean;
            viewsTracked: boolean;
        };
        CustomModelField: {
            defaultValue: string | number;
            key: string;
            kind: components["schemas"]["CustomModelFieldKind"];
            label: string;
            max?: number;
            min?: number;
            options?: components["schemas"]["CustomModelFieldOption"][];
            step?: number;
            suffix?: string;
        };
        /** @enum {string} */
        CustomModelFieldKind: "number" | "select" | "text";
        CustomModelFieldOption: {
            label: string;
            value: string;
        };
        CustomModelSpec: {
            authorHandle?: string;
            benchmark: components["schemas"]["ModelBenchmarkKind"];
            createdAt: string;
            description: string;
            fields: components["schemas"]["CustomModelField"][];
            formula: string;
            id: string;
            name: string;
            /** @enum {string} */
            outputMode: "score" | "z_score" | "prob_up" | "fair_prob";
            updatedAt: string;
            visibility: components["schemas"]["CustomModelVisibility"];
            window: number;
        };
        /** @enum {string} */
        CustomModelVisibility: "private" | "public";
        DepthBandRow: {
            askUsd: number;
            bandPct: number;
            bidUsd: number;
            deltaUsd: number;
            imbPct: number;
            label: string;
            ratio: number;
        };
        /** @enum {string} */
        DirectoryWindow: "7d" | "24h";
        /** @enum {string} */
        FillModel: "l2_fifo" | "l2_partial" | "trade_print";
        FlowEdge: {
            from: string;
            fromPort: string;
            id: string;
            label?: string;
            to: string;
            toPort: string;
        };
        /** @description A saved Studio workflow. Nodes use catalog types and accepted parameters. Edges name the output and input ports. A replay also requires compatible, connected rules and a supported data source. */
        FlowGraph: {
            edges: components["schemas"]["FlowEdge"][];
            homeMarket?: string;
            id: string;
            markets?: components["schemas"]["FlowMarketRole"][];
            name: string;
            nodes: components["schemas"]["FlowNode"][];
            references?: components["schemas"]["FlowReference"][];
            /**
             * @description Marks a graph built for a parameter study.
             * @enum {string}
             */
            researchStudy?: "parameters";
            templateId?: string;
            version: number;
        };
        FlowMarketRole: {
            asset: string;
            canTrade: boolean;
        };
        FlowNode: {
            id: string;
            params: {
                [key: string]: string | number;
            };
            title?: string;
            type: string;
            x: number;
            y: number;
        };
        FlowReference: {
            id: string;
            /** @enum {string} */
            kind: "attention" | "views";
            name: string;
        };
        LadderRow: {
            cumUsd: number;
            price: number;
            /** @enum {string} */
            side: "ask" | "bid";
            totalUsd: number;
            venues: {
                code: string;
                usd: number;
            }[];
        };
        Leader: {
            name: string;
            /** @enum {string} */
            qualifiesBy?: "return" | "volume";
            seven: number | null;
            strategy: string;
            ten: number;
            version: string;
            volume10dMultiple?: number;
        };
        /** @enum {string} */
        LiveAltKind: "trends" | "mindshare" | "social" | "candles" | "funding" | "polymarket" | "custom" | "flows" | "callouts";
        LiveAltSnapshot: {
            bars?: {
                close: number;
                high: number;
                low: number;
                open: number;
                takerBuyVol?: number;
                time: number;
                volume: number;
            }[];
            change24hPct?: number;
            defaultThreshold?: number;
            kind: components["schemas"]["LiveAltKind"];
            label: string;
            latestValue: number | null;
            pointsCount: number;
            question?: string;
            recipe?: string;
            series?: number[];
            summary: string;
            unit?: string;
            updatedAt: string;
        };
        LiveMonitorPayload: {
            asset: string;
            change24hPct: number | null;
            orderbook: {
                asks: components["schemas"]["LadderRow"][];
                bands: components["schemas"]["DepthBandRow"][];
                bestAsk: number;
                bestBid: number;
                bids: components["schemas"]["LadderRow"][];
                midPrice: number;
                reachPct: number;
                spreadBps: number;
                tickSize: number;
                venueBandPct: number;
                venues: components["schemas"]["VenueShareRow"][];
                widestAskUsd: number;
                widestBandPct: number;
                widestBidUsd: number;
            } | null;
            signal: {
                asset: string;
                /** @enum {string} */
                comparator: "gte" | "lte" | "gt" | "lt" | "cross_up" | "cross_down" | "both";
                currentValue: number | null;
                distanceText: string;
                indicator: string;
                label: string;
                priceSeries: number[];
                progressPct: number;
                series: number[];
                threshold: number;
                triggered: boolean;
            };
            spotPrice: number | null;
            updatedAt: string;
        };
        MemecoinDecision: {
            at: string;
            eligible: number;
            seen: number;
            selected: components["schemas"]["MemecoinDecisionCandidate"][];
            skipped: components["schemas"]["MemecoinDecisionCandidate"][];
            windowDay: string;
        };
        MemecoinDecisionCandidate: {
            bondingCurvePct?: number;
            bundlePct?: number;
            creatorSold: boolean;
            devHoldingPct?: number;
            devLaunches?: number;
            devMigrations?: number;
            dexPaid?: boolean;
            distinctBuyers: number;
            globalFeesPaidSol?: number;
            hasTelegram?: boolean;
            hasTwitter?: boolean;
            hasWebsite?: boolean;
            holders?: number;
            insiderPct?: number;
            liquidityUsd?: number;
            marketCapUsd?: number;
            migrated: boolean;
            mint: string;
            name: string;
            netFlowSol: number;
            protocol?: string;
            proTraders?: number;
            rank?: number;
            realSol: number;
            reason?: string;
            score: number;
            sniperPct?: number;
            socialMatched?: boolean;
            symbol: string;
            top10HolderPct?: number;
            twitterReused?: boolean;
            txCount?: number;
            volumeSol?: number;
        };
        MemecoinSummary: {
            cashSol: number;
            decisions: components["schemas"]["MemecoinDecision"][];
            digest: string;
            exitCoveragePct: number;
            fillRatePct: number;
            holdoutSplit?: {
                holdoutDays: number;
                holdoutReturnPct: number;
                inSampleDays: number;
                inSampleReturnPct: number;
            };
            lockedCostSol: number;
            marketTotalLaunches: number;
            migrationExits: number;
            priorityFeeSol: number;
            /** @constant */
            quoteCurrency: "SOL";
            randomBaseline?: {
                alphaOverRandomPct: number;
                meanRealizedSol: number;
                meanReturnPct: number;
                medianReturnPct: number;
                runs: number;
                seed: number;
            };
            realizedPnlSol: number;
            retentionDays: number;
            sampledMints: number;
            slHits: number;
            socialJoined?: boolean;
            socialMatchedSignals?: number;
            startSol: number;
            timeExits: number;
            totalSwaps: number;
            tpHits: number;
            unpricedCount: number;
            windowEnd: string;
            windowsCount: number;
            windowStart: string;
            zeroRecoveryPnlSol: number;
            zeroRecoveryReturnPct: number;
        };
        /** @enum {string} */
        ModelBenchmarkKind: "auto" | "brier_book" | "oos_ic" | "oos_r2" | "markout_mid" | "hit_rate" | "none";
        ModelBenchmarkMetrics: {
            baseline_label: string;
            baseline_value: number;
            better: boolean;
            delta_label: string;
            details?: {
                label: string;
                value: string;
            }[];
            formatted: string;
            /** @enum {string} */
            kind: "brier_book" | "oos_ic" | "oos_r2" | "markout_mid" | "hit_rate";
            label: string;
            samples: number;
            value: number;
        };
        ModelInput: {
            benchmark?: components["schemas"]["ModelBenchmarkKind"];
            description?: string;
            fields?: components["schemas"]["CustomModelField"][];
            formula?: string;
            id?: string;
            name: string;
            /** @enum {string} */
            outputMode?: "score" | "z_score" | "prob_up" | "fair_prob";
            visibility?: components["schemas"]["CustomModelVisibility"];
            window?: number;
        };
        NextExperimentChip: {
            label: string;
            prompt: string;
            rationale: string;
        };
        /** @description One event listed on both Kalshi and Polymarket, with both books and the spread between them. */
        PmCrossVenuePair: {
            best_gross_arb_bps?: number;
            best_net_arb_bps?: number;
            canonical_id: string;
            category: string;
            close_time?: string;
            /** @description EXACT_ARB when both contracts settle on the same rule, CORRELATED_SPREAD when they only move together. */
            equivalence_class: string;
            invert_poly?: boolean;
            kalshi_mid?: number;
            kalshi_series?: string;
            kalshi_ticker: string;
            kalshi_title?: string;
            kalshi_vol_24h?: number;
            kalshi_yes_ask?: number;
            kalshi_yes_bid?: number;
            mid_spread_bps?: number;
            poly_condition_id?: string;
            poly_mid?: number;
            poly_no_token_id?: string;
            poly_question?: string;
            poly_safe_slug?: string;
            poly_slug: string;
            poly_vol_24h?: number;
            poly_yes_ask?: number;
            poly_yes_bid?: number;
            poly_yes_token_id?: string;
            rule_note?: string;
            tier: number;
        };
        /** @description A Polymarket negative-risk event: mutually exclusive outcomes whose YES prices should sum to one. */
        PmNegRiskEvent: {
            category?: string;
            end_date?: string;
            event_slug?: string;
            gamma_sum_yes?: number;
            latest_long_edge_bps?: number | null;
            latest_min_ask_depth_usd?: number | null;
            latest_overround_bps?: number | null;
            latest_short_edge_bps?: number | null;
            legs?: components["schemas"]["PmNegRiskLeg"][];
            listed_legs?: number;
            n_legs?: number;
            neg_risk?: boolean;
            neg_risk_augmented?: boolean;
            neg_risk_market_id?: string;
            observed_legs?: number;
            rollup_status?: string;
            safe_event_slug?: string;
            sync_bars?: number;
            tier?: number;
            title?: string;
            volume_24h?: number;
        };
        PmNegRiskLeg: {
            condition_id?: string;
            gamma_yes_px?: number;
            no_token_id?: string;
            outcome_label?: string;
            safe_slug?: string;
            slug?: string;
            yes_token_id?: string;
        };
        PmRegistry: {
            backfills?: {
                [key: string]: unknown;
            };
            collector?: {
                [key: string]: unknown;
            };
            kalshi_markets: components["schemas"]["PmRegistryMarket"][];
            negrisk_events?: components["schemas"]["PmNegRiskEvent"][];
            ok: boolean;
            pairs: components["schemas"]["PmCrossVenuePair"][];
            poly_markets: components["schemas"]["PmRegistryMarket"][];
            /** @description Counts by venue and category, matched pairs and exact-arbitrage pairs. */
            summary: {
                [key: string]: unknown;
            };
            updated_utc?: string;
        };
        PmRegistryMarket: {
            canonical_id?: string | null;
            category: string;
            close_time?: string;
            condition_id?: string;
            equivalence_class?: string | null;
            event_ticker?: string;
            last_price?: number;
            liquidity_usd?: number;
            mid: number;
            no_token_id?: string;
            open_interest?: number;
            question?: string;
            rule_note?: string;
            safe_slug?: string;
            series_ticker?: string;
            slug?: string;
            status?: string;
            subtitle?: string;
            ticker?: string;
            tier: number;
            title?: string;
            /** @enum {string} */
            venue: "kalshi" | "polymarket";
            volume_24h: number;
            yes_ask: number;
            yes_bid: number;
            yes_token_id?: string;
        };
        PolyMarketInfo: {
            /** @enum {string} */
            band?: "core" | "outside";
            /** @enum {string} */
            category?: "general" | "5m" | "posts";
            closed?: boolean;
            conditionId?: string;
            /** @enum {number} */
            confirmedOutcome?: 0 | 1;
            epochSec?: number;
            id?: string;
            noTokenId: string;
            postBand?: number[];
            postHandle?: string;
            question: string;
            rewardsMaxSpread: number;
            rewardsMinSize: number;
            slug: string;
            spread: number;
            volume24hr: number;
            yesPrice: number;
            yesTokenId: string;
        };
        PublicVaultMetrics: {
            depositors: number;
            inPositionsUsd?: number;
            liveDays?: number;
            liveFills?: number;
            liveReturnPct?: number | null;
            tvlUsd: number;
            volumeUsd: number;
        };
        PublicVaultStats: {
            strategies: {
                [key: string]: components["schemas"]["PublicVaultMetrics"];
            };
            topTen: {
                activeStrategies: number;
                deployedUsd: number;
                depositors: number;
                liveDays?: number;
                liveReturnPct?: number | null;
                topReturn10dPct: number | null;
                tvlUsd: number;
                volumeUsd: number;
            };
            updatedAt: number;
        };
        PublishedFeeTerms: {
            creatorProfitFeePct: number;
            /** @constant */
            hwmRequired: true;
            protocolProfitFeePct: number;
            protocolTradeFeeMarkupPct: number;
        };
        PublishedFlow: {
            creatorHandle: string;
            feeTerms: components["schemas"]["PublishedFeeTerms"];
            followers: number;
            graph: components["schemas"]["FlowGraph"];
            id: string;
            isTemplate?: boolean;
            metrics: {
                dataHash: string;
                /** @constant */
                evidence?: "archived-summary";
                exchangeFeeBps: number;
                maxDrawdownPct: number;
                periodLabel: string;
                returnPct: number;
                trades: number;
                winRatePct: number | null;
            };
            name: string;
            privacy?: components["schemas"]["PublishedPrivacySettings"];
            publishedAt: string;
            tagline: string;
            updatedAt: string;
            /** @enum {string} */
            visibility: "public" | "private";
        };
        PublishedPrivacySettings: {
            hideMetrics: boolean;
            hideRules: boolean;
        };
        QuantJob: {
            currentStep?: string;
            error?: string | null;
            jobId?: string;
            result?: components["schemas"]["QuantResult"] | null;
            /** @description running, done or error. A job lost to a restart reads error with currentStep Interrupted. */
            status?: string;
            steps?: string[];
        };
        QuantResult: {
            alternatives?: {
                [key: string]: unknown;
            }[];
            model?: string;
            proposal?: {
                auto_apply?: boolean;
                caveat?: string | null;
                graph?: components["schemas"]["FlowGraph"];
                name?: string;
                summary?: string;
                /** @description One line on what the research found, at most 160 characters. */
                verdict?: string;
                verified_metrics?: {
                    [key: string]: unknown;
                };
            } | null;
            reply?: string;
        };
        ReferencePage: {
            items: components["schemas"]["FlowReference"][];
            next: string | null;
        };
        ResearchAnswer: {
            next_experiments?: components["schemas"]["NextExperimentChip"][];
            proposals?: components["schemas"]["StrategyProposal"][];
            reply: string;
            report?: components["schemas"]["BacktestReport"];
        };
        ResearchJob: {
            id: string;
            result?: components["schemas"]["ResearchAnswer"];
            /** @enum {string} */
            status: "queued" | "done" | "failed";
        };
        SavedModel: {
            authorHandle?: string;
            benchmark: components["schemas"]["ModelBenchmarkKind"];
            createdAt: string;
            description: string;
            fields: components["schemas"]["CustomModelField"][];
            formula: string;
            id: string;
            isMine: boolean;
            name: string;
            /** @enum {string} */
            outputMode: "score" | "z_score" | "prob_up" | "fair_prob";
            updatedAt: string;
            visibility: components["schemas"]["CustomModelVisibility"];
            window: number;
        };
        Selection: {
            asOf: number;
            candidates: number;
            funded: components["schemas"]["Leader"][];
            research: components["schemas"]["Leader"][];
        };
        StrategyAction: {
            /** @enum {string} */
            action: "quick_trade_price";
            instrument: string;
            /** @enum {string} */
            venue: "hyperliquid" | "lighter";
        } | {
            /** @enum {string} */
            action: "quick_trade_status";
            previewId: string;
        } | {
            /** @enum {string} */
            action: "confirm_live";
            previewId: string;
        } | {
            /** @enum {string} */
            action: "create_draft";
            prompt: string;
        } | {
            /** @enum {string} */
            action: "chat_edit";
            aiModel?: string;
            aiProvider?: string;
            costBps?: number;
            prompt: string;
            requestReplay?: boolean;
            strategyId: string;
        } | {
            /** @enum {string} */
            action: "run_backtest";
            aiModel?: string;
            aiProvider?: string;
            costBps?: number;
            prompt?: string;
            requestReplay?: boolean;
            strategyId: string;
        } | {
            /** @enum {string} */
            action: "strategy_replay_status";
            strategyId: string;
            version: string;
        } | {
            /** @enum {string} */
            action: "compare_versions";
            leftVersion?: string;
            rightVersion?: string;
            strategyId: string;
        } | {
            /** @enum {string} */
            action: "discover_hedges";
            strategyId: string;
            targetSizeUsd?: number;
        } | {
            /** @enum {string} */
            action: "start_run";
            budgetUsd?: number;
            /** @enum {string} */
            mode?: "paper" | "live";
            strategyId: string;
            version?: string;
        } | {
            /** @enum {string} */
            action: "control_run";
            adoptVersion?: string;
            /** @enum {string} */
            control: "pause" | "cancel_resting" | "close_positions" | "resume" | "adopt_version";
            runId: string;
            strategyId: string;
        } | {
            /** @enum {string} */
            action: "publish";
            creatorHandle?: string;
            monthlySubscriptionUsd?: number;
            name?: string;
            strategyId: string;
            tagline?: string;
        } | {
            /** @enum {string} */
            action: "follow";
            budgetUsd?: number;
            listingId: string;
            /** @enum {string} */
            mode?: "paper" | "live";
        } | {
            /** @enum {string} */
            action: "fork";
            listingId: string;
            prompt?: string;
        } | {
            /** @enum {string} */
            action: "export_bundle";
            strategyId: string;
            version?: string;
        } | {
            /** @enum {string} */
            action: "reimport_bundle";
            bundle: {
                [key: string]: unknown;
            };
        } | {
            /** @enum {string} */
            action: "live_status";
        } | {
            /** @enum {string} */
            action: "warmup";
        } | {
            /** @enum {string} */
            action: "execute_live";
            clientRequestId?: string;
            dryRun?: boolean;
            holdSeconds?: number;
            instrument: string;
            isPublishedVault?: boolean;
            limitPrice?: number;
            maxNotionalUsd?: number;
            notionalUsd: number;
            reduceOnly?: boolean;
            /** @enum {string} */
            side: "buy" | "sell";
            strategyId?: string;
            strategyName?: string;
            /** @enum {string} */
            tif?: "Alo" | "Gtc" | "Ioc";
            /** @enum {string} */
            venue: "auto" | "defiance" | "hyperliquid" | "lighter" | "polymarket";
        } | {
            /** @enum {string} */
            action: "cancel_live";
            instrument: string;
            orderId: string;
            /**
             * @description Use House run controls to manage a Defiance position.
             * @enum {string}
             */
            venue: "hyperliquid" | "lighter" | "polymarket";
        } | {
            /** @enum {string} */
            action: "autonomous_status";
            walletAddress?: string;
        } | {
            /** @enum {string} */
            action: "autonomous_prepare";
        } | {
            /** @enum {string} */
            action: "autonomous_activate";
            hlNonce?: number;
            hlSignature?: string;
            /** @enum {string} */
            venue: "hyperliquid" | "lighter" | "polymarket";
            walletAddress?: string;
        } | {
            /** @enum {string} */
            action: "approve_lighter_attribution";
        } | {
            /** @enum {string} */
            action: "start_mm_run";
            allow247?: boolean;
            budgetUsd: number;
            dailyLossLimitUsd?: number;
            instrument: string;
            maxInventoryUsd?: number;
            /** @enum {string} */
            mode?: "paper" | "live";
            orderSizeUsd: number;
            repriceThresholdBps?: number;
            spreadBps?: number;
            strategyId?: string;
            strategyName?: string;
            /** @enum {string} */
            venue: "hyperliquid" | "lighter" | "polymarket" | "defiance";
            version?: string;
        } | {
            /** @enum {string} */
            action: "control_mm_run";
            /** @enum {string} */
            control: "pause" | "resume" | "cancel_resting" | "close_positions" | "stop";
            runId: string;
            /** @enum {string} */
            venue: "hyperliquid" | "lighter" | "polymarket" | "defiance";
        } | {
            /** @enum {string} */
            action: "mm_run_status";
            /** @enum {string} */
            venue: "hyperliquid" | "lighter" | "polymarket" | "defiance";
        } | {
            /** @enum {string} */
            action: "start_house_run";
            budgetUsd: number;
            strategyId: string;
        } | {
            /** @enum {string} */
            action: "start_custom_run";
            budgetUsd: number;
            graph?: components["schemas"]["FlowGraph"];
            instrument: string;
            orderSizeFraction?: number;
            strategyId: string;
            strategyName?: string;
            /** @enum {string} */
            venue: "hyperliquid" | "lighter" | "polymarket" | "defiance";
            version?: string;
        } | {
            /** @enum {string} */
            action: "adjust_house_run";
            deltaUsd: number;
            runId: string;
        } | {
            /** @enum {string} */
            action: "control_house_run";
            /** @enum {string} */
            control: "pause" | "resume" | "cancel_resting" | "close_positions" | "stop";
            runId: string;
        } | {
            /** @enum {string} */
            action: "live_positions";
        } | {
            /** @enum {string} */
            action: "close_position";
            /**
             * @description Portion of the open position to close, from 0.1 (10%) through 1 (100%). Omit to close the full position. The deployed executor clamps out-of-range values after preview, so clients must reject them before requesting approval.
             * @default 1
             */
            closeFraction?: number;
            fast?: boolean;
            instrument: string;
            notionalUsd: number;
            /** @enum {string} */
            side: "short" | "long";
            /**
             * @description Use House run controls to manage a Defiance position.
             * @enum {string}
             */
            venue: "hyperliquid" | "lighter" | "polymarket";
        } | {
            /** @enum {string} */
            action: "eod_reviews";
        } | {
            /** @enum {string} */
            action: "run_eod_review";
            date?: string;
            evidenceMode?: string;
            strategyId?: string;
        } | {
            /** @enum {string} */
            action: "decide_eod_review";
            /** @enum {string} */
            decision: "apply_as_draft" | "dismiss";
            reviewId: string;
        } | {
            /** @enum {string} */
            action: "update_eod_settings";
            settings: {
                enabled?: boolean;
                quietWhenHealthy?: boolean;
                reviewHourUtc?: number;
            };
        } | {
            /** @enum {string} */
            action: "bridge_quote";
            amountUnits: string;
            /** @enum {string} */
            venue: "hub" | "hyperliquid" | "lighter" | "polymarket";
            walletAddress?: string;
        } | {
            /** @enum {string} */
            action: "route_agent_capital";
            /** @description From 100000 through 1000000000000 USDC base units, inclusive, as a decimal integer string. */
            amountUnits: string;
            /** @enum {string} */
            venue: "hyperliquid" | "lighter" | "polymarket";
            walletAddress?: string;
        } | ({
            /** @enum {string} */
            action: "sweep_agent_funds";
            /** @description Required for Hyperliquid, in positive six-decimal USDC base units. The Lighter and Polymarket setups select the applicable balance. */
            amountUnits?: string;
            /** @enum {string} */
            venue: "hyperliquid" | "lighter" | "polymarket";
            walletAddress?: string;
        } & ({
            amountUnits: string;
            /** @enum {string} */
            venue: "hyperliquid";
        } | {
            /** @enum {string} */
            venue: "lighter" | "polymarket";
        })) | {
            /** @enum {string} */
            action: "return_to_defiance";
            dryRun?: boolean;
            venues?: ("hub" | "lighter" | "hyperliquid" | "polymarket")[];
            walletAddress?: string;
        } | {
            /** @enum {string} */
            action: "return_status";
        } | {
            /** @enum {string} */
            action: "notifier_status";
        } | {
            /** @enum {string} */
            action: "save_notifier";
            clearDiscord?: boolean;
            clearTelegram?: boolean;
            clearWebhook?: boolean;
            discordWebhookUrl?: string;
            notifyEodRecommendations?: boolean;
            notifyFills?: boolean;
            notifyRiskHalts?: boolean;
            telegramBotToken?: string;
            telegramChatId?: string;
            webhookSecret?: string;
            webhookUrl?: string;
        } | {
            /** @enum {string} */
            action: "test_notifier";
        } | {
            /** @enum {string} */
            action: "data_health";
        };
        StrategyMetrics: {
            [key: string]: components["schemas"]["CardFigures"];
        };
        StrategyProposal: {
            dataInputs: string[];
            id: string;
            riskNote: string;
            ruleSummary: string;
            runPrompt: string;
            thesis: string;
            title: string;
            triggerSummary: string;
            /** @enum {string} */
            venue: "defiance" | "hyperliquid" | "lighter" | "polymarket";
        };
        StudioError: {
            blockedNodeIds?: string[];
            code?: string;
            error?: string;
            message?: string;
            reason?: string;
        };
        StudioPairMeta: {
            asset: string;
            candleType: string;
            feedSymbol: string;
            /** @enum {string} */
            group: "Crypto" | "Equities" | "Commodities" | "Indices";
            name: string;
            product: string;
            /** @enum {string} */
            reference: "spot" | "futures" | "equity" | "index";
            symbol: string;
        };
        TestedStep: {
            jobId: string;
            parent: string | null;
            prompt: string;
            returnPct: number | null;
            savedAt: string;
        };
        TestedStrategy: {
            history: components["schemas"]["TestedStep"][] | null;
            id: string;
            latest: components["schemas"]["TestedVersion"];
            name: string;
            total: number;
        };
        TestedVersion: {
            jobId: string;
            name: string;
            parent: string | null;
            prompt: string;
            report: components["schemas"]["BacktestReport"];
            savedAt: string;
            strategyId: string;
        };
        TradeReplayEvidence: {
            book_matched_trades: number;
            legs: {
                asset: string;
                execution_settings?: {
                    [key: string]: unknown;
                };
                executions: number;
                id: string;
                side: string;
                venue: string;
            }[];
            markets: {
                asset: string;
                book_matched_trades: number;
                fill_model: components["schemas"]["FillModel"];
                from: string;
                through: string;
                trades: number;
                venue: string;
                venue_verified_minutes?: number | null;
            }[];
            requested_from: string;
            requested_through_exclusive: string;
            trades: number;
            /** @enum {number} */
            version: 1 | 2;
        };
        VenueShareRow: {
            askUsd: number;
            bidUsd: number;
            code: string;
            imbPct: number;
            name: string;
            sharePct: number;
        };
        Workspace: {
            strategies: {
                [key: string]: unknown;
            };
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getAllocationPolicy: {
        parameters: {
            query?: {
                /** @description Include the authority, scope and draft fields used in policy review. */
                review?: "1";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AllocationRanking"];
                };
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    repickAllocation: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    action: "repick";
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AllocationRanking"];
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Send the body as application/json. */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getAltFeed: {
        parameters: {
            query?: {
                asset?: string;
                /** @description A cross-venue pair from the prediction-market registry. */
                canonicalId?: string;
                category?: string;
                /** @description A second market to compare against. */
                compareMarket?: string;
                /** @description A second venue to compare against. */
                compareVenue?: string;
                /** @description For flows: stablecoin_mints, exchange_flows, cex_flows, coinbase_cvd, open_interest or liquidations. */
                feed?: string;
                handle?: string;
                /** @description Pass "1" to return historical bars alongside the latest snapshot. */
                includeBars?: "0" | "1";
                interval?: string;
                keyword?: string;
                kind?: components["schemas"]["LiveAltKind"];
                /** @description Pass "1" with kind="custom" to list available dynamic datasets. */
                list?: "0" | "1";
                lookback?: string;
                market?: string;
                panel?: string;
                /** @description For flows: all, ethereum, solana, arbitrum, base or hyperliquid. */
                scope?: string;
                seriesId?: string;
                signalForm?: string;
                source?: string;
                topic?: string;
                venue?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LiveAltSnapshot"];
                };
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unsupported rule, unverified research or invalid action terms. */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The upstream request or response failed. */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    backtest: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "id": "e932bac6-4bfe-4ddd-929c-c44a2c87630c",
                 *       "prompt": "Backtest a BTC moving average crossover over the last 48 hours."
                 *     }
                 */
                "application/json": {
                    flow: components["schemas"]["FlowGraph"];
                    /** Format: uuid */
                    id: string;
                } | {
                    ai_model?: string;
                    /** @enum {string} */
                    ai_provider?: "anthropic" | "openai" | "gemini" | "openrouter" | "deterministic";
                    cost_bps?: number;
                    /** Format: uuid */
                    id: string;
                    /** Format: uuid */
                    parent?: string;
                    prompt: string;
                } | {
                    /** Format: uuid */
                    id: string;
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchJob"];
                };
            };
            /** @description Queued for research. Poll using only id. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchJob"];
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflict with an existing job, version, listing or account state. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Send the body as application/json. */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unsupported rule, unverified research or invalid action terms. */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listCallers: {
        parameters: {
            query?: {
                limit?: number;
                q?: string;
                /** @description Return the wallet for a single Fomo handle. */
                resolve?: string;
                source?: "all" | "fomo" | "pumpfun_wallets" | "x_callers";
                window?: "24h" | "7d";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CallerDirectoryResponse"] | {
                        handle: string;
                        wallet: string | null;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The upstream request or response failed. */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    chatWithDee: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChatBody"];
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        control?: "pause" | "resume" | "stop";
                        forget?: string;
                        plan?: {
                            [key: string]: unknown;
                        };
                        remember?: string;
                        reply: string;
                        size?: {
                            max?: string;
                            min?: string;
                        };
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Send the body as application/json. */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    createChatTicket: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChatBody"];
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * Format: int64
                         * @description Ticket expiry as Unix time in milliseconds, 45 seconds after issuance.
                         */
                        exp: number;
                        ticket: string;
                    } | {
                        ticket: null;
                    } | {
                        reply: string;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Send the body as application/json. */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listCtAccounts: {
        parameters: {
            query?: {
                limit?: number;
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        accounts: components["schemas"]["CtAccountSummary"][];
                        totalAccounts: number;
                    };
                };
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The upstream request or response failed. */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listCustomModels: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        community: components["schemas"]["SavedModel"][];
                        mine: components["schemas"]["SavedModel"][];
                    };
                };
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    saveCustomModel: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ModelInput"];
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        model: components["schemas"]["SavedModel"];
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflict with an existing job, version, listing or account state. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    deleteCustomModel: {
        parameters: {
            query: {
                id: string;
            };
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        id: string;
                        removed: boolean;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    generateCustomModel: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    currentSpec?: components["schemas"]["ModelInput"];
                    prompt: string;
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        model: components["schemas"]["CustomModelSpec"];
                        /** @enum {string} */
                        source: "dee_llm" | "dee_synth";
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listFlowMarkets: {
        parameters: {
            query?: {
                /** @description Continuation from next. Use with the original kind. */
                cursor?: string;
                /** @description Omit to list candle markets. Supply a kind to page through native market references. */
                kind?: "attention" | "views";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StudioPairMeta"][] | components["schemas"]["ReferencePage"];
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getLiveMonitor: {
        parameters: {
            query?: {
                asset?: string;
                /** @description Pass 0 to omit depth. */
                book?: "0" | "1";
                /** @description A cross-venue pair from the prediction-market registry. */
                canonicalId?: string;
                /** @description Use gt or lt to exclude equality. Crossings require a previous observation. Both compares absolute magnitudes. */
                comparator?: "gte" | "lte" | "gt" | "lt" | "cross_up" | "cross_down" | "both";
                /** @description A second market to compare against. */
                compareMarket?: string;
                /** @description A second venue to compare against. */
                compareVenue?: string;
                /** @description For flows: stablecoin_mints, exchange_flows, cex_flows, coinbase_cvd, open_interest or liquidations. */
                feed?: string;
                feedKind?: components["schemas"]["LiveAltKind"];
                indicator?: string;
                interval?: string;
                lookback?: string;
                market?: string;
                panel?: string;
                /** @description For flows: all, ethereum, solana, arbitrum, base or hyperliquid. */
                scope?: string;
                seriesId?: string;
                signalAsset?: string;
                signalForm?: string;
                threshold?: number;
                topic?: string;
                venue?: string;
                window?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LiveMonitorPayload"];
                };
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    runMemecoinDesk: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    action: "evaluate_scan";
                    flow: components["schemas"]["FlowGraph"];
                    reconcileJupiter?: boolean;
                } | {
                    /** @enum {string} */
                    action: "quote_swap";
                    amountLamports: string;
                    mint: string;
                    priorityFeeSol?: number;
                    /** @enum {string} */
                    side?: "buy" | "sell";
                    slippageBps?: number;
                } | {
                    /** @enum {string} */
                    action: "prepare_user_swap";
                    amountLamports: string;
                    mint: string;
                    priorityFeeSol?: number;
                    /** @enum {string} */
                    side?: "buy" | "sell";
                    slippageBps?: number;
                    userPublicKey: string;
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unsupported rule, unverified research or invalid action terms. */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    relayDeeCashMove: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    body: {
                        /** @enum {string} */
                        caip2: "eip155:999";
                        /** @enum {string} */
                        chain_type: "ethereum";
                        /** @enum {string} */
                        method: "wallet_sendCalls";
                        params: {
                            calls: {
                                data: string;
                                to: string;
                                /** @enum {string} */
                                value: "0x0";
                            }[];
                        };
                        /** @constant */
                        sponsor: true;
                    };
                    headers: {
                        "privy-authorization-signature": string;
                        "privy-idempotency-key": string;
                        "privy-request-expiry": string;
                    };
                    walletId: string;
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        data: {
                            caip2: string;
                            transaction_id: string;
                        };
                        /** @enum {string} */
                        method: "wallet_sendCalls";
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflict with an existing job, version, listing or account state. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Send the body as application/json. */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The provider outcome needs reconciliation. */
            424: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    optimizeFlow: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    cpuLimitSec?: number;
                    graph: components["schemas"]["FlowGraph"];
                    optimizeParams?: string[];
                    trials?: number;
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": ({
                        algorithm?: string;
                        availableParams?: string[];
                        baseline?: {
                            [key: string]: unknown;
                        };
                        cpuLimitSec?: number;
                        cpuMs?: number;
                        elapsedMs?: number;
                        fallbackNote?: string;
                        hitCpuLimit?: boolean;
                        holdoutFrom: string;
                        maxTrials?: number;
                        ok?: boolean;
                        optimizedParams?: string[];
                        top: ({
                            fullPct?: number | null;
                            maxDdPct?: number;
                            oosPct?: number | null;
                            oosTrades?: number | null;
                            params?: {
                                [key: string]: unknown;
                            };
                            profitFactor?: number | null;
                            robustnessPct?: number;
                            score?: number;
                            trades?: number;
                            trainPct?: number;
                            winRatePct?: number;
                        } & {
                            [key: string]: unknown;
                        })[];
                        trialsRun?: number;
                        /** @enum {string} */
                        validation: "frozen-winner-v1";
                    } & {
                        [key: string]: unknown;
                    }) | {
                        /** @enum {boolean} */
                        ok: true;
                        study: {
                            [key: string]: unknown;
                        };
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. reason is invalid_flow or unsupported_engine. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The optimizer could not run. reason is pod_unavailable, pod_error, no_data, unverified_holdout, worker_busy (with Retry-After) or timeout. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listPredictionMarketRegistry: {
        parameters: {
            query?: {
                /** @description all, or one category such as crypto, macro, politics, sports or weather. */
                category?: string;
                limit?: number;
                /** @description all, kalshi or polymarket. */
                venue?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The registry. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PmRegistry"];
                };
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listPolymarketMarkets: {
        parameters: {
            query?: {
                category?: "all" | "5m" | "posts" | "general";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Matching markets. The site can return an empty array when discovery is unavailable. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        markets: components["schemas"]["PolyMarketInfo"][];
                    };
                };
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    requestPolymarketMarket: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    query: string;
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        market?: {
                            [key: string]: unknown;
                        } | null;
                        ok?: boolean;
                        queued?: boolean;
                        telegramSent?: boolean;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getAgentPortfolio: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountPortfolio"];
                };
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    setAgentBudget: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    budget: string;
                    /** @constant */
                    confirmed: true;
                    policyDigest: string;
                    revision: number;
                    /** @enum {string} */
                    rule?: "top-ten-net-10d-v1";
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountPortfolio"];
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflict with an existing job, version, listing or account state. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Send the body as application/json. */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listPublishedStrategies: {
        parameters: {
            query?: {
                fresh?: "1";
                /** @description Select one published strategy. */
                id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                        published: components["schemas"]["PublishedFlow"];
                    } | {
                        listings: components["schemas"]["PublishedFlow"][];
                        ok: boolean;
                    };
                };
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    managePublishedStrategies: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    action: "mine";
                } | {
                    /** @enum {string} */
                    action: "settle_preview";
                    allocationUsd?: number;
                    exchangeFeeBps?: number;
                    feeTerms?: components["schemas"]["PublishedFeeTerms"];
                    grossPnlUsd?: number;
                    prevHighWaterMarkUsd?: number;
                    totalNotionalUsd?: number;
                } | {
                    /** @enum {string} */
                    action: "unpublish";
                    id: string;
                } | {
                    /** @enum {string} */
                    action: "publish";
                    creatorHandle?: string;
                    existingId?: string;
                    graph: components["schemas"]["FlowGraph"];
                    isTemplate?: boolean;
                    /** Format: uuid */
                    jobId?: string;
                    name?: string;
                    privacy?: {
                        hideMetrics?: boolean;
                        hideRules?: boolean;
                    };
                    tagline?: string;
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        canPublishTemplate: boolean;
                        listings: {
                            [key: string]: unknown;
                        }[];
                    } | {
                        breakdown: {
                            [key: string]: unknown;
                        };
                        feeTerms: components["schemas"]["PublishedFeeTerms"];
                        ok: boolean;
                    } | {
                        id: string;
                        ok: boolean;
                        /** @enum {string} */
                        visibility: "private";
                    } | {
                        ok: boolean;
                        published: components["schemas"]["PublishedFlow"];
                        sharePath: string;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflict with an existing job, version, listing or account state. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getStrategyWorkspace: {
        parameters: {
            query?: {
                /** @description Selects the item for view=listing. */
                id?: string;
                view?: "shelf" | "listing" | "listings";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        strategies: {
                            [key: string]: unknown;
                        }[] | null;
                    } | {
                        listings: {
                            [key: string]: unknown;
                        }[];
                    } | {
                        listing: {
                            [key: string]: unknown;
                        } | null;
                    } | {
                        marketplace: {
                            [key: string]: unknown;
                        }[];
                        pods?: {
                            [key: string]: unknown;
                        }[];
                        strategies: {
                            [key: string]: unknown;
                        }[];
                    };
                };
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    strategyAction: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "action": "create_draft",
                 *       "prompt": "Compare BTC momentum with a mean reversion rule."
                 *     }
                 */
                "application/json": components["schemas"]["StrategyAction"];
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ActionConfirmation"] | {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Created a draft, fork or imported strategy. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflict with an existing job, version, listing or account state. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The confirmation preview expired. */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Send the body as application/json. */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unsupported rule, unverified research or invalid action terms. */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The upstream request or response failed. */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getStrategyReport: {
        parameters: {
            query: {
                id: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Saved report document. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getStudioResearch: {
        parameters: {
            query: {
                /** @description The complete opaque value from the start response. */
                jobId: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuantJob"];
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The upstream request or response failed. */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    startStudioResearch: {
        parameters: {
            query?: {
                stream?: "1";
            };
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "prompt": "Compare a momentum signal with a mean reversion signal on BTC."
                 *     }
                 */
                "application/json": {
                    graph?: components["schemas"]["FlowGraph"] | null;
                    history?: {
                        /** @enum {string} */
                        role: "user" | "dee";
                        text: string;
                    }[];
                    prompt: string;
                    report?: {
                        [key: string]: unknown;
                    } | null;
                    /** @description Keeps the turns of one conversation in one research thread. A value that does not match the pattern is ignored. */
                    threadId?: string;
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuantJob"];
                    /**
                     * @example event: status
                     *     data: {"step":"Reading market data"}
                     */
                    "text/event-stream": string;
                };
            };
            /** @description Research accepted. Read its status using jobId. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuantJob"];
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The upstream request or response failed. */
            502: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    manageTestedStrategies: {
        parameters: {
            query?: never;
            header: {
                /** @description The origin of the Defiance page making the request. Browsers send this on same-origin writes. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    action: "save";
                    /** Format: uuid */
                    jobId: string;
                    name?: string;
                    /** Format: uuid */
                    strategyId?: string;
                } | {
                    /** @enum {string} */
                    action: "list";
                    after?: number;
                } | {
                    /** @enum {string} */
                    action: "read";
                    /** Format: uuid */
                    strategyId: string;
                } | {
                    /** @enum {string} */
                    action: "delete";
                    /** Format: uuid */
                    strategyId: string;
                };
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        version: components["schemas"]["TestedVersion"];
                    } | {
                        strategy: components["schemas"]["TestedStrategy"];
                    } | {
                        next: number | null;
                        strategies: components["schemas"]["TestedStrategy"][];
                    } | {
                        id: string;
                        ok: boolean;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Origin or account permission refused. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflict with an existing job, version, listing or account state. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Body exceeds the limit for this operation. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Send the body as application/json. */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unsupported rule, unverified research or invalid action terms. */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getStudioVaultCurve: {
        parameters: {
            query: {
                /** @description Required for template and published. */
                id?: string;
                kind: "top-10" | "template" | "published";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        closed?: number;
                        from?: string;
                        maxDrawdownPct?: number;
                        points: number[][];
                        reportSha256?: string;
                        returnPct?: number;
                        through?: string;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getStudioVaultStats: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicVaultStats"];
                };
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getStudioWorkspace: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                        workspace: components["schemas"]["Workspace"] | null;
                    };
                };
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The site refused the request origin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    saveStudioWorkspace: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["Workspace"];
            };
        };
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Sign in with the required credential, or refresh an expired session. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description The site refused the request origin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Resource unavailable to this caller or this feature is disabled. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getPerpPrices: {
        parameters: {
            query: {
                /** @description Comma-separated list of 1–16 distinct active product keys. */
                products: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        prices: {
                            at: number;
                            definition: string;
                            marketId: string;
                            price: string;
                            product: string;
                            unit: string;
                        }[];
                    };
                };
            };
            /** @description Invalid request, parameters or JSON. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Quota reached. Respect Retry-After when supplied. */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A required dependency or source is unavailable. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getStrategyCardMetrics: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Result. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StrategyMetrics"];
                };
            };
        };
    };
}
