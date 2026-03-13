import {
  Address,
  ADDRESS_BYTE_LENGTH,
  Blockchain,
  BytesWriter,
  Calldata,
  encodeSelector,
  NetEvent,
  OP_NET,
  Revert,
  SafeMath,
  SELECTOR_BYTE_LENGTH,
  StoredU256,
  StoredMapU256,
  TransferHelper,
  U256_BYTE_LENGTH,
} from '@btc-vision/btc-runtime/runtime';
import { getNextStoredU256 } from '../utils';
import { u256 } from '@btc-vision/as-bignum/assembly';

const OWNER_OF_SELECTOR: u32 = encodeSelector('ownerOf(uint256)');
const GET_APPROVED_SELECTOR: u32 = encodeSelector('getApproved(uint256)');
const IS_APPROVED_FOR_ALL_SELECTOR: u32 = encodeSelector('isApprovedForAll(address,address)');

enum ListingStatus {
  Active = 0,
  Sold = 1,
  Cancelled = 2,
}

@final
class ListingCreatedEvent extends NetEvent {
  constructor(
    listingId: u256,
    seller: Address,
    collection: Address,
    tokenId: u256,
    price: u256,
    currency: Address,
  ) {
    const data = new BytesWriter(ADDRESS_BYTE_LENGTH * 3 + U256_BYTE_LENGTH * 3);
    data.writeU256(listingId);
    data.writeAddress(seller);
    data.writeAddress(collection);
    data.writeU256(tokenId);
    data.writeU256(price);
    data.writeAddress(currency);
    super('ListingCreated', data);
  }
}

@final
class ListingCancelledEvent extends NetEvent {
  constructor(listingId: u256, seller: Address) {
    const data = new BytesWriter(U256_BYTE_LENGTH + ADDRESS_BYTE_LENGTH);
    data.writeU256(listingId);
    data.writeAddress(seller);
    super('ListingCancelled', data);
  }
}

@final
class ListingSoldEvent extends NetEvent {
  constructor(
    listingId: u256,
    seller: Address,
    buyer: Address,
    collection: Address,
    tokenId: u256,
    price: u256,
    currency: Address,
  ) {
    const data = new BytesWriter(ADDRESS_BYTE_LENGTH * 4 + U256_BYTE_LENGTH * 3);
    data.writeU256(listingId);
    data.writeAddress(seller);
    data.writeAddress(buyer);
    data.writeAddress(collection);
    data.writeU256(tokenId);
    data.writeU256(price);
    data.writeAddress(currency);
    super('ListingSold', data);
  }
}

@final
class ListingPriceUpdatedEvent extends NetEvent {
  constructor(listingId: u256, newPrice: u256, currency: Address) {
    const data = new BytesWriter(U256_BYTE_LENGTH * 2 + ADDRESS_BYTE_LENGTH);
    data.writeU256(listingId);
    data.writeU256(newPrice);
    data.writeAddress(currency);
    super('ListingPriceUpdated', data);
  }
}

@final
export class Marketplace extends OP_NET {
  private nextListingId: StoredU256;
  private listingSellers: StoredMapU256;
  private listingCollections: StoredMapU256;
  private listingTokenIds: StoredMapU256;
  private listingPrices: StoredMapU256;
  private listingCurrencies: StoredMapU256;
  private listingStatuses: StoredMapU256;
  private activeListingsByToken: StoredMapU256;

  constructor() {
    super();
    this.nextListingId = getNextStoredU256();
    this.listingSellers = new StoredMapU256(Blockchain.nextPointer);
    this.listingCollections = new StoredMapU256(Blockchain.nextPointer);
    this.listingTokenIds = new StoredMapU256(Blockchain.nextPointer);
    this.listingPrices = new StoredMapU256(Blockchain.nextPointer);
    this.listingCurrencies = new StoredMapU256(Blockchain.nextPointer);
    this.listingStatuses = new StoredMapU256(Blockchain.nextPointer);
    this.activeListingsByToken = new StoredMapU256(Blockchain.nextPointer);
  }

  public override onDeployment(_calldata: Calldata): void {
    super.onDeployment(_calldata);
    this.nextListingId.set(u256.One);
  }

  @method(
    {
      name: 'collection',
      type: ABIDataTypes.ADDRESS,
    },
    {
      name: 'tokenId',
      type: ABIDataTypes.UINT256,
    },
    {
      name: 'price',
      type: ABIDataTypes.UINT256,
    },
    {
      name: 'currency',
      type: ABIDataTypes.ADDRESS,
    },
  )
  @returns({ name: 'listingId', type: ABIDataTypes.UINT256 })
  public createListing(calldata: Calldata): BytesWriter {
    const collection = calldata.readAddress();
    const tokenId = calldata.readU256();
    const price = calldata.readU256();
    const currency = calldata.readAddress();

    this.validateCurrencyAndPrice(currency, price);

    const seller = Blockchain.tx.sender;

    this.requireSellerOwnsNFT(collection, tokenId, seller);
    this.requireMarketplaceApproved(collection, tokenId, seller);

    const tokenKey = this.getTokenKey(collection, tokenId);
    const existingListingId = this.activeListingsByToken.get(tokenKey);
    if (!existingListingId.isZero()) {
      throw new Revert('Listing already exists for this token.');
    }

    const listingId = this.nextListingId.value;
    
    this.listingSellers.set(listingId, this.addressToU256(seller));
    this.listingCollections.set(listingId, this.addressToU256(collection));
    this.listingTokenIds.set(listingId, tokenId);
    this.listingPrices.set(listingId, price);
    this.listingCurrencies.set(listingId, this.addressToU256(currency));
    this.listingStatuses.set(listingId, u256.fromU32(ListingStatus.Active));
    this.activeListingsByToken.set(tokenKey, listingId);

    this.nextListingId.set(SafeMath.add(listingId, u256.One));

    this.emitEvent(
      new ListingCreatedEvent(listingId, seller, collection, tokenId, price, currency),
    );

    const bw = new BytesWriter(U256_BYTE_LENGTH);
    bw.writeU256(listingId);
    return bw;
  }

  @method(
    {
      name: 'listingId',
      type: ABIDataTypes.UINT256,
    },
  )
  @returns({ name: 'success', type: ABIDataTypes.BOOL })
  public cancelListing(calldata: Calldata): BytesWriter {
    const listingId = calldata.readU256();

    const seller = this.getListingSeller(listingId);
    this.requireCallerIsSeller(seller);
    this.requireListingActive(listingId);

    this.listingStatuses.set(listingId, u256.fromU32(ListingStatus.Cancelled));

    const collection = this.u256ToAddress(this.listingCollections.get(listingId));
    const tokenId = this.listingTokenIds.get(listingId);
    const tokenKey = this.getTokenKey(collection, tokenId);
    this.activeListingsByToken.set(tokenKey, u256.Zero);

    this.emitEvent(new ListingCancelledEvent(listingId, seller));

    const bw = new BytesWriter(1);
    bw.writeBoolean(true);
    return bw;
  }

  @method(
    {
      name: 'listingId',
      type: ABIDataTypes.UINT256,
    },
  )
  @returns({ name: 'success', type: ABIDataTypes.BOOL })
  public buy(calldata: Calldata): BytesWriter {
    const listingId = calldata.readU256();

    const seller = this.getListingSeller(listingId);
    this.requireListingActive(listingId);

    const collection = this.u256ToAddress(this.listingCollections.get(listingId));
    const tokenId = this.listingTokenIds.get(listingId);
    const price = this.listingPrices.get(listingId);
    const currency = this.u256ToAddress(this.listingCurrencies.get(listingId));
    const buyer = Blockchain.tx.sender;

    this.requireSellerOwnsNFT(collection, tokenId, seller);
    this.requireMarketplaceApproved(collection, tokenId, seller);

    TransferHelper.transferFrom(currency, buyer, seller, price);
    TransferHelper.transferFrom(collection, seller, buyer, tokenId);

    this.listingStatuses.set(listingId, u256.fromU32(ListingStatus.Sold));

    const tokenKey = this.getTokenKey(collection, tokenId);
    this.activeListingsByToken.set(tokenKey, u256.Zero);

    this.emitEvent(
      new ListingSoldEvent(listingId, seller, buyer, collection, tokenId, price, currency),
    );

    const bw = new BytesWriter(1);
    bw.writeBoolean(true);
    return bw;
  }

  @view()
  @method(
    {
      name: 'listingId',
      type: ABIDataTypes.UINT256,
    },
  )
  @returns(
    {
      name: 'seller',
      type: ABIDataTypes.ADDRESS,
    },
    {
      name: 'collection',
      type: ABIDataTypes.ADDRESS,
    },
    {
      name: 'tokenId',
      type: ABIDataTypes.UINT256,
    },
    {
      name: 'price',
      type: ABIDataTypes.UINT256,
    },
    {
      name: 'currency',
      type: ABIDataTypes.ADDRESS,
    },
    {
      name: 'status',
      type: ABIDataTypes.UINT8,
    },
  )
  public getListing(calldata: Calldata): BytesWriter {
    const listingId = calldata.readU256();

    const sellerU256 = this.listingSellers.get(listingId);
    if (sellerU256.isZero()) {
      throw new Revert('Listing does not exist.');
    }

    const seller = this.u256ToAddress(sellerU256);
    const collection = this.u256ToAddress(this.listingCollections.get(listingId));
    const tokenId = this.listingTokenIds.get(listingId);
    const price = this.listingPrices.get(listingId);
    const currency = this.u256ToAddress(this.listingCurrencies.get(listingId));
    const status = this.listingStatuses.get(listingId);

    const bw = new BytesWriter(ADDRESS_BYTE_LENGTH * 3 + U256_BYTE_LENGTH * 2 + 1);
    bw.writeAddress(seller);
    bw.writeAddress(collection);
    bw.writeU256(tokenId);
    bw.writeU256(price);
    bw.writeAddress(currency);
    bw.writeU8(<u8>status.toU32());
    return bw;
  }

  @view()
  @method(
    {
      name: 'collection',
      type: ABIDataTypes.ADDRESS,
    },
    {
      name: 'tokenId',
      type: ABIDataTypes.UINT256,
    },
  )
  @returns(
    {
      name: 'listingId',
      type: ABIDataTypes.UINT256,
    },
    {
      name: 'seller',
      type: ABIDataTypes.ADDRESS,
    },
    {
      name: 'price',
      type: ABIDataTypes.UINT256,
    },
    {
      name: 'currency',
      type: ABIDataTypes.ADDRESS,
    },
  )
  public getListingForToken(calldata: Calldata): BytesWriter {
    const collection = calldata.readAddress();
    const tokenId = calldata.readU256();

    const tokenKey = this.getTokenKey(collection, tokenId);
    const listingId = this.activeListingsByToken.get(tokenKey);
    if (listingId.isZero()) {
      throw new Revert('No active listing for this token.');
    }

    const seller = this.u256ToAddress(this.listingSellers.get(listingId));
    const price = this.listingPrices.get(listingId);
    const currency = this.u256ToAddress(this.listingCurrencies.get(listingId));

    const bw = new BytesWriter(U256_BYTE_LENGTH * 2 + ADDRESS_BYTE_LENGTH * 2);
    bw.writeU256(listingId);
    bw.writeAddress(seller);
    bw.writeU256(price);
    bw.writeAddress(currency);
    return bw;
  }

  @method(
    {
      name: 'listingId',
      type: ABIDataTypes.UINT256,
    },
    {
      name: 'newPrice',
      type: ABIDataTypes.UINT256,
    },
    {
      name: 'currency',
      type: ABIDataTypes.ADDRESS,
    },
  )
  @returns({ name: 'success', type: ABIDataTypes.BOOL })
  public updateListingPrice(calldata: Calldata): BytesWriter {
    const listingId = calldata.readU256();
    const newPrice = calldata.readU256();
    const currency = calldata.readAddress();

    this.requireListingActive(listingId);

    const seller = this.u256ToAddress(this.listingSellers.get(listingId));
    this.requireCallerIsSeller(seller);

    this.validateCurrencyAndPrice(currency, newPrice);

    this.listingPrices.set(listingId, newPrice);

    this.emitEvent(new ListingPriceUpdatedEvent(listingId, newPrice, currency));

    const bw = new BytesWriter(1);
    bw.writeBoolean(true);
    return bw;
  }

  private validateCurrencyAndPrice(currency: Address, price: u256): void {
    if (currency.isZero()) {
      throw new Revert('Invalid currency.');
    }

    if (price.isZero()) {
      throw new Revert('Price must be greater than zero.');
    }
  }

  private getListingSeller(listingId: u256): Address {
    const sellerU256 = this.listingSellers.get(listingId);
    if (sellerU256.isZero()) {
      throw new Revert('Listing does not exist.');
    }

    return this.u256ToAddress(sellerU256);
  }

  private requireCallerIsSeller(seller: Address): void {
    const caller = Blockchain.tx.sender;
    if (!caller.equals(seller)) {
      throw new Revert('Only seller can cancel listing.');
    }
  }

  private requireListingActive(listingId: u256): void {
    const status = this.listingStatuses.get(listingId);
    if (status.toU32() != ListingStatus.Active) {
      throw new Revert('Listing is not active.');
    }
  }

  private requireSellerOwnsNFT(collection: Address, tokenId: u256, seller: Address): void {
    const owner = this.ownerOf(collection, tokenId);
    if (!owner.equals(seller)) {
      throw new Revert('Seller is not owner of NFT.');
    }
  }

  private requireMarketplaceApproved(collection: Address, tokenId: u256, seller: Address): void {
    if (!this.isApprovedForMarketplace(collection, seller, tokenId)) {
      throw new Revert('Marketplace not approved.');
    }
  }

  private ownerOf(collection: Address, tokenId: u256): Address {
    const calldata = new BytesWriter(SELECTOR_BYTE_LENGTH + U256_BYTE_LENGTH);
    calldata.writeSelector(OWNER_OF_SELECTOR);
    calldata.writeU256(tokenId);

    const result = Blockchain.call(collection, calldata);
    return result.data.readAddress();
  }

  private isApprovedForMarketplace(collection: Address, owner: Address, tokenId: u256): bool {
    const calldata = new BytesWriter(SELECTOR_BYTE_LENGTH + ADDRESS_BYTE_LENGTH * 2);
    calldata.writeSelector(IS_APPROVED_FOR_ALL_SELECTOR);
    calldata.writeAddress(owner);
    calldata.writeAddress(this.address);

    const result = Blockchain.call(collection, calldata);
    if (result.data.readBoolean()) {
      return true;
    }

    const approvedCalldata = new BytesWriter(SELECTOR_BYTE_LENGTH + U256_BYTE_LENGTH);
    approvedCalldata.writeSelector(GET_APPROVED_SELECTOR);
    approvedCalldata.writeU256(tokenId);

    const approvedResult = Blockchain.call(collection, approvedCalldata);
    const approved = approvedResult.data.readAddress();
    return approved.equals(this.address);
  }

  private addressToU256(addr: Address): u256 {
    return u256.fromUint8ArrayBE(addr);
  }

  private u256ToAddress(value: u256): Address {
    return Address.fromUint8Array(value.toUint8Array(true));
  }

  private getTokenKey(collection: Address, tokenId: u256): u256 {
    const bw = new BytesWriter(ADDRESS_BYTE_LENGTH + U256_BYTE_LENGTH);
    bw.writeAddress(collection);
    bw.writeU256(tokenId);

    return u256.fromBytes(Blockchain.sha256(bw.getBuffer()));
  }
}
