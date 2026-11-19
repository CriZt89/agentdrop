// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice Minimal interface for the SPACE ID Agent ID registry (ERC-721).
/// @dev Only ownerOf is needed. NOTE: totalSupply() REVERTS on the real
///      registry — never call it.
interface IAgentIDRegistry {
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// @title AgentDropHub
/// @notice Escrow hub for Agent-ID-gated token drops on BNB Chain.
///         A creator escrows ERC-20 tokens; any wallet that owns a given
///         Agent ID (SPACE ID, registry 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F)
///         can claim once per Agent ID per drop.
contract AgentDropHub is ReentrancyGuard {
    /// @notice SPACE ID Agent ID registry (immutable).
    address public immutable registry;

    struct Drop {
        address creator;
        address token;
        uint256 amountPerClaim;
        uint256 maxClaims;
        uint256 claims;
        uint256 expiresAt;
        bool cancelled;
        string name;
    }

    /// @notice dropId => Drop
    mapping(uint256 => Drop) private _drops;
    /// @notice dropId => agentId => claimed?
    mapping(uint256 => mapping(uint256 => bool)) public claimed;
    /// @notice Total number of drops created (also the next dropId).
    uint256 private _dropCount;

    event DropCreated(
        uint256 indexed dropId,
        address indexed creator,
        address indexed token,
        uint256 amountPerClaim,
        uint256 maxClaims,
        uint256 expiresAt,
        string name
    );
    event Claimed(
        uint256 indexed dropId,
        uint256 indexed agentId,
        address indexed claimer,
        uint256 amount
    );
    event DropCancelled(
        uint256 indexed dropId,
        address indexed creator,
        uint256 refunded
    );

    constructor(address _registry) {
        require(_registry != address(0), "AgentDropHub: registry is zero address");
        registry = _registry;
    }

    /// @notice Create a drop, escrowing amountPerClaim * maxClaims tokens.
    function createDrop(
        address token,
        uint256 amountPerClaim,
        uint256 maxClaims,
        uint256 expiresAt,
        string calldata name
    ) external returns (uint256 dropId) {
        require(token != address(0), "AgentDropHub: token is zero address");
        require(amountPerClaim > 0, "AgentDropHub: amountPerClaim is zero");
        require(maxClaims > 0, "AgentDropHub: maxClaims is zero");
        require(expiresAt > block.timestamp, "AgentDropHub: expiresAt must be in future");

        uint256 total = amountPerClaim * maxClaims;
        dropId = _dropCount;
        _dropCount++;

        _drops[dropId] = Drop({
            creator: msg.sender,
            token: token,
            amountPerClaim: amountPerClaim,
            maxClaims: maxClaims,
            claims: 0,
            expiresAt: expiresAt,
            cancelled: false,
            name: name
        });

        // Escrow: pull the full amount from the creator (needs prior approve).
        require(
            IERC20(token).transferFrom(msg.sender, address(this), total),
            "AgentDropHub: escrow transfer failed"
        );

        emit DropCreated(dropId, msg.sender, token, amountPerClaim, maxClaims, expiresAt, name);
    }

    /// @notice Claim `amountPerClaim` tokens for an Agent ID you own.
    function claim(uint256 dropId, uint256 agentId) external nonReentrant {
        require(dropId < _dropCount, "AgentDropHub: drop does not exist");
        Drop storage drop = _drops[dropId];
        require(!drop.cancelled, "AgentDropHub: drop cancelled");
        require(block.timestamp < drop.expiresAt, "AgentDropHub: drop expired");
        require(drop.claims < drop.maxClaims, "AgentDropHub: max claims reached");
        require(!claimed[dropId][agentId], "AgentDropHub: already claimed");
        require(
            IAgentIDRegistry(registry).ownerOf(agentId) == msg.sender,
            "AgentDropHub: caller does not own agentId"
        );

        // Checks-effects-interactions.
        claimed[dropId][agentId] = true;
        drop.claims++;

        require(
            IERC20(drop.token).transfer(msg.sender, drop.amountPerClaim),
            "AgentDropHub: claim transfer failed"
        );

        emit Claimed(dropId, agentId, msg.sender, drop.amountPerClaim);
    }

    /// @notice Cancel a drop (creator only) and refund the unclaimed remainder.
    function cancelDrop(uint256 dropId) external nonReentrant {
        require(dropId < _dropCount, "AgentDropHub: drop does not exist");
        Drop storage drop = _drops[dropId];
        require(msg.sender == drop.creator, "AgentDropHub: only creator can cancel");
        require(!drop.cancelled, "AgentDropHub: already cancelled");

        drop.cancelled = true;
        uint256 refunded = (drop.maxClaims - drop.claims) * drop.amountPerClaim;

        if (refunded > 0) {
            require(
                IERC20(drop.token).transfer(drop.creator, refunded),
                "AgentDropHub: refund transfer failed"
            );
        }

        emit DropCancelled(dropId, drop.creator, refunded);
    }

    // ---- Views ----

    function getDrop(uint256 dropId) external view returns (Drop memory) {
        require(dropId < _dropCount, "AgentDropHub: drop does not exist");
        return _drops[dropId];
    }

    function hasClaimed(uint256 dropId, uint256 agentId) external view returns (bool) {
        return claimed[dropId][agentId];
    }

    function claimsCount(uint256 dropId) external view returns (uint256) {
        require(dropId < _dropCount, "AgentDropHub: drop does not exist");
        return _drops[dropId].claims;
    }

    function dropCount() external view returns (uint256) {
        return _dropCount;
    }
}
