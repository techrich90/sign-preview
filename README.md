# sign-preview

**Wallets ask you to sign. This page tells you what you'd be agreeing to.**

Paste a Stellar transaction and get a plain list: who gets paid, what changes on your account, and which contract calls your signature approves.

- **Private.** Everything is decoded in your browser. The page's security policy blocks network requests.
- **Looks inside contract calls.** One signature can approve several calls. The page lists them all.
- **Honest about gaps.** If it doesn't know an operation, it says so and warns you.

## Run it

Needs Node.js 22.13 or later.

```sh
npm install
npm start
```

Then open http://127.0.0.1:8000 and press **Try a suspicious example**. It looks like a payment, but it also gives a stranger control of the account.

## What gets a warning

| Situation | Why |
|---|---|
| Closing the account | It can't be undone |
| Changing signers, weights or thresholds | Someone else could take control, or you could be locked out |
| Extra contract calls | You approve them with the same signature |
| Operations it can't explain | Silence would look like safety |

## Limits

- It reads the transaction but doesn't simulate it, so it can't tell you whether it will succeed.
- It can't tell whether an address or a contract is trustworthy.
- Contract arguments show raw values. `900` might mean 900 tokens or 0.00009.

## Tests

```sh
npm test
```
