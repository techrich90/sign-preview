import { Account, Asset, Keypair, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

/** An unsigned transaction between throwaway keys: a payment hiding a change of control. */
export function sampleEnvelope(): string {
  const [me, shop, stranger] = [Keypair.random(), Keypair.random(), Keypair.random()].map((k) => k.publicKey());
  return new TransactionBuilder(new Account(me!, "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: shop!, asset: Asset.native(), amount: "25" }))
    .addOperation(Operation.setOptions({ signer: { ed25519PublicKey: stranger!, weight: 1 } }))
    .addMemo(Memo.text("Order 1042"))
    .setTimeout(300)
    .build()
    .toXDR();
}
