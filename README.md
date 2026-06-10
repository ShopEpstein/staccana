# Staccana Chain

A Solana-compatible testnet for the $STACCANA community. This toolkit snapshots real mainnet $STACCANA holders and airdrops matching gas tokens to every holder on the testnet, so the entire community can use the chain immediately — no setup required on their end.

**Mint:** `73edX6xoGY4v5y2hzuKdrUbJXLntqgmo74au1Ki1pump`

---

## Quick Start

See **[docs/launch-guide.md](docs/launch-guide.md)** for the full step-by-step guide covering:
- Renting and configuring a VPS
- Installing and starting `solana-test-validator` as a systemd service
- Running the snapshot and distribution
- Setting up a public HTTPS RPC endpoint
- Connecting wallets and the Solana explorer

---

## Scripts

All scripts live in `scripts/`. Install dependencies once:

```bash
cd scripts
npm install
```

### `snapshot.mjs` — fetch mainnet holders, write allocations.yml

Queries all SPL token accounts for the $STACCANA mint on mainnet, aggregates balances per owner, and writes `allocations.yml` (for the airdrop) and `snapshot-report.json` (a summary).

```bash
cd scripts
RPC_URL="https://mainnet.helius-rpc.com/?api-key=YOUR_KEY" \
MINT="73edX6xoGY4v5y2hzuKdrUbJXLntqgmo74au1Ki1pump" \
node snapshot.mjs
```

Or via npm:

```bash
RPC_URL="..." MINT="73edX6xoGY4v5y2hzuKdrUbJXLntqgmo74au1Ki1pump" npm run snapshot
```

After running, open `allocations.yml` and remove any LP vault / pool addresses from the top of the file before proceeding.

### `distribute.mjs` — airdrop gas to all holders on the testnet

Reads `allocations.yml` and sends the correct lamport balance to every holder address on the local chain. Creates a `treasury.json` keypair on first run — **back this file up**. Safe to re-run: already-funded wallets are skipped.

```bash
cd scripts
node distribute.mjs
```

Or:

```bash
npm run distribute
```

Requires the local chain to be running at `http://127.0.0.1:8899`.

### `test.mjs` — verify the chain is alive and producing blocks

Checks chain health and confirms slot numbers are advancing. Optionally checks a specific address balance. Uses only Node.js built-ins (no npm install needed).

```bash
cd scripts
node test.mjs

# With an address balance check:
ADDRESS=YourWalletAddressHere node test.mjs
```

Or:

```bash
npm run test-chain
```

Exit code 0 = all checks passed. Exit code 1 = one or more checks failed.

---

## Security Notes

`treasury.json` contains the private key for the airdrop treasury wallet. It is listed in `.gitignore` and must never be committed. Back it up somewhere safe (e.g., a password manager) immediately after the first `distribute.mjs` run.

---

## Community

**Explorer:** once your RPC endpoint is live, share this link:

```
https://explorer.solana.com/?cluster=custom&customUrl=https://rpc.yourdomain.com
```

**Wallet setup:**
- **Backpack:** Settings → Solana → RPC Connection → Custom → `https://rpc.yourdomain.com`
- **Solflare:** Settings → Network → Add custom node

Holders who were in the snapshot will see their gas balance as soon as they add the network. Note: wallets display the native token as "SOL" — this is cosmetic and hardcoded in wallet apps. Your branding and docs refer to it as STACCANA gas.
