// Generated from the public Defiance API specifications by scripts/generate.mjs.
export interface paths {
    "/healthz": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Health check */
        get: operations["getHealth"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/account": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get my account
         * @description The signed-in wallet's account snapshot: balances held by the House, open positions with their marks, and the vault position. The same document the account stream sends.
         */
        get: operations["getAccount"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/account/stream": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Stream my account
         * @description Server-sent events named `account` for the signed-in wallet. Each event's `data` is JSON: `{"type": "snapshot", "data": {...}}` carrying the same document as `GET /v1/account`, or `{"type": "unavailable", "error": "..."}` while account data is briefly unavailable. The first snapshot arrives at once, then one on every change. A `: heartbeat` comment arrives every 10 seconds. The stream closes after 5 minutes or when the session ends; reconnect to continue. At most six open streams per client.
         */
        get: operations["streamAccount"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/account/trading-risk": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Acknowledge the trading notice
         * @description Permanently acknowledge the low-liquidity trading notice for the authenticated wallet. Idempotent; grants no spending authority. Account snapshots expose account.tradingRiskAcknowledged.
         */
        post: operations["acknowledgeTradingRisk"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/accounts/{address}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a wallet's account
         * @description A wallet's balances in the House, read from the chain at the latest block: `available` cash, `locked` stakes, `queued` profit not yet funded, and the House `nonce`. Amounts are USDC base units.
         */
        get: operations["getWalletAccount"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/accounts/{address}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a wallet's payments
         * @description What reached the wallet in other accounts' transactions on the active chain, from the finalized index: the house's ProfitFunded payments to it, and what the withdrawal queue sent it (`paid`: collateral, from a batch or a claim to it; `returned`: vault shares sent back). Oldest first and complete through `blockNumber`, the index's cursor. At most the newest 1,000 logs of each kind are read; `historyTruncated` says older ones were left out. Display only: never a balance, a claim or an authorization. 503 until the index has a cursor.
         */
        get: operations["getWalletPayments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/analytics/market-volume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get market volume
         * @description All-time entry and exit notional grouped by post (views:id), attention topic (attention:id), or AI product (ai:id). Includes recently observed onchain fills; unfinalized logs are replaced on each log scan. Read-only shared cache, refreshed every three seconds: only the head is re-read while the chain event listener is connected and quiet, and the logs are scanned again on any notification and at least once a minute. No wallets or individual trades. Missing metadata is counted separately, never zero volume.
         */
        get: operations["getMarketVolume"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/analytics/quote-notionals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get quote notionals
         * @description Display-only entry notional for up to 32 quote IDs, in USDC base units: the winning face value for a prediction, or collateral times leverage for a long or short. Join to a `BetAccepted` event before counting it as volume; unknown terms stay unknown.
         */
        get: operations["getQuoteNotionals"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/analytics/settlement-reasons": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get settlement reasons
         * @description Read-only finalized terminal-event classification, at most 32 quote ids. Verify returned chain, House, block, transaction, log index and evidence hash against BetSettled/BetRefunded. Missing is not yet projected; unavailable is ambiguous or unverified, never zero. A full signed close can also emit PositionClosedEarly: positionClosedEarlyLogIndex identifies that already-counted slice. Resolver evidence is hash-bound to the terminal event. No raw evidence or signatures are exposed.
         */
        get: operations["getSettlementReasons"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/challenge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Request a sign-in challenge
         * @description Returns a message for the wallet to sign with `personal_sign` (EIP-191). The message names the Origin, wallet, chain ID, House and a nonce, and says the signature does not approve tokens or authorize a bet. The `Origin` header must be one of the API's allowed origins and must be sent, unchanged, on every authenticated request that uses the resulting session.
         */
        post: operations["createAuthChallenge"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign out
         * @description Ends the wallet session presented with it, at its Origin, and clears the site's login cookie. Send the same `Origin` header the session was opened with. Without a bearer it still succeeds.
         */
        post: operations["logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Verify the signature and open a session
         * @description Exchanges the signed challenge for a bearer token (`0x` + 64 hex). The session is bound to the wallet and the Origin, lasts up to seven days, and replaces earlier sessions for that wallet at that Origin. EIP-1271 smart wallets are supported. Spending still needs its own signature on every quote, close or margin change.
         */
        post: operations["verifyAuthChallenge"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/wallet-session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Check the current session
         * @description Returns the wallet and expiry (Unix seconds) of the bearer session. Send the same `Origin` header the session was opened with.
         */
        get: operations["getWalletSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/bets/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a position
         * @description A position read from the House contract: status, owner, stake, maximum payout, payout, what remains open after partial closes, the terms hash, market and settlement deadline. `id` is the quote ID it was opened with.
         */
        get: operations["getBet"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get deployment and limits
         * @description Public deployment facts: chain ID, House, vault and redemption-queue contracts with their code hashes, the USDC collateral token, signing-role addresses, risk limits per market, the capital allocation and the amount encoding. Read this before signing anything.
         */
        get: operations["getConfig"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/dee": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get my Dee
         * @description The signed-in person's Dee: whether it is on, their grant, Dee's wallet, Dee cash (null when unread), the permit and its recent changes, the live run (its open lots in `holdings`, a hedged round's Long first, and `holding`, the first of them) or the last one for a day after it stopped, the limits (with `networkFee`, the units the person pays for each lot's buy and sale, and the current leverage ceilings for enabled forward products in `maxLeverageByProduct`, with their highest in `maxLeverage`), what a round costs them, their notes (what they asked Dee to remember) and their history (finished runs, the last one's plan, results by plan). Amounts are integer collateral-unit strings; cash always comes from the chain.
         */
        get: operations["getDee"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/dee/commands": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send Dee a command
         * @description Queues start, pause, resume, stop, resize, a permit change, or remember or forget a note, and answers queued at once; the worker applies commands in order within a second or two. A resent id with the same content answers that command's status; 30 commands a minute at most.
         */
        post: operations["sendDeeCommand"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/dee/replay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Replay a plan
         * @description What the plan would have done over the last day of prices Dee recorded (every 30 s), with the person's cost per round (fees and spread, measured from their own lots or assumed; on NVIDIA 1 bp of the position, the leverage times that of the margin) and each lot's network fee taken off each round: {replay: {rounds, wins, result, bestBps, worstBps, from, to} | null, cost: {bps, rounds}, perDay: string | null}. `perDay` is what a day of the plan costs at today's costs, in units: rounds a day (Trade often by its pace, Aim to win 12) times its lots (2 for a hedged plan) times the average size's cost plus the network fee; null without a set pace. An estimate, not a promise; replay is null for Views and Dee decides.
         */
        post: operations["replayDeePlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/dee/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List my runs
         * @description The person's last 20 finished runs, newest first.
         */
        get: operations["listDeeRuns"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/dee/runs/{id}/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a run's log
         * @description Dee's log for one of your runs (started, placed, bought, sold, look, retry, stopped…) as `{events: [{seq, at, kind, detail}]}`. Returns the newest 50 events with a `seq` above `after`, oldest first. To follow a run, pass the last `seq` you received; if more than 50 events arrived since then, the earlier ones are skipped, so poll often or use `GET /v1/dee/stream`.
         */
        get: operations["listDeeRunEvents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/dee/runs/{id}/trades": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a run's trades
         * @description Every lot of one of the person's runs, newest first: a hedged round's Long and Short are two trades with the round's number, each with its `leverage` when above 1.
         */
        get: operations["listDeeRunTrades"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/dee/stream": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Stream my Dee
         * @description Server-sent events named `dee`: {state, events} with the person's DeeState and Dee's new log lines, at once and whenever the runner changes their Dee (or every 15 s). Ends after 5 minutes or with the session; reconnect.
         */
        get: operations["streamDee"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List onchain events
         * @description Finalized events for one chain, paginated by its own block and log index. Historical chains are served from the sealed database archive.
         */
        get: operations["listChainEvents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/feed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List posts in the Views feed
         * @description X posts with their view forecasts and Views prices, paged. For trading, the market catalog (`GET /v1/markets?category=views`) is the stable entry point; the feed is the richer list behind it.
         */
        get: operations["listViewsFeed"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/attention": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get the attention board
         * @description The current attention board behind attention perpetuals: each topic's share of attention on X and its index. Cached for a few seconds.
         */
        get: operations["getAttentionBoard"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/attention/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get attention history
         * @description Attention index history for the board.
         */
        get: operations["getAttentionHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/attention/posts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get posts behind the attention board
         * @description The X posts counted toward the current attention board.
         */
        get: operations["getAttentionPosts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/board": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get the Mindshare board
         * @description The Mindshare board behind matchups.
         */
        get: operations["getMindshareBoard"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/breakouts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get attention breakouts
         * @description The board behind attention breakout markets.
         */
        get: operations["getAttentionBreakouts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/categories/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get a Mindshare category board */
        get: operations["getMindshareCategory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/categories/{key}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Mindshare category history */
        get: operations["getMindshareCategoryHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/reach": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get the reach board */
        get: operations["getReachBoard"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/reach/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get reach history */
        get: operations["getReachHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/games/mindshare/topics": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List attention topics
         * @description The Mindshare topic catalog.
         */
        get: operations["listAttentionTopics"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/house": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get House state
         * @description House balances at the latest block: House cash, queued profit, locked stakes, the open-profit cap, and how much profit is still available to quote, overall and per trade group. Amounts are USDC base units.
         */
        get: operations["getHouse"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/indices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get several indices
         * @description Display-only batch of 1–16 unique canonical products. Each document retains its own clocks; unavailable reads keep their identities in unavailable. Never a firm quote.
         */
        get: operations["listIndices"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/indices/{product}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get an index
         * @description Versioned rolling index, source health, cadence, quote policy and settlement rules. Daily credit sourceAt is null; sourceDate and receipt clocks are separate. NVDA publishes indicative prices and post-commitment fixing rules, up to 100x, with full-close-only consent. Discovery is not firm admission.
         */
        get: operations["getIndex"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/indices/{product}/chart-history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get index chart history
         * @description Display-only history from retained first-received captures. ai-usage repairs new missing versions over 30 days; ai-usage-twap replays seven days of hourly last usable receipts, cached and refreshed hourly. Uses each current formula without publishing historical indices or changing settlement. Missing intervals remain missing.
         */
        get: operations["getIndexChartHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/indices/{product}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get index history
         * @description Bounded immutable derived observations; exclusive receipt cursor in milliseconds. Conflicted observations are quarantined, never rewritten.
         */
        get: operations["getIndexHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/intents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Submit a signed quote
         * @description Accepts a firm quote. `userSignature` is the wallet's EIP-712 signature of the quote's `typedData`; EIP-1271 smart-wallet signatures are checked against the House. The quote must belong to the signed-in wallet. Poll `GET /v1/intents/{id}` or watch the account stream for the result.
         */
        post: operations["submitIntent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/intents/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get an intent
         * @description The progress of a submitted intent (a signed quote, close or margin change) until its transaction is final. `404` if the ID is unknown.
         */
        get: operations["getIntent"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/markets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List markets
         * @description Shared directional/prediction catalog, ordered by registered source then provider rank. total is null when an exact matching count is unknown. complete/unavailableSources describe sources visited on this page; retain partial-data indicators across pagination. Existing feeds/boards remain compatible.
         */
        get: operations["listMarkets"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/markets/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a market
         * @description Current catalog entry with quote request template, settlement mechanics and data links. Catalog IDs are opaque and are not necessarily the signed execution marketId. Old accepted positions use their existing position/mark APIs.
         */
        get: operations["getMarket"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/markets/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List market categories
         * @description Registered market types, categories, sources and execution products. Builds navigation without hardcoded frontend categories. No wallet or provider read required.
         */
        get: operations["listMarketCategories"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/positions/close": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Close a position
         * @description Submit the exact quoteId and wallet signature from close-quotes. Retry ambiguous submissions with the same ID/signature and poll the returned intent until receipt success/finality. Partial fills preserve original entry, leverage, expiry and liquidation terms; competing terminal commands are serialized. Existing rolling/usage close routes still close the full remaining position.
         */
        post: operations["closePosition"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/positions/close-quotes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Quote a close
         * @description Exact signed full or partial close for supported Mindshare, Views and AI positions. stakeToClose is original net margin in integer collateral units, not leveraged notional or desired payout. Sign returned typedData; the contract releases only that amount. AI and leveraged Mindshare may close after resolveAfter until their economic end, subject to fresh evidence and liquidation priority. No new position or contract allowance is created.
         */
        post: operations["createCloseQuote"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/positions/margin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Change margin
         * @description Submits a margin change: the preview's fields plus the wallet's signature of its `Margin` message. Poll the returned intent until it is final.
         */
        post: operations["changeMargin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/positions/margin-preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Preview a margin change
         * @description Previews adding or removing margin on an open leveraged position: margin before and after, notional, mark price, the liquidation boundary before and after, a deadline, and the `digest` of the EIP-712 `Margin` message (domain `DefianceHouse`, version `3`) to sign. Nothing changes.
         */
        post: operations["previewMargin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/posts/{id}/forecasts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get forecasts for a post
         * @description Model forecasts for an X post's views. `id` is the post's numeric ID.
         */
        get: operations["getPostForecasts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/posts/{id}/outcomes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get outcomes for a post
         * @description Recorded outcomes for an X post. `id` is the post's numeric ID.
         */
        get: operations["getPostOutcomes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/posts/{id}/peek": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Peek at a post
         * @description A short preview of an X post. `id` is the post's numeric ID.
         */
        get: operations["getPostPeek"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/posts/peeks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Peek at several posts */
        get: operations["listPostPeeks"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/predictions/latest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Get the latest forecast for a post
         * @description The model's latest view forecast for one X post: quantiles at each target hour, the observed count it started from and its clocks. Send `{"tweet_id": "<numeric post id>"}`.
         */
        post: operations["getLatestPostForecast"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/probabilities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Get the chance a post reaches a target
         * @description The approximate chance that an X post's views or likes reach a threshold by a target age, read from the model's latest forecast quantiles. `status` is `ready`, `too_new` (forecasts start at 30 minutes of post age) or `rejected`. These are approximate, not calibrated event probabilities: `approximate` and `calibrated_event_probability` say so, `tail_extrapolated` marks a threshold beyond the forecast's range, and tied quantiles give a range in `probability.lower`/`upper` instead of a value.
         */
        post: operations["getPostProbability"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/profiles/{id}/identity": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a public identity
         * @description Public username and profile photo only. id is an X user ID or the account's walletUsername; no wallet addresses, owner identity or balances are returned.
         */
        get: operations["getProfileIdentity"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/quotes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Get a firm quote
         * @description Prices a trade for the signed-in wallet. Copy `quote.request` from a catalog entry (`GET /v1/markets`), add a `side` and any parameters, choose a new random bytes32 `id`, and send the stake in USDC base units. The response carries the EIP-712 `typedData` (domain `DefianceHouse`, version `3`, chain 999) for the wallet to sign. A quote does not move funds; it expires at its `acceptBefore`.
         */
        post: operations["createQuote"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/quotes/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a quote
         * @description A quote Defiance issued: its terms and the EIP-712 typed data to sign. `id` is the 32-byte quote ID you chose.
         */
        get: operations["getQuote"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/quotes/capacity": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check quote capacity
         * @description Indicative sizing for a quote request: how much the House can take right now. No signature, reservation or balance change; a firm quote still runs every check.
         */
        post: operations["getQuoteCapacity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/rolling/close": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Close a rolling lot
         * @description Closes a rolling lot with the quote ID and wallet signature from `POST /v1/rolling/close-quotes`. Retry an ambiguous submission with the same ID and signature, and poll the returned intent.
         */
        post: operations["closeRollingPosition"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/rolling/close-quotes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Quote a rolling lot close
         * @description Quotes a full close of a rolling lot (AI, compute and exchange markets): the payout, a deadline, and EIP-712 `typedData` to sign. Note the domain: `DefianceRollingClose`, version `1`, primary type `UsageClose`.
         */
        post: operations["createRollingCloseQuote"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/rolling/positions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a rolling lot
         * @description Owner-scoped House lot, immutable terms, nullable mark and settlement intent; not spendable cash.
         */
        get: operations["getRollingPosition"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/rounds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Up or Down rounds
         * @description Up or Down rounds of one market (core-rounds-v1): the live round, the next one and recent results. Display only and database only; indicative prices never price a trade. A trade is a firm POST /v1/quotes with request {product:"rounds",round:RoundRequest}, priced when requested; its signed terms carry provider core-rounds-v1, product rounds and a RoundTerms round block. Account positions of these lots carry a RoundPosition round block. Values are integer strings at scale; times are Unix seconds.
         */
        get: operations["listRounds"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/standings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get weekly standings
         * @description Public weekly standings by realized P&L or by volume, built from finalized House events (about 18 minutes behind the chain; `asOf` says how far). Realized P&L counts each closing leg: payout, less the stake it closes, less its entry and settlement fees; refunds count zero. Volume is accepted stake, before leverage and without the entry fee. `unrealizedPnl` uses the vault's own mark of each open trade and is null when a mark is older than 15 minutes. Never returns wallet addresses. Rebuilt at most once a minute.
         */
        get: operations["getStandings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/traders/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get a trader profile
         * @description A public trader profile by profile id (X user ID or wallet username): ranks, all-time totals, current unrealized P&L, daily results, habits, the last four weeks and results by market. open, settled and the best and worst trades are null when the trader turned off Show my trades. Finalized events only; never a wallet address.
         */
        get: operations["getTrader"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vault": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get the House vault
         * @description The House vault at a fresh block: its valuation and net assets, total shares, idle and liquid cash, locked stakes, queued and reserved profit, the withdrawal queue, the performance fee and high-water mark. Display only; vault quotes run their own checks.
         */
        get: operations["getVault"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vault/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get vault history
         * @description Public cached history. At most 500 chronological actual observations; no interpolated points. When a live report is available its final point is provisional; otherwise only recorded finalized observations are returned with their original timestamps. This history never authorizes an LP action. Respect warming/partial status and gaps; no per-viewer RPC work. A cold request joins one throttled refresh and returns 503 only if neither history is available.
         */
        get: operations["getVaultHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/vault/quotes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Quote a vault deposit or withdrawal
         * @description Quotes a vault deposit or withdrawal for the signed-in wallet. Send a new random 32-byte `id`, the `action` and the `amount` in USDC base units. The response is a quote Defiance has signed (`quote`, `signature`) with the assets and shares it settles at; submit it to the vault contract from the same wallet before its `deadline`. A `409` means the valuation moved or an immediate withdrawal is unavailable: refresh, or request a queued withdrawal.
         */
        post: operations["createVaultQuote"];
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
        AcceptRequest: {
            quoteId: string;
            userSignature: string;
        };
        /** @enum {string} */
        Action: "deposit" | "redeem";
        CapacityRequest: {
            request: unknown;
        };
        ChallengeRequest: {
            address: string;
        };
        ChartHistory: {
            /** @description All retained evidence in the bounded window was considered; gaps may remain. */
            complete: boolean;
            definition: string;
            /**
             * Format: int64
             * @description Reconstruction clock, never a claim of historical publication.
             */
            fetchedAt: number;
            items: components["schemas"]["ChartPoint"][];
            kind: string;
            method: string;
            product: string;
            /** Format: int64 */
            resolutionSeconds: number;
            scale: string;
            /** Format: int32 */
            schemaVersion: number;
            sources: components["schemas"]["ChartSource"][];
        };
        ChartPoint: {
            /** Format: int64 */
            at: number;
            evidenceHash: string;
            price: string;
            /**
             * Format: int64
             * @description Original provider clock, used to validate descriptive prior-day comparisons.
             */
            sourceAt: number;
        };
        ChartSource: {
            /** Format: int64 */
            fetchedAt: number;
            sha256: string;
            url: string;
        };
        CloseQuote: {
            betId: string;
            /** Format: int64 */
            deadline: number;
            digest: string;
            evidenceHash: string;
            id: string;
            nonce: string;
            payout: string;
            remainingAfter: string;
            remainingStake: string;
            requireImmediate: boolean;
            settlementFee: string;
            stakeToClose: string;
            typedData: unknown;
            user: string;
        };
        CloseQuoteRequest: {
            betId: string;
            id: string;
            /** @description True guarantees funded cash. False explicitly permits queued profit. */
            requireImmediate: boolean;
            /** @description Net original stake to close, not the desired dollar payout. */
            stakeToClose: string;
        };
        CloseRequest: {
            quoteId: string;
            userSignature: string;
        };
        /** @description Observed downward counter adjustments, not an estimate of true event usage. */
        Corrections: {
            anthropic: string;
            openai: string;
            /**
             * Format: int64
             * @description Full extra spread, twice the largest relative one-sided price sensitivity.
             */
            spreadBps: number;
        };
        CreditQuoteInputs: {
            buy: boolean;
            capital: string;
            longs: string;
            pendingLongs: string;
            pendingShorts: string;
            shorts: string;
            size: string;
        };
        CreditQuoteObservation: {
            components: unknown;
            evidenceHash: string;
            /** Format: int64 */
            firstReceivedAt: number;
            price: string;
            /** Format: int64 */
            receivedAt: number;
            semanticHash: string;
            sourceDate: string;
        };
        CreditQuotePricing: {
            centrePrice: string;
            /** Format: int64 */
            fullSpreadBps: number;
            inputs: components["schemas"]["CreditQuoteInputs"];
            isClose: boolean;
            mode: string;
            observation?: null | components["schemas"]["CreditQuoteObservation"];
            policy: string;
            referenceEvidenceHash: string;
            /** Format: int64 */
            validUntil: number;
        };
        DeeBuyRule: {
            /**
             * Format: int32
             * @description Dip and Rise: the move, in basis points (100 = 1%).
             */
            bps?: number | null;
            /**
             * Format: int32
             * @description Dip and Rise: the window the move is measured over.
             */
            minutes?: number | null;
            when: components["schemas"]["DeeBuyWhen"];
        };
        /**
         * @description When a rules plan buys.
         * @enum {string}
         */
        DeeBuyWhen: "now" | "dip" | "rise" | "post";
        /** @description The site's `DeeCommand`. `id` is the site's own, so a resent click is one command. */
        DeeCommand: {
            id: string;
            kind: components["schemas"]["DeeCommandKind"];
            note?: null | components["schemas"]["DeeNoteChange"];
            permit?: null | components["schemas"]["DeePermit"];
            plan?: null | components["schemas"]["DeePlan"];
            size?: null | components["schemas"]["DeeSize"];
        };
        /** @enum {string} */
        DeeCommandKind: "start" | "pause" | "resume" | "stop" | "resize" | "permit" | "remember" | "forget";
        /** @enum {string} */
        DeeExit: "snappy" | "balanced" | "patient";
        DeeMarket: {
            kind: components["schemas"]["DeeMarketKind"];
            marketId: string;
            name: string;
            product: string;
        };
        /** @enum {string} */
        DeeMarketKind: "mindshare" | "compute" | "views";
        /** @description A remember or forget command's note: the site's `DeeNoteChange`. */
        DeeNoteChange: {
            /** @description The note to change or forget. Remembering without one adds a note. */
            id?: string | null;
            source?: null | components["schemas"]["DeeNoteSource"];
            /** @description Remember: the note in the person's words, at most 200 characters. */
            text?: string | null;
        };
        /**
         * @description Where a note came from: Dee saved it from the chat, or the person typed it.
         * @enum {string}
         */
        DeeNoteSource: "chat" | "person";
        /** @enum {string} */
        DeePace: "calm" | "steady" | "quick";
        /** @description The site's `DeePermit`. Amounts are collateral units as strings, like a plan's. */
        DeePermit: {
            /** @description The most Dee may lose on a UTC day: no lot costs more than what is left of it. None: no daily stop. */
            dailyStop?: string | null;
            /** @description Whether "Dee decides" runs may trade. */
            decides: boolean;
            /** @description The markets Dee may trade. */
            markets: components["schemas"]["DeeMarketKind"][];
            /** @description The most stake Dee may put into one trade. */
            maxTrade: string;
        };
        /** @description The site's `DeePlan`, field for field. */
        DeePlan: {
            /** @description The most cash Dee may use for this run: a limit, not a balance Dee owns. */
            cash: string;
            exit?: null | components["schemas"]["DeeExit"];
            /** @description Strategy `dee`: the person's own words, which Dee decides from. */
            instructions?: string | null;
            /**
             * Format: int32
             * @description The position is each lot's stake times this; absent: 1×. More than 1 only on a forward market
             *     (NVIDIA) with Trade often, up to the market's own most (`limits.maxLeverage`).
             */
            leverage?: number;
            /**
             * Format: int32
             * @description Strategy `dee`: how often Dee looks, in minutes.
             */
            lookMinutes?: number | null;
            /** @description Stop once realized results add up to this loss; None: don't stop early. */
            lossLimit?: string | null;
            market: components["schemas"]["DeeMarket"];
            pace?: null | components["schemas"]["DeePace"];
            posts?: null | components["schemas"]["DeePosts"];
            preset?: null | components["schemas"]["DeePreset"];
            /**
             * Format: int32
             * @description None: until the person stops it (the run still ends after a day).
             */
            rounds?: number | null;
            rules?: null | components["schemas"]["DeeRules"];
            side: components["schemas"]["DeeSide"];
            size: components["schemas"]["DeeSize"];
            strategy: components["schemas"]["DeeStrategy"];
        };
        /**
         * @description The feed's account groups, as the site's `CATEGORIES` names them.
         * @enum {string}
         */
        DeePostCategory: "all" | "ct" | "ai" | "tech" | "finance" | "prediction_markets" | "personalities";
        /**
         * @description Which of a post's three Views lines Dee buys (the board's offers).
         * @enum {string}
         */
        DeePostPick: "balanced" | "longshot" | "moonshot";
        /** @description Which new posts a Views plan buys. Every condition set must hold. */
        DeePosts: {
            category: components["schemas"]["DeePostCategory"];
            /** @description Only posts from these X accounts (no @). */
            handles?: string[];
            /**
             * Format: int32
             * @description Only posts at most this many minutes old when Dee buys.
             */
            maxAgeMinutes?: number | null;
            /**
             * Format: int32
             * @description The model's chance, in percent, that the post reaches the line.
             */
            minChance?: number | null;
            pick: components["schemas"]["DeePostPick"];
            /** @description Every word must be in the post, in any case. */
            words?: string | null;
        };
        /**
         * @description The site's plan a run came from (`lib/dee-presets.ts`). Informational: a plan built on the site's own
         *     questions has none. One named must agree with the plan's market, strategy, side and leverage.
         * @enum {string}
         */
        DeePreset: "steady" | "active" | "hedged";
        /** @description What a plan would have done on the last day of recorded prices. */
        DeeReplayRequest: {
            plan: components["schemas"]["DeePlan"];
        };
        /** @description The person's own rules (strategy `rules`). */
        DeeRules: {
            buy: components["schemas"]["DeeBuyRule"];
            sell: components["schemas"]["DeeSellRule"];
            /**
             * Format: int32
             * @description Minutes between a sell and the next buy; 0 or none: within seconds.
             */
            waitMinutes?: number | null;
        };
        /** @description When a rules plan sells. Percentages are of what the lot cost, fees included. */
        DeeSellRule: {
            /** Format: int32 */
            afterMinutes?: number | null;
            /** Format: int32 */
            stopBps?: number | null;
            /** Format: int32 */
            targetBps?: number | null;
        };
        /** @enum {string} */
        DeeSide: "long" | "short" | "turns" | "both";
        DeeSize: {
            max: string;
            /** @description Integer collateral units, as a decimal string. */
            min: string;
        };
        /** @enum {string} */
        DeeStrategy: "win" | "often" | "rules" | "dee";
        /** @enum {string} */
        Direction: "add" | "remove";
        Evidence: {
            inputDefinition: string;
            inputsHash: string;
            policyEpoch: string;
            projectedHighPrice: string;
            projectedLowPrice: string;
            quotePolicy: components["schemas"]["QuotePolicy"];
            rawPrice: string;
            /** Format: int64 */
            recentMoveBps: number;
            sampleCount: number;
            /** Format: int64 */
            windowEnd: number;
            /** Format: int64 */
            windowStart: number;
        };
        HistorySample: {
            /** Format: int64 */
            after: number;
            /** Format: int64 */
            before: number;
            /** Format: int32 */
            maxPoints: number;
            method: string;
            /** @description Continuity group for each item, derived before sampling so real gaps survive. */
            segments: number[];
        };
        Index: {
            anthropicRequests: string;
            corrections?: null | components["schemas"]["Corrections"];
            definition: string;
            evidenceHash: string;
            openaiRequests: string;
            /** @description Index points scaled by 1e8, encoded as an integer string. */
            price: string;
            /** Format: int64 */
            sourceAt: number;
            twap?: null | components["schemas"]["Evidence"];
            /** Format: int64 */
            windowEnd: number;
            /**
             * Format: int64
             * @description Receipt clocks in milliseconds; cache construction is not an event watermark.
             */
            windowStart: number;
        };
        LiveRound: {
            /** Format: int64 */
            cutoffAt: number;
            /** Format: int64 */
            endsAt: number;
            indicative?: null | components["schemas"]["RoundIndicative"];
            marketId: string;
            open?: null | components["schemas"]["RoundFixing"];
            reason?: string | null;
            /** Format: int64 */
            startsAt: number;
            trading: boolean;
            value?: null | components["schemas"]["RoundValue"];
        };
        MarginOrder: {
            afterMargin: string;
            beforeMargin: string;
            betId: string;
            /** Format: int64 */
            deadline: number;
            nonce: string;
            revision: string;
            signature: string;
        };
        MarginPreview: {
            afterMargin: string;
            beforeMargin: string;
            betId: string;
            /** Format: int64 */
            deadline: number;
            digest: string;
            liquidationAfter?: string | null;
            liquidationBefore?: string | null;
            /** @description Native market price units, or index ticks for daily Mindshare. */
            markPrice: string;
            nonce: string;
            /** @description Remaining entry notional, in settlement-token base units. */
            notional: string;
            revision: string;
            user: string;
        };
        MarginPreviewRequest: {
            amount: string;
            betId: string;
            direction: components["schemas"]["Direction"];
        };
        Market: {
            category: string;
            /** @description Product-specific source data, including available prediction targets. */
            data: unknown;
            /** @description Opaque catalog ID, distinct from an exact signed quote's execution market ID. */
            id: string;
            links: {
                [key: string]: string;
            };
            marketId?: string | null;
            name: string;
            product: string;
            quote: components["schemas"]["MarketQuote"];
            settlement: unknown;
            source: string;
            /**
             * Format: int64
             * @description Original source clock in Unix seconds, not response construction time.
             */
            sourceAt?: number | null;
            /** @description open, disabled, closed or unavailable. Discovery is indicative, not admission. */
            status: string;
            type: string;
        };
        MarketCategories: {
            items: components["schemas"]["MarketCategory"][];
            types: unknown;
        };
        MarketCategory: {
            id: string;
            marketsUrl: string;
            name: string;
            products: string[];
            sources: components["schemas"]["MarketSource"][];
            types: string[];
        };
        MarketChange24h: {
            /** @description Signed change in 1e8 index units, not a token balance. */
            absoluteChange: string;
            /** Format: int64 */
            asOf: number;
            /** Format: int64 */
            baselineAt: number;
            /** @description "published" or "recovered"; recovered evidence is descriptive only. */
            baselineKind: string;
            baselinePrice: string;
            /** @description Signed relative price return, in basis points, truncated towards zero. */
            changeBps: string;
            /** Format: int64 */
            currentAt: number;
            /**
             * Format: int64
             * @description Requested comparison clock in milliseconds; baselineAt is the original observation used.
             */
            fromAt: number;
            /** Format: int64 */
            periodSeconds: number;
            price: string;
        };
        MarketDisplay: {
            /** @description Plain-language explanation for the market card's information control. */
            about: string;
            attribution?: null | components["schemas"]["SourceAttribution"];
            caption: string;
            /** Format: int64 */
            chartGapSeconds: number;
            /** Format: int64 */
            chartWindowSeconds: number;
            description: string;
            longBacks: string;
            longLabel: string;
            longRule: string;
            priceSuffix: string;
            referenceHistory: boolean;
            shortBacks: string;
            shortLabel: string;
            shortRule: string;
            ticker: string;
            title: string;
            /** Format: int32 */
            version: number;
        };
        MarketPage: {
            /** Format: int64 */
            asOf: number;
            /** @description False if any source visited on this page was unavailable. */
            complete: boolean;
            items: components["schemas"]["Market"][];
            nextCursor?: string | null;
            sourceCounts: {
                [key: string]: number | null;
            };
            /**
             * Format: int64
             * @description Exact matching count only when every selected source has supplied one.
             */
            total?: number | null;
            unavailableSources: string[];
        };
        MarketQuote: {
            capacityEndpoint: string;
            endpoint: string;
            parameters: unknown;
            /** @description Copy into WalletQuoteRequest.request, adding a side and selected parameters. */
            request: unknown;
            sides: string[];
        };
        MarketSource: {
            id: string;
            name: string;
            product: string;
            type: string;
        };
        ObservedIndex: components["schemas"]["Index"] | components["schemas"]["ReferenceIndex"];
        OpenTrade: {
            /** @description Remaining stake: from the current mark when there is one, else from finalized closes. */
            cash: string;
            details: components["schemas"]["TradeDetails"];
            endsAt: string | null;
            entry: string | null;
            id: string;
            openedAt: string;
            pnl: string | null;
            /** @description Current mark of the remaining position; null without a mark from the last 15 minutes. */
            worth: string | null;
        };
        Performance: {
            /** @description Included block; provisional until the history index verifies finality. */
            blockHash: string;
            /** Format: int64 */
            blockNumber: number;
            /** @description Signed collateral units. Pool P&L is before LP fees; account returns are after fees. */
            pnl: string;
            /** @enum {string} */
            status: "ready";
            /** Format: int64 */
            valuedAt: number;
        } | {
            /** @enum {string} */
            status: "unavailable";
        };
        /**
         * @description Describes an accepted position independently of the current definition or live feed.
         *     This is response metadata only: the accepted quote and signed terms are unchanged.
         */
        PositionMarketDisplay: {
            cadence: string;
            definition: string;
            display: components["schemas"]["MarketDisplay"];
            product: string;
            unit: string;
        };
        Pricing: {
            /** Format: int64 */
            correctionSpreadBps: number;
            /** Format: int64 */
            fullSpreadBps: number;
            policy: string;
            /** Format: int64 */
            sourceAgeAtExpirySeconds: number;
            /** Format: int64 */
            validUntil: number;
        };
        /**
         * @description Public identity only. Wallets, Privy ownership, revisions and private edits
         *     are deliberately absent; old display-name fields remain API-compatible.
         */
        PublicProfileIdentity: {
            id: string;
            profileImageUrl?: string | null;
            username: string;
            xHandle?: string | null;
        };
        QuoteMessage: {
            /** Format: int64 */
            acceptBefore: number;
            entryFee?: string | null;
            /** Format: int32 */
            groupId?: number | null;
            id: string;
            marketId: string;
            maxPayout: string;
            maxSettlementFee?: string | null;
            nonce: string;
            /** Format: int64 */
            refundAfter: number;
            /** Format: int64 */
            resolveAfter: number;
            resolver: string;
            stake: string;
            termsHash: string;
            user: string;
        };
        QuotePolicy: {
            /** Format: int64 */
            baseFullSpreadBps: number;
            /** Format: int64 */
            maxAgeFullSpreadBps: number;
            /** Format: int64 */
            maxMoveSpreadBps: number;
            /** Format: int64 */
            moveFractionBps: number;
            /** Format: int64 */
            tightUntilSeconds: number;
        };
        ReferenceIndex: {
            components: unknown;
            /** Format: int64 */
            confirmedAt: number;
            definition: string;
            evidenceHash: string;
            /** Format: int64 */
            firstReceivedAt: number;
            price: string;
            publicationKey: string;
            semanticHash: string;
            /**
             * Format: int64
             * @description Known snapshot clock for spot; null for a date-only daily publication.
             */
            sourceAt?: number | null;
            sourceDate?: string | null;
        };
        /**
         * @description A fixed value: the integer string, its source clock in Unix seconds and the
         *     hash of the frozen evidence it came from.
         */
        RoundFixing: {
            evidenceHash: string;
            /** Format: int64 */
            sourceAt: number;
            value: string;
        };
        RoundIndicative: {
            /** Format: int64 */
            downCents: number;
            /** Format: int64 */
            pricedAt: number;
            /** Format: int64 */
            upCents: number;
        };
        RoundRules: {
            /** Format: int64 */
            cutoffSeconds: number;
            /** Format: int64 */
            edgeCents: number;
            /** Format: int32 */
            feeBps: number;
            /** Format: int64 */
            maxSlippageCents: number;
            /** @description USDG units (6 decimals). */
            maxTrade: string;
            /** Format: int64 */
            roundSeconds: number;
            tie: string;
        };
        /** @description `GET /v1/rounds`: one product's live round, the next one and recent results. */
        RoundsPage: {
            /** Format: int64 */
            asOf: number;
            live: components["schemas"]["LiveRound"];
            name: string;
            next: components["schemas"]["RoundWindow"];
            /**
             * @description Always `post-commit`: the entry fixes from the market after the trade
             *     lands, under the trader's max.
             */
            pricing: string;
            product: string;
            /** @description Ended rounds, oldest first; a round still awaiting its close is omitted. */
            recent: components["schemas"]["RoundSummary"][];
            rules: components["schemas"]["RoundRules"];
            /**
             * Format: int32
             * @description Display value = value / 10^scale: always 8 (prices carry 8 decimals).
             */
            scale: number;
            /** @description open, paused, disabled or unavailable. */
            status: string;
            unit: string;
        };
        RoundSummary: {
            close?: string | null;
            /** Format: int64 */
            endsAt: number;
            open?: string | null;
            reason?: string | null;
            /** @description up, down, tie or void. Ties and voids refund. */
            result: string;
            /** Format: int64 */
            startsAt: number;
        };
        RoundValue: {
            /** Format: int64 */
            sourceAt: number;
            value: string;
        };
        RoundWindow: {
            /** Format: int64 */
            endsAt: number;
            /** Format: int64 */
            startsAt: number;
        };
        /** @enum {string} */
        SettledHow: "settled" | "closed" | "closed-out" | "refunded";
        /** @enum {string} */
        SettledResult: "won" | "lost" | "even" | "refunded";
        SettledTrade: {
            cash: string;
            closedAt: string;
            details: components["schemas"]["TradeDetails"];
            how: components["schemas"]["SettledHow"];
            id: string;
            paid: string;
            pnl: string;
            result: components["schemas"]["SettledResult"];
        };
        SignedQuote: {
            digest: string;
            houseSignature: string;
            quote: components["schemas"]["QuoteMessage"];
            terms: unknown;
            /** @description Exact UTF-8 bytes committed by termsHash; avoid cross-language float serialization changes. */
            termsJson?: string;
            typedData: unknown;
        };
        SourceAttribution: {
            license: string;
            licenseUrl: string;
            name: string;
            transformation: string;
            url: string;
        };
        StandingRow: {
            days: components["schemas"]["StandingsDay"][];
            /** Format: int64 */
            lost: number;
            mostly: null | components["schemas"]["StandingsMostly"];
            newcomer: boolean;
            /** Format: int64 */
            opened: number;
            /** Format: int64 */
            rank: number;
            realizedPnl: string;
            /** Format: int64 */
            refunded: number;
            /** Format: int64 */
            returnBps: number | null;
            trader: components["schemas"]["StandingsTrader"];
            /** Format: int64 */
            trades: number;
            /** @description Current, not windowed. Null when an open trade lacks a mark from the last 15 minutes. */
            unrealizedPnl: string | null;
            volume: string;
            /** Format: int64 */
            won: number;
        };
        Standings: {
            /** @description Newest finalized event time included (about 18 minutes behind the chain). */
            asOf: string;
            by: components["schemas"]["StandingsBy"];
            end: string | null;
            period: components["schemas"]["StandingsPeriod"];
            /** Format: int64 */
            ranked: number;
            /** @description The top 40. */
            rows: components["schemas"]["StandingRow"][];
            series: components["schemas"]["StandingsSeries"];
            start: string | null;
            trader: null | components["schemas"]["StandingRow"];
        };
        /** @enum {string} */
        StandingsBy: "pnl" | "volume";
        StandingsDay: {
            day: string;
            realizedPnl: string;
            volume: string;
        };
        StandingsLine: {
            key: string;
            values: string[];
        };
        /** @enum {string} */
        StandingsMarket: "views" | "mindshare" | "compute" | "perps";
        StandingsMostly: {
            market: components["schemas"]["StandingsMarket"];
            /**
             * Format: double
             * @description Share of the window's volume, 0..1.
             */
            share: number;
        };
        /** @enum {string} */
        StandingsPeriod: "day" | "week" | "all";
        StandingsSeries: {
            /** @description Bucket ends. */
            at: string[];
            lines: components["schemas"]["StandingsLine"][];
        };
        /** @description Public identity. Never a wallet address. */
        StandingsTrader: {
            /** @description X user ID when X is linked, else the wallet username; null without a profile. */
            id: string | null;
            /**
             * @description First 16 hex characters of sha256(lowercase wallet). Stable and pseudonymous only:
             *     anyone can hash the House's public trader addresses and match it.
             */
            key: string;
            name: string;
            picture: string | null;
            /** @description The first finalized acceptance. */
            since: string | null;
            username: string;
            xHandle: string | null;
        };
        /** @description What a trade was, from its own accepted terms. */
        TradeDetails: {
            /** @description The post author's handle as saved in the quote, when it was. */
            handle: string | null;
            /** Format: int64 */
            hours: number;
            /**
             * Format: int64
             * @description The view-count line the trade is above or below.
             */
            line: number;
            /** @enum {string} */
            market: "views";
            side: components["schemas"]["ViewsSide"];
            tweetId: string;
        } | {
            /** Format: int64 */
            leverage: number;
            /** @enum {string} */
            market: "mindshare";
            side: components["schemas"]["TradeDirection"];
            topic: string;
        } | {
            /** Format: int64 */
            leverage: number;
            /** @enum {string} */
            market: "compute";
            name: string;
            product: string;
            side: components["schemas"]["TradeDirection"];
        } | {
            /** Format: int64 */
            leverage: number;
            /** @enum {string} */
            market: "perps";
            name: string;
            product: string;
            side: components["schemas"]["TradeDirection"];
        };
        /** @enum {string} */
        TradeDirection: "long" | "short";
        TraderDay: {
            day: string;
            realizedPnl: string;
            /** @description From the end-of-day snapshot; null before snapshots began, on a missed day, and today. */
            unrealizedPnl: string | null;
            volume: string;
        };
        TraderHabits: {
            /** Format: int64 */
            avgHoldSeconds: number | null;
            avgTrade: string | null;
            best: null | components["schemas"]["TradeSummary"];
            longestStreak: null | components["schemas"]["TraderStreak"];
            medianTrade: string | null;
            worst: null | components["schemas"]["TradeSummary"];
        };
        TraderMarket: {
            cash: string;
            /** Format: int64 */
            lost: number;
            market: components["schemas"]["StandingsMarket"];
            realizedPnl: string;
            /** Format: int64 */
            returnBps: number | null;
            /** Format: int64 */
            trades: number;
            /** Format: int64 */
            won: number;
        };
        TraderProfile: {
            daily: components["schemas"]["TraderDay"][];
            habits: components["schemas"]["TraderHabits"];
            markets: components["schemas"]["TraderMarket"][];
            open: components["schemas"]["OpenTrade"][] | null;
            ranks: components["schemas"]["TraderRanks"];
            settled: components["schemas"]["SettledTrade"][] | null;
            /**
             * @description The owner's "Show my trades" setting; when false, open, settled and the
             *     best and worst trades are null.
             */
            showTrades: boolean;
            totals: components["schemas"]["TraderTotals"];
            trader: components["schemas"]["StandingsTrader"];
            unrealized: components["schemas"]["TraderUnrealized"];
            /** @description The last four weeks including this one, oldest first. */
            weeks: components["schemas"]["TraderWeek"][];
        };
        TraderRanks: {
            /** Format: int64 */
            all: number | null;
            /** Format: int64 */
            week: number | null;
        };
        TraderStreak: {
            /** Format: int64 */
            count: number;
            from: string;
            to: string;
        };
        TraderTotals: {
            /** Format: int64 */
            lost: number;
            /** Format: int64 */
            opened: number;
            realizedPnl: string;
            /** Format: int64 */
            refunded: number;
            /** Format: int64 */
            returnBps: number | null;
            /** Format: int64 */
            trades: number;
            volume: string;
            /** Format: int64 */
            won: number;
        };
        TraderUnrealized: {
            /** @description The oldest mark used; null when pnl is null or nothing is open. */
            asOf: string | null;
            cash: string;
            /** Format: int64 */
            open: number;
            pnl: string | null;
        };
        TraderWeek: {
            /** Format: int64 */
            rank: number | null;
            realizedPnl: string;
            start: string;
        };
        TradeSummary: {
            /** @description The trade's stake. */
            cash: string;
            closedAt: string;
            details: components["schemas"]["TradeDetails"];
            id: string;
            /** @description What the trade returned to the wallet: payouts less settlement fees (a refund returns stake). */
            paid: string;
            /** @description Net realized P&L after entry and settlement fees: paid − cash − entry fee. */
            pnl: string;
        };
        UsageCloseQuote: {
            betId: string;
            creditPricing?: null | components["schemas"]["CreditQuotePricing"];
            /** Format: int64 */
            deadline: number;
            digest: string;
            evidenceHash: string;
            id: string;
            payout: string;
            pricing?: null | components["schemas"]["Pricing"];
            termsHash: string;
            typedData: unknown;
            user: string;
        };
        UsageCloseQuoteRequest: {
            betId: string;
            id: string;
        };
        UsageCloseRequest: {
            quoteId: string;
            userSignature: string;
        };
        UsageHistory: {
            /** Format: int64 */
            asOf: number;
            items: components["schemas"]["ObservedIndex"][];
            /** Format: int64 */
            nextAfter?: number | null;
            sample?: null | components["schemas"]["HistorySample"];
        };
        VaultHistory: {
            /** Format: int64 */
            finalizedThroughBlock: number;
            gaps: components["schemas"]["VaultHistoryGap"][];
            /** Format: int64 */
            indexedThroughBlock: number;
            points: components["schemas"]["VaultHistoryPoint"][];
            range: components["schemas"]["VaultHistoryRange"];
            /**
             * @description Warming means finalized checkpoints remain to replay; partial means
             *     historical valuations have unknown idle cash. Neither is a complete chart.
             */
            status: string;
        };
        VaultHistoryGap: {
            /** Format: int64 */
            from: number;
            reason: string;
            /** Format: int64 */
            to: number;
        };
        VaultHistoryPoint: {
            /** Format: int64 */
            at: number;
            blockHash: string;
            /** Format: int64 */
            blockNumber: number;
            deficit: string;
            finalized: boolean;
            idleCash: string;
            netAssets: string;
            pnl: string;
        };
        /** @enum {string} */
        VaultHistoryRange: "24h" | "7d" | "all";
        VaultQuoteRequest: {
            action: components["schemas"]["Action"];
            amount: string;
            id: string;
            redemption?: null | components["schemas"]["VaultRedemption"];
        };
        VaultRedemption: {
            /** @description A strict bridge route accepts exactly this source amount. */
            exactAssets?: string | null;
            minAssets: string;
            recipient: string;
        };
        /** @description Public vault snapshot. Amounts are integer collateral-unit strings. When valuation.status is ready, houseCash + idleCash + lockedStakes - queuedProfit - valuation.openBetsExpected = valuation.netAssets - valuation.deficit exactly. Performance and history share a cached included observation; compare their blockNumber and blockHash. */
        VaultSnapshot: {
            address?: string;
            houseCash?: string;
            idleCash?: string;
            lockedStakes?: string;
            /** @description Canonical Seeded block timestamp in seconds; null while history warms. */
            openedAt?: number | null;
            openedBlock?: number | null;
            performance?: components["schemas"]["Performance"];
            /** @description True when the active vault collects performance fees on the individual LP's withdrawal gain. */
            personalExitFees?: boolean;
            queuedProfit?: string;
            /** @description Account return after fees: current wallet and queued-share value plus earned withdrawals, less contributed capital. Unavailable for unknown share-transfer cost basis. Display only, never spendable cash. */
            userPerformance?: components["schemas"]["Performance"];
            valuation?: ({
                blockHash?: string;
                deficit: string;
                /** @description Personal exit fee already deducted from userAssets. */
                exitFeeAssets?: string;
                netAssets: string;
                /** @description Total expected payout for open positions at this valuation, using their funded collateral. */
                openBetsExpected: string;
                /** @enum {string} */
                status: "ready";
                valuedAt: number;
            } & {
                [key: string]: unknown;
            }) | {
                /**
                 * @description Availability context only; never authorizes a deposit or supplies a fallback value.
                 * @enum {string}
                 */
                code?: "settlement_pending" | "valuation_unavailable";
                reason: string;
                /** @enum {string} */
                status: "unavailable";
            };
            /** @description Last accepted onchain NAV plus LP flows, including the owner's exit fees. For queue sizing and minimum-payout review. */
            withdrawalReference?: {
                blockHash: string;
                /** @description Personal exit fee already deducted from userAssets. */
                exitFeeAssets?: string;
                feeShares: string;
                netAssets: string;
                /** @description Personal exit fee on the owner's escrowed shares at this NAV. */
                queuedExitFeeAssets?: string;
                /** @enum {string} */
                source: "last-accepted-nav";
                userAssets: string;
                valuedAt: string;
            } | null;
        } & {
            [key: string]: unknown;
        };
        VerifyRequest: {
            address: string;
            nonce: string;
            signature: string;
        };
        /** @enum {string} */
        ViewsSide: "above" | "below";
        WalletQuoteRequest: {
            id: string;
            request: unknown;
            stake: string;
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
    getHealth: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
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
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getAccount: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        positions?: ({
                            /** @description API-owned labels and unit for the accepted rolling definition, including settled and legacy lots. Response metadata only; signed quote and terms are unchanged. */
                            marketPresentation?: components["schemas"]["PositionMarketDisplay"] | null;
                        } & {
                            [key: string]: unknown;
                        })[];
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Missing or unlisted Origin, or no valid wallet session for it */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    streamAccount: {
        parameters: {
            query?: {
                /** @description With vault=false, include bounded same-block vault holdings and the fee-adjusted last-accepted NAV reference for display. Never a fresh execution valuation. A slow or unavailable reference remains null. */
                portfolio?: boolean;
                /** @description Set false for ordinary wallet/trade views to omit LP valuation work. All balances and authorization checks remain onchain. */
                vault?: boolean;
            };
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Shared account snapshot events. Includes chain cash, open positions, receipts and finality. Position remainingStake/remainingMaxPayout are integer collateral units; intent betId associates closes/refunds/settlements with their position (null for accept intents). Unknown reads emit unavailable; reconnect after five minutes. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/event-stream": string;
                };
            };
            /** @description Missing or unlisted Origin, or no valid wallet session for it */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    acknowledgeTradingRisk: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Acknowledgment saved */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        acknowledged: true;
                    };
                };
            };
            /** @description Valid wallet session and origin required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Storage unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getWalletAccount: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                address: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        positions?: ({
                            /** @description API-owned labels and unit for the accepted rolling definition, including settled and legacy lots. Response metadata only; signed quote and terms are unchanged. */
                            marketPresentation?: components["schemas"]["PositionMarketDisplay"] | null;
                        } & {
                            [key: string]: unknown;
                        })[];
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getWalletPayments: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                address: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        address: string;
                        blockNumber: number;
                        chainId: number;
                        /** @enum {string} */
                        finality: "finalized";
                        historyTruncated: boolean;
                        profit: {
                            /** @description Integer base units */
                            amount: string;
                            betId: string;
                            blockNumber: number;
                            logIndex: number;
                            transactionHash: string;
                        }[];
                        vault: {
                            /** @description Integer base units */
                            amount: string;
                            blockNumber: number;
                            /** @enum {string} */
                            kind: "paid" | "returned";
                            logIndex: number;
                            transactionHash: string;
                        }[];
                    };
                };
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getMarketVolume: {
        parameters: {
            query: {
                keys: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Latest complete scan; preserve previous totals when stale or metadata is unavailable */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Observed head timestamp in milliseconds */
                        asOf: number;
                        blockHash: string;
                        blockNumber: number;
                        chainId: number;
                        /** @enum {string} */
                        definition: "entry-and-exit-notional-v1";
                        items: {
                            key: string;
                            unavailableLegs: number;
                            /** @description Integer USDG base units */
                            volume: string;
                        }[];
                        /** @enum {string} */
                        status: "live" | "stale";
                        unassignedLegs: number;
                    };
                };
            };
            /** @description Invalid market keys */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Warming or unavailable; retain the last good total */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getQuoteNotionals: {
        parameters: {
            query: {
                ids: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Bounded quote metadata */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        definition: "entry-notional-v1";
                        items: {
                            id: string;
                            maxPayout?: string;
                            notional?: string;
                            product?: string;
                            stake?: string;
                            /** @enum {string} */
                            status: "ready" | "missing" | "unavailable";
                            termsHash?: string;
                        }[];
                    };
                };
            };
            /** @description Invalid ids or more than 32 ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Metadata unavailable; preserve the previous completed analytics snapshot */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getSettlementReasons: {
        parameters: {
            query: {
                ids: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Finalized terminal facts; not an execution signal or aggregate volume */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        chainId: number;
                        contract: string;
                        /** @enum {string} */
                        definition: "settlement-reason-v1";
                        items: {
                            blockHash?: string;
                            blockNumber?: number;
                            /** @enum {string} */
                            eventName?: "BetSettled" | "BetRefunded";
                            evidenceHash?: string;
                            id: string;
                            logIndex?: number;
                            /** @description Companion signed close in the same transaction. Its slice is not additional BetSettled volume. */
                            positionClosedEarlyLogIndex?: number;
                            /** @enum {string} */
                            reason?: "traderClose" | "liquidation" | "expiry" | "refund" | "void";
                            /** @enum {string} */
                            source?: "onchain" | "resolverEvidence";
                            /** @enum {string} */
                            status: "ready" | "missing" | "unavailable";
                            transactionHash?: string;
                        }[];
                    };
                };
            };
            /** @description Invalid ids or more than 32 ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Database unavailable; preserve the previous completed analytics snapshot */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    createAuthChallenge: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChallengeRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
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
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    logout: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Signed out */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Missing or unlisted Origin */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    verifyAuthChallenge: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VerifyRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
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
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getWalletSession: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The session's wallet and expiry */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Unix seconds */
                        expires: number;
                        /** @description Checksummed wallet address */
                        wallet: string;
                    };
                };
            };
            /** @description Missing, expired or unknown session, or an Origin that does not match it */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getBet: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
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
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getConfig: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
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
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getDee: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current state */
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
            /** @description Invalid command or plan, worded for the person */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wallet session required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dee is off, or not this person's run */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Command ID already used */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many commands */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    sendDeeCommand: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeeCommand"];
            };
        };
        responses: {
            /** @description Current state */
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
            /** @description Invalid command or plan, worded for the person */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wallet session required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dee is off, or not this person's run */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Command ID already used */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many commands */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    replayDeePlan: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeeReplayRequest"];
            };
        };
        responses: {
            /** @description Current state */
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
            /** @description Invalid command or plan, worded for the person */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wallet session required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dee is off, or not this person's run */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Command ID already used */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many commands */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listDeeRuns: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current state */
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
            /** @description Invalid command or plan, worded for the person */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wallet session required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dee is off, or not this person's run */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Command ID already used */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many commands */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listDeeRunEvents: {
        parameters: {
            query?: {
                /** @description Only events with a `seq` above this. */
                after?: number;
            };
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current state */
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
            /** @description Invalid command or plan, worded for the person */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wallet session required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dee is off, or not this person's run */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Command ID already used */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many commands */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listDeeRunTrades: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current state */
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
            /** @description Invalid command or plan, worded for the person */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wallet session required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dee is off, or not this person's run */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Command ID already used */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many commands */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    streamDee: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Server-sent events named `dee`. Each `data` line is JSON `{state, events}`: the person's Dee state and Dee's new log lines. A comment heartbeat arrives every 10 seconds. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/event-stream": string;
                };
            };
            /** @description Invalid command or plan, worded for the person */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wallet session required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dee is off, or not this person's run */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Command ID already used */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many commands */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listChainEvents: {
        parameters: {
            query?: {
                afterBlock?: number;
                afterLog?: number;
                /** @description Defaults to the active chain. */
                chainId?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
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
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listViewsFeed: {
        parameters: {
            query?: {
                /** @description With `match=meaning`, what the posts should be about (at most 160 characters). */
                about?: string;
                bangerz_only?: boolean;
                category?: "all" | "ct" | "tech" | "ai" | "finance" | "prediction_markets" | "personalities";
                forecast_mode?: "full" | "cached";
                limit?: number;
                /** @description `words` matches the text; `meaning` searches by meaning. */
                match?: "words" | "meaning";
                max_price?: number;
                min_forecast_views?: number;
                /** @description Only posts with a tradable 24-hour offer. Needs the default horizon and forecast mode, and no price or target filters. */
                offered_only?: boolean;
                offset?: number;
                price_target?: number;
                /** @description Search text, at most 160 characters. */
                q?: string;
                ready_only?: boolean;
                /** @description The `snapshot` from the first page, to page through the same ranking (24 hex characters). */
                snapshot?: string;
                sort?: "newest" | "views" | "volume" | "relevance" | "price_asc" | "price_desc";
                /** @description Forecast horizon in hours. */
                target_hours?: "24" | "48";
                target_views?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getAttentionBoard: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getAttentionHistory: {
        parameters: {
            query?: {
                days?: 1 | 7 | 30;
                /** @description An earlier index version, to read history for a lot bought on it. Only with `days` 7 or 30. */
                index?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getAttentionPosts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Counted post metadata and ranked Top voices. With contributionSince, indexPoints includes observed and carried contribution (up to 2 points); older projections include only capped current-day contribution (up to 1 point). mindsharePercent is the contribution as a two-decimal percentage of the topic's full index share. Representative postId links each leader to its counted post, including older posts that still contribute. Raw view counters, account IDs and normalization totals are not public. */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getMindshareBoard: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getAttentionBreakouts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getMindshareCategory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                key: "tech" | "pm";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getMindshareCategoryHistory: {
        parameters: {
            query?: {
                days?: 1 | 7 | 30;
            };
            header?: never;
            path: {
                key: "tech" | "pm";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getReachBoard: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getReachHistory: {
        parameters: {
            query?: {
                days?: 1 | 7 | 30;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listAttentionTopics: {
        parameters: {
            query?: {
                kind?: "projects" | "narratives";
                limit?: number;
                offset?: number;
                /** @description Search text, at most 80 characters. */
                q?: string;
                scope?: "active" | "reference";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getHouse: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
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
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listIndices: {
        parameters: {
            query: {
                products: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Available index documents and unavailable product IDs */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        asOf: number;
                        items: Record<string, never>[];
                        unavailable: string[];
                    };
                };
            };
            /** @description Invalid, repeated or excessive products */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getIndex: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                product: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Market metadata, source health and nullable index */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Relative return against a publication available at the prior-day comparison clock; null when insufficient or incompatible. Never a since-launch return. */
                        change24h?: components["schemas"]["MarketChange24h"] | null;
                        display?: components["schemas"]["MarketDisplay"];
                    } & {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getIndexChartHistory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                product: "ai-usage" | "ai-usage-twap";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Complete bounded replay, possibly empty; each point retains its original receipt clock and evidence hash. fetchedAt is the later reconstruction clock. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChartHistory"];
                };
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Reconstruction warming up or unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getIndexHistory: {
        parameters: {
            query?: {
                after?: number;
                /** @description Inclusive end in milliseconds; required with points. Window at most 31 days. */
                before?: number;
                /** @description false sends each reference publication's components as null, for charts, which never read them. Every other field is unchanged. */
                components?: boolean;
                /** @description Optional immutable source definition belonging to this product. Omit for the current default; accepted positions can explicitly retain their original history after a source switch. */
                definition?: string;
                limit?: number;
                /** @description Optional display-only sampling. Returns the complete bounded window in one response, retaining actual first/last/min/max publications per time bucket. sample describes the window; nextAfter is null. Raw pagination is unchanged when omitted. */
                points?: number;
                /** @description Optional hourly last-publication sampling with before and points. UTC buckets retain actual prices, receipt clocks and pre-sampling gap segments. At most eight days; points must fit every possible hour. */
                resolutionSeconds?: 3600;
            };
            header?: never;
            path: {
                product: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Bounded chronological page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsageHistory"];
                };
            };
            /** @description Invalid cursor or limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    submitIntent: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AcceptRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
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
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getIntent: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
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
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listMarkets: {
        parameters: {
            query?: {
                /** @example attention */
                category?: string;
                /** @description Opaque continuation; retain the same filters and page size. Expires after five minutes. Empty filtered pages can still have a nextCursor. */
                cursor?: string;
                limit?: number;
                /** @example solo */
                product?: string;
                q?: string;
                /**
                 * @description Optional registered listing variant from categories.sources.
                 * @example breakouts
                 */
                source?: string;
                /** @description perp is a query alias for directional; expiry is always explicit in settlement. */
                type?: "directional" | "prediction" | "perp";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Public indicative discovery; never a firm quote or trading authorization */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MarketPage"];
                };
            };
            /** @description Invalid filters, ID or cursor */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Snapshot expired/changed; restart pagination, or no current offered market */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Market data unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getMarket: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @example ai-usage:anthropic-openai */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Public indicative discovery; never a firm quote or trading authorization */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Market"];
                };
            };
            /** @description Invalid filters, ID or cursor */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Snapshot expired/changed; restart pagination, or no current offered market */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Market data unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listMarketCategories: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Public indicative discovery; never a firm quote or trading authorization */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MarketCategories"];
                };
            };
            /** @description Invalid filters, ID or cursor */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Snapshot expired/changed; restart pagination, or no current offered market */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Market data unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    closePosition: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CloseRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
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
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    createCloseQuote: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CloseQuoteRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CloseQuote"];
                };
            };
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    changeMargin: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MarginOrder"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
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
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    previewMargin: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MarginPreviewRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MarginPreview"];
                };
            };
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getPostForecasts: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Recorded views forecasts for one live post, oldest first: each row is the model's forecast as the social worker recorded it (24h views quantiles, current views and pricing inputs), at most one per ~15 minutes, kept 49 hours. Display only; read without inference and never used for quotes or settlement. */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getPostOutcomes: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Recorded outcomes and history; latest is the feed publisher's measured {views, capturedAt} or null, read without inference. Latest never replaces frozen observations or settlement evidence. */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getPostPeek: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listPostPeeks: {
        parameters: {
            query: {
                /** @description Comma-separated numeric X post IDs. */
                ids: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getLatestPostForecast: {
        parameters: {
            query?: {
                /** @description Include the full forecast curve and observation clocks. */
                details?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Numeric X post ID
                     * @example 2128854714234073096
                     */
                    tweet_id: string;
                };
            };
        };
        responses: {
            /** @description Existing social JSON response; missing observations remain null */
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
            /** @description Verified login required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Stale evidence or conditional write conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Retired virtual-credit feature */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Invalid input */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bounded request capacity reached */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Fresh computation unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getPostProbability: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @default gte
                     * @enum {string}
                     */
                    comparison?: "gt" | "gte" | "lt" | "lte";
                    /**
                     * @default views
                     * @enum {string}
                     */
                    metric?: "views" | "likes";
                    /**
                     * @description Post age in hours at which the threshold is checked.
                     * @default 24
                     * @enum {integer}
                     */
                    target_hours?: 6 | 12 | 24 | 36 | 48;
                    /** @example 100000 */
                    threshold: number;
                    /**
                     * @description Numeric X post ID
                     * @example 2128854714234073096
                     */
                    tweet_id: string;
                };
            };
        };
        responses: {
            /** @description The estimate, or why there is none */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    /**
                     * @example {
                     *       "status": "ready",
                     *       "tweet_id": "2128854714234073096",
                     *       "metric": "views",
                     *       "comparison": "gte",
                     *       "threshold": 100000,
                     *       "target_hours": 24,
                     *       "target_at": "2026-12-05T14:11:30+00:00",
                     *       "observed": 2377,
                     *       "median": 3606.07,
                     *       "range80": {
                     *         "lower": 3183.91,
                     *         "upper": 4531.74
                     *       },
                     *       "probability": {
                     *         "kind": "tail",
                     *         "value": 4.77e-7,
                     *         "lower": null,
                     *         "upper": null
                     *       },
                     *       "approximate": true,
                     *       "calibrated_event_probability": false,
                     *       "tail_extrapolated": true,
                     *       "method": "log_count_quantiles_with_monotone_horizons_v1",
                     *       "model_version": "history-author-20261113",
                     *       "forecast_id": "f0708f7ee377f290a77cfceca6b73f95",
                     *       "as_of": "2026-12-04T20:51:24.818719+00:00",
                     *       "issued_at": "2026-12-04T20:52:16.354376+00:00",
                     *       "input_snapshot_at": "2026-12-04T20:49:58+00:00",
                     *       "post_url": "https://defiance.so/post/?id=2128854714234073096",
                     *       "route": "history"
                     *     }
                     */
                    "application/json": {
                        [key: string]: unknown;
                    };
                };
            };
            /** @description Invalid request */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Forecasting briefly unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getProfileIdentity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Public identity */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicProfileIdentity"];
                };
            };
            /** @description Profile not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    createQuote: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WalletQuoteRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SignedQuote"];
                };
            };
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getQuote: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SignedQuote"];
                };
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getQuoteCapacity: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CapacityRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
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
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    closeRollingPosition: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UsageCloseRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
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
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    createRollingCloseQuote: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UsageCloseQuoteRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsageCloseQuote"];
                };
            };
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getRollingPosition: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Position status */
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
            /** @description Unknown lot or wrong owner */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Wallet session required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listRounds: {
        parameters: {
            query: {
                /** @description Recent rounds to consider. */
                limit?: number;
                /**
                 * @description A perp product, such as equity-nvda or exchange-anthropic.
                 * @example equity-nvda
                 */
                product: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Round state; status disabled when the market has no rounds enabled */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoundsPage"];
                };
            };
            /** @description Invalid limit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Unknown product, or rounds are not deployed */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getStandings: {
        parameters: {
            query?: {
                by?: components["schemas"]["StandingsBy"];
                /** @description day: the current UTC day; week: the current week from Monday 00:00 UTC; all: all time. Defaults to week. */
                period?: components["schemas"]["StandingsPeriod"];
                /** @description A profile id (X user ID or wallet username) whose row and chart line to include. */
                trader?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Ranked standings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Standings"];
                };
            };
            /** @description Invalid by, period or trader */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Standings unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getTrader: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Trader profile */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TraderProfile"];
                };
            };
            /** @description No profile has this id */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Standings unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getVault: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VaultSnapshot"];
                };
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getVaultHistory: {
        parameters: {
            query?: {
                range?: components["schemas"]["VaultHistoryRange"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VaultHistory"];
                };
            };
            /** @description Invalid range or unknown query parameter */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    createVaultQuote: {
        parameters: {
            query?: never;
            header: {
                /** @description One of the API's allowed origins, e.g. `https://defiance.so`. Must match the Origin the session was opened with. */
                Origin: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VaultQuoteRequest"];
            };
        };
        responses: {
            /** @description Accepted command or idempotent existing result */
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
            /** @description Invalid request or contract simulation rejected */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Provider token required */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Conflicting ID or risk limit */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Too many requests; retry after `Retry-After` seconds */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Dependency unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
}
