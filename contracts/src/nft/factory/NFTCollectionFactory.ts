import { u256 } from '@btc-vision/as-bignum/assembly';
import {
  ADDRESS_BYTE_LENGTH,
  Address,
  AddressMemoryMap,
  Blockchain,
  BytesWriter,
  Calldata,
  EMPTY_POINTER,
  NetEvent,
  OP_NET,
  Revert,
  SafeMath,
  StoredAddress,
  StoredMapU256,
  StoredU256,
  U256_BYTE_LENGTH,
} from '@btc-vision/btc-runtime/runtime';

/**
 * Emitted when a new NFTCollection is deployed by the factory.
 *
 * Payload layout (in order):
 *   creator     Address — wallet that called createCollection
 *   collection  Address — address of the newly deployed collection
 *
 * All other collection data (name, symbol, baseURI, mintPrice, etc.) is
 * stored on-chain and can be read directly from the collection contract.
 */
@final
class CollectionCreatedEvent extends NetEvent {
  constructor(creator: Address, collection: Address) {
    const data = new BytesWriter(ADDRESS_BYTE_LENGTH * 2);
    data.writeAddress(creator);
    data.writeAddress(collection);
    super('CollectionCreated', data);
  }
}

/**
 * NFTCollectionFactory — deploys NFTCollection instances via Blockchain.deployContractFromExisting.
 *
 * Deployment calldata: templateAddress (Address) — the pre-deployed NFTCollection template.
 * If deployed without calldata, call setTemplateAddress() afterwards.
 *
 * Salt: SHA256(creatorAddress ‖ creatorNonce) — unique per creator per deploy.
 */
@final
export class NFTCollectionFactory extends OP_NET {
  // Storage pointer declarations must stay in this order — never reorder or remove.
  private readonly templateAddressPointer: u16 = Blockchain.nextPointer;
  private readonly collectionCountPointer: u16 = Blockchain.nextPointer;
  private readonly creatorNoncePointer: u16 = Blockchain.nextPointer;
  private readonly indexToCollectionPointer: u16 = Blockchain.nextPointer;
  private readonly collectionToCreatorPointer: u16 = Blockchain.nextPointer;

  private _templateAddress: StoredAddress = new StoredAddress(this.templateAddressPointer);
  private _collectionCount: StoredU256 = new StoredU256(this.collectionCountPointer, EMPTY_POINTER);
  private _creatorNonce: AddressMemoryMap = new AddressMemoryMap(this.creatorNoncePointer);
  private _indexToCollection: StoredMapU256 = new StoredMapU256(this.indexToCollectionPointer);
  private _collectionToCreator: AddressMemoryMap = new AddressMemoryMap(this.collectionToCreatorPointer);

  public constructor() {
    super();
  }

  public override onDeployment(calldata: Calldata): void {
    if (calldata.byteLength === 0) return;
    const templateAddress = calldata.readAddress();
    if (templateAddress.isZero()) throw new Revert('Template address cannot be zero');
    this._templateAddress.value = templateAddress;
  }

  // ── Admin ─────────────────────────────────────────────────────────────────

  /** Deployer-only. Sets the NFTCollection template address. Can only be called once. */
  @method({ name: 'templateAddress', type: ABIDataTypes.ADDRESS })
  @returns({ name: 'success', type: ABIDataTypes.BOOL })
  public setTemplateAddress(calldata: Calldata): BytesWriter {
    this.onlyDeployer(Blockchain.tx.sender);

    if (!this._templateAddress.value.isZero()) throw new Revert('Template address already set');

    const templateAddress = calldata.readAddress();
    if (templateAddress.isZero()) throw new Revert('Template address cannot be zero');
    this._templateAddress.value = templateAddress;

    const writer = new BytesWriter(1);
    writer.writeBoolean(true);
    return writer;
  }

  // ── Public ────────────────────────────────────────────────────────────────

  /**
   * Deploys a new NFTCollection owned by the caller.
   * The caller becomes the collection owner and can call all admin methods on it.
   * Minting starts closed; call openMinting() on the new collection to enable it.
   */
  @method(
    { name: 'name', type: ABIDataTypes.STRING },
    { name: 'symbol', type: ABIDataTypes.STRING },
    { name: 'baseURI', type: ABIDataTypes.STRING },
    { name: 'maxSupply', type: ABIDataTypes.UINT256 },
    { name: 'mintPrice', type: ABIDataTypes.UINT256 },
    { name: 'maxPerWallet', type: ABIDataTypes.UINT256 },
    { name: 'treasury', type: ABIDataTypes.STRING },
  )
  @returns({ name: 'collectionAddress', type: ABIDataTypes.ADDRESS })
  @emit('CollectionCreated')
  public createCollection(calldata: Calldata): BytesWriter {
    const name = calldata.readStringWithLength();
    const symbol = calldata.readStringWithLength();
    const baseURI = calldata.readStringWithLength();
    const maxSupply = calldata.readU256();
    const mintPrice = calldata.readU256();
    const maxPerWallet = calldata.readU256();
    const treasury = calldata.readStringWithLength();

    const creator = Blockchain.tx.sender;

    const templateAddress = this._templateAddress.value;
    if (templateAddress.isZero()) throw new Revert('Factory not initialised: template address not set');

    const nonce = this._creatorNonce.get(creator);
    const saltInput = new BytesWriter(ADDRESS_BYTE_LENGTH + U256_BYTE_LENGTH);
    saltInput.writeAddress(creator);
    saltInput.writeU256(nonce);
    const salt = u256.fromBytes(Blockchain.sha256(saltInput.getBuffer()));

    const deployCalldataSize =
      4 + String.UTF8.byteLength(name) +
      4 + String.UTF8.byteLength(symbol) +
      4 + String.UTF8.byteLength(baseURI) +
      U256_BYTE_LENGTH * 3 +
      4 + String.UTF8.byteLength(treasury) +
      ADDRESS_BYTE_LENGTH;

    const deployCalldata = new BytesWriter(deployCalldataSize);
    deployCalldata.writeStringWithLength(name);
    deployCalldata.writeStringWithLength(symbol);
    deployCalldata.writeStringWithLength(baseURI);
    deployCalldata.writeU256(maxSupply);
    deployCalldata.writeU256(mintPrice);
    deployCalldata.writeU256(maxPerWallet);
    deployCalldata.writeStringWithLength(treasury);
    deployCalldata.writeAddress(creator);

    const collectionAddress = Blockchain.deployContractFromExisting(templateAddress, salt, deployCalldata);

    const currentCount = this._collectionCount.value;
    this._indexToCollection.set(currentCount, u256.fromUint8ArrayBE(collectionAddress));
    this._collectionToCreator.set(collectionAddress, u256.fromUint8ArrayBE(creator));
    this._collectionCount.value = SafeMath.add(currentCount, u256.One);
    this._creatorNonce.set(creator, SafeMath.add(nonce, u256.One));

    this.emitEvent(new CollectionCreatedEvent(creator, collectionAddress));

    const writer = new BytesWriter(ADDRESS_BYTE_LENGTH);
    writer.writeAddress(collectionAddress);
    return writer;
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  @view()
  @method('getTemplateAddress')
  @returns({ name: 'templateAddress', type: ABIDataTypes.ADDRESS })
  public getTemplateAddress(_calldata: Calldata): BytesWriter {
    const writer = new BytesWriter(ADDRESS_BYTE_LENGTH);
    writer.writeAddress(this._templateAddress.value);
    return writer;
  }

  @view()
  @method('getCollectionCount')
  @returns({ name: 'count', type: ABIDataTypes.UINT256 })
  public getCollectionCount(_calldata: Calldata): BytesWriter {
    const writer = new BytesWriter(U256_BYTE_LENGTH);
    writer.writeU256(this._collectionCount.value);
    return writer;
  }

  @view()
  @method({ name: 'index', type: ABIDataTypes.UINT256 })
  @returns({ name: 'collectionAddress', type: ABIDataTypes.ADDRESS })
  public getCollectionByIndex(calldata: Calldata): BytesWriter {
    const index = calldata.readU256();
    if (index >= this._collectionCount.value) throw new Revert('Index out of bounds');

    const addrAsU256 = this._indexToCollection.get(index);
    const collection = Address.fromUint8Array(addrAsU256.toUint8Array(true));

    const writer = new BytesWriter(ADDRESS_BYTE_LENGTH);
    writer.writeAddress(collection);
    return writer;
  }

  /** Returns the creator of a collection, or the zero address if unknown. */
  @view()
  @method({ name: 'collection', type: ABIDataTypes.ADDRESS })
  @returns({ name: 'creator', type: ABIDataTypes.ADDRESS })
  public getCollectionCreator(calldata: Calldata): BytesWriter {
    const collection = calldata.readAddress();
    const creatorAsU256 = this._collectionToCreator.get(collection);
    const creator = Address.fromUint8Array(creatorAsU256.toUint8Array(true));

    const writer = new BytesWriter(ADDRESS_BYTE_LENGTH);
    writer.writeAddress(creator);
    return writer;
  }
}
