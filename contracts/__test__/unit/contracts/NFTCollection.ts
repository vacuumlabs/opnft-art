import { Address } from '@btc-vision/transaction';
import { BinaryReader, BinaryWriter } from '@btc-vision/transaction';
import {
    BytecodeManager,
    CallResponse,
    ContractDetails,
    OP721,
} from '@btc-vision/unit-test-framework';

export interface MintInfo {
    mintingOpen: boolean;
    mintPrice: bigint;
    maxPerWallet: bigint;
    totalSupply: bigint;
    maxSupply: bigint;
    owner: Address;
    treasury: string;
}

export interface CallOptions {
    sender: Address;
    txOrigin?: Address;
}

export interface NFTCollectionParams extends ContractDetails {
    readonly file: string;
}

/**
 * NFTCollection — unit-test wrapper for the NFTCollection AssemblyScript contract.
 * Extends the framework's OP721 wrapper and adds NFTCollection-specific methods.
 */
export class NFTCollection extends OP721 {
    // NFTCollection-specific selectors
    readonly mintSelector = Number(`0x${this.abiCoder.encodeSelector('mint(uint256)')}`);
    readonly airdropSelector = Number(
        `0x${this.abiCoder.encodeSelector('airdrop(address,uint256)')}`,
    );
    readonly openMintingSelector = Number(`0x${this.abiCoder.encodeSelector('openMinting()')}`);
    readonly closeMintingSelector = Number(`0x${this.abiCoder.encodeSelector('closeMinting()')}`);
    readonly setMintPriceSelector = Number(
        `0x${this.abiCoder.encodeSelector('setMintPrice(uint256)')}`,
    );
    readonly setMaxPerWalletSelector = Number(
        `0x${this.abiCoder.encodeSelector('setMaxPerWallet(uint256)')}`,
    );
    readonly getMintInfoSelector = Number(`0x${this.abiCoder.encodeSelector('getMintInfo()')}`);
    readonly getMintedCountSelector = Number(
        `0x${this.abiCoder.encodeSelector('getMintedCount(address)')}`,
    );
    // changeMetadata ABI defines no inputs (selector encodes as changeMetadata()),
    // but the contract reads 4 strings from calldata after the selector.
    readonly changeMetadataSelector = Number(
        `0x${this.abiCoder.encodeSelector('changeMetadata()')}`,
    );
    readonly setBaseURISelectorCustom = Number(
        `0x${this.abiCoder.encodeSelector('setBaseURI(string)')}`,
    );

    constructor(params: NFTCollectionParams) {
        super(params);
    }

    // ── Views ────────────────────────────────────────────────────────────────

    async getMintInfo(): Promise<MintInfo> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.getMintInfoSelector);
        const result = await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            saveStates: false,
        });
        const reader = new BinaryReader(result.response);
        return {
            mintingOpen: reader.readBoolean(),
            mintPrice: reader.readU256(),
            maxPerWallet: reader.readU256(),
            totalSupply: reader.readU256(),
            maxSupply: reader.readU256(),
            owner: reader.readAddress(),
            treasury: reader.readStringWithLength(),
        };
    }

    async getMintedCount(addr: Address): Promise<bigint> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.getMintedCountSelector);
        writer.writeAddress(addr);
        const result = await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            saveStates: false,
        });
        const reader = new BinaryReader(result.response);
        return reader.readU256();
    }

    // ── Admin ────────────────────────────────────────────────────────────────

    async openMinting(opts: CallOptions): Promise<CallResponse> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.openMintingSelector);
        return await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender: opts.sender,
            txOrigin: opts.txOrigin ?? opts.sender,
        });
    }

    async closeMinting(opts: CallOptions): Promise<CallResponse> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.closeMintingSelector);
        return await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender: opts.sender,
            txOrigin: opts.txOrigin ?? opts.sender,
        });
    }

    async airdrop(to: Address, quantity: bigint, opts: CallOptions): Promise<CallResponse> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.airdropSelector);
        writer.writeAddress(to);
        writer.writeU256(quantity);
        return await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender: opts.sender,
            txOrigin: opts.txOrigin ?? opts.sender,
        });
    }

    async setMintPrice(price: bigint, opts: CallOptions): Promise<CallResponse> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.setMintPriceSelector);
        writer.writeU256(price);
        return await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender: opts.sender,
            txOrigin: opts.txOrigin ?? opts.sender,
        });
    }

    async setMaxPerWallet(maxPerWallet: bigint, opts: CallOptions): Promise<CallResponse> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.setMaxPerWalletSelector);
        writer.writeU256(maxPerWallet);
        return await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender: opts.sender,
            txOrigin: opts.txOrigin ?? opts.sender,
        });
    }

    async setBaseURIAs(baseURI: string, opts: CallOptions): Promise<CallResponse> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.setBaseURISelectorCustom);
        writer.writeStringWithLength(baseURI);
        return await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender: opts.sender,
            txOrigin: opts.txOrigin ?? opts.sender,
        });
    }

    async changeMetadata(
        icon: string,
        banner: string,
        description: string,
        website: string,
        opts: CallOptions,
    ): Promise<CallResponse> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.changeMetadataSelector);
        writer.writeStringWithLength(icon);
        writer.writeStringWithLength(banner);
        writer.writeStringWithLength(description);
        writer.writeStringWithLength(website);
        return await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender: opts.sender,
            txOrigin: opts.txOrigin ?? opts.sender,
        });
    }

    // ── Public Mint ──────────────────────────────────────────────────────────

    async mint(quantity: bigint, opts: CallOptions): Promise<CallResponse> {
        const writer = new BinaryWriter();
        writer.writeSelector(this.mintSelector);
        writer.writeU256(quantity);
        return await this.executeThrowOnError({
            calldata: writer.getBuffer(),
            sender: opts.sender,
            txOrigin: opts.txOrigin ?? opts.sender,
        });
    }

    // ── Framework hooks ─────────────────────────────────────────────────────

    protected override defineRequiredBytecodes(): void {
        BytecodeManager.loadBytecode(this.file, this.address);
    }

    protected override handleError(error: Error): Error {
        return new Error(`(in NFTCollection: ${this.address}) OP_NET: ${error.stack}`);
    }
}

/**
 * Helper: builds the deployment calldata buffer for NFTCollection.
 * Mirrors the order that NFTCollection.onDeployment() reads.
 */
export function buildCollectionCalldata(
    name: string,
    symbol: string,
    baseURI: string,
    maxSupply: bigint,
    mintPrice: bigint,
    maxPerWallet: bigint,
    treasury: string,
    owner: Address,
) {
    const writer = new BinaryWriter();
    writer.writeStringWithLength(name);
    writer.writeStringWithLength(symbol);
    writer.writeStringWithLength(baseURI);
    writer.writeU256(maxSupply);
    writer.writeU256(mintPrice);
    writer.writeU256(maxPerWallet);
    writer.writeStringWithLength(treasury);
    writer.writeAddress(owner);
    return writer.getBuffer();
}
