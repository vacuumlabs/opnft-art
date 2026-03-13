import { Assert, Blockchain, opnet, OPNetUnit, OP20 } from '@btc-vision/unit-test-framework';
import { ABIDataTypes, Address, BinaryReader, BinaryWriter } from '@btc-vision/transaction';

import { Marketplace } from '../contracts/Marketplace.js';
import { NFTCollection } from '../contracts/NFTCollection.js';
import { encodeSelectorWithParams } from '../contracts/utils.js';

const deployer: Address = Blockchain.generateRandomAddress();
const seller: Address = Blockchain.generateRandomAddress();
const buyer: Address = Blockchain.generateRandomAddress();

await opnet('Marketplace', async (vm: OPNetUnit) => {
  Blockchain.msgSender = deployer;
  Blockchain.txOrigin = deployer;

  let token: OP20;
  let nft: NFTCollection;
  let marketplace: Marketplace;
  const tokenAddress: Address = Blockchain.generateRandomAddress();
  const nftAddress: Address = Blockchain.generateRandomAddress();
  const marketplaceAddress: Address = Blockchain.generateRandomAddress();

  vm.beforeEach(async () => {
    Blockchain.dispose();
    Blockchain.clearContracts();
    await Blockchain.init();

    // Deploy OP_20 payment token
    token = new OP20({
      file: './lib/bytecode/OP20.wasm',
      address: tokenAddress,
      decimals: 18,
      deployer,
    });
    Blockchain.register(token);
    await token.init();

    // Deploy NFTCollection contract
    nft = new NFTCollection({
      file: './build/nft.wasm',
      address: nftAddress,
      deployer,
      deploymentCalldata: (() => {
        const calldata = new BinaryWriter();
        calldata.writeStringWithLength('Test NFT');
        calldata.writeStringWithLength('TNFT');
        calldata.writeStringWithLength('https://example.com/');
        calldata.writeU256(100n);
        calldata.writeU256(0n);
        calldata.writeU256(0n);
        calldata.writeStringWithLength('tb1qtreasury');
        calldata.writeAddress(deployer);
        return calldata.getBuffer();
      })(),
    });
    Blockchain.register(nft);
    await nft.init();

    // Deploy Marketplace contract
    marketplace = new Marketplace({
      address: marketplaceAddress,
      deployer,
    });
    Blockchain.register(marketplace);
    await marketplace.init();

    // Mint tokens to buyer for purchasing
    await token.mint(buyer, 1000000);

    // Mint NFTs to seller for listing
    await nft.airdrop(seller, 3n, { sender: deployer, txOrigin: deployer });
  });

  vm.afterEach(() => {
    marketplace.dispose();
    nft.dispose();
    token.dispose();
    Blockchain.dispose();
  });

  await vm.it('Creates a listing successfully', async () => {
    const tokenId = 1n;
    const price = 100000n;

    // Approve marketplace (assuming NFT with tokenId 1 exists and is owned by seller)
    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    // Create listing
    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    Assert.expect(listingId).toEqual(1n);

    // Verify listing details
    const listing = await marketplace.getListing(listingId);
    Assert.expect(listing.seller).toEqualAddress(seller);
    Assert.expect(listing.collection).toEqualAddress(nftAddress);
    Assert.expect(listing.tokenId).toEqual(tokenId);
    Assert.expect(listing.price).toEqual(price);
    Assert.expect(listing.currency).toEqualAddress(tokenAddress);
    Assert.expect(listing.status).toEqual(0); // Active
  });

  await vm.it('Reverts when creating listing with invalid currency', async () => {
    const tokenId = 1n;
    const price = 100000n;

    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const zeroAddress = new Address();

    await Assert.expect(async () => {
      await marketplace.createListing(nftAddress, tokenId, price, zeroAddress);
    }).toThrow('Invalid currency.');
  });

  await vm.it('Reverts when creating listing with zero price', async () => {
    const tokenId = 1n;

    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    await Assert.expect(async () => {
      await marketplace.createListing(nftAddress, tokenId, 0n, tokenAddress);
    }).toThrow('Price must be greater than zero.');
  });

  await vm.it('Reverts when creating listing if caller is not owner', async () => {
    const tokenId = 1n;
    const price = 100000n;

    Blockchain.msgSender = buyer;
    await Assert.expect(async () => {
      await marketplace.createListing(nftAddress, tokenId, price, tokenAddress);
    }).toThrow('Seller is not owner of NFT.');
  });

  await vm.it('Reverts when creating listing if marketplace is not approved', async () => {
    const tokenId = 1n;
    const price = 100000n;

    Blockchain.msgSender = seller;
    await Assert.expect(async () => {
      await marketplace.createListing(nftAddress, tokenId, price, tokenAddress);
    }).toThrow('Marketplace not approved.');
  });

  await vm.it('Emits ListingCreated event', async () => {
    const tokenId = 1n;
    const price = 100000n;

    Blockchain.msgSender = seller;
    Blockchain.txOrigin = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const selector = encodeSelectorWithParams(
      'createListing',
      ABIDataTypes.ADDRESS,
      ABIDataTypes.UINT256,
      ABIDataTypes.UINT256,
      ABIDataTypes.ADDRESS,
    );

    const calldata = new BinaryWriter();
    calldata.writeSelector(selector);
    calldata.writeAddress(nftAddress);
    calldata.writeU256(tokenId);
    calldata.writeU256(price);
    calldata.writeAddress(tokenAddress);

    const result = await marketplace.execute({
      calldata: calldata.getBuffer(),
      sender: seller,
      txOrigin: seller,
    });

    if (result.error) throw result.error;

    const listingId = new BinaryReader(result.response).readU256();
    Assert.expect(listingId).toEqual(1n);

    const evt = result.events.find((e) => e.type === 'ListingCreated');
    Assert.expect(!!evt).toEqual(true);
    if (!evt) return;

    const reader = new BinaryReader(evt.data);
    Assert.expect(reader.readU256()).toEqual(1n);
    Assert.expect(reader.readAddress()).toEqualAddress(seller);
    Assert.expect(reader.readAddress()).toEqualAddress(nftAddress);
    Assert.expect(reader.readU256()).toEqual(tokenId);
    Assert.expect(reader.readU256()).toEqual(price);
    Assert.expect(reader.readAddress()).toEqualAddress(tokenAddress);
  });

  await vm.it('Allows seller to cancel listing', async () => {
    // Setup: Create listing
    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      1n,
      100000n,
      tokenAddress,
    );

    // Cancel listing
    const success = await marketplace.cancelListing(listingId);
    Assert.expect(success).toEqual(true);

    // Verify status changed to cancelled
    const listing = await marketplace.getListing(listingId);
    Assert.expect(listing.status).toEqual(2); // Cancelled
  });

  await vm.it('Emits ListingCancelled event', async () => {
    Blockchain.msgSender = seller;
    Blockchain.txOrigin = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      1n,
      100000n,
      tokenAddress,
    );

    const selector = encodeSelectorWithParams('cancelListing', ABIDataTypes.UINT256);
    const calldata = new BinaryWriter();
    calldata.writeSelector(selector);
    calldata.writeU256(listingId);

    const result = await marketplace.execute({
      calldata: calldata.getBuffer(),
      sender: seller,
      txOrigin: seller,
    });

    if (result.error) throw result.error;

    const evt = result.events.find((e) => e.type === 'ListingCancelled');
    Assert.expect(!!evt).toEqual(true);
    if (!evt) return;

    const reader = new BinaryReader(evt.data);
    Assert.expect(reader.readU256()).toEqual(listingId);
    Assert.expect(reader.readAddress()).toEqualAddress(seller);
  });

  await vm.it('Does not allow non-seller to cancel listing', async () => {
    // Setup: Create listing
    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      1n,
      100000n,
      tokenAddress,
    );

    // Try to cancel as different user
    Blockchain.msgSender = buyer;
    await Assert.expect(async () => {
      await marketplace.cancelListing(listingId);
    }).toThrow('Only seller can cancel listing.');
  });

  await vm.it('Completes a purchase successfully', async () => {
    const tokenId = 1n;
    const price = 100000n;

    // Setup: Create listing
    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    // Buyer approves marketplace to spend tokens
    Blockchain.msgSender = buyer;
    await token.increaseAllowance(buyer, marketplaceAddress, price);

    // Get initial balances
    const sellerBalanceBefore = await token.balanceOf(seller);
    const buyerBalanceBefore = await token.balanceOf(buyer);

    // Buy the NFT
    const success = await marketplace.buy(listingId);
    Assert.expect(success).toEqual(true);

    // Verify NFT ownership transferred to buyer
    const nftOwner = await nft.ownerOf(tokenId);
    Assert.expect(nftOwner).toEqualAddress(buyer);

    // Verify payment transferred
    const sellerBalanceAfter = await token.balanceOf(seller);
    const buyerBalanceAfter = await token.balanceOf(buyer);
    Assert.expect(sellerBalanceAfter).toEqual(sellerBalanceBefore + price);
    Assert.expect(buyerBalanceAfter).toEqual(buyerBalanceBefore - price);

    // Verify listing status changed to sold
    const listing = await marketplace.getListing(listingId);
    Assert.expect(listing.status).toEqual(1); // Sold
  });

  await vm.it('Emits ListingSold event', async () => {
    const tokenId = 1n;
    const price = 100000n;

    Blockchain.msgSender = seller;
    Blockchain.txOrigin = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    Blockchain.msgSender = buyer;
    Blockchain.txOrigin = buyer;
    await token.increaseAllowance(buyer, marketplaceAddress, price);

    const selector = encodeSelectorWithParams('buy', ABIDataTypes.UINT256);
    const calldata = new BinaryWriter();
    calldata.writeSelector(selector);
    calldata.writeU256(listingId);

    const result = await marketplace.execute({
      calldata: calldata.getBuffer(),
      sender: buyer,
      txOrigin: buyer,
    });

    if (result.error) throw result.error;

    const evt = result.events.find((e) => e.type === 'ListingSold');
    Assert.expect(!!evt).toEqual(true);
    if (!evt) return;

    const reader = new BinaryReader(evt.data);
    Assert.expect(reader.readU256()).toEqual(listingId);
    Assert.expect(reader.readAddress()).toEqualAddress(seller);
    Assert.expect(reader.readAddress()).toEqualAddress(buyer);
    Assert.expect(reader.readAddress()).toEqualAddress(nftAddress);
    Assert.expect(reader.readU256()).toEqual(tokenId);
    Assert.expect(reader.readU256()).toEqual(price);
    Assert.expect(reader.readAddress()).toEqualAddress(tokenAddress);
  });

  await vm.it('Reverts buy if seller is no longer owner of NFT', async () => {
    const tokenId = 1n;
    const price = 100000n;

    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    await nft.transferFrom(seller, buyer, tokenId, seller);

    Blockchain.msgSender = buyer;
    await token.increaseAllowance(buyer, marketplaceAddress, price);

    await Assert.expect(async () => {
      await marketplace.buy(listingId);
    }).toThrow('Seller is not owner of NFT.');
  });

  await vm.it('Reverts buy if marketplace approval was revoked after listing', async () => {
    const tokenId = 1n;
    const price = 100000n;

    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    await nft.setApprovalForAll(marketplaceAddress, false, seller);

    Blockchain.msgSender = buyer;
    await token.increaseAllowance(buyer, marketplaceAddress, price);

    await Assert.expect(async () => {
      await marketplace.buy(listingId);
    }).toThrow('Marketplace not approved.');
  });

  await vm.it('Does not allow buying inactive listing', async () => {
    // Setup: Create and cancel listing
    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      1n,
      100000n,
      tokenAddress,
    );

    await marketplace.cancelListing(listingId);

    // Try to buy cancelled listing
    Blockchain.msgSender = buyer;
    await token.increaseAllowance(buyer, marketplaceAddress, 100000n);

    await Assert.expect(async () => {
      await marketplace.buy(listingId);
    }).toThrow('Listing is not active.');
  });

  await vm.it('Does not allow buying non-existent listing', async () => {
    Blockchain.msgSender = buyer;
    await Assert.expect(async () => {
      await marketplace.buy(999n);
    }).toThrow('Listing does not exist.');
  });

  await vm.it('Creates multiple listings with incrementing IDs', async () => {
    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    // Create multiple listings
    const listingId1 = await marketplace.createListing(
      nftAddress,
      1n,
      100000n,
      tokenAddress,
    );
    const listingId2 = await marketplace.createListing(
      nftAddress,
      2n,
      200000n,
      tokenAddress,
    );
    const listingId3 = await marketplace.createListing(
      nftAddress,
      3n,
      300000n,
      tokenAddress,
    );

    Assert.expect(listingId1).toEqual(1n);
    Assert.expect(listingId2).toEqual(2n);
    Assert.expect(listingId3).toEqual(3n);

    // Verify all listings exist
    const listing1 = await marketplace.getListing(listingId1);
    const listing2 = await marketplace.getListing(listingId2);
    const listing3 = await marketplace.getListing(listingId3);

    Assert.expect(listing1.tokenId).toEqual(1n);
    Assert.expect(listing2.tokenId).toEqual(2n);
    Assert.expect(listing3.tokenId).toEqual(3n);
  });

  await vm.it('Reverts when creating listing for token with active listing', async () => {
    const tokenId = 1n;
    const price = 100000n;

    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    // Create first listing
    await marketplace.createListing(nftAddress, tokenId, price, tokenAddress);

    // Try to create another listing for the same token
    await Assert.expect(async () => {
      await marketplace.createListing(nftAddress, tokenId, price, tokenAddress);
    }).toThrow('Listing already exists for this token.');
  });

  await vm.it('Gets listing for token successfully', async () => {
    const tokenId = 1n;
    const price = 100000n;

    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    // Get listing by token
    const listing = await marketplace.getListingForToken(nftAddress, tokenId);
    Assert.expect(listing.listingId).toEqual(listingId);
    Assert.expect(listing.seller).toEqualAddress(seller);
    Assert.expect(listing.price).toEqual(price);
    Assert.expect(listing.currency).toEqualAddress(tokenAddress);
  });

  await vm.it('Reverts when getting listing for non-existent token', async () => {
    const tokenId = 999n;

    await Assert.expect(async () => {
      await marketplace.getListingForToken(nftAddress, tokenId);
    }).toThrow('No active listing for this token.');
  });

  await vm.it('Updates listing price successfully', async () => {
    const tokenId = 1n;
    const price = 100000n;
    const newPrice = 200000n;

    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    // Update price
    const success = await marketplace.updateListingPrice(listingId, newPrice, tokenAddress);
    Assert.expect(success).toEqual(true);

    // Verify price was updated
    const listing = await marketplace.getListing(listingId);
    Assert.expect(listing.price).toEqual(newPrice);
  });

  await vm.it('Emits ListingPriceUpdated event', async () => {
    const tokenId = 1n;
    const price = 100000n;
    const newPrice = 200000n;

    Blockchain.msgSender = seller;
    Blockchain.txOrigin = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    const selector = encodeSelectorWithParams(
      'updateListingPrice',
      ABIDataTypes.UINT256,
      ABIDataTypes.UINT256,
      ABIDataTypes.ADDRESS,
    );
    const calldata = new BinaryWriter();
    calldata.writeSelector(selector);
    calldata.writeU256(listingId);
    calldata.writeU256(newPrice);
    calldata.writeAddress(tokenAddress);

    const result = await marketplace.execute({
      calldata: calldata.getBuffer(),
      sender: seller,
      txOrigin: seller,
    });

    if (result.error) throw result.error;

    const evt = result.events.find((e) => e.type === 'ListingPriceUpdated');
    Assert.expect(!!evt).toEqual(true);
    if (!evt) return;

    const reader = new BinaryReader(evt.data);
    Assert.expect(reader.readU256()).toEqual(listingId);
    Assert.expect(reader.readU256()).toEqual(newPrice);
    Assert.expect(reader.readAddress()).toEqualAddress(tokenAddress);
  });

  await vm.it('Reverts when non-seller updates listing price', async () => {
    const tokenId = 1n;
    const price = 100000n;
    const newPrice = 200000n;

    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    // Try to update as buyer
    Blockchain.msgSender = buyer;
    await Assert.expect(async () => {
      await marketplace.updateListingPrice(listingId, newPrice, tokenAddress);
    }).toThrow('Only seller can cancel listing.');
  });

  await vm.it('Reverts when updating price of inactive listing', async () => {
    const tokenId = 1n;
    const price = 100000n;
    const newPrice = 200000n;

    Blockchain.msgSender = seller;
    await nft.setApprovalForAll(marketplaceAddress, true, seller);

    const listingId = await marketplace.createListing(
      nftAddress,
      tokenId,
      price,
      tokenAddress,
    );

    // Cancel listing
    await marketplace.cancelListing(listingId);

    // Try to update price
    await Assert.expect(async () => {
      await marketplace.updateListingPrice(listingId, newPrice, tokenAddress);
    }).toThrow('Listing is not active.');
  });
});
