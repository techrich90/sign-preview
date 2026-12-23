import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Account, Address, Asset, Keypair, Memo, Networks, Operation, StrKey, TransactionBuilder, nativeToScVal, xdr,
} from "@stellar/stellar-sdk";
import { preview, short } from "../src/preview.js";
import { sampleEnvelope } from "../src/sample.js";

const me = Keypair.random();
const other = Keypair.random();
const usdc = new Asset("USDC", other.publicKey());
type Op = Parameters<TransactionBuilder["addOperation"]>[0];

function build(...ops: Op[]) {
  const builder = new TransactionBuilder(new Account(me.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET });
  for (const op of ops) builder.addOperation(op);
  // Contract transactions can't carry a memo.
  if (ops[0]?.body.type !== "invokeHostFunction") builder.addMemo(Memo.text("Order 7"));
  return builder.setTimeout(0).build();
}

test("describes a payment", () => {
  const p = preview(build(Operation.payment({ destination: other.publicKey(), asset: usdc, amount: "5" })).toXDR());
  assert.equal(p.steps[0]?.text, `Send 5 USDC (issuer ${short(other.publicKey())}) to ${short(other.publicKey())}`);
  assert.equal(p.steps[0]?.warning, undefined);
  assert.equal(p.memo, "Order 7");
  assert.equal(p.maxFee, "0.00001 XLM");
  assert.equal(p.expires, null);
});

test("round amounts keep their zeros", () => {
  const p = preview(build(Operation.payment({ destination: other.publicKey(), asset: Asset.native(), amount: "100" })).toXDR());
  assert.match(p.steps[0]!.text, /^Send 100 XLM/);
});

test("warns about losing the account", () => {
  const p = preview(build(
    Operation.accountMerge({ destination: other.publicKey() }),
    Operation.setOptions({ signer: { ed25519PublicKey: other.publicKey(), weight: 1 }, masterWeight: 0 }),
  ).toXDR());
  assert.match(p.steps[0]?.warning ?? "", /deletes/);
  assert.match(p.steps[1]?.text ?? "", /signer with weight 1, set this account's own key weight to 0/);
});

test("the sample payment hides a change of control", () => {
  const p = preview(sampleEnvelope());
  assert.deepEqual(p.steps.map((s) => s.warning !== undefined), [false, true]);
});

test("never stays quiet about an operation it doesn't know", () => {
  const p = preview(build(Operation.bumpSequence({ bumpTo: "50" })).toXDR());
  assert.match(p.steps[0]?.warning ?? "", /can't explain/);
});

test("says when an operation acts as another account", () => {
  const p = preview(build(Operation.payment({ destination: me.publicKey(), asset: Asset.native(), amount: "1", source: other.publicKey() })).toXDR());
  assert.match(p.steps[0]!.text, new RegExp(`acting as ${short(other.publicKey())}`));
});

test("shows who pays the fee on a fee bump", () => {
  const inner = build(Operation.payment({ destination: other.publicKey(), asset: usdc, amount: "5" }));
  inner.sign(me);
  const p = preview(TransactionBuilder.buildFeeBumpTransaction(other, "200", inner, Networks.TESTNET).toXDR());
  assert.equal(p.source, me.publicKey());
  assert.equal(p.feePayer, other.publicKey());
});

test("lists contract calls approved along the way", () => {
  const [app, token] = [7, 8].map((n) => StrKey.encodeContract(new Uint8Array(32).fill(n) as Buffer));
  const args = (contract: string, name: string, values: xdr.ScVal[]) =>
    new xdr.InvokeContractArgs({ contractAddress: Address.fromString(contract).toScAddress(), functionName: name, args: values });
  const node = (a: xdr.InvokeContractArgs, subInvocations: xdr.SorobanAuthorizedInvocation[]) =>
    new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(a), subInvocations });
  const deposit = args(app!, "deposit", [nativeToScVal(5n, { type: "i128" })]);
  const transfer = args(token!, "transfer", [
    nativeToScVal(me.publicKey(), { type: "address" }), nativeToScVal(app, { type: "address" }), nativeToScVal(900n, { type: "i128" }),
  ]);
  const auth = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: node(deposit, [node(transfer, [])]),
  });
  const p = preview(build(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(deposit), auth: [auth] })).toXDR());
  assert.equal(p.steps[0]?.text, `Call deposit(5) on ${short(app!)}`);
  assert.deepEqual(p.steps[0]?.approves, [`transfer(${short(me.publicKey())}, ${short(app!)}, 900) on ${short(token!)}`]);
  assert.match(p.steps[0]?.warning ?? "", /also approves/);
});

test("refuses text that isn't a transaction", () => {
  assert.throws(() => preview("hello"));
});
