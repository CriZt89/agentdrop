const { ethers } = require('ethers');

const provider = new ethers.JsonRpcProvider('https://data-seed-prebsc-1-s1.binance.org:8545');
const hubAddr = '0x5b52Ab2efCd8a1c479F0D632e7433456fFA8fA15';
const tokenAddr = '0x5CDE5710913d7129a76f9Ea35657083Ed5b0b20d';
const mockAddr = '0x68A88F8d60157Ab72E46eBD58B7637486Ab7CAfa';
const deployer = '0xd61718B70046268A62471a9cC0baDfeC71d4BBBa';

async function main() {
  for (const [name, addr] of [['MockAgentID', mockAddr], ['ADropToken', tokenAddr], ['AgentDropHub', hubAddr]]) {
    const code = await provider.getCode(addr);
    console.log(name, addr, 'code bytes:', (code.length - 2) / 2, code === '0x' ? 'NO CODE!' : 'has code');
  }
  const hub = new ethers.Contract(hubAddr, ['function registry() view returns (address)'], provider);
  console.log('Hub.registry():', await hub.registry());
  const token = new ethers.Contract(tokenAddr, [
    'function balanceOf(address) view returns (uint256)',
    'function name() view returns (string)',
    'function symbol() view returns (string)',
    'function totalSupply() view returns (uint256)',
  ], provider);
  console.log('Token:', await token.name(), await token.symbol(),
    'totalSupply:', (await token.totalSupply()).toString(),
    'deployer balance:', (await token.balanceOf(deployer)).toString());
  const mock = new ethers.Contract(mockAddr, [
    'function ownerOf(uint256) view returns (address)',
    'function name() view returns (string)',
  ], provider);
  console.log('Mock:', await mock.name(), 'ownerOf(1):', await mock.ownerOf(1));
}

main().catch((e) => { console.error(e); process.exit(1); });
