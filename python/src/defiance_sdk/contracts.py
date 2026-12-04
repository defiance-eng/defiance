"""HyperEVM (chain 999) contract constants, EIP-712 domains/types, and exact USDC unit helpers."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
import math
import re
from typing import Any

HYPEREVM_CHAIN_ID = 999
ROBINHOOD_RETIRED_CHAIN_ID = 4663
USDC_DECIMALS = 6
_USDC_SCALE = 10**USDC_DECIMALS
_DECIMAL_RE = re.compile(r"^\d+(?:\.\d+)?$")


@dataclass(frozen=True, slots=True)
class HyperEvmDeployment:
    chain_id: int
    contracts_revision: str
    collateral: str
    house: str
    house_implementation: str
    house_deployment_block: int
    vault: str
    vault_implementation: str
    vault_deployment_block: int
    redemption_queue: str
    redemption_queue_implementation: str
    redemption_queue_deployment_block: int
    funding_forwarder: str
    funding_forwarder_code_hash: str
    governance_safe: str


HYPEREVM_DEPLOYMENT = HyperEvmDeployment(
    chain_id=HYPEREVM_CHAIN_ID,
    contracts_revision="81661f1fe9b58032a31db3a48b7b5aa1d071f087",
    collateral="0xb88339cb7199b77e23db6e890353e22632ba630f",
    house="0xda71b520929bc057cc61b0180e9d2a1b7149f987",
    house_implementation="0x9da6abc02aeae97cd0869df1f84c2bf700517015",
    house_deployment_block=51949960,
    vault="0xf2cc51e7e601769ee179bc0fe6e871112f8e780c",
    vault_implementation="0x2b5552c0f765ac142ca59cdc6eae17eed1e296a1",
    vault_deployment_block=51949967,
    redemption_queue="0xeec28ce6fc15b093064fc1962396bbd683c4e287",
    redemption_queue_implementation="0x82f570cfb4dae5234b2688b03b0c62f9e48e0161",
    redemption_queue_deployment_block=51949972,
    funding_forwarder="0xEc49D6780521fB6dDf30D2Dfc8fbB1f5006ce5E9",
    funding_forwarder_code_hash="0xe39dc0a37d72f4c5bce81d44c8393fe1a4b49d4a35d74d83ba5dce732b3ea716",
    governance_safe="0x73C333DD1DbC5EE34509747b7481C1363f3Ecf34",
)

HYPEREVM_SIGNING_ROLES: dict[str, str] = {
    "quote": "0x35b2a04864ee1258702f3184550890d647234e0e",
    "resolver": "0x41f1cec701991096d7153bc264c0fa289bbd3e57",
    "valuation": "0xe88b3e245c8fbba7071b61120ecaf2e9676507e1",
}


def defiance_house_domain(
    verifying_contract: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "name": "DefianceHouse",
        "version": "3",
        "chainId": chain_id,
        "verifyingContract": verifying_contract,
    }


def defiance_vault_domain(
    verifying_contract: str = HYPEREVM_DEPLOYMENT.vault,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "name": "DefianceVault",
        "version": "2",
        "chainId": chain_id,
        "verifyingContract": verifying_contract,
    }


def defiance_funding_forwarder_domain(
    verifying_contract: str = HYPEREVM_DEPLOYMENT.funding_forwarder,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "name": "Defiance Funding",
        "version": "1",
        "chainId": chain_id,
        "verifyingContract": verifying_contract,
    }


def defiance_rolling_close_domain(
    verifying_contract: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "name": "DefianceRollingClose",
        "version": "1",
        "chainId": chain_id,
        "verifyingContract": verifying_contract,
    }


def defiance_nvda_close_domain(
    verifying_contract: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "name": "DefianceNvdaClose",
        "version": "1",
        "chainId": chain_id,
        "verifyingContract": verifying_contract,
    }


HOUSE_QUOTE_TYPES: dict[str, list[dict[str, str]]] = {
    "Quote": [
        {"name": "id", "type": "bytes32"},
        {"name": "user", "type": "address"},
        {"name": "marketId", "type": "bytes32"},
        {"name": "groupId", "type": "uint8"},
        {"name": "termsHash", "type": "bytes32"},
        {"name": "resolver", "type": "address"},
        {"name": "stake", "type": "uint256"},
        {"name": "maxPayout", "type": "uint256"},
        {"name": "entryFee", "type": "uint256"},
        {"name": "maxSettlementFee", "type": "uint256"},
        {"name": "acceptBefore", "type": "uint64"},
        {"name": "resolveAfter", "type": "uint64"},
        {"name": "refundAfter", "type": "uint64"},
        {"name": "nonce", "type": "uint256"},
    ]
}

HOUSE_CLOSE_TYPES: dict[str, list[dict[str, str]]] = {
    "Close": [
        {"name": "id", "type": "bytes32"},
        {"name": "user", "type": "address"},
        {"name": "payout", "type": "uint256"},
        {"name": "settlementFee", "type": "uint256"},
        {"name": "evidenceHash", "type": "bytes32"},
        {"name": "nonce", "type": "uint256"},
        {"name": "deadline", "type": "uint64"},
        {"name": "stakeToClose", "type": "uint256"},
        {"name": "requireImmediate", "type": "bool"},
    ]
}

HOUSE_MARGIN_TYPES: dict[str, list[dict[str, str]]] = {
    "Margin": [
        {"name": "id", "type": "bytes32"},
        {"name": "user", "type": "address"},
        {"name": "beforeMargin", "type": "uint256"},
        {"name": "afterMargin", "type": "uint256"},
        {"name": "nonce", "type": "uint256"},
        {"name": "deadline", "type": "uint64"},
    ]
}

HOUSE_RFQ_OFFER_TYPES: dict[str, list[dict[str, str]]] = {
    "RfqOffer": [
        {"name": "quote", "type": "Quote"},
        {"name": "taker", "type": "address"},
        {"name": "takerFee", "type": "uint256"},
    ],
    "Quote": HOUSE_QUOTE_TYPES["Quote"],
}

ROLLING_CLOSE_TYPES: dict[str, list[dict[str, str]]] = {
    "UsageClose": [
        {"name": "quoteId", "type": "bytes32"},
        {"name": "betId", "type": "bytes32"},
        {"name": "user", "type": "address"},
        {"name": "termsHash", "type": "bytes32"},
        {"name": "payout", "type": "uint256"},
        {"name": "evidenceHash", "type": "bytes32"},
        {"name": "deadline", "type": "uint64"},
    ]
}

NVDA_CLOSE_INTENT_TYPES: dict[str, list[dict[str, str]]] = {
    "NvdaCloseIntent": [
        {"name": "id", "type": "bytes32"},
        {"name": "betId", "type": "bytes32"},
        {"name": "user", "type": "address"},
        {"name": "termsHash", "type": "bytes32"},
        {"name": "ruleHash", "type": "bytes32"},
        {"name": "deadline", "type": "uint64"},
    ]
}

VAULT_QUOTE_TYPES: dict[str, list[dict[str, str]]] = {
    "VaultQuote": [
        {"name": "user", "type": "address"},
        {"name": "action", "type": "uint8"},
        {"name": "amount", "type": "uint256"},
        {"name": "minOut", "type": "uint256"},
        {"name": "netAssets", "type": "uint256"},
        {"name": "deficit", "type": "uint256"},
        {"name": "context", "type": "bytes32"},
        {"name": "stateHash", "type": "bytes32"},
        {"name": "nonce", "type": "uint256"},
        {"name": "deadline", "type": "uint64"},
    ]
}

FUNDING_DEPOSIT_INTENT_TYPES: dict[str, list[dict[str, str]]] = {
    "DepositIntent": [
        {"name": "wallet", "type": "address"},
        {"name": "house", "type": "address"},
        {"name": "executor", "type": "address"},
        {"name": "depositId", "type": "bytes32"},
        {"name": "balanceBefore", "type": "uint256"},
        {"name": "minAmount", "type": "uint256"},
        {"name": "maxAmount", "type": "uint256"},
        {"name": "deadline", "type": "uint48"},
    ]
}

FUNDING_FORWARD_REQUEST_TYPES: dict[str, list[dict[str, str]]] = {
    "ForwardRequest": [
        {"name": "from", "type": "address"},
        {"name": "to", "type": "address"},
        {"name": "value", "type": "uint256"},
        {"name": "gas", "type": "uint256"},
        {"name": "nonce", "type": "uint256"},
        {"name": "deadline", "type": "uint48"},
        {"name": "data", "type": "bytes"},
    ]
}


def _decimal_to_usdc_units(dec: Decimal, original: Any) -> str:
    tup = dec.as_tuple()
    if tup.sign != 0 or not isinstance(tup.exponent, int):
        raise ValueError(f"Invalid non-negative USDC amount: {original!r}")
    # Pure integer arithmetic on (digits, exponent) — unaffected by decimal.getcontext().prec
    raw_int = 0
    for d in tup.digits:
        raw_int = raw_int * 10 + d
    shift = tup.exponent + USDC_DECIMALS
    if shift >= 0:
        return str(raw_int * (10**shift))
    divisor = 10 ** (-shift)
    quotient, remainder = divmod(raw_int, divisor)
    if remainder != 0:
        raise ValueError(f"USDC amount exceeds {USDC_DECIMALS} decimal places: {original!r}")
    return str(quotient)


def parse_usdc_units(amount: str | int | float | Decimal) -> str:
    """Convert an exact non-negative USDC amount to a 6-decimal integer string.

    Never rounds and is independent of Decimal context precision: values with
    non-zero digits beyond 6 decimal places raise ValueError.
    """
    if isinstance(amount, bool):
        raise ValueError(f"Invalid non-negative USDC amount: {amount!r}")
    if isinstance(amount, int):
        if amount < 0:
            raise ValueError(f"Invalid non-negative USDC amount: {amount}")
        return str(amount * _USDC_SCALE)
    if isinstance(amount, float):
        if not math.isfinite(amount) or amount < 0:
            raise ValueError(f"Invalid non-negative USDC amount: {amount}")
        return _decimal_to_usdc_units(Decimal(str(amount)), amount)
    if isinstance(amount, Decimal):
        if not amount.is_finite() or amount < 0:
            raise ValueError(f"Invalid non-negative USDC amount: {amount}")
        return _decimal_to_usdc_units(amount, amount)
    if isinstance(amount, str):
        raw = amount.strip()
        if not _DECIMAL_RE.match(raw):
            raise ValueError(f"Invalid non-negative USDC amount: {raw!r}")
        whole_str, _, frac_str = raw.partition(".")
        if len(frac_str) > USDC_DECIMALS and any(ch != "0" for ch in frac_str[USDC_DECIMALS:]):
            raise ValueError(f"USDC amount exceeds {USDC_DECIMALS} decimal places: {raw!r}")
        padded_frac = (frac_str + "000000")[:USDC_DECIMALS]
        return str(int(whole_str) * _USDC_SCALE + int(padded_frac))
    raise TypeError(f"Unsupported USDC amount type: {type(amount).__name__}")


def format_usdc_units(units: str | int, *, trim_trailing_zeros: bool = False) -> str:
    """Format 6-decimal USDC base units into a decimal string."""
    if isinstance(units, bool):
        raise ValueError(f"Invalid USDC units: {units!r}")
    if isinstance(units, int):
        value = units
    elif isinstance(units, str):
        raw = units.strip()
        if not re.match(r"^-?\d+$", raw):
            raise ValueError(f"Invalid integer USDC units: {raw!r}")
        value = int(raw)
    else:
        raise TypeError(f"Unsupported USDC units type: {type(units).__name__}")

    negative = value < 0
    abs_val = -value if negative else value
    whole, rem = divmod(abs_val, _USDC_SCALE)
    frac = f"{rem:0{USDC_DECIMALS}d}"
    if trim_trailing_zeros:
        frac = frac.rstrip("0")
    sign = "-" if negative else ""
    return f"{sign}{whole}.{frac}" if frac else f"{sign}{whole}"
