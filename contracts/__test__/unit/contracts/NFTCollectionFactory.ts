import { Address } from '@btc-vision/transaction';
import { BinaryReader, BinaryWriter } from '@btc-vision/transaction';
import {
    BytecodeManager,
    CallResponse,
    ContractDetails,
    ContractRuntime,
} from '@btc-vision/unit-test-framework';

export interface CollectionCreatedEvent {
    creator: Address;
    collection: Address;
}

export interface NFTCollectionFactoryParams extends ContractDetails {
    readonly file: string;
}

/**
 * NFTCollectionFactory — unit-test wrapper for the NFTCollectionFactory AssemblyScript contract.
 */
export class NFTCollectionFactory extends ContractRuntime {
    readonly file: string;

    readonly setTemplateAddressSelector = Number(
        `0x${this.abiCoder.encodeSelector('setTemplateAddress(address)')}`,
    );
    readonly createCollectionSelector = Number(
        `0x${this.abiCoder.encodeSelector('createCollection(string,string,string,uint256,uint256,uint256,string)')}`,
    );
    readonly getTemplateAddressSelector = Number(
        `0x${this.abiCoder.encodeSelector('getTemplateAddress()')}`,
    );
    readonly getCollectionCountSelector = Number(
        `0x${this.abiCoder.encodeSelector('getCollectionCount()')}`,
    );
    readonly getCollectionByIndexSelector = Number(
        `0x${this.abiCoder.encodeSelector('getCollectionByIndex(uint256)')}`,
    );
    readonly getCollectionCreatorSelector = Number(
        `0x${this.abiCoder.encodeSelector('getCollectionCreator(address)')}`,
    );

    constructor(params: NFTCollectionFactoryParams) {
        super(params);
        this.file = params.file;
    }

    // ── Admin ────────────────────────────────────────────────────────────────

    /** Deployer-only: sets the NFTCollection template address (can only be called once). */
    async setTemplateAddress(templateAddress: Address, sender: Address): Promise<CallResponse> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.setTemplateAddressSelector);
        writer.writeAddress(templateAddress);
        return await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender,
            txOrigin: sender,
        });
    }

    // ── Public ───────────────────────────────────────────────────────────────

    /**
     * Deploys a new NFTCollection owned by `sender`.
     * Returns the decoded collection address alongside the raw CallResponse.
     */
    async createCollection(
        name: string,
        symbol: string,
        baseURI: string,
        maxSupply: bigint,
        mintPrice: bigint,
        maxPerWallet: bigint,
        treasury: string,
        sender: Address,
    ): Promise<{ response: CallResponse; collectionAddress: Address }> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.createCollectionSelector);
        writer.writeStringWithLength(name);
        writer.writeStringWithLength(symbol);
        writer.writeStringWithLength(baseURI);
        writer.writeU256(maxSupply);
        writer.writeU256(mintPrice);
        writer.writeU256(maxPerWallet);
        writer.writeStringWithLength(treasury);
        const response = await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender,
            txOrigin: sender,
        });
        const reader = new BinaryReader(response.response);
        const collectionAddress = reader.readAddress();
        return { response, collectionAddress };
    }

    // ── Views ────────────────────────────────────────────────────────────────

    async getTemplateAddress(): Promise<Address> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.getTemplateAddressSelector);
        const result = await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            saveStates: false,
        });
        const reader = new BinaryReader(result.response);
        return reader.readAddress();
    }

    async getCollectionCount(): Promise<bigint> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.getCollectionCountSelector);
        const result = await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            saveStates: false,
        });
        const reader = new BinaryReader(result.response);
        return reader.readU256();
    }

    async getCollectionByIndex(index: bigint): Promise<Address> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.getCollectionByIndexSelector);
        writer.writeU256(index);
        const result = await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            saveStates: false,
        });
        const reader = new BinaryReader(result.response);
        return reader.readAddress();
    }

    async getCollectionCreator(collection: Address): Promise<Address> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.getCollectionCreatorSelector);
        writer.writeAddress(collection);
        const result = await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            saveStates: false,
        });
        const reader = new BinaryReader(result.response);
        return reader.readAddress();
    }

    // ── Event decoding (static) ──────────────────────────────────────────────

    static decodeCollectionCreatedEvent(data: Uint8Array): CollectionCreatedEvent {
        const reader = new BinaryReader(data);
        const creator = reader.readAddress();
        const collection = reader.readAddress();
        return { creator, collection };
    }

    // ── Framework hooks ─────────────────────────────────────────────────────

    protected defineRequiredBytecodes(): void {
        BytecodeManager.loadBytecode(this.file, this.address);
    }

    protected handleError(error: Error): Error {
        return new Error(`(in NFTCollectionFactory: ${this.address}) OP_NET: ${error.stack}`);
    }
}

/**
 * Helper: builds the deployment calldata buffer for NFTCollectionFactory.
 * Pass Address.dead() / zero to deploy without a template (call setTemplateAddress afterwards).
 */
export function buildFactoryCalldata(templateAddress: Address) {
    const writer = new BinaryWriter();
    writer.writeAddress(templateAddress);
    return writer.getBuffer();
}
