// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title Hollowmere Silver (cSILVER): the castle's coins as an ERC-7984 confidential token.
/// @notice Balances and amounts are FHE ciphertexts: only the holder can read theirs. Everything is standard ERC-7984
///         (balances, confidential transfers between players, operators, events), plus two hooks for the game:
///         it mints each day's collected silver and takes the Steward's price for what you buy.
/// @dev The game is set once, by the deployer, then locked. It is the only minter, so letting it debit for the shop adds
///      no new trust, and it spares every seat (bots too) a setOperator transaction while the table seals.
contract HollowmereSilver is ERC7984, ZamaEthereumConfig {
    address public game;
    address private immutable deployer;

    error NotGame();
    error GameAlreadySet();

    constructor() ERC7984("Hollowmere Silver", "cSILVER", "") { deployer = msg.sender; }

    function decimals() public pure override returns (uint8) { return 0; }

    /// @notice Links the game contract, once.
    function setGame(address g) external {
        if (msg.sender != deployer || game != address(0)) revert GameAlreadySet();
        game = g;
    }

    modifier onlyGame() { if (msg.sender != game) revert NotGame(); _; }

    /// @notice The day's collected silver, minted to the seat's wallet. The game must allow this contract on `amount`.
    function mint(address to, euint64 amount) external onlyGame returns (euint64 minted) {
        minted = _mint(to, amount);
        FHE.allowTransient(minted, msg.sender);
    }

    /// @notice The Steward takes `amount` from `from`: all of it, or nothing if the balance is short (under encryption,
    ///         so nobody learns which). Returns what was actually taken, for the game to check against the price.
    function spend(address from, euint64 amount) external onlyGame returns (euint64 spent) {
        spent = _burn(from, amount);
        FHE.allowTransient(spent, msg.sender);
    }
}
