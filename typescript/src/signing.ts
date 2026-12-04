import { DefianceClient, STUDIO_URL, type WalletSession } from './client.js';
import {
  defianceFundingForwarderDomain,
  defianceHouseDomain,
  defianceNvdaCloseDomain,
  defianceRollingCloseDomain,
  defianceVaultDomain,
  FUNDING_DEPOSIT_INTENT_TYPES,
  FUNDING_FORWARD_REQUEST_TYPES,
  HOUSE_CLOSE_TYPES,
  HOUSE_MARGIN_TYPES,
  HOUSE_QUOTE_TYPES,
  NVDA_CLOSE_TYPES,
  ROLLING_CLOSE_TYPES,
  VAULT_QUOTE_TYPES,
  type Eip712Domain,
} from './contracts.js';

export type HexString = `0x${string}`;
export type UintLike = string | number | bigint;

export interface Eip712TypedData<
  TTypes extends Record<string, readonly { readonly name: string; readonly type: string }[]>,
  TPrimaryType extends keyof TTypes & string,
  TMessage extends Record<string, unknown>,
> {
  readonly domain: Eip712Domain;
  readonly types: TTypes;
  readonly primaryType: TPrimaryType;
  readonly message: TMessage;
}

/** Adapt your wallet's message and typed-data callbacks to these signatures. */
export interface WalletSigner {
  readonly address: HexString;
  signMessage(message: string): Promise<HexString>;
  signTypedData?<
    TTypes extends Record<string, readonly { readonly name: string; readonly type: string }[]>,
    TPrimaryType extends keyof TTypes & string,
    TMessage extends Record<string, unknown>,
  >(typedData: Eip712TypedData<TTypes, TPrimaryType, TMessage>): Promise<HexString>;
}

export interface HouseQuoteInput {
  id: HexString;
  user: HexString;
  marketId: HexString;
  groupId: number;
  termsHash: HexString;
  resolver: HexString;
  stake: UintLike;
  maxPayout: UintLike;
  entryFee: UintLike;
  maxSettlementFee: UintLike;
  acceptBefore: UintLike;
  resolveAfter: UintLike;
  refundAfter: UintLike;
  nonce: UintLike;
}

export interface HouseCloseInput {
  id: HexString;
  user: HexString;
  payout: UintLike;
  settlementFee: UintLike;
  evidenceHash: HexString;
  nonce: UintLike;
  deadline: UintLike;
  stakeToClose: UintLike;
  requireImmediate: boolean;
}

export interface HouseMarginInput {
  id: HexString;
  user: HexString;
  beforeMargin: UintLike;
  afterMargin: UintLike;
  nonce: UintLike;
  deadline: UintLike;
}

export interface RollingCloseInput {
  quoteId: HexString;
  betId: HexString;
  user: HexString;
  termsHash: HexString;
  payout: UintLike;
  evidenceHash: HexString;
  deadline: UintLike;
}

export interface NvdaCloseInput {
  id: HexString;
  betId: HexString;
  user: HexString;
  termsHash: HexString;
  /** Commitment to the execution rules from the API's typed data. */
  ruleHash: HexString;
  deadline: UintLike;
}

export type VaultActionCode = 0 | 1 | 2 | 3;

export interface VaultQuoteInput {
  user: HexString;
  action: VaultActionCode;
  amount: UintLike;
  minOut: UintLike;
  netAssets: UintLike;
  deficit: UintLike;
  context: HexString;
  stateHash: HexString;
  nonce: UintLike;
  deadline: UintLike;
}

export interface FundingDepositIntentInput {
  wallet: HexString;
  house: HexString;
  executor: HexString;
  depositId: HexString;
  balanceBefore: UintLike;
  minAmount: UintLike;
  maxAmount: UintLike;
  deadline: UintLike;
}

export interface FundingForwardRequestInput {
  from: HexString;
  to: HexString;
  value: UintLike;
  gas: UintLike;
  nonce: UintLike;
  deadline: UintLike;
  data: HexString;
}

function toBigInt(value: UintLike): bigint {
  if (typeof value === 'bigint') {
    if (value < 0n) throw new RangeError(`Expected a non-negative integer, got ${value}`);
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`Expected non-negative safe integer, got ${value}`);
    }
    return BigInt(value);
  }
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new RangeError(`Expected non-negative decimal integer string, got ${value}`);
  }
  return BigInt(trimmed);
}

function toUint8(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > 255) {
    throw new RangeError(`Expected uint8 for ${label}, got ${value}`);
  }
  return value;
}

export function buildHouseQuoteTypedData(
  quote: HouseQuoteInput,
  domain: Eip712Domain = defianceHouseDomain(),
) {
  return {
    domain,
    types: HOUSE_QUOTE_TYPES,
    primaryType: 'Quote' as const,
    message: {
      id: quote.id,
      user: quote.user,
      marketId: quote.marketId,
      groupId: toUint8(quote.groupId, 'groupId'),
      termsHash: quote.termsHash,
      resolver: quote.resolver,
      stake: toBigInt(quote.stake),
      maxPayout: toBigInt(quote.maxPayout),
      entryFee: toBigInt(quote.entryFee),
      maxSettlementFee: toBigInt(quote.maxSettlementFee),
      acceptBefore: toBigInt(quote.acceptBefore),
      resolveAfter: toBigInt(quote.resolveAfter),
      refundAfter: toBigInt(quote.refundAfter),
      nonce: toBigInt(quote.nonce),
    },
  };
}

export function buildHouseCloseTypedData(
  close: HouseCloseInput,
  domain: Eip712Domain = defianceHouseDomain(),
) {
  return {
    domain,
    types: HOUSE_CLOSE_TYPES,
    primaryType: 'Close' as const,
    message: {
      id: close.id,
      user: close.user,
      payout: toBigInt(close.payout),
      settlementFee: toBigInt(close.settlementFee),
      evidenceHash: close.evidenceHash,
      nonce: toBigInt(close.nonce),
      deadline: toBigInt(close.deadline),
      stakeToClose: toBigInt(close.stakeToClose),
      requireImmediate: close.requireImmediate,
    },
  };
}

export function buildHouseMarginTypedData(
  margin: HouseMarginInput,
  domain: Eip712Domain = defianceHouseDomain(),
) {
  return {
    domain,
    types: HOUSE_MARGIN_TYPES,
    primaryType: 'Margin' as const,
    message: {
      id: margin.id,
      user: margin.user,
      beforeMargin: toBigInt(margin.beforeMargin),
      afterMargin: toBigInt(margin.afterMargin),
      nonce: toBigInt(margin.nonce),
      deadline: toBigInt(margin.deadline),
    },
  };
}

export function buildRollingCloseTypedData(
  close: RollingCloseInput,
  domain: Eip712Domain = defianceRollingCloseDomain(),
) {
  return {
    domain,
    types: ROLLING_CLOSE_TYPES,
    primaryType: 'UsageClose' as const,
    message: {
      quoteId: close.quoteId,
      betId: close.betId,
      user: close.user,
      termsHash: close.termsHash,
      payout: toBigInt(close.payout),
      evidenceHash: close.evidenceHash,
      deadline: toBigInt(close.deadline),
    },
  };
}

export function buildNvdaCloseTypedData(
  close: NvdaCloseInput,
  domain: Eip712Domain = defianceNvdaCloseDomain(),
) {
  return {
    domain,
    types: NVDA_CLOSE_TYPES,
    primaryType: 'NvdaCloseIntent' as const,
    message: {
      id: close.id,
      betId: close.betId,
      user: close.user,
      termsHash: close.termsHash,
      ruleHash: close.ruleHash,
      deadline: toBigInt(close.deadline),
    },
  };
}

/**
 * Builds the `DefianceVault` v2 `VaultQuote` typed-data structure for verification or testing.
 * Note: in production, Defiance's `valuationSigner` signs `VaultQuote`; LPs submit the
 * API-returned `{ quote, signature }` on-chain rather than signing `VaultQuote` themselves.
 */
export function buildVaultQuoteTypedData(
  vaultQuote: VaultQuoteInput,
  domain: Eip712Domain = defianceVaultDomain(),
) {
  return {
    domain,
    types: VAULT_QUOTE_TYPES,
    primaryType: 'VaultQuote' as const,
    message: {
      user: vaultQuote.user,
      action: toUint8(vaultQuote.action, 'action') as VaultActionCode,
      amount: toBigInt(vaultQuote.amount),
      minOut: toBigInt(vaultQuote.minOut),
      netAssets: toBigInt(vaultQuote.netAssets),
      deficit: toBigInt(vaultQuote.deficit),
      context: vaultQuote.context,
      stateHash: vaultQuote.stateHash,
      nonce: toBigInt(vaultQuote.nonce),
      deadline: toBigInt(vaultQuote.deadline),
    },
  };
}

export function buildFundingDepositIntentTypedData(
  intent: FundingDepositIntentInput,
  domain: Eip712Domain = defianceFundingForwarderDomain(),
) {
  return {
    domain,
    types: FUNDING_DEPOSIT_INTENT_TYPES,
    primaryType: 'DepositIntent' as const,
    message: {
      wallet: intent.wallet,
      house: intent.house,
      executor: intent.executor,
      depositId: intent.depositId,
      balanceBefore: toBigInt(intent.balanceBefore),
      minAmount: toBigInt(intent.minAmount),
      maxAmount: toBigInt(intent.maxAmount),
      deadline: toBigInt(intent.deadline),
    },
  };
}

export function buildFundingForwardRequestTypedData(
  request: FundingForwardRequestInput,
  domain: Eip712Domain = defianceFundingForwarderDomain(),
) {
  return {
    domain,
    types: FUNDING_FORWARD_REQUEST_TYPES,
    primaryType: 'ForwardRequest' as const,
    message: {
      from: request.from,
      to: request.to,
      value: toBigInt(request.value),
      gas: toBigInt(request.gas),
      nonce: toBigInt(request.nonce),
      deadline: toBigInt(request.deadline),
      data: request.data,
    },
  };
}

function requireTypedSigner(signer: WalletSigner): NonNullable<WalletSigner['signTypedData']> {
  if (!signer.signTypedData) {
    throw new Error('WalletSigner does not implement signTypedData');
  }
  return signer.signTypedData.bind(signer);
}

export async function signHouseQuote(
  signer: WalletSigner,
  quote: HouseQuoteInput,
  domain: Eip712Domain = defianceHouseDomain(),
): Promise<HexString> {
  return requireTypedSigner(signer)(buildHouseQuoteTypedData(quote, domain));
}

export async function signHouseClose(
  signer: WalletSigner,
  close: HouseCloseInput,
  domain: Eip712Domain = defianceHouseDomain(),
): Promise<HexString> {
  return requireTypedSigner(signer)(buildHouseCloseTypedData(close, domain));
}

export async function signHouseMargin(
  signer: WalletSigner,
  margin: HouseMarginInput,
  domain: Eip712Domain = defianceHouseDomain(),
): Promise<HexString> {
  return requireTypedSigner(signer)(buildHouseMarginTypedData(margin, domain));
}

export async function signRollingClose(
  signer: WalletSigner,
  close: RollingCloseInput,
  domain: Eip712Domain = defianceRollingCloseDomain(),
): Promise<HexString> {
  return requireTypedSigner(signer)(buildRollingCloseTypedData(close, domain));
}

export async function signNvdaClose(
  signer: WalletSigner,
  close: NvdaCloseInput,
  domain: Eip712Domain = defianceNvdaCloseDomain(),
): Promise<HexString> {
  return requireTypedSigner(signer)(buildNvdaCloseTypedData(close, domain));
}

/**
 * Sign an exact `typedData` object returned by Defiance Core (`/v1/quotes`, `/v1/positions/close-quotes`,
 * `/v1/rolling/close-quotes`, `/v1/positions/margin-preview`) without rebuilding the domain client-side.
 */
export async function signApiTypedData<
  TTypes extends Record<string, readonly { readonly name: string; readonly type: string }[]>,
  TPrimaryType extends keyof TTypes & string,
  TMessage extends Record<string, unknown>,
>(
  signer: WalletSigner,
  typedData: Eip712TypedData<TTypes, TPrimaryType, TMessage>,
): Promise<HexString> {
  return requireTypedSigner(signer)(typedData);
}

export async function signFundingDepositIntent(
  signer: WalletSigner,
  intent: FundingDepositIntentInput,
  domain: Eip712Domain = defianceFundingForwarderDomain(),
): Promise<HexString> {
  return requireTypedSigner(signer)(buildFundingDepositIntentTypedData(intent, domain));
}

export async function signFundingForwardRequest(
  signer: WalletSigner,
  request: FundingForwardRequestInput,
  domain: Eip712Domain = defianceFundingForwarderDomain(),
): Promise<HexString> {
  return requireTypedSigner(signer)(buildFundingForwardRequestTypedData(request, domain));
}

export type WalletSessionResult = WalletSession;

/** Complete the Core EIP-191 wallet challenge -> verify flow for a given allowed Origin. */
export async function authenticateWithWallet(
  signer: WalletSigner,
  options: {
    coreBaseUrl?: string;
    origin?: string;
    fetch?: typeof globalThis.fetch;
  } = {},
): Promise<WalletSessionResult> {
  const client = new DefianceClient({
    coreUrl: options.coreBaseUrl,
    origin: options.origin ?? STUDIO_URL,
    fetch: options.fetch,
  });
  const challenge = await client.auth.challenge(signer.address);
  const signature = await signer.signMessage(challenge.message);
  return client.auth.verify(signer.address, challenge.nonce, signature);
}

/**
 * Returns a reusable `TokenSource` callback for `new DefianceClient({ walletSession })`
 * that lazily opens a wallet session, caches it in memory, deduplicates concurrent logins,
 * and renews it automatically before expiry.
 */
export function createWalletSessionManager(
  signer: WalletSigner,
  options: {
    coreBaseUrl?: string;
    origin?: string;
    fetch?: typeof globalThis.fetch;
    /** Renew this many seconds before session expiry (default: 60). */
    renewBufferSeconds?: number;
    nowSeconds?: () => number;
  } = {},
): () => Promise<HexString> {
  const renewBuffer = options.renewBufferSeconds ?? 60;
  const now = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));
  let cached: WalletSessionResult | null = null;
  let pending: Promise<WalletSessionResult> | null = null;

  return async () => {
    if (cached && cached.expires - renewBuffer > now()) {
      return cached.token;
    }
    if (!pending) {
      pending = authenticateWithWallet(signer, options)
        .then((session) => {
          cached = session;
          return session;
        })
        .finally(() => {
          pending = null;
        });
    }
    return (await pending).token;
  };
}
