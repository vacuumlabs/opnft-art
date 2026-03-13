import {
  OPNetTransactionTypes,
  TransactionBase,
} from "opnet";

export interface ContractEvent {
  data: Uint8Array;
  type: string;
}

export interface ITransaction extends TransactionBase<OPNetTransactionTypes> {
  contractAddress?: string;
  contractTweakedPublicKey?: any;
}

export interface IContract {
  _id: string;
  name?: string;
  symbol?: string;
  decimals?: number;
  type: string;
  blockNumber: number;
  address: string;
}
