// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";

/// @title MockAgentID
/// @notice ERC-721 mock of the SPACE ID Agent ID registry, for unit tests only.
///         Exposes a permissionless mint() so tests can assign arbitrary tokenIds.
contract MockAgentID is ERC721 {
    constructor() ERC721("SPACE ID Agent ID", "AI") {}

    function mint(address to, uint256 tokenId) external {
        _mint(to, tokenId);
    }
}
