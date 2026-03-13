import {
    Assert,
    Blockchain,
    generateTransactionId,
    opnet,
    OPNetUnit,
    Transaction,
} from '@btc-vision/unit-test-framework';
import { Address, BinaryReader } from '@btc-vision/transaction';
import { buildCollectionCalldata, NFTCollection } from '../contracts/NFTCollection.js';

/** Path to the compiled NFTCollection WASM (relative to contracts/ where make runs). */
const NFT_WASM = './build/nft.wasm';

/** A fixed testnet BTC address used as the treasury in paid-mint tests. */
const TREASURY_ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';

const deployer: Address = Blockchain.generateRandomAddress();
const owner: Address = Blockchain.generateRandomAddress();
const stranger: Address = Blockchain.generateRandomAddress();

// ── Suite 1: Deployment & metadata ───────────────────────────────────────────

await opnet('NFTCollection — deployment & metadata', async (vm: OPNetUnit) => {
    let nft: NFTCollection;

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        nft = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test NFT',
                'TNFT',
                'https://metadata.example.com/',
                1000n,
                0n,
                0n,
                '',
                owner,
            ),
        });
        Blockchain.register(nft);
        await nft.init();
    });

    vm.afterEach(() => {
        nft.dispose();
        Blockchain.dispose();
    });

    await vm.it('name() returns the collection name', async () => {
        Assert.expect(await nft.name()).toEqual('Test NFT');
    });

    await vm.it('symbol() returns the collection symbol', async () => {
        Assert.expect(await nft.symbol()).toEqual('TNFT');
    });

    await vm.it('totalSupply() is 0 initially', async () => {
        Assert.expect(await nft.totalSupply()).toEqual(0n);
    });

    await vm.it('maxSupply() matches deployment parameter', async () => {
        Assert.expect(await nft.maxSupply()).toEqual(1000n);
    });

    await vm.it('getMintInfo() returns correct initial state', async () => {
        const info = await nft.getMintInfo();
        Assert.expect(info.mintingOpen).toEqual(false);
        Assert.expect(info.mintPrice).toEqual(0n);
        Assert.expect(info.maxPerWallet).toEqual(0n);
        Assert.expect(info.totalSupply).toEqual(0n);
        Assert.expect(info.maxSupply).toEqual(1000n);
        Assert.expect(info.owner).toEqualAddress(owner);
        Assert.expect(info.treasury).toEqual('');
    });

    await vm.it('tokenURI() includes the baseURI prefix', async () => {
        await nft.airdrop(owner, 1n, { sender: owner });
        const uri = await nft.tokenURI(1n);
        Assert.expect(uri.startsWith('https://metadata.example.com/')).toEqual(true);
    });

    await vm.it('deployment reverts when maxSupply is 0', async () => {
        const invalid = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test', 'TST', 'https://meta.example.com/', 0n, 0n, 0n, '', owner,
            ),
        });
        Blockchain.register(invalid);
        await invalid.init();
        await Assert.expect(async () => {
            await invalid.getMintInfo();
        }).toThrow('Max supply cannot be zero');
    });

    await vm.it('deployment reverts when mintPrice is set but treasury is empty', async () => {
        const invalid = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test', 'TST', 'https://meta.example.com/', 100n, 10_000n, 0n, '', owner,
            ),
        });
        Blockchain.register(invalid);
        await invalid.init();
        await Assert.expect(async () => {
            await invalid.getMintInfo();
        }).toThrow('Treasury address required when mint price is set');
    });
});

// ── Suite 2: openMinting / closeMinting ──────────────────────────────────────

await opnet('NFTCollection — openMinting / closeMinting', async (vm: OPNetUnit) => {
    let nft: NFTCollection;

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        nft = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test NFT', 'TNFT', 'https://meta.example.com/', 1000n, 0n, 0n, '', owner,
            ),
        });
        Blockchain.register(nft);
        await nft.init();
    });

    vm.afterEach(() => {
        nft.dispose();
        Blockchain.dispose();
    });

    await vm.it('owner can open minting', async () => {
        await nft.openMinting({ sender: owner });
        Assert.expect((await nft.getMintInfo()).mintingOpen).toEqual(true);
    });

    await vm.it('non-owner cannot open minting', async () => {
        await Assert.expect(async () => {
            await nft.openMinting({ sender: stranger });
        }).toThrow('Only owner can call this method');
    });

    await vm.it('owner can close minting after opening', async () => {
        await nft.openMinting({ sender: owner });
        await nft.closeMinting({ sender: owner });
        Assert.expect((await nft.getMintInfo()).mintingOpen).toEqual(false);
    });

    await vm.it('non-owner cannot close minting', async () => {
        await nft.openMinting({ sender: owner });
        await Assert.expect(async () => {
            await nft.closeMinting({ sender: stranger });
        }).toThrow('Only owner can call this method');
    });
});

// ── Suite 3: airdrop ─────────────────────────────────────────────────────────

await opnet('NFTCollection — airdrop', async (vm: OPNetUnit) => {
    let nft: NFTCollection;
    const recipient: Address = Blockchain.generateRandomAddress();

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        nft = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test NFT', 'TNFT', 'https://meta.example.com/', 1000n, 0n, 0n, '', owner,
            ),
        });
        Blockchain.register(nft);
        await nft.init();
    });

    vm.afterEach(() => {
        nft.dispose();
        Blockchain.dispose();
    });

    await vm.it('owner can airdrop tokens', async () => {
        await nft.airdrop(recipient, 3n, { sender: owner });
        Assert.expect(await nft.balanceOf(recipient)).toEqual(3n);
    });

    await vm.it('non-owner cannot airdrop', async () => {
        await Assert.expect(async () => {
            await nft.airdrop(recipient, 1n, { sender: stranger });
        }).toThrow('Only owner can call this method');
    });

    await vm.it('airdrop assigns correct ownership', async () => {
        await nft.airdrop(recipient, 2n, { sender: owner });
        Assert.expect(await nft.ownerOf(1n)).toEqualAddress(recipient);
        Assert.expect(await nft.ownerOf(2n)).toEqualAddress(recipient);
    });

    await vm.it('airdrop does NOT increment getMintedCount', async () => {
        await nft.airdrop(recipient, 5n, { sender: owner });
        Assert.expect(await nft.getMintedCount(recipient)).toEqual(0n);
    });

    await vm.it('totalSupply increases after airdrop', async () => {
        await nft.airdrop(recipient, 4n, { sender: owner });
        Assert.expect(await nft.totalSupply()).toEqual(4n);
    });

    await vm.it('airdrop cannot exceed max supply', async () => {
        const small = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Small', 'SML', 'https://meta.example.com/', 3n, 0n, 0n, '', owner,
            ),
        });
        Blockchain.register(small);
        await small.init();

        await small.airdrop(recipient, 3n, { sender: owner });
        await Assert.expect(async () => {
            await small.airdrop(recipient, 1n, { sender: owner });
        }).toThrow('Exceeds max supply');

        small.dispose();
    });

    await vm.it('airdrop reverts when quantity is 0', async () => {
        await Assert.expect(async () => {
            await nft.airdrop(recipient, 0n, { sender: owner });
        }).toThrow('Quantity must be greater than zero');
    });

    await vm.it('airdrop reverts when quantity exceeds 100 per transaction', async () => {
        await Assert.expect(async () => {
            await nft.airdrop(recipient, 101n, { sender: owner });
        }).toThrow('Exceeds max mint per transaction');
    });

    await vm.it('airdrop returns the correct firstTokenId', async () => {
        const resp1 = await nft.airdrop(recipient, 3n, { sender: owner });
        Assert.expect(new BinaryReader(resp1.response).readU256()).toEqual(1n);

        const resp2 = await nft.airdrop(recipient, 2n, { sender: owner });
        Assert.expect(new BinaryReader(resp2.response).readU256()).toEqual(4n);
    });
});

// ── Suite 4: public mint (free) ───────────────────────────────────────────────

await opnet('NFTCollection — public mint (free)', async (vm: OPNetUnit) => {
    let nft: NFTCollection;
    const minter: Address = Blockchain.generateRandomAddress();

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        nft = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test NFT', 'TNFT', 'https://meta.example.com/', 1000n, 0n, 100n, '', owner,
            ),
        });
        Blockchain.register(nft);
        await nft.init();
    });

    vm.afterEach(() => {
        nft.dispose();
        Blockchain.dispose();
    });

    await vm.it('mint reverts when minting is closed', async () => {
        await Assert.expect(async () => {
            await nft.mint(1n, { sender: minter });
        }).toThrow('Minting is not open');
    });

    await vm.it('user can mint when minting is open', async () => {
        await nft.openMinting({ sender: owner });
        await nft.mint(2n, { sender: minter });
        Assert.expect(await nft.balanceOf(minter)).toEqual(2n);
    });

    await vm.it('mint increments getMintedCount', async () => {
        await nft.openMinting({ sender: owner });
        await nft.mint(3n, { sender: minter });
        Assert.expect(await nft.getMintedCount(minter)).toEqual(3n);
    });

    await vm.it('multiple mint calls accumulate getMintedCount', async () => {
        await nft.openMinting({ sender: owner });
        await nft.mint(2n, { sender: minter });
        await nft.mint(1n, { sender: minter });
        Assert.expect(await nft.getMintedCount(minter)).toEqual(3n);
    });

    await vm.it('mint reverts when quantity is 0', async () => {
        await nft.openMinting({ sender: owner });
        await Assert.expect(async () => {
            await nft.mint(0n, { sender: minter });
        }).toThrow('Quantity must be greater than zero');
    });

    await vm.it('mint reverts when quantity exceeds 100 per transaction', async () => {
        await nft.openMinting({ sender: owner });
        await Assert.expect(async () => {
            await nft.mint(101n, { sender: minter });
        }).toThrow('Exceeds max mint per transaction');
    });

    await vm.it('mint cannot exceed max supply', async () => {
        const tiny = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Tiny', 'TNY', 'https://meta.example.com/', 2n, 0n, 0n, '', owner,
            ),
        });
        Blockchain.register(tiny);
        await tiny.init();
        await tiny.openMinting({ sender: owner });
        await tiny.mint(2n, { sender: minter });
        await Assert.expect(async () => {
            await tiny.mint(1n, { sender: stranger });
        }).toThrow('Exceeds max supply');
        tiny.dispose();
    });

    await vm.it('mint returns the correct firstTokenId', async () => {
        await nft.openMinting({ sender: owner });
        const resp = await nft.mint(3n, { sender: minter });
        Assert.expect(new BinaryReader(resp.response).readU256()).toEqual(1n);
    });
});

// ── Suite 5: per-wallet cap ───────────────────────────────────────────────────

await opnet('NFTCollection — per-wallet cap', async (vm: OPNetUnit) => {
    let nft: NFTCollection;
    const minter: Address = Blockchain.generateRandomAddress();

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        nft = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test NFT', 'TNFT', 'https://meta.example.com/', 1000n, 0n, 2n, '', owner,
            ),
        });
        Blockchain.register(nft);
        await nft.init();
        await nft.openMinting({ sender: owner });
    });

    vm.afterEach(() => {
        nft.dispose();
        Blockchain.dispose();
    });

    await vm.it('user can mint up to the per-wallet cap', async () => {
        await nft.mint(2n, { sender: minter });
        Assert.expect(await nft.balanceOf(minter)).toEqual(2n);
    });

    await vm.it('exceeding the per-wallet cap reverts', async () => {
        await nft.mint(2n, { sender: minter });
        await Assert.expect(async () => {
            await nft.mint(1n, { sender: minter });
        }).toThrow('Exceeds max per wallet');
    });

    await vm.it('setMaxPerWallet — owner can update the cap', async () => {
        await nft.setMaxPerWallet(5n, { sender: owner });
        Assert.expect((await nft.getMintInfo()).maxPerWallet).toEqual(5n);
    });

    await vm.it('setMaxPerWallet — non-owner reverts', async () => {
        await Assert.expect(async () => {
            await nft.setMaxPerWallet(5n, { sender: stranger });
        }).toThrow('Only owner can call this method');
    });

    await vm.it('setMaxPerWallet(0) disables the per-wallet cap', async () => {
        await nft.mint(2n, { sender: minter }); // exhaust the cap=2
        await nft.setMaxPerWallet(0n, { sender: owner }); // remove cap
        await nft.mint(1n, { sender: minter }); // should now succeed
        Assert.expect(await nft.balanceOf(minter)).toEqual(3n);
    });
});

// ── Suite 6: paid mint (BTC payment) ─────────────────────────────────────────

await opnet('NFTCollection — paid mint (BTC payment)', async (vm: OPNetUnit) => {
    let nft: NFTCollection;
    const minter: Address = Blockchain.generateRandomAddress();
    const MINT_PRICE = 10_000n; // sats per NFT

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        nft = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Paid NFT', 'PNFT', 'https://meta.example.com/', 1000n,
                MINT_PRICE, 0n, TREASURY_ADDRESS, owner,
            ),
        });
        Blockchain.register(nft);
        await nft.init();
        await nft.openMinting({ sender: owner });
    });

    vm.afterEach(() => {
        nft.dispose();
        Blockchain.transaction = null;
        Blockchain.dispose();
    });

    await vm.it('mint succeeds when the transaction includes the correct BTC output', async () => {
        const quantity = 2n;
        const tx = new Transaction(generateTransactionId(), [], []);
        tx.addOutput(MINT_PRICE * quantity, TREASURY_ADDRESS);
        Blockchain.transaction = tx;

        await nft.mint(quantity, { sender: minter });
        Assert.expect(await nft.balanceOf(minter)).toEqual(quantity);
    });

    await vm.it('mint reverts with no BTC payment', async () => {
        Blockchain.transaction = null;
        await Assert.expect(async () => {
            await nft.mint(1n, { sender: minter });
        }).toThrow('Insufficient BTC payment');
    });

    await vm.it('mint reverts when BTC output value is too low', async () => {
        const tx = new Transaction(generateTransactionId(), [], []);
        tx.addOutput(MINT_PRICE - 1n, TREASURY_ADDRESS);
        Blockchain.transaction = tx;

        await Assert.expect(async () => {
            await nft.mint(1n, { sender: minter });
        }).toThrow('Insufficient BTC payment');
    });

    await vm.it('mint reverts when BTC output goes to wrong address', async () => {
        const tx = new Transaction(generateTransactionId(), [], []);
        tx.addOutput(MINT_PRICE, 'tb1q_wrong_address');
        Blockchain.transaction = tx;

        await Assert.expect(async () => {
            await nft.mint(1n, { sender: minter });
        }).toThrow('Insufficient BTC payment');
    });

    await vm.it('setMintPrice — owner can update the price', async () => {
        await nft.setMintPrice(20_000n, { sender: owner });
        Assert.expect((await nft.getMintInfo()).mintPrice).toEqual(20_000n);
    });

    await vm.it('setMintPrice — non-owner reverts', async () => {
        await Assert.expect(async () => {
            await nft.setMintPrice(1n, { sender: stranger });
        }).toThrow('Only owner can call this method');
    });

    await vm.it('setMintPrice(0) disables BTC payment requirement', async () => {
        await nft.setMintPrice(0n, { sender: owner });
        Blockchain.transaction = null;
        await nft.mint(1n, { sender: minter });
        Assert.expect(await nft.balanceOf(minter)).toEqual(1n);
    });
});

// ── Suite 7: setBaseURI & changeMetadata ─────────────────────────────────────

await opnet('NFTCollection — setBaseURI & changeMetadata', async (vm: OPNetUnit) => {
    let nft: NFTCollection;

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        nft = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test NFT', 'TNFT', 'https://meta.example.com/', 1000n, 0n, 0n, '', owner,
            ),
        });
        Blockchain.register(nft);
        await nft.init();
    });

    vm.afterEach(() => {
        nft.dispose();
        Blockchain.dispose();
    });

    await vm.it('owner can update the base URI', async () => {
        const newURI = 'https://new.metadata.example.com/';
        await nft.setBaseURIAs(newURI, { sender: owner });
        await nft.airdrop(owner, 1n, { sender: owner });
        Assert.expect((await nft.tokenURI(1n)).startsWith(newURI)).toEqual(true);
    });

    await vm.it('setBaseURI — non-owner reverts', async () => {
        await Assert.expect(async () => {
            await nft.setBaseURIAs('https://hacked.com/', { sender: stranger });
        }).toThrow('Only owner can call this method');
    });

    await vm.it('changeMetadata — owner can update all metadata fields', async () => {
        await nft.changeMetadata(
            'https://icon.example.com/icon.png',
            'https://banner.example.com/banner.png',
            'A test NFT collection',
            'https://example.com',
            { sender: owner },
        );
    });

    await vm.it('changeMetadata — non-owner reverts', async () => {
        await Assert.expect(async () => {
            await nft.changeMetadata(
                'https://icon.example.com/icon.png',
                'https://banner.example.com/banner.png',
                'A test NFT collection',
                'https://example.com',
                { sender: stranger },
            );
        }).toThrow('Only owner can call this method');
    });

    await vm.it('changeMetadata — empty icon reverts', async () => {
        await Assert.expect(async () => {
            await nft.changeMetadata('', 'https://banner.example.com/', 'desc', 'https://example.com', { sender: owner });
        }).toThrow('Icon cannot be empty');
    });

    await vm.it('setBaseURI — reverts when baseURI is empty', async () => {
        await Assert.expect(async () => {
            await nft.setBaseURIAs('', { sender: owner });
        }).toThrow('Base URI cannot be empty');
    });

    await vm.it('changeMetadata — empty banner reverts', async () => {
        await Assert.expect(async () => {
            await nft.changeMetadata(
                'https://icon.example.com/icon.png', '', 'desc', 'https://example.com', { sender: owner },
            );
        }).toThrow('Banner cannot be empty');
    });

    await vm.it('changeMetadata — empty description reverts', async () => {
        await Assert.expect(async () => {
            await nft.changeMetadata(
                'https://icon.example.com/icon.png', 'https://banner.example.com/', '', 'https://example.com', { sender: owner },
            );
        }).toThrow('Description cannot be empty');
    });

    await vm.it('changeMetadata — empty website reverts', async () => {
        await Assert.expect(async () => {
            await nft.changeMetadata(
                'https://icon.example.com/icon.png', 'https://banner.example.com/', 'desc', '', { sender: owner },
            );
        }).toThrow('Website cannot be empty');
    });
});

// ── Suite 8: transfers & approvals ───────────────────────────────────────────

await opnet('NFTCollection — transfers & approvals', async (vm: OPNetUnit) => {
    let nft: NFTCollection;
    const alice: Address = Blockchain.generateRandomAddress();
    const bob: Address = Blockchain.generateRandomAddress();
    const operator: Address = Blockchain.generateRandomAddress();

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        nft = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test NFT', 'TNFT', 'https://meta.example.com/', 1000n, 0n, 0n, '', owner,
            ),
        });
        Blockchain.register(nft);
        await nft.init();
        // Airdrop 3 tokens to alice
        await nft.airdrop(alice, 3n, { sender: owner });
    });

    vm.afterEach(() => {
        nft.dispose();
        Blockchain.dispose();
    });

    await vm.it('transferFrom moves a token from alice to bob', async () => {
        await nft.transferFrom(alice, bob, 1n, alice);
        Assert.expect(await nft.ownerOf(1n)).toEqualAddress(bob);
        Assert.expect(await nft.balanceOf(alice)).toEqual(2n);
        Assert.expect(await nft.balanceOf(bob)).toEqual(1n);
    });

    await vm.it('transferFrom reverts when called by a non-owner/non-approved', async () => {
        await Assert.expect(async () => {
            await nft.transferFrom(alice, bob, 1n, bob);
        }).toThrow();
    });

    await vm.it('approve grants a spender the right to transfer a specific token', async () => {
        await nft.approve(bob, 1n, alice);
        Assert.expect(await nft.getApproved(1n)).toEqualAddress(bob);
    });

    await vm.it('approved spender can transferFrom', async () => {
        await nft.approve(bob, 1n, alice);
        await nft.transferFrom(alice, bob, 1n, bob);
        Assert.expect(await nft.ownerOf(1n)).toEqualAddress(bob);
    });

    await vm.it('setApprovalForAll grants operator approval', async () => {
        await nft.setApprovalForAll(operator, true, alice);
        Assert.expect(await nft.isApprovedForAll(alice, operator)).toEqual(true);
    });

    await vm.it('setApprovalForAll can revoke operator approval', async () => {
        await nft.setApprovalForAll(operator, true, alice);
        await nft.setApprovalForAll(operator, false, alice);
        Assert.expect(await nft.isApprovedForAll(alice, operator)).toEqual(false);
    });

    await vm.it('operator can transfer any token owned by the approver', async () => {
        await nft.setApprovalForAll(operator, true, alice);
        await nft.transferFrom(alice, bob, 1n, operator);
        Assert.expect(await nft.ownerOf(1n)).toEqualAddress(bob);
    });

    await vm.it('tokenOfOwnerByIndex returns correct token ID', async () => {
        Assert.expect(await nft.tokenOfOwnerByIndex(alice, 0n)).toEqual(1n);
    });

    await vm.it('getAllTokensOfOwner returns all owned tokens', async () => {
        const tokens = await nft.getAllTokensOfOwner(alice);
        Assert.expect(tokens.length).toEqual(3);
    });

    await vm.it('tokenOfOwnerByIndex reverts when index is out of bounds', async () => {
        await Assert.expect(async () => {
            await nft.tokenOfOwnerByIndex(alice, 99n);
        }).toThrow();
    });
});

// ── Suite 9: burn ─────────────────────────────────────────────────────────────

await opnet('NFTCollection — burn', async (vm: OPNetUnit) => {
    let nft: NFTCollection;
    const holder: Address = Blockchain.generateRandomAddress();

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        nft = new NFTCollection({
            file: NFT_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
            deploymentCalldata: buildCollectionCalldata(
                'Test NFT', 'TNFT', 'https://meta.example.com/', 1000n, 0n, 0n, '', owner,
            ),
        });
        Blockchain.register(nft);
        await nft.init();
        await nft.airdrop(holder, 3n, { sender: owner });
    });

    vm.afterEach(() => {
        nft.dispose();
        Blockchain.dispose();
    });

    await vm.it('token owner can burn their token', async () => {
        await nft.burn(1n, holder);
        Assert.expect(await nft.balanceOf(holder)).toEqual(2n);
        Assert.expect(await nft.totalSupply()).toEqual(2n);
    });

    await vm.it('non-owner cannot burn a token', async () => {
        await Assert.expect(async () => {
            await nft.burn(1n, stranger);
        }).toThrow();
    });

    await vm.it('burned token no longer has an owner', async () => {
        await nft.burn(1n, holder);
        await Assert.expect(async () => {
            await nft.ownerOf(1n);
        }).toThrow('Token does not exist');
    });
});
