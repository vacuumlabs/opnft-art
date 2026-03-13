import { ABIDataTypes, Address, BinaryReader, BinaryWriter } from '@btc-vision/transaction';
import { BytecodeManager, ContractDetails, ContractRuntime } from '@btc-vision/unit-test-framework';
import { encodeSelectorWithParams, OptionalExecuteParams } from './utils.js';

export type ListingInfo = {
  seller: Address;
  collection: Address;
  tokenId: bigint;
  price: bigint;
  currency: Address;
  status: number; // 0=Active, 1=Sold, 2=Cancelled
};

export type ListingForTokenInfo = {
  listingId: bigint;
  seller: Address;
  price: bigint;
  currency: Address;
};

/**
 * Marketplace contract interface for unit tests.
 */
export class Marketplace extends ContractRuntime {
  protected readonly createListingSelector = encodeSelectorWithParams(
    'createListing',
    ABIDataTypes.ADDRESS,
    ABIDataTypes.UINT256,
    ABIDataTypes.UINT256,
    ABIDataTypes.ADDRESS,
  );
  protected readonly cancelListingSelector = encodeSelectorWithParams(
    'cancelListing',
    ABIDataTypes.UINT256,
  );
  protected readonly buySelector = encodeSelectorWithParams(
    'buy',
    ABIDataTypes.UINT256,
  );
  protected readonly getListingSelector = encodeSelectorWithParams(
    'getListing',
    ABIDataTypes.UINT256,
  );
  protected readonly getListingForTokenSelector = encodeSelectorWithParams(
    'getListingForToken',
    ABIDataTypes.ADDRESS,
    ABIDataTypes.UINT256,
  );
  protected readonly updateListingPriceSelector = encodeSelectorWithParams(
    'updateListingPrice',
    ABIDataTypes.UINT256,
    ABIDataTypes.UINT256,
    ABIDataTypes.ADDRESS,
  );

  constructor(details: ContractDetails) {
    super(details);
  }

  private async getResponse(
    calldata: Uint8Array,
    params?: OptionalExecuteParams,
  ): Promise<BinaryReader> {
    const result = await this.execute({
      calldata,
      ...params,
    });

    if (result.error) {
      throw result.error;
    }

    return new BinaryReader(result.response);
  }

  public async createListing(
    collection: Address,
    tokenId: bigint,
    price: bigint,
    currency: Address,
    params?: OptionalExecuteParams,
  ): Promise<bigint> {
    const calldata = new BinaryWriter();
    calldata.writeSelector(this.createListingSelector);
    calldata.writeAddress(collection);
    calldata.writeU256(tokenId);
    calldata.writeU256(price);
    calldata.writeAddress(currency);

    const reader = await this.getResponse(calldata.getBuffer(), params);
    return reader.readU256();
  }

  public async cancelListing(
    listingId: bigint,
    params?: OptionalExecuteParams,
  ): Promise<boolean> {
    const calldata = new BinaryWriter();
    calldata.writeSelector(this.cancelListingSelector);
    calldata.writeU256(listingId);

    const reader = await this.getResponse(calldata.getBuffer(), params);
    return reader.readBoolean();
  }

  public async buy(
    listingId: bigint,
    params?: OptionalExecuteParams,
  ): Promise<boolean> {
    const calldata = new BinaryWriter();
    calldata.writeSelector(this.buySelector);
    calldata.writeU256(listingId);

    const reader = await this.getResponse(calldata.getBuffer(), params);
    return reader.readBoolean();
  }

  public async getListing(
    listingId: bigint,
    params?: OptionalExecuteParams,
  ): Promise<ListingInfo> {
    const calldata = new BinaryWriter();
    calldata.writeSelector(this.getListingSelector);
    calldata.writeU256(listingId);

    const reader = await this.getResponse(calldata.getBuffer(), params);

    return {
      seller: reader.readAddress(),
      collection: reader.readAddress(),
      tokenId: reader.readU256(),
      price: reader.readU256(),
      currency: reader.readAddress(),
      status: reader.readU8(),
    };
  }

  public async getListingForToken(
    collection: Address,
    tokenId: bigint,
    params?: OptionalExecuteParams,
  ): Promise<ListingForTokenInfo> {
    const calldata = new BinaryWriter();
    calldata.writeSelector(this.getListingForTokenSelector);
    calldata.writeAddress(collection);
    calldata.writeU256(tokenId);

    const reader = await this.getResponse(calldata.getBuffer(), params);

    return {
      listingId: reader.readU256(),
      seller: reader.readAddress(),
      price: reader.readU256(),
      currency: reader.readAddress(),
    };
  }

  public async updateListingPrice(
    listingId: bigint,
    newPrice: bigint,
    currency: Address,
    params?: OptionalExecuteParams,
  ): Promise<boolean> {
    const calldata = new BinaryWriter();
    calldata.writeSelector(this.updateListingPriceSelector);
    calldata.writeU256(listingId);
    calldata.writeU256(newPrice);
    calldata.writeAddress(currency);

    const reader = await this.getResponse(calldata.getBuffer(), params);
    return reader.readBoolean();
  }

  protected defineRequiredBytecodes(): void {
    BytecodeManager.loadBytecode('./build/marketplace.wasm', this.address);
  }
}
