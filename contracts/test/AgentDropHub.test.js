const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("AgentDropHub (mock registry)", function () {
  let hub, token, registry;
  let deployer, creator, alice, bob;

  const AGENT_ALICE = 101;
  const AGENT_BOB = 202;
  const AMOUNT = ethers.parseEther("100"); // 100 ADROP per claim
  const MAX_CLAIMS = 5;

  async function latestPlus(seconds) {
    const block = await ethers.provider.getBlock("latest");
    return Number(block.timestamp) + seconds;
  }

  async function deploy() {
    [deployer, creator, alice, bob] = await ethers.getSigners();

    const Mock = await ethers.getContractFactory("MockAgentID");
    registry = await Mock.deploy();

    const Hub = await ethers.getContractFactory("AgentDropHub");
    hub = await Hub.deploy(await registry.getAddress());

    const Token = await ethers.getContractFactory("ADropToken");
    token = await Token.deploy(deployer.address);

    // Fund the creator with ADROP and mint agent IDs.
    await token.transfer(creator.address, ethers.parseEther("100000"));
    await registry.mint(alice.address, AGENT_ALICE);
    await registry.mint(bob.address, AGENT_BOB);
  }

  async function createDrop(signer = creator, amount = AMOUNT, max = MAX_CLAIMS, ttl = 3600) {
    const expiresAt = await latestPlus(ttl);
    await token.connect(signer).approve(await hub.getAddress(), amount * BigInt(max));
    const tx = await hub.connect(signer).createDrop(
      await token.getAddress(), amount, max, expiresAt, "Test Drop"
    );
    const receipt = await tx.wait();
    const log = receipt.logs.find(
      (l) => { try { return hub.interface.parseLog(l).name === "DropCreated"; } catch { return false; } }
    );
    return Number(hub.interface.parseLog(log).args.dropId);
  }

  beforeEach(deploy);

  it("createDrop: escrows amountPerClaim * maxClaims and stores the drop", async function () {
    const dropId = await createDrop();
    expect(dropId).to.equal(0);
    expect(await hub.dropCount()).to.equal(1);

    const drop = await hub.getDrop(0);
    expect(drop.creator).to.equal(creator.address);
    expect(drop.token).to.equal(await token.getAddress());
    expect(drop.amountPerClaim).to.equal(AMOUNT);
    expect(drop.maxClaims).to.equal(MAX_CLAIMS);
    expect(drop.claims).to.equal(0);
    expect(drop.cancelled).to.equal(false);
    expect(drop.name).to.equal("Test Drop");

    expect(await token.balanceOf(await hub.getAddress())).to.equal(AMOUNT * BigInt(MAX_CLAIMS));
  });

  it("createDrop: emits DropCreated", async function () {
    const expiresAt = await latestPlus(3600);
    await token.connect(creator).approve(await hub.getAddress(), AMOUNT * BigInt(MAX_CLAIMS));
    await expect(
      hub.connect(creator).createDrop(await token.getAddress(), AMOUNT, MAX_CLAIMS, expiresAt, "Test Drop")
    )
      .to.emit(hub, "DropCreated")
      .withArgs(0, creator.address, await token.getAddress(), AMOUNT, MAX_CLAIMS, expiresAt, "Test Drop");
  });

  it("claim: succeeds for the Agent ID owner and pays amountPerClaim", async function () {
    const dropId = await createDrop();
    const before = await token.balanceOf(alice.address);
    await expect(hub.connect(alice).claim(dropId, AGENT_ALICE))
      .to.emit(hub, "Claimed")
      .withArgs(dropId, AGENT_ALICE, alice.address, AMOUNT);
    expect(await token.balanceOf(alice.address)).to.equal(before + AMOUNT);
    expect(await hub.hasClaimed(dropId, AGENT_ALICE)).to.equal(true);
    expect(await hub.claimsCount(dropId)).to.equal(1);
  });

  it("claim: double-claim with the same agentId reverts", async function () {
    const dropId = await createDrop();
    await hub.connect(alice).claim(dropId, AGENT_ALICE);
    await expect(hub.connect(alice).claim(dropId, AGENT_ALICE))
      .to.be.revertedWith("AgentDropHub: already claimed");
  });

  it("claim: with an agentId owned by someone else reverts", async function () {
    const dropId = await createDrop();
    // Alice tries to claim using Bob's agent ID.
    await expect(hub.connect(alice).claim(dropId, AGENT_BOB))
      .to.be.revertedWith("AgentDropHub: caller does not own agentId");
  });

  it("claim: after expiry reverts", async function () {
    const dropId = await createDrop(creator, AMOUNT, MAX_CLAIMS, 60); // 60s TTL
    await ethers.provider.send("evm_increaseTime", [120]);
    await ethers.provider.send("evm_mine");
    await expect(hub.connect(alice).claim(dropId, AGENT_ALICE))
      .to.be.revertedWith("AgentDropHub: drop expired");
  });

  it("claim: after maxClaims is reached reverts", async function () {
    const dropId = await createDrop(creator, AMOUNT, 1, 3600); // maxClaims = 1
    await hub.connect(alice).claim(dropId, AGENT_ALICE);
    expect(await hub.claimsCount(dropId)).to.equal(1);
    await expect(hub.connect(bob).claim(dropId, AGENT_BOB))
      .to.be.revertedWith("AgentDropHub: max claims reached");
  });

  it("claim: on a cancelled drop reverts", async function () {
    const dropId = await createDrop();
    await hub.connect(creator).cancelDrop(dropId);
    await expect(hub.connect(alice).claim(dropId, AGENT_ALICE))
      .to.be.revertedWith("AgentDropHub: drop cancelled");
  });

  it("claim: on a non-existent drop reverts", async function () {
    await expect(hub.connect(alice).claim(999, AGENT_ALICE))
      .to.be.revertedWith("AgentDropHub: drop does not exist");
  });

  it("cancelDrop: refunds the unclaimed remainder to the creator", async function () {
    const dropId = await createDrop();
    await hub.connect(alice).claim(dropId, AGENT_ALICE); // 1 of 5 claimed
    const before = await token.balanceOf(creator.address);
    await expect(hub.connect(creator).cancelDrop(dropId))
      .to.emit(hub, "DropCancelled")
      .withArgs(dropId, creator.address, AMOUNT * 4n);
    expect(await token.balanceOf(creator.address)).to.equal(before + AMOUNT * 4n);
    expect(await token.balanceOf(await hub.getAddress())).to.equal(0);
    expect((await hub.getDrop(dropId)).cancelled).to.equal(true);
  });

  it("cancelDrop: by a non-creator reverts", async function () {
    const dropId = await createDrop();
    await expect(hub.connect(alice).cancelDrop(dropId))
      .to.be.revertedWith("AgentDropHub: only creator can cancel");
  });

  it("cancelDrop: twice reverts", async function () {
    const dropId = await createDrop();
    await hub.connect(creator).cancelDrop(dropId);
    await expect(hub.connect(creator).cancelDrop(dropId))
      .to.be.revertedWith("AgentDropHub: already cancelled");
  });

  it("createDrop: without token approval reverts", async function () {
    const expiresAt = await latestPlus(3600);
    // No approve() call at all.
    await expect(
      hub.connect(creator).createDrop(await token.getAddress(), AMOUNT, MAX_CLAIMS, expiresAt, "No approval")
    ).to.be.reverted; // ERC20: insufficient allowance
  });

  it("createDrop: amountPerClaim = 0 reverts", async function () {
    const expiresAt = await latestPlus(3600);
    await expect(
      hub.connect(creator).createDrop(await token.getAddress(), 0, MAX_CLAIMS, expiresAt, "Zero")
    ).to.be.revertedWith("AgentDropHub: amountPerClaim is zero");
  });

  it("createDrop: maxClaims = 0 reverts", async function () {
    const expiresAt = await latestPlus(3600);
    await expect(
      hub.connect(creator).createDrop(await token.getAddress(), AMOUNT, 0, expiresAt, "Zero")
    ).to.be.revertedWith("AgentDropHub: maxClaims is zero");
  });

  it("createDrop: expiresAt in the past reverts", async function () {
    const past = (await latestPlus(0)) - 10;
    await expect(
      hub.connect(creator).createDrop(await token.getAddress(), AMOUNT, MAX_CLAIMS, past, "Past")
    ).to.be.revertedWith("AgentDropHub: expiresAt must be in future");
  });
});
