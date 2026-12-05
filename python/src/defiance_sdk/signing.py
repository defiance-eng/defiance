"""EIP-191 wallet authentication and EIP-712 typed-data builders/signers for Defiance on HyperEVM."""
from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Mapping
import threading
import time
from typing import TYPE_CHECKING, Any

from .contracts import (
    FUNDING_DEPOSIT_INTENT_TYPES,
    FUNDING_FORWARD_REQUEST_TYPES,
    HOUSE_CLOSE_TYPES,
    HOUSE_MARGIN_TYPES,
    HOUSE_QUOTE_TYPES,
    HYPEREVM_CHAIN_ID,
    HYPEREVM_DEPLOYMENT,
    NVDA_CLOSE_INTENT_TYPES,
    ROLLING_CLOSE_TYPES,
    defiance_funding_forwarder_domain,
    defiance_house_domain,
    defiance_nvda_close_domain,
    defiance_rolling_close_domain,
)

if TYPE_CHECKING:
    from .client import AsyncDefianceClient, DefianceClient, WalletSession

_EIP712_DOMAIN_FIELD_TYPES: tuple[tuple[str, str], ...] = (
    ("name", "string"),
    ("version", "string"),
    ("chainId", "uint256"),
    ("verifyingContract", "address"),
    ("salt", "bytes32"),
)


def _to_uint(value: int | str, *, max_bits: int = 256, field_name: str = "value") -> int:
    if isinstance(value, bool):
        raise ValueError(f"Invalid unsigned integer for {field_name}: {value!r}")
    if isinstance(value, int):
        parsed = value
    elif isinstance(value, str):
        raw = value.strip()
        if not raw or not raw.isdigit():
            raise ValueError(f"Invalid unsigned integer for {field_name}: {value!r}")
        parsed = int(raw, 10)
    else:
        raise TypeError(f"Expected int or decimal string for {field_name}, got {type(value).__name__}")
    max_val = (1 << max_bits) - 1
    if parsed < 0 or parsed > max_val:
        raise ValueError(f"{field_name} out of range for uint{max_bits}: {parsed}")
    return parsed


def build_house_quote_typed_data(
    quote: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "domain": defiance_house_domain(house_address, chain_id),
        "primaryType": "Quote",
        "types": HOUSE_QUOTE_TYPES,
        "message": {
            "id": quote["id"],
            "user": quote["user"],
            "marketId": quote["marketId"],
            "groupId": _to_uint(quote["groupId"], max_bits=8, field_name="groupId"),
            "termsHash": quote["termsHash"],
            "resolver": quote["resolver"],
            "stake": _to_uint(quote["stake"], field_name="stake"),
            "maxPayout": _to_uint(quote["maxPayout"], field_name="maxPayout"),
            "entryFee": _to_uint(quote["entryFee"], field_name="entryFee"),
            "maxSettlementFee": _to_uint(quote["maxSettlementFee"], field_name="maxSettlementFee"),
            "acceptBefore": _to_uint(quote["acceptBefore"], max_bits=64, field_name="acceptBefore"),
            "resolveAfter": _to_uint(quote["resolveAfter"], max_bits=64, field_name="resolveAfter"),
            "refundAfter": _to_uint(quote["refundAfter"], max_bits=64, field_name="refundAfter"),
            "nonce": _to_uint(quote["nonce"], field_name="nonce"),
        },
    }


def build_house_close_typed_data(
    close: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    require_immediate = close["requireImmediate"]
    if not isinstance(require_immediate, bool):
        raise TypeError(
            f"requireImmediate must be a bool, got {type(require_immediate).__name__}: {require_immediate!r}"
        )
    return {
        "domain": defiance_house_domain(house_address, chain_id),
        "primaryType": "Close",
        "types": HOUSE_CLOSE_TYPES,
        "message": {
            "id": close["id"],
            "user": close["user"],
            "payout": _to_uint(close["payout"], field_name="payout"),
            "settlementFee": _to_uint(close["settlementFee"], field_name="settlementFee"),
            "evidenceHash": close["evidenceHash"],
            "nonce": _to_uint(close["nonce"], field_name="nonce"),
            "deadline": _to_uint(close["deadline"], max_bits=64, field_name="deadline"),
            "stakeToClose": _to_uint(close["stakeToClose"], field_name="stakeToClose"),
            "requireImmediate": require_immediate,
        },
    }


def build_house_margin_typed_data(
    margin: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "domain": defiance_house_domain(house_address, chain_id),
        "primaryType": "Margin",
        "types": HOUSE_MARGIN_TYPES,
        "message": {
            "id": margin["id"],
            "user": margin["user"],
            "beforeMargin": _to_uint(margin["beforeMargin"], field_name="beforeMargin"),
            "afterMargin": _to_uint(margin["afterMargin"], field_name="afterMargin"),
            "nonce": _to_uint(margin["nonce"], field_name="nonce"),
            "deadline": _to_uint(margin["deadline"], max_bits=64, field_name="deadline"),
        },
    }


def build_rolling_close_typed_data(
    usage_close: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "domain": defiance_rolling_close_domain(house_address, chain_id),
        "primaryType": "UsageClose",
        "types": ROLLING_CLOSE_TYPES,
        "message": {
            "quoteId": usage_close["quoteId"],
            "betId": usage_close["betId"],
            "user": usage_close["user"],
            "termsHash": usage_close["termsHash"],
            "payout": _to_uint(usage_close["payout"], field_name="payout"),
            "evidenceHash": usage_close["evidenceHash"],
            "deadline": _to_uint(usage_close["deadline"], max_bits=64, field_name="deadline"),
        },
    }


def build_nvda_close_typed_data(
    intent: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "domain": defiance_nvda_close_domain(house_address, chain_id),
        "primaryType": "NvdaCloseIntent",
        "types": NVDA_CLOSE_INTENT_TYPES,
        "message": {
            "id": intent["id"],
            "betId": intent["betId"],
            "user": intent["user"],
            "termsHash": intent["termsHash"],
            "ruleHash": intent["ruleHash"],
            "deadline": _to_uint(intent["deadline"], max_bits=64, field_name="deadline"),
        },
    }


def build_funding_deposit_intent_typed_data(
    intent: Mapping[str, Any],
    *,
    forwarder_address: str = HYPEREVM_DEPLOYMENT.funding_forwarder,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "domain": defiance_funding_forwarder_domain(forwarder_address, chain_id),
        "primaryType": "DepositIntent",
        "types": FUNDING_DEPOSIT_INTENT_TYPES,
        "message": {
            "wallet": intent["wallet"],
            "house": intent["house"],
            "executor": intent["executor"],
            "depositId": intent["depositId"],
            "balanceBefore": _to_uint(intent["balanceBefore"], field_name="balanceBefore"),
            "minAmount": _to_uint(intent["minAmount"], field_name="minAmount"),
            "maxAmount": _to_uint(intent["maxAmount"], field_name="maxAmount"),
            "deadline": _to_uint(intent["deadline"], max_bits=48, field_name="deadline"),
        },
    }


def build_funding_forward_request_typed_data(
    request: Mapping[str, Any],
    *,
    forwarder_address: str = HYPEREVM_DEPLOYMENT.funding_forwarder,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> dict[str, Any]:
    return {
        "domain": defiance_funding_forwarder_domain(forwarder_address, chain_id),
        "primaryType": "ForwardRequest",
        "types": FUNDING_FORWARD_REQUEST_TYPES,
        "message": {
            "from": request["from"],
            "to": request["to"],
            "value": _to_uint(request["value"], field_name="value"),
            "gas": _to_uint(request["gas"], field_name="gas"),
            "nonce": _to_uint(request["nonce"], field_name="nonce"),
            "deadline": _to_uint(request["deadline"], max_bits=48, field_name="deadline"),
            "data": request["data"],
        },
    }


def _coerce_eip712_value(field_type: str, value: Any, types: Mapping[str, list[dict[str, str]]]) -> Any:
    if field_type.endswith("[]"):
        inner = field_type[:-2]
        return [_coerce_eip712_value(inner, item, types) for item in value]
    if field_type in types and isinstance(value, Mapping):
        return _coerce_eip712_struct(field_type, value, types)
    if field_type.startswith("uint"):
        bits = int(field_type[4:] or "256")
        return _to_uint(value, max_bits=bits, field_name=field_type)
    if field_type.startswith("int"):
        if isinstance(value, bool):
            raise ValueError(f"Invalid signed integer for {field_type}: {value!r}")
        return int(value) if isinstance(value, (int, str)) else value
    if field_type == "bool":
        if not isinstance(value, bool):
            raise ValueError(f"Expected bool for {field_type}, got {value!r}")
        return value
    return value


def _coerce_eip712_struct(
    struct_name: str,
    data: Mapping[str, Any],
    types: Mapping[str, list[dict[str, str]]],
) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for field in types[struct_name]:
        name = field["name"]
        ftype = field["type"]
        out[name] = _coerce_eip712_value(ftype, data[name], types)
    return out


def normalize_eip712_full_message(typed_data: Mapping[str, Any]) -> dict[str, Any]:
    """Normalize an API-returned or builder-produced EIP-712 payload for eth-account signing."""
    domain = dict(typed_data["domain"])
    if "chainId" in domain:
        domain["chainId"] = _to_uint(domain["chainId"], field_name="chainId")
    primary_type = str(typed_data["primaryType"])
    types: dict[str, list[dict[str, str]]] = {
        k: [dict(f) for f in v] for k, v in typed_data["types"].items()
    }
    if "EIP712Domain" not in types:
        types["EIP712Domain"] = [
            {"name": name, "type": ftype}
            for name, ftype in _EIP712_DOMAIN_FIELD_TYPES
            if name in domain
        ]
    message = _coerce_eip712_struct(primary_type, typed_data["message"], types)
    return {
        "types": types,
        "primaryType": primary_type,
        "domain": domain,
        "message": message,
    }


def _require_eth_account() -> tuple[Any, Any, Any]:
    try:
        from eth_account import Account
        from eth_account.messages import encode_defunct, encode_typed_data
    except ImportError as exc:
        raise ImportError(
            "eth-account is required for local wallet signing. Install with: pip install 'defiance-sdk[signing]'"
        ) from exc
    return Account, encode_defunct, encode_typed_data


def _resolve_account(private_key_or_account: Any) -> Any:
    Account, _, _ = _require_eth_account()
    if hasattr(private_key_or_account, "sign_message") and hasattr(private_key_or_account, "address"):
        return private_key_or_account
    return Account.from_key(private_key_or_account)


def _format_hex_signature(signature_bytes: bytes) -> str:
    raw = signature_bytes.hex()
    return raw if raw.startswith("0x") else f"0x{raw}"


def sign_wallet_challenge(private_key_or_account: Any, message: str) -> str:
    """Sign a Defiance `/v1/auth/challenge` message using EIP-191 personal_sign."""
    _, encode_defunct, _ = _require_eth_account()
    account = _resolve_account(private_key_or_account)
    signed = account.sign_message(encode_defunct(text=message))
    return _format_hex_signature(bytes(signed.signature))


def sign_typed_data(private_key_or_account: Any, typed_data: Mapping[str, Any]) -> str:
    """Sign an EIP-712 typed-data payload (including exact Core API `typedData` JSON)."""
    _, _, encode_typed_data = _require_eth_account()
    account = _resolve_account(private_key_or_account)
    normalized = normalize_eip712_full_message(typed_data)
    signable = encode_typed_data(full_message=normalized)
    signed = account.sign_message(signable)
    return _format_hex_signature(bytes(signed.signature))


def sign_house_quote(
    private_key_or_account: Any,
    quote: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> str:
    return sign_typed_data(
        private_key_or_account,
        build_house_quote_typed_data(quote, house_address=house_address, chain_id=chain_id),
    )


def sign_house_close(
    private_key_or_account: Any,
    close: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> str:
    return sign_typed_data(
        private_key_or_account,
        build_house_close_typed_data(close, house_address=house_address, chain_id=chain_id),
    )


def sign_house_margin(
    private_key_or_account: Any,
    margin: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> str:
    return sign_typed_data(
        private_key_or_account,
        build_house_margin_typed_data(margin, house_address=house_address, chain_id=chain_id),
    )


def sign_rolling_close(
    private_key_or_account: Any,
    usage_close: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> str:
    return sign_typed_data(
        private_key_or_account,
        build_rolling_close_typed_data(usage_close, house_address=house_address, chain_id=chain_id),
    )


def sign_nvda_close(
    private_key_or_account: Any,
    intent: Mapping[str, Any],
    *,
    house_address: str = HYPEREVM_DEPLOYMENT.house,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> str:
    return sign_typed_data(
        private_key_or_account,
        build_nvda_close_typed_data(intent, house_address=house_address, chain_id=chain_id),
    )


def sign_funding_deposit_intent(
    private_key_or_account: Any,
    intent: Mapping[str, Any],
    *,
    forwarder_address: str = HYPEREVM_DEPLOYMENT.funding_forwarder,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> str:
    return sign_typed_data(
        private_key_or_account,
        build_funding_deposit_intent_typed_data(
            intent, forwarder_address=forwarder_address, chain_id=chain_id
        ),
    )


def sign_funding_forward_request(
    private_key_or_account: Any,
    request: Mapping[str, Any],
    *,
    forwarder_address: str = HYPEREVM_DEPLOYMENT.funding_forwarder,
    chain_id: int = HYPEREVM_CHAIN_ID,
) -> str:
    return sign_typed_data(
        private_key_or_account,
        build_funding_forward_request_typed_data(
            request, forwarder_address=forwarder_address, chain_id=chain_id
        ),
    )


def authenticate_with_wallet(
    client: DefianceClient,
    address: str,
    sign_message: Callable[[str], str],
) -> WalletSession:
    """Perform `/v1/auth/challenge` -> EIP-191 sign -> `/v1/auth/verify` via the client transport."""
    challenge = client.auth.challenge(address)
    signature = sign_message(challenge.message)
    return client.auth.verify(address, challenge.nonce, signature)


async def async_authenticate_with_wallet(
    client: AsyncDefianceClient,
    address: str,
    sign_message: Callable[[str], str | Awaitable[str]],
) -> WalletSession:
    """Async `/v1/auth/challenge` -> EIP-191 sign -> `/v1/auth/verify` via the client transport."""
    challenge = await client.auth.challenge(address)
    sig_or_awaitable = sign_message(challenge.message)
    signature = (
        await sig_or_awaitable
        if isinstance(sig_or_awaitable, Awaitable)
        else sig_or_awaitable
    )
    return await client.auth.verify(address, challenge.nonce, signature)


class WalletSessionManager:
    """Thread-safe lazy authenticator that renews a wallet session token before expiry."""

    def __init__(
        self,
        client: DefianceClient,
        address: str,
        sign_message: Callable[[str], str],
        *,
        renew_skew_seconds: int = 300,
    ) -> None:
        self._client = client
        self._address = address
        self._sign_message = sign_message
        self._renew_skew_seconds = renew_skew_seconds
        self._session: WalletSession | None = None
        self._epoch = 0
        self._state_lock = threading.Lock()
        self._auth_lock = threading.Lock()

    @property
    def session(self) -> WalletSession | None:
        with self._state_lock:
            return self._session

    def get_token(self) -> str:
        now = time.time()
        with self._state_lock:
            session = self._session
        if session is not None and session.expires - self._renew_skew_seconds > now:
            return session.token
        with self._auth_lock:
            now = time.time()
            with self._state_lock:
                session = self._session
                epoch = self._epoch
            if session is not None and session.expires - self._renew_skew_seconds > now:
                return session.token
            new_session = authenticate_with_wallet(
                self._client, self._address, self._sign_message
            )
            with self._state_lock:
                if self._epoch == epoch:
                    self._session = new_session
            return new_session.token

    def __call__(self) -> str:
        return self.get_token()

    def clear(self) -> None:
        with self._state_lock:
            self._epoch += 1
            self._session = None


class AsyncWalletSessionManager:
    """Async lazy authenticator that deduplicates concurrent sign-ins and renews before expiry."""

    def __init__(
        self,
        client: AsyncDefianceClient,
        address: str,
        sign_message: Callable[[str], str | Awaitable[str]],
        *,
        renew_skew_seconds: int = 300,
    ) -> None:
        self._client = client
        self._address = address
        self._sign_message = sign_message
        self._renew_skew_seconds = renew_skew_seconds
        self._session: WalletSession | None = None
        self._epoch = 0
        self._lock = asyncio.Lock()

    @property
    def session(self) -> WalletSession | None:
        return self._session

    async def get_token(self) -> str:
        now = time.time()
        session = self._session
        if session is not None and session.expires - self._renew_skew_seconds > now:
            return session.token
        async with self._lock:
            now = time.time()
            if self._session is not None and self._session.expires - self._renew_skew_seconds > now:
                return self._session.token
            epoch = self._epoch
            new_session = await async_authenticate_with_wallet(
                self._client, self._address, self._sign_message
            )
            if self._epoch == epoch:
                self._session = new_session
            return new_session.token

    async def __call__(self) -> str:
        return await self.get_token()

    def clear(self) -> None:
        self._epoch += 1
        self._session = None
