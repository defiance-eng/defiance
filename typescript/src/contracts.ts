export const HYPEREVM_CHAIN_ID = 999 as const;
export const ROBINHOOD_RETIRED_CHAIN_ID = 4663 as const;
export const USDC_DECIMALS = 6 as const;

export interface HyperEvmDeployment {
  readonly chainId: number;
  readonly contractsRevision: string;
  readonly collateral: `0x${string}`;
  readonly house: `0x${string}`;
  readonly houseImplementation: `0x${string}`;
  readonly houseDeploymentBlock: number;
  readonly vault: `0x${string}`;
  readonly vaultImplementation: `0x${string}`;
  readonly vaultDeploymentBlock: number;
  readonly redemptionQueue: `0x${string}`;
  readonly redemptionQueueImplementation: `0x${string}`;
  readonly redemptionQueueDeploymentBlock: number;
  readonly fundingForwarder: `0x${string}`;
  readonly fundingForwarderCodeHash: `0x${string}`;
  readonly governanceSafe: `0x${string}`;
}

export const HYPEREVM_DEPLOYMENT: HyperEvmDeployment = {
  chainId: HYPEREVM_CHAIN_ID,
  contractsRevision: '81661f1fe9b58032a31db3a48b7b5aa1d071f087',
  collateral: '0xb88339cb7199b77e23db6e890353e22632ba630f',
  house: '0xda71b520929bc057cc61b0180e9d2a1b7149f987',
  houseImplementation: '0x9da6abc02aeae97cd0869df1f84c2bf700517015',
  houseDeploymentBlock: 51949960,
  vault: '0xf2cc51e7e601769ee179bc0fe6e871112f8e780c',
  vaultImplementation: '0x2b5552c0f765ac142ca59cdc6eae17eed1e296a1',
  vaultDeploymentBlock: 51949967,
  redemptionQueue: '0xeec28ce6fc15b093064fc1962396bbd683c4e287',
  redemptionQueueImplementation: '0x82f570cfb4dae5234b2688b03b0c62f9e48e0161',
  redemptionQueueDeploymentBlock: 51949972,
  fundingForwarder: '0xEc49D6780521fB6dDf30D2Dfc8fbB1f5006ce5E9',
  fundingForwarderCodeHash: '0xe39dc0a37d72f4c5bce81d44c8393fe1a4b49d4a35d74d83ba5dce732b3ea716',
  governanceSafe: '0x73C333DD1DbC5EE34509747b7481C1363f3Ecf34',
} as const;

export const HYPEREVM_SIGNING_ROLES = {
  quote: '0x35b2a04864ee1258702f3184550890d647234e0e' as `0x${string}`,
  resolver: '0x41f1cec701991096d7153bc264c0fa289bbd3e57' as `0x${string}`,
  valuation: '0xe88b3e245c8fbba7071b61120ecaf2e9676507e1' as `0x${string}`,
} as const;

export interface Eip712Domain {
  readonly name: string;
  readonly version: string;
  readonly chainId: number;
  readonly verifyingContract: `0x${string}`;
}

export function defianceHouseDomain(
  verifyingContract: `0x${string}` = HYPEREVM_DEPLOYMENT.house,
  chainId: number = HYPEREVM_CHAIN_ID,
): Eip712Domain {
  return { name: 'DefianceHouse', version: '3', chainId, verifyingContract };
}

export function defianceVaultDomain(
  verifyingContract: `0x${string}` = HYPEREVM_DEPLOYMENT.vault,
  chainId: number = HYPEREVM_CHAIN_ID,
): Eip712Domain {
  return { name: 'DefianceVault', version: '2', chainId, verifyingContract };
}

export function defianceFundingForwarderDomain(
  verifyingContract: `0x${string}` = HYPEREVM_DEPLOYMENT.fundingForwarder,
  chainId: number = HYPEREVM_CHAIN_ID,
): Eip712Domain {
  return { name: 'Defiance Funding', version: '1', chainId, verifyingContract };
}

export function defianceRollingCloseDomain(
  verifyingContract: `0x${string}` = HYPEREVM_DEPLOYMENT.house,
  chainId: number = HYPEREVM_CHAIN_ID,
): Eip712Domain {
  return { name: 'DefianceRollingClose', version: '1', chainId, verifyingContract };
}

export function defianceNvdaCloseDomain(
  verifyingContract: `0x${string}` = HYPEREVM_DEPLOYMENT.house,
  chainId: number = HYPEREVM_CHAIN_ID,
): Eip712Domain {
  return { name: 'DefianceNvdaClose', version: '1', chainId, verifyingContract };
}

export const HOUSE_QUOTE_TYPES = {
  Quote: [
    { name: 'id', type: 'bytes32' },
    { name: 'user', type: 'address' },
    { name: 'marketId', type: 'bytes32' },
    { name: 'groupId', type: 'uint8' },
    { name: 'termsHash', type: 'bytes32' },
    { name: 'resolver', type: 'address' },
    { name: 'stake', type: 'uint256' },
    { name: 'maxPayout', type: 'uint256' },
    { name: 'entryFee', type: 'uint256' },
    { name: 'maxSettlementFee', type: 'uint256' },
    { name: 'acceptBefore', type: 'uint64' },
    { name: 'resolveAfter', type: 'uint64' },
    { name: 'refundAfter', type: 'uint64' },
    { name: 'nonce', type: 'uint256' },
  ],
} as const;

export const HOUSE_CLOSE_TYPES = {
  Close: [
    { name: 'id', type: 'bytes32' },
    { name: 'user', type: 'address' },
    { name: 'payout', type: 'uint256' },
    { name: 'settlementFee', type: 'uint256' },
    { name: 'evidenceHash', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint64' },
    { name: 'stakeToClose', type: 'uint256' },
    { name: 'requireImmediate', type: 'bool' },
  ],
} as const;

export const HOUSE_MARGIN_TYPES = {
  Margin: [
    { name: 'id', type: 'bytes32' },
    { name: 'user', type: 'address' },
    { name: 'beforeMargin', type: 'uint256' },
    { name: 'afterMargin', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;

export const HOUSE_RFQ_OFFER_TYPES = {
  RfqOffer: [
    { name: 'quote', type: 'Quote' },
    { name: 'taker', type: 'address' },
    { name: 'takerFee', type: 'uint256' },
  ],
  Quote: HOUSE_QUOTE_TYPES.Quote,
} as const;

export const ROLLING_CLOSE_TYPES = {
  UsageClose: [
    { name: 'quoteId', type: 'bytes32' },
    { name: 'betId', type: 'bytes32' },
    { name: 'user', type: 'address' },
    { name: 'termsHash', type: 'bytes32' },
    { name: 'payout', type: 'uint256' },
    { name: 'evidenceHash', type: 'bytes32' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;

export const NVDA_CLOSE_TYPES = {
  NvdaCloseIntent: [
    { name: 'id', type: 'bytes32' },
    { name: 'betId', type: 'bytes32' },
    { name: 'user', type: 'address' },
    { name: 'termsHash', type: 'bytes32' },
    { name: 'ruleHash', type: 'bytes32' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;

export const VAULT_QUOTE_TYPES = {
  VaultQuote: [
    { name: 'user', type: 'address' },
    { name: 'action', type: 'uint8' },
    { name: 'amount', type: 'uint256' },
    { name: 'minOut', type: 'uint256' },
    { name: 'netAssets', type: 'uint256' },
    { name: 'deficit', type: 'uint256' },
    { name: 'context', type: 'bytes32' },
    { name: 'stateHash', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;

export const FUNDING_DEPOSIT_INTENT_TYPES = {
  DepositIntent: [
    { name: 'wallet', type: 'address' },
    { name: 'house', type: 'address' },
    { name: 'executor', type: 'address' },
    { name: 'depositId', type: 'bytes32' },
    { name: 'balanceBefore', type: 'uint256' },
    { name: 'minAmount', type: 'uint256' },
    { name: 'maxAmount', type: 'uint256' },
    { name: 'deadline', type: 'uint48' },
  ],
} as const;

export const FUNDING_FORWARD_REQUEST_TYPES = {
  ForwardRequest: [
    { name: 'from', type: 'address' },
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'gas', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint48' },
    { name: 'data', type: 'bytes' },
  ],
} as const;

function numberToExactDecimal(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError(`Invalid non-negative USDC amount: ${amount}`);
  }
  const s = amount.toString().toLowerCase();
  if (!s.includes('e')) return s;
  const [mantissa, expRaw] = s.split('e');
  const exp = Number(expRaw);
  const [whole, frac = ''] = mantissa.split('.');
  const digits = whole + frac;
  const point = whole.length + exp;
  if (point <= 0) {
    return `0.${'0'.repeat(-point)}${digits}`;
  }
  if (point >= digits.length) {
    return `${digits}${'0'.repeat(point - digits.length)}`;
  }
  return `${digits.slice(0, point)}.${digits.slice(point)}`;
}

/**
 * Parse an exact non-negative USDC amount (e.g. "12.50" or 12.5) to a 6-decimal integer string ("12500000").
 * Never rounds: values with precision finer than 6 decimal places throw RangeError.
 */
export function parseUsdcUnits(amount: string | number): string {
  const raw = typeof amount === 'number' ? numberToExactDecimal(amount) : amount.trim();
  if (!/^\d+(?:\.\d+)?$/.test(raw)) {
    throw new RangeError(`Invalid non-negative USDC amount: ${raw}`);
  }
  const [whole, frac = ''] = raw.split('.');
  if (frac.length > USDC_DECIMALS && /[1-9]/.test(frac.slice(USDC_DECIMALS))) {
    throw new RangeError(`USDC amount exceeds ${USDC_DECIMALS} decimal places: ${raw}`);
  }
  const padded = (frac + '000000').slice(0, USDC_DECIMALS);
  const units = BigInt(whole) * 1_000_000n + BigInt(padded);
  return units.toString();
}

/** Format 6-decimal USDC base units (e.g. "12500000" or 12500000n) into a decimal string ("12.500000"). */
export function formatUsdcUnits(units: string | bigint, trimTrailingZeros = false): string {
  const value = typeof units === 'bigint' ? units : BigInt(units.trim());
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / 1_000_000n;
  let frac = (abs % 1_000_000n).toString().padStart(USDC_DECIMALS, '0');
  if (trimTrailingZeros) {
    frac = frac.replace(/0+$/, '');
  }
  const sign = negative ? '-' : '';
  return frac.length > 0 ? `${sign}${whole}.${frac}` : `${sign}${whole}`;
}
