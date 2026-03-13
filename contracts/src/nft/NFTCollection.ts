import { u256 } from '@btc-vision/as-bignum/assembly';
import {
  ADDRESS_BYTE_LENGTH,
  Address,
  AddressMemoryMap,
  Blockchain,
  BytesWriter,
  Calldata,
  EMPTY_POINTER,
  OP721,
  OP721InitParameters,
  Revert,
  SafeMath,
  StoredAddress,
  StoredBoolean,
  StoredString,
  StoredU256,
  U256_BYTE_LENGTH,
} from '@btc-vision/btc-runtime/runtime';

/**
 * NFTCollection — OP721-based NFT collection deployed by NFTCollectionFactory.
 *
 * Deployment calldata (written by the factory, in order):
 *   name          string
 *   symbol        string
 *   baseURI       string
 *   maxSupply     u256
 *   mintPrice     u256   satoshis per NFT; 0 = free mint
 *   maxPerWallet  u256   0 = no cap
 *   treasury      string Bitcoin address that receives mint payments
 *   owner         Address creator's address; gates all admin methods
 *
 * BTC payment: when mintPrice > 0 the mint transaction must include a Bitcoin
 * output paying (mintPrice × quantity) sats to the treasury address.
 * Use setTransactionDetails() on the frontend to inject this output into the
 * simulation before calling mint().
 */
@final
export class NFTCollection extends OP721 {
  private readonly MAX_MINT_PER_TX: u256 = u256.fromU32(100);
  // MAX_URI_LENGTH mirrors the value in OP721 (not re-exported by the runtime index).
  private readonly MAX_URI_LENGTH: u32 = 200;

  // Storage pointer declarations must stay in this order — never reorder or remove.
  private readonly mintingOpenPointer: u16 = Blockchain.nextPointer;
  private readonly mintPricePointer: u16 = Blockchain.nextPointer;
  private readonly maxPerWalletPointer: u16 = Blockchain.nextPointer;
  private readonly mintedCountPointer: u16 = Blockchain.nextPointer;
  private readonly treasuryPointer: u16 = Blockchain.nextPointer;
  private readonly ownerPointer: u16 = Blockchain.nextPointer;
  private readonly reentrancyLockPointer: u16 = Blockchain.nextPointer;

  private _mintingOpen: StoredBoolean = new StoredBoolean(this.mintingOpenPointer, false);
  private _mintPrice: StoredU256 = new StoredU256(this.mintPricePointer, EMPTY_POINTER);
  private _maxPerWallet: StoredU256 = new StoredU256(this.maxPerWalletPointer, EMPTY_POINTER);
  /** Tracks public-mint counts per wallet. Airdropped tokens are excluded. */
  private _mintedCount: AddressMemoryMap = new AddressMemoryMap(this.mintedCountPointer);
  private _treasury: StoredString = new StoredString(this.treasuryPointer);
  private _owner: StoredAddress = new StoredAddress(this.ownerPointer);
  private _reentrancyLock: StoredBoolean = new StoredBoolean(this.reentrancyLockPointer, false);

  public constructor() {
    super();
  }

  public override onDeployment(calldata: Calldata): void {
    // Empty calldata = template deploy; skip init (template is never minted from).
    if (calldata.byteLength === 0) return;

    const name = calldata.readStringWithLength();
    const symbol = calldata.readStringWithLength();
    const baseURI = calldata.readStringWithLength();
    const maxSupply = calldata.readU256();
    const mintPrice = calldata.readU256();
    const maxPerWallet = calldata.readU256();
    const treasury = calldata.readStringWithLength();
    const owner = calldata.readAddress();

    if (maxSupply.isZero()) throw new Revert('Max supply cannot be zero');
    if (owner.isZero()) throw new Revert('Owner cannot be the zero address');
    if (<u32>baseURI.length > this.MAX_URI_LENGTH) throw new Revert('Base URI exceeds maximum length');
    if (!mintPrice.isZero() && treasury.length === 0) {
      throw new Revert('Treasury address required when mint price is set');
    }

    this.instantiate(new OP721InitParameters(name, symbol, baseURI, maxSupply));

    this._mintPrice.value = mintPrice;
    this._maxPerWallet.value = maxPerWallet;
    this._treasury.value = treasury;
    this._owner.value = owner;
  }

  // ── Access control ────────────────────────────────────────────────────────

  /**
   * Reverts unless the caller is the stored owner.
   * Used instead of onlyDeployer because factory-deployed collections have
   * the factory contract as their OPNet deployer, not the creator's wallet.
   */
  private onlyOwner(): void {
    if (!Blockchain.tx.sender.equals(this._owner.value)) {
      throw new Revert('Only owner can call this method');
    }
  }

  // ── Public mint ───────────────────────────────────────────────────────────

  @method({ name: 'quantity', type: ABIDataTypes.UINT256 })
  @returns({ name: 'firstTokenId', type: ABIDataTypes.UINT256 })
  @emit('Transferred')
  public mint(calldata: Calldata): BytesWriter {
    if (this._reentrancyLock.value) throw new Revert('ReentrancyGuard: LOCKED');
    this._reentrancyLock.value = true;

    if (!this._mintingOpen.value) {
      throw new Revert('Minting is not open');
    }

    const quantity = calldata.readU256();
    const to = Blockchain.tx.sender;

    const price = this._mintPrice.value;
    if (!price.isZero()) {
      this._verifyBTCPayment(SafeMath.mul(price, quantity));
    }

    const startTokenId = this._nextTokenId.value;
    this._mintWithCap(to, quantity);

    this._reentrancyLock.value = false;

    const writer = new BytesWriter(U256_BYTE_LENGTH);
    writer.writeU256(startTokenId);
    return writer;
  }

  // ── Admin ─────────────────────────────────────────────────────────────────

  @method(
    { name: 'to', type: ABIDataTypes.ADDRESS },
    { name: 'quantity', type: ABIDataTypes.UINT256 },
  )
  @returns({ name: 'firstTokenId', type: ABIDataTypes.UINT256 })
  @emit('Transferred')
  public airdrop(calldata: Calldata): BytesWriter {
    this.onlyOwner();

    const to = calldata.readAddress();
    const quantity = calldata.readU256();
    const startTokenId = this._nextTokenId.value;

    this._mintTokens(to, quantity);

    const writer = new BytesWriter(U256_BYTE_LENGTH);
    writer.writeU256(startTokenId);
    return writer;
  }

  @method('openMinting')
  @returns({ name: 'success', type: ABIDataTypes.BOOL })
  public openMinting(_calldata: Calldata): BytesWriter {
    this.onlyOwner();
    this._mintingOpen.value = true;

    const writer = new BytesWriter(1);
    writer.writeBoolean(true);
    return writer;
  }

  @method('closeMinting')
  @returns({ name: 'success', type: ABIDataTypes.BOOL })
  public closeMinting(_calldata: Calldata): BytesWriter {
    this.onlyOwner();
    this._mintingOpen.value = false;

    const writer = new BytesWriter(1);
    writer.writeBoolean(true);
    return writer;
  }

  @method({ name: 'price', type: ABIDataTypes.UINT256 })
  @returns({ name: 'success', type: ABIDataTypes.BOOL })
  public setMintPrice(calldata: Calldata): BytesWriter {
    this.onlyOwner();
    this._mintPrice.value = calldata.readU256();

    const writer = new BytesWriter(1);
    writer.writeBoolean(true);
    return writer;
  }

  @method({ name: 'maxPerWallet', type: ABIDataTypes.UINT256 })
  @returns({ name: 'success', type: ABIDataTypes.BOOL })
  public setMaxPerWallet(calldata: Calldata): BytesWriter {
    this.onlyOwner();
    this._maxPerWallet.value = calldata.readU256();

    const writer = new BytesWriter(1);
    writer.writeBoolean(true);
    return writer;
  }

  // ── OP721 admin overrides (onlyOwner instead of onlyDeployer) ─────────────

  @method({ name: 'baseURI', type: ABIDataTypes.STRING })
  @emit('URI')
  public override setBaseURI(calldata: Calldata): BytesWriter {
    this.onlyOwner();

    const baseURI = calldata.readStringWithLength();
    if (baseURI.length == 0) throw new Revert('Base URI cannot be empty');
    if (<u32>baseURI.length > this.MAX_URI_LENGTH) {
      throw new Revert('Base URI exceeds maximum length');
    }
    this._setBaseURI(baseURI);
    return new BytesWriter(0);
  }

  @method('changeMetadata')
  public override changeMetadata(calldata: Calldata): BytesWriter {
    this.onlyOwner();

    const icon        = calldata.readStringWithLength();
    const banner      = calldata.readStringWithLength();
    const description = calldata.readStringWithLength();
    const website     = calldata.readStringWithLength();

    if (icon.length == 0)        throw new Revert('Icon cannot be empty');
    if (banner.length == 0)      throw new Revert('Banner cannot be empty');
    if (description.length == 0) throw new Revert('Description cannot be empty');
    if (website.length == 0)     throw new Revert('Website cannot be empty');

    this._collectionIcon.value        = icon;
    this._collectionBanner.value      = banner;
    this._collectionDescription.value = description;
    this._collectionWebsite.value     = website;

    return new BytesWriter(0);
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  @view()
  @method('getMintInfo')
  @returns(
    { name: 'mintingOpen', type: ABIDataTypes.BOOL },
    { name: 'mintPrice', type: ABIDataTypes.UINT256 },
    { name: 'maxPerWallet', type: ABIDataTypes.UINT256 },
    { name: 'totalSupply', type: ABIDataTypes.UINT256 },
    { name: 'maxSupply', type: ABIDataTypes.UINT256 },
    { name: 'owner', type: ABIDataTypes.ADDRESS },
    { name: 'treasury', type: ABIDataTypes.STRING },
  )
  public getMintInfo(_calldata: Calldata): BytesWriter {
    const treasury = this._treasury.value;
    const writer = new BytesWriter(1 + 4 * U256_BYTE_LENGTH + ADDRESS_BYTE_LENGTH + 4 + String.UTF8.byteLength(treasury));
    writer.writeBoolean(this._mintingOpen.value as boolean);
    writer.writeU256(this._mintPrice.value);
    writer.writeU256(this._maxPerWallet.value);
    writer.writeU256(this.totalSupply);
    writer.writeU256(this.maxSupply);
    writer.writeAddress(this._owner.value);
    writer.writeStringWithLength(treasury);
    return writer;
  }

  /** Returns public-mint count for an address. Airdropped tokens are excluded. */
  @view()
  @method({ name: 'addr', type: ABIDataTypes.ADDRESS })
  @returns({ name: 'count', type: ABIDataTypes.UINT256 })
  public getMintedCount(calldata: Calldata): BytesWriter {
    const addr = calldata.readAddress();
    const count = this._mintedCount.get(addr);

    const writer = new BytesWriter(U256_BYTE_LENGTH);
    writer.writeU256(count);
    return writer;
  }

  // ── Internal helpers ──────────────────────────────────────────────────────

  /**
   * Verifies that the transaction includes a Bitcoin output paying at least
   * totalSatoshis to the treasury address. OPNet contracts cannot hold BTC;
   * the payment goes natively to the treasury and is verified here.
   *
   * Important encoding contract (must match between simulation and real tx):
   * - `treasury` must be stored as a bech32 Bitcoin address (e.g. "bc1p..." / "tb1p...")
   * - In real on-chain transactions the node sets output.to to the bech32 address — matching directly.
   * - In simulation (setTransactionDetails), the frontend MUST also pass the bech32 address in the
   *   output `to` field, NOT a hex/ML-DSA key. Passing hex will cause simulation to fail while
   *   the real transaction succeeds, making the mint impossible to test.
   */
  private _verifyBTCPayment(totalSatoshis: u256): void {
    if (totalSatoshis.isZero()) return;

    const treasury = this._treasury.value;
    const outputs = Blockchain.tx.outputs;

    for (let i = 0; i < outputs.length; i++) {
      const output = outputs[i];
      if (output.hasTo) {
        const to = output.to;
        if (to !== null && to == treasury && u256.fromU64(output.value) >= totalSatoshis) {
          return;
        }
      }
    }

    throw new Revert('Insufficient BTC payment: include an output to the treasury');
  }

  /**
   * Mints quantity tokens to `to`, enforcing the per-wallet cap.
   *
   * Checks are ordered to fail fast before any state writes (CEI pattern):
   *   1. quantity / supply checks (fail before writing wallet count)
   *   2. per-wallet cap check + wallet count write
   *   3. delegate to _mintTokens which re-validates and loops
   */
  private _mintWithCap(to: Address, quantity: u256): void {
    if (quantity.isZero()) throw new Revert('Quantity must be greater than zero');
    if (quantity > this.MAX_MINT_PER_TX) throw new Revert('Exceeds max mint per transaction');
    if (SafeMath.add(this.totalSupply, quantity) > this.maxSupply) throw new Revert('Exceeds max supply');

    const cap = this._maxPerWallet.value;
    if (!cap.isZero()) {
      const alreadyMinted = this._mintedCount.get(to);
      if (SafeMath.add(alreadyMinted, quantity) > cap) throw new Revert('Exceeds max per wallet');
      this._mintedCount.set(to, SafeMath.add(alreadyMinted, quantity));
    }

    this._mintTokens(to, quantity);
  }

  /** Mints quantity tokens to `to`, enforcing only the global max-supply limit. */
  private _mintTokens(to: Address, quantity: u256): void {
    if (quantity.isZero()) throw new Revert('Quantity must be greater than zero');
    if (quantity > this.MAX_MINT_PER_TX) throw new Revert('Exceeds max mint per transaction');
    if (SafeMath.add(this.totalSupply, quantity) > this.maxSupply) throw new Revert('Exceeds max supply');

    const count: u32 = quantity.toU32();
    for (let i: u32 = 0; i < count; i++) {
      const tokenId = this._nextTokenId.value;
      this._mint(to, tokenId);
      this._nextTokenId.value = SafeMath.add(tokenId, u256.One);
    }
  }
}
