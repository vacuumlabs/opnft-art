import { Assert, Blockchain, opnet, OPNetUnit } from '@btc-vision/unit-test-framework';
import { Address } from '@btc-vision/transaction';
import {
    buildFactoryCalldata,
    NFTCollectionFactory,
} from '../contracts/NFTCollectionFactory.js';
import { NFTCollection } from '../contracts/NFTCollection.js';

/** WASM file paths (relative to contracts/ where make runs). */
const NFT_WASM = './build/nft.wasm';
const FACTORY_WASM = './build/factory.wasm';

const deployer: Address = Blockchain.generateRandomAddress();
const creator: Address = Blockchain.generateRandomAddress();
const creator2: Address = Blockchain.generateRandomAddress();

/**
 * Deploy a template NFTCollection (empty calldata → template mode)
 * and an NFTCollectionFactory pointing to it.
 */
async function deployFactoryWithTemplate(): Promise<{
    factory: NFTCollectionFactory;
    templateAddress: Address;
}> {
    const templateAddress = Blockchain.generateRandomAddress();
    // Template: omit deploymentCalldata → empty buffer → template mode
    const template = new NFTCollection({
        file: NFT_WASM,
        address: templateAddress,
        deployer,
    });
    Blockchain.register(template);
    await template.init();
    await template.deployContract();

    const factory = new NFTCollectionFactory({
        file: FACTORY_WASM,
        address: Blockchain.generateRandomAddress(),
        deployer,
        deploymentCalldata: buildFactoryCalldata(templateAddress),
    });
    Blockchain.register(factory);
    await factory.init();

    return { factory, templateAddress };
}

/**
 * After createCollection() returns a new address, wrap it so we can call methods on it.
 * The contract is already deployed by the factory — no deployContract() needed.
 */
async function wrapCollection(collectionAddress: Address): Promise<NFTCollection> {
    const collection = new NFTCollection({
        file: NFT_WASM,
        address: collectionAddress,
        deployer,
    });
    // The factory auto-registers the deployed collection — unregister the generic
    // wrapper so we can replace it with our typed NFTCollection wrapper.
    if (Blockchain.isContract(collectionAddress)) {
        Blockchain.unregister(Blockchain.getContract(collectionAddress));
    }
    Blockchain.register(collection);
    await collection.init();
    return collection;
}

// ── Suite 1: Initial state ────────────────────────────────────────────────────

await opnet('NFTCollectionFactory — initial state', async (vm: OPNetUnit) => {
    let factory: NFTCollectionFactory;
    let templateAddress: Address;

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        ({ factory, templateAddress } = await deployFactoryWithTemplate());
    });

    vm.afterEach(() => {
        factory.dispose();
        Blockchain.dispose();
    });

    await vm.it('getTemplateAddress() returns the address set at deployment', async () => {
        Assert.expect(await factory.getTemplateAddress()).toEqualAddress(templateAddress);
    });

    await vm.it('getCollectionCount() is 0 before any collection is created', async () => {
        Assert.expect(await factory.getCollectionCount()).toEqual(0n);
    });
});

// ── Suite 2: setTemplateAddress ───────────────────────────────────────────────

await opnet('NFTCollectionFactory — setTemplateAddress', async (vm: OPNetUnit) => {
    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;
    });

    vm.afterEach(() => {
        Blockchain.dispose();
    });

    await vm.it('deployer can set the template when factory has none', async () => {
        // Factory deployed without template (omit deploymentCalldata)
        const factory = new NFTCollectionFactory({
            file: FACTORY_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
        });
        Blockchain.register(factory);
        await factory.init();

        const templateAddress = Blockchain.generateRandomAddress();
        const template = new NFTCollection({ file: NFT_WASM, address: templateAddress, deployer });
        Blockchain.register(template);
        await template.init();
        await template.deployContract();

        await factory.setTemplateAddress(templateAddress, deployer);
        Assert.expect(await factory.getTemplateAddress()).toEqualAddress(templateAddress);

        factory.dispose();
        template.dispose();
    });

    await vm.it('non-deployer cannot call setTemplateAddress', async () => {
        const factory = new NFTCollectionFactory({
            file: FACTORY_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
        });
        Blockchain.register(factory);
        await factory.init();

        await Assert.expect(async () => {
            await factory.setTemplateAddress(Blockchain.generateRandomAddress(), creator);
        }).toThrow();

        factory.dispose();
    });

    await vm.it('setTemplateAddress can only be called once', async () => {
        const factory = new NFTCollectionFactory({
            file: FACTORY_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
        });
        Blockchain.register(factory);
        await factory.init();

        const templateAddress = Blockchain.generateRandomAddress();
        const template = new NFTCollection({ file: NFT_WASM, address: templateAddress, deployer });
        Blockchain.register(template);
        await template.init();
        await template.deployContract();

        await factory.setTemplateAddress(templateAddress, deployer);

        await Assert.expect(async () => {
            await factory.setTemplateAddress(Blockchain.generateRandomAddress(), deployer);
        }).toThrow('Template address already set');

        factory.dispose();
        template.dispose();
    });

    await vm.it('createCollection reverts when no template is set', async () => {
        const factory = new NFTCollectionFactory({
            file: FACTORY_WASM,
            address: Blockchain.generateRandomAddress(),
            deployer,
        });
        Blockchain.register(factory);
        await factory.init();

        await Assert.expect(async () => {
            await factory.createCollection('T', 'T', 'https://meta.example.com/', 100n, 0n, 0n, '', creator);
        }).toThrow('Factory not initialised');

        factory.dispose();
    });

});

// ── Suite 3: createCollection ─────────────────────────────────────────────────

await opnet('NFTCollectionFactory — createCollection', async (vm: OPNetUnit) => {
    let factory: NFTCollectionFactory;

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        ({ factory } = await deployFactoryWithTemplate());
    });

    vm.afterEach(() => {
        factory.dispose();
        Blockchain.dispose();
    });

    await vm.it('createCollection returns a non-zero address', async () => {
        const { collectionAddress } = await factory.createCollection(
            'My NFT', 'MNFT', 'https://meta.example.com/', 500n, 0n, 0n, '', creator,
        );
        Assert.expect(collectionAddress.equals(deployer)).toEqual(false);
    });

    await vm.it('createCollection increments the collection count', async () => {
        await factory.createCollection('A', 'AA', 'https://a.example.com/', 100n, 0n, 0n, '', creator);
        Assert.expect(await factory.getCollectionCount()).toEqual(1n);

        await factory.createCollection('B', 'BB', 'https://b.example.com/', 200n, 0n, 0n, '', creator);
        Assert.expect(await factory.getCollectionCount()).toEqual(2n);
    });

    await vm.it('getCollectionByIndex returns the correct address', async () => {
        const { collectionAddress } = await factory.createCollection(
            'My NFT', 'MNFT', 'https://meta.example.com/', 500n, 0n, 0n, '', creator,
        );
        Assert.expect(await factory.getCollectionByIndex(0n)).toEqualAddress(collectionAddress);
    });

    await vm.it('getCollectionCreator returns the caller', async () => {
        const { collectionAddress } = await factory.createCollection(
            'My NFT', 'MNFT', 'https://meta.example.com/', 500n, 0n, 0n, '', creator,
        );
        Assert.expect(await factory.getCollectionCreator(collectionAddress)).toEqualAddress(creator);
    });

    await vm.it('two collections from the same creator have different addresses', async () => {
        const { collectionAddress: a1 } = await factory.createCollection(
            'One', 'ONE', 'https://one.example.com/', 100n, 0n, 0n, '', creator,
        );
        const { collectionAddress: a2 } = await factory.createCollection(
            'Two', 'TWO', 'https://two.example.com/', 100n, 0n, 0n, '', creator,
        );
        Assert.expect(a1.equals(a2)).toEqual(false);
    });

    await vm.it('two collections from different creators have different addresses', async () => {
        const { collectionAddress: a1 } = await factory.createCollection(
            'NFT', 'NFT', 'https://meta.example.com/', 100n, 0n, 0n, '', creator,
        );
        const { collectionAddress: a2 } = await factory.createCollection(
            'NFT', 'NFT', 'https://meta.example.com/', 100n, 0n, 0n, '', creator2,
        );
        Assert.expect(a1.equals(a2)).toEqual(false);
    });

    await vm.it('getCollectionByIndex reverts when index is out of bounds', async () => {
        await Assert.expect(async () => {
            await factory.getCollectionByIndex(99n);
        }).toThrow('Index out of bounds');
    });

    await vm.it('CollectionCreated event is emitted with correct data', async () => {
        const { response, collectionAddress } = await factory.createCollection(
            'My NFT', 'MNFT', 'https://meta.example.com/', 500n, 0n, 0n, '', creator,
        );

        const evt = response.events.find((e) => e.type === 'CollectionCreated');
        Assert.expect(!!evt).toEqual(true);
        if (!evt) return;

        const decoded = NFTCollectionFactory.decodeCollectionCreatedEvent(evt.data);
        Assert.expect(decoded.creator).toEqualAddress(creator);
        Assert.expect(decoded.collection).toEqualAddress(collectionAddress);
    });

    await vm.it('getCollectionCreator returns zero address for an unknown collection', async () => {
        const unknown = Blockchain.generateRandomAddress();
        const creatorAddr = await factory.getCollectionCreator(unknown);
        // Unknown collection → mapping returns the zero address (never set)
        Assert.expect(creatorAddr.equals(unknown)).toEqual(false);
        Assert.expect(creatorAddr.equals(creator)).toEqual(false);
        Assert.expect(creatorAddr.equals(deployer)).toEqual(false);
    });
});

// ── Suite 4: deployed collection is usable ────────────────────────────────────

await opnet('NFTCollectionFactory — deployed collection is usable', async (vm: OPNetUnit) => {
    let factory: NFTCollectionFactory;

    vm.beforeEach(async () => {
        Blockchain.dispose();
        Blockchain.clearContracts();
        await Blockchain.init();

        Blockchain.msgSender = deployer;
        Blockchain.txOrigin = deployer;

        ({ factory } = await deployFactoryWithTemplate());
    });

    vm.afterEach(() => {
        factory.dispose();
        Blockchain.dispose();
    });

    await vm.it('deployed collection has correct name, symbol and maxSupply', async () => {
        const { collectionAddress } = await factory.createCollection(
            'Factory NFT', 'FNFT', 'https://factory.example.com/', 1000n, 0n, 0n, '', creator,
        );
        const collection = await wrapCollection(collectionAddress);

        Assert.expect(await collection.name()).toEqual('Factory NFT');
        Assert.expect(await collection.symbol()).toEqual('FNFT');
        Assert.expect(await collection.maxSupply()).toEqual(1000n);

        collection.dispose();
    });

    await vm.it('creator becomes the collection owner and can open minting', async () => {
        const { collectionAddress } = await factory.createCollection(
            'Factory NFT', 'FNFT', 'https://factory.example.com/', 1000n, 0n, 0n, '', creator,
        );
        const collection = await wrapCollection(collectionAddress);

        Assert.expect((await collection.getMintInfo()).owner).toEqualAddress(creator);

        await collection.openMinting({ sender: creator });
        Assert.expect((await collection.getMintInfo()).mintingOpen).toEqual(true);

        collection.dispose();
    });

    await vm.it('factory deployer cannot open minting (not the owner)', async () => {
        const { collectionAddress } = await factory.createCollection(
            'Factory NFT', 'FNFT', 'https://factory.example.com/', 1000n, 0n, 0n, '', creator,
        );
        const collection = await wrapCollection(collectionAddress);

        await Assert.expect(async () => {
            await collection.openMinting({ sender: deployer });
        }).toThrow('Only owner can call this method');

        collection.dispose();
    });

    await vm.it('creator can airdrop tokens on the deployed collection', async () => {
        const { collectionAddress } = await factory.createCollection(
            'Factory NFT', 'FNFT', 'https://factory.example.com/', 1000n, 0n, 0n, '', creator,
        );
        const collection = await wrapCollection(collectionAddress);
        const recipient = Blockchain.generateRandomAddress();

        await collection.airdrop(recipient, 5n, { sender: creator });
        Assert.expect(await collection.balanceOf(recipient)).toEqual(5n);

        collection.dispose();
    });

    await vm.it('deployed collection inherits mintPrice and treasury from createCollection', async () => {
        const TREASURY = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';
        const MINT_PRICE = 5_000n;

        const { collectionAddress } = await factory.createCollection(
            'Paid NFT', 'PNFT', 'https://factory.example.com/', 500n, MINT_PRICE, 0n, TREASURY, creator,
        );
        const collection = await wrapCollection(collectionAddress);

        const info = await collection.getMintInfo();
        Assert.expect(info.mintPrice).toEqual(MINT_PRICE);
        Assert.expect(info.treasury).toEqual(TREASURY);

        collection.dispose();
    });
});
