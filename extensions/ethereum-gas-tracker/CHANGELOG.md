# Ethereum Gas Tracker Changelog

## [Fix Gas Price With Etherscan API V2] - {PR_MERGE_DATE}

- Switched the gas oracle request to the Etherscan API V2 endpoint, because Etherscan now rejects the V1 endpoint as deprecated
- Gas prices with decimals (for example 0.208 Gwei) now show correctly instead of 0

## [API Change] - 2024-12-06

- Extension now uses the Etherscan API
- ❗ API Key is now required (get one for free)

## [UI Update] - 2022-09-22

- Added so it's possible to hide icon and unit from menu bar

## [Initial Version] - 2022-09-15