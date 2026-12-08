// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title ADropToken
/// @notice Demo ERC-20 for AgentDrop. Mints 1,000,000,000 ADROP to recipient.
/// @dev Recipient is explicit so deployment via a CREATE2 proxy does not
///      strand the supply at the proxy address.
contract ADropToken is ERC20 {
    constructor(address recipient) ERC20("AgentDrop Demo", "ADROP") {
        require(recipient != address(0), "ADropToken: zero recipient");
        _mint(recipient, 1_000_000_000 * 10 ** decimals());
    }
}
