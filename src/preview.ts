import {
  Address, Asset, FeeBumpTransaction, LiquidityPoolAsset, Networks, type OperationRecord,
  Transaction, TransactionBuilder, scValToNative, type xdr,
} from "@stellar/stellar-sdk";

export interface Step {
  text: string;
  /** Set when the signer should stop and think. */
  warning?: string;
  /** Contract calls that this signature also approves. */
  approves: string[];
}

export interface Preview {
  source: string;
  feePayer: string;
  maxFee: string;
  memo: string;
  expires: Date | null;
  steps: Step[];
}

/** Decodes a base64 transaction envelope. Nothing is sent anywhere. */
export function preview(envelope: string): Preview {
  // The passphrase only affects the hash, which is not shown.
  const outer = TransactionBuilder.fromXDR(envelope.trim(), Networks.PUBLIC);
  const tx: Transaction = outer instanceof FeeBumpTransaction ? outer.innerTransaction : outer;
  const maxTime = Number(tx.timeBounds?.maxTime ?? 0);
  return {
    source: tx.source,
    feePayer: outer instanceof FeeBumpTransaction ? outer.feeSource : tx.source,
    maxFee: `${stroops(BigInt(outer.fee))} XLM`,
    memo: readMemo(tx),
    expires: maxTime === 0 ? null : new Date(maxTime * 1000),
    steps: tx.operations.map((op) => {
      const step = describe(op);
      if (op.source && op.source !== tx.source) step.text += ` (acting as ${short(op.source)})`;
      return step;
    }),
  };
}

export function short(address: string): string {
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

function stroops(value: bigint): string {
  const digits = value.toString().padStart(8, "0");
  return `${digits.slice(0, -7)}.${digits.slice(-7)}`.replace(/\.?0+$/, "");
}

function readMemo(tx: Transaction): string {
  const { type, value } = tx.memo;
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  return type === "text" ? new TextDecoder().decode(value) : hex(value);
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function asset(a: Asset | LiquidityPoolAsset): string {
  if (a instanceof LiquidityPoolAsset) return "liquidity pool shares";
  return a.isNative() ? "XLM" : `${a.getCode()} (issuer ${short(a.getIssuer() ?? "")})`;
}

function describe(op: OperationRecord): Step {
  const step = (text: string, warning?: string): Step => ({ text, warning, approves: [] });
  switch (op.type) {
    case "payment":
      return step(`Send ${amount(op.amount)} ${asset(op.asset)} to ${short(op.destination)}`);
    case "createAccount":
      return step(`Create account ${short(op.destination)} with ${amount(op.startingBalance)} XLM`);
    case "pathPaymentStrictSend":
      return step(`Swap ${amount(op.sendAmount)} ${asset(op.sendAsset)} for at least ${amount(op.destMin)} ${asset(op.destAsset)}, sent to ${short(op.destination)}`);
    case "pathPaymentStrictReceive":
      return step(`Swap up to ${amount(op.sendMax)} ${asset(op.sendAsset)} for ${amount(op.destAmount)} ${asset(op.destAsset)}, sent to ${short(op.destination)}`);
    case "changeTrust":
      return Number(op.limit) === 0
        ? step(`Stop accepting ${asset(op.line)}`)
        : step(`Allow this account to hold ${asset(op.line)}`);
    case "accountMerge":
      return step(`Close this account and send all its XLM to ${short(op.destination)}`, "This deletes the account.");
    case "setOptions": {
      const changes: string[] = [];
      if (op.signer) changes.push(Number(op.signer.weight ?? 0) === 0 ? "remove a signer" : `add or change a signer with weight ${op.signer.weight}`);
      if (op.masterWeight !== undefined) changes.push(`set this account's own key weight to ${op.masterWeight}`);
      if (op.lowThreshold !== undefined || op.medThreshold !== undefined || op.highThreshold !== undefined) changes.push("change how many signatures are needed");
      if (changes.length === 0) return step("Change account settings", "This tool doesn't show which settings. Check them somewhere else before signing.");
      return step(`Change who controls this account: ${changes.join(", ")}`, "This can lock you out or give someone else control.");
    }
    case "invokeHostFunction":
      return hostFunction(op.func, op.auth ?? []);
    default:
      return step(`Other operation: ${op.type}`, "This tool can't explain this operation yet. Check it somewhere else before signing.");
  }
}

function amount(text: string): string {
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}

function hostFunction(func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[]): Step {
  const main = func.type === "hostFunctionTypeInvokeContract" ? call(func.invokeContract) : undefined;
  const approves = [...new Set(auth.flatMap((entry) => walk(entry.rootInvocation)))].filter((c) => c !== main);
  return {
    text: main ? `Call ${main}` : "Upload or create a smart contract",
    warning: approves.length > 0 ? "Signing this also approves other contract calls." : undefined,
    approves,
  };
}

function walk(node: xdr.SorobanAuthorizedInvocation): string[] {
  const fn = node.function;
  const own = fn.type === "sorobanAuthorizedFunctionTypeContractFn" ? call(fn.contractFn) : "create a contract";
  return [own, ...node.subInvocations.flatMap(walk)];
}

function call(args: xdr.InvokeContractArgs): string {
  const values = args.args.map((v) => show(scValToNative(v)));
  return `${args.functionName.toString()}(${values.join(", ")}) on ${short(Address.fromScAddress(args.contractAddress).toString())}`;
}

function show(value: unknown): string {
  if (typeof value === "string") return /^[GC][A-Z2-7]{55}$/.test(value) ? short(value) : JSON.stringify(value);
  if (value instanceof Uint8Array) return `0x${hex(value)}`;
  if (Array.isArray(value)) return `[${value.map(show).join(", ")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).map(([k, v]) => `${k}: ${show(v)}`).join(", ")}}`;
  }
  return String(value);
}
