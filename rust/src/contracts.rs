use crate::error::{DefianceError, Result};
use serde::{Deserialize, Serialize};

pub const HYPEREVM_CHAIN_ID: u64 = 999;
pub const ROBINHOOD_RETIRED_CHAIN_ID: u64 = 4663;
pub const USDC_DECIMALS: u32 = 6;
const USDC_SCALE: u128 = 1_000_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HyperEvmDeployment {
    pub chain_id: u64,
    pub contracts_revision: &'static str,
    pub collateral: &'static str,
    pub house: &'static str,
    pub house_implementation: &'static str,
    pub house_deployment_block: u64,
    pub vault: &'static str,
    pub vault_implementation: &'static str,
    pub vault_deployment_block: u64,
    pub redemption_queue: &'static str,
    pub redemption_queue_implementation: &'static str,
    pub redemption_queue_deployment_block: u64,
    pub funding_forwarder: &'static str,
    pub funding_forwarder_code_hash: &'static str,
    pub governance_safe: &'static str,
}

pub const HYPEREVM_DEPLOYMENT: HyperEvmDeployment = HyperEvmDeployment {
    chain_id: HYPEREVM_CHAIN_ID,
    contracts_revision: "81661f1fe9b58032a31db3a48b7b5aa1d071f087",
    collateral: "0xb88339cb7199b77e23db6e890353e22632ba630f",
    house: "0xda71b520929bc057cc61b0180e9d2a1b7149f987",
    house_implementation: "0x9da6abc02aeae97cd0869df1f84c2bf700517015",
    house_deployment_block: 51_949_960,
    vault: "0xf2cc51e7e601769ee179bc0fe6e871112f8e780c",
    vault_implementation: "0x2b5552c0f765ac142ca59cdc6eae17eed1e296a1",
    vault_deployment_block: 51_949_967,
    redemption_queue: "0xeec28ce6fc15b093064fc1962396bbd683c4e287",
    redemption_queue_implementation: "0x82f570cfb4dae5234b2688b03b0c62f9e48e0161",
    redemption_queue_deployment_block: 51_949_972,
    funding_forwarder: "0xEc49D6780521fB6dDf30D2Dfc8fbB1f5006ce5E9",
    funding_forwarder_code_hash:
        "0xe39dc0a37d72f4c5bce81d44c8393fe1a4b49d4a35d74d83ba5dce732b3ea716",
    governance_safe: "0x73C333DD1DbC5EE34509747b7481C1363f3Ecf34",
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HyperEvmSigningRoles {
    pub quote: &'static str,
    pub resolver: &'static str,
    pub valuation: &'static str,
}

pub const HYPEREVM_SIGNING_ROLES: HyperEvmSigningRoles = HyperEvmSigningRoles {
    quote: "0x35b2a04864ee1258702f3184550890d647234e0e",
    resolver: "0x41f1cec701991096d7153bc264c0fa289bbd3e57",
    valuation: "0xe88b3e245c8fbba7071b61120ecaf2e9676507e1",
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Eip712Domain {
    pub name: String,
    pub version: String,
    pub chain_id: u64,
    pub verifying_contract: String,
}

pub fn defiance_house_domain(verifying_contract: Option<&str>, chain_id: Option<u64>) -> Eip712Domain {
    Eip712Domain {
        name: "DefianceHouse".to_string(),
        version: "3".to_string(),
        chain_id: chain_id.unwrap_or(HYPEREVM_CHAIN_ID),
        verifying_contract: verifying_contract
            .unwrap_or(HYPEREVM_DEPLOYMENT.house)
            .to_string(),
    }
}

pub fn defiance_vault_domain(verifying_contract: Option<&str>, chain_id: Option<u64>) -> Eip712Domain {
    Eip712Domain {
        name: "DefianceVault".to_string(),
        version: "2".to_string(),
        chain_id: chain_id.unwrap_or(HYPEREVM_CHAIN_ID),
        verifying_contract: verifying_contract
            .unwrap_or(HYPEREVM_DEPLOYMENT.vault)
            .to_string(),
    }
}

pub fn defiance_funding_forwarder_domain(
    verifying_contract: Option<&str>,
    chain_id: Option<u64>,
) -> Eip712Domain {
    Eip712Domain {
        name: "Defiance Funding".to_string(),
        version: "1".to_string(),
        chain_id: chain_id.unwrap_or(HYPEREVM_CHAIN_ID),
        verifying_contract: verifying_contract
            .unwrap_or(HYPEREVM_DEPLOYMENT.funding_forwarder)
            .to_string(),
    }
}

pub fn defiance_rolling_close_domain(
    verifying_contract: Option<&str>,
    chain_id: Option<u64>,
) -> Eip712Domain {
    Eip712Domain {
        name: "DefianceRollingClose".to_string(),
        version: "1".to_string(),
        chain_id: chain_id.unwrap_or(HYPEREVM_CHAIN_ID),
        verifying_contract: verifying_contract
            .unwrap_or(HYPEREVM_DEPLOYMENT.house)
            .to_string(),
    }
}

pub fn defiance_nvda_close_domain(
    verifying_contract: Option<&str>,
    chain_id: Option<u64>,
) -> Eip712Domain {
    Eip712Domain {
        name: "DefianceNvdaClose".to_string(),
        version: "1".to_string(),
        chain_id: chain_id.unwrap_or(HYPEREVM_CHAIN_ID),
        verifying_contract: verifying_contract
            .unwrap_or(HYPEREVM_DEPLOYMENT.house)
            .to_string(),
    }
}

/// Parse an exact non-negative USDC amount (e.g. `"12.50"`) into a 6-decimal integer string (`"12500000"`).
/// Never rounds: amounts with non-zero digits past 6 decimal places return `Err`.
pub fn parse_usdc_units(amount: &str) -> Result<String> {
    let raw = amount.trim();
    if raw.is_empty() || raw.starts_with('-') || raw.starts_with('+') {
        return Err(DefianceError::InvalidInput(format!(
            "Invalid non-negative USDC amount: {raw}"
        )));
    }
    let mut parts = raw.split('.');
    let whole_str = parts.next().unwrap_or("");
    let frac_str = parts.next().unwrap_or("");
    if parts.next().is_some()
        || whole_str.is_empty()
        || !whole_str.bytes().all(|b| b.is_ascii_digit())
        || !frac_str.bytes().all(|b| b.is_ascii_digit())
    {
        return Err(DefianceError::InvalidInput(format!(
            "Invalid non-negative USDC amount: {raw}"
        )));
    }
    if frac_str.len() > USDC_DECIMALS as usize
        && frac_str[USDC_DECIMALS as usize..]
            .bytes()
            .any(|b| b != b'0')
    {
        return Err(DefianceError::InvalidInput(format!(
            "USDC amount exceeds {USDC_DECIMALS} decimal places: {raw}"
        )));
    }
    let whole = whole_str.parse::<u128>().map_err(|_| {
        DefianceError::InvalidInput(format!("USDC amount out of range: {raw}"))
    })?;
    let mut padded = frac_str.chars().take(USDC_DECIMALS as usize).collect::<String>();
    while padded.len() < USDC_DECIMALS as usize {
        padded.push('0');
    }
    let frac = padded.parse::<u128>().unwrap_or(0);
    let total = whole
        .checked_mul(USDC_SCALE)
        .and_then(|v| v.checked_add(frac))
        .ok_or_else(|| DefianceError::InvalidInput(format!("USDC amount overflow: {raw}")))?;
    Ok(total.to_string())
}

/// Format 6-decimal USDC base units (e.g. `"12500000"`) into a decimal string (`"12.500000"` or `"12.5"`).
pub fn format_usdc_units(units: &str, trim_trailing_zeros: bool) -> Result<String> {
    let trimmed = units.trim();
    let value = trimmed.parse::<i128>().map_err(|_| {
        DefianceError::InvalidInput(format!("Invalid USDC base units: {trimmed}"))
    })?;
    let negative = value < 0;
    let abs = value.unsigned_abs();
    let whole = abs / USDC_SCALE;
    let mut frac = format!("{:06}", abs % USDC_SCALE);
    if trim_trailing_zeros {
        while frac.ends_with('0') {
            frac.pop();
        }
    }
    let sign = if negative { "-" } else { "" };
    if frac.is_empty() {
        Ok(format!("{sign}{whole}"))
    } else {
        Ok(format!("{sign}{whole}.{frac}"))
    }
}
