# Staccana Chain — Tier 0 Launch Guide (Beginner Edition)

**What you're building:** a real, live Solana-style blockchain running on one rented server, named Staccana, where every current $STACCANA holder gets gas tokens matching their mainnet balance. People can add it to their wallet, view it in an explorer, send transactions, and launch tokens on it. No Ethereum, no Rust coding, no prior dev experience needed — every command below is copy-paste.

**Shopping list:**
- A rented server (~$60/month, Hetzner or similar)
- A domain you control (you'll add one DNS record)
- A free Helius account (helius.dev) — used once, for the holder snapshot
- A computer with a terminal (Mac: Terminal app. Windows: PowerShell. Both have `ssh` built in.)
- ~3 hours

**The three files from Claude:** `snapshot.mjs`, `distribute.mjs`, `test.mjs`. Keep them handy — you'll paste two of them into the server in Step 7.

---

## Step 1 — Rent the server (15 min)

1. Create an account at hetzner.com (Cloud). Other providers work too — you want: **8 vCPU, 16–32 GB RAM, 240+ GB disk, Ubuntu 24.04**.
2. Create the server. When asked for an SSH key, it's fine to skip and use a root password emailed to you (you can harden later).
3. Write down the server's **IP address** (looks like `65.108.x.x`).

## Step 2 — Connect to it (5 min)

Open Terminal (Mac) or PowerShell (Windows) and run:

```bash
ssh root@YOUR_SERVER_IP
```

Type `yes` if asked about fingerprints, then the password. You're now typing commands *on the server*. Everything below happens in this window.

## Step 3 — Basic setup (5 min)

Paste this whole block (creates a user, turns on the firewall):

```bash
adduser --disabled-password --gecos "" staccana
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
apt update && apt install -y nginx certbot python3-certbot-nginx nodejs npm nano
su - staccana
```

That last command switches you to the `staccana` user. Your prompt should now say `staccana@...`.

## Step 4 — Install the Solana software (10 min)

```bash
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
echo 'export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
solana --version
```

If the last command prints a version number, you're good. This installed Agave — the same software that runs real Solana.

## Step 5 — Start the Staccana chain (15 min)

The chain runs as a background service so it survives reboots. Type `exit` once (back to root), then paste:

```bash
cat > /etc/systemd/system/staccana.service << 'EOF'
[Unit]
Description=Staccana Chain
After=network.target

[Service]
User=staccana
WorkingDirectory=/home/staccana
LimitNOFILE=1000000
ExecStart=/home/staccana/.local/share/solana/install/active_release/bin/solana-test-validator \
  --ledger /home/staccana/staccana-ledger \
  --rpc-port 8899 \
  --bind-address 127.0.0.1 \
  --faucet-sol 2000000000 \
  --limit-ledger-size 50000000 \
  --log
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now staccana
```

**What just happened:** your chain booted with a built-in faucet holding 2 billion gas tokens (enough to cover the entire 1B $STACCANA supply with room to spare). The faucet size is locked in at first boot — that's why it's set generously now.

Verify it's alive (back as the staccana user — run `su - staccana` first):

```bash
solana config set --url http://127.0.0.1:8899
solana epoch-info
```

If you see a "Slot:" number, run `solana epoch-info` again — if the number went UP, **your blockchain is alive and producing blocks.** Take the screenshot. You earned it.

⚠️ **Never add `--reset` to the service file.** That flag wipes the chain back to zero.

## Step 6 — Give it a public address (20 min)

1. In your domain registrar's DNS settings, add an **A record**: name `rpc` → value `YOUR_SERVER_IP`. (So you get `rpc.yourdomain.com`. Wait ~10 minutes for it to spread.)
2. As **root** on the server (type `exit` if you're the staccana user), paste — replacing `rpc.yourdomain.com` in BOTH places:

```bash
cat > /etc/nginx/sites-available/staccana-rpc << 'EOF'
server {
    server_name rpc.yourdomain.com;
    location / {
        proxy_pass http://127.0.0.1:8899;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
EOF
ln -s /etc/nginx/sites-available/staccana-rpc /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d rpc.yourdomain.com
```

(Certbot asks for an email and a couple of Y/N questions — answer them; it sets up the padlock/HTTPS automatically.)

3. Test from your **phone's browser-free test** — run this on your laptop, not the server:

```bash
curl https://rpc.yourdomain.com -X POST -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}'
```

`{"jsonrpc":"2.0","result":"ok","id":1}` means your chain is publicly reachable.

## Step 7 — Snapshot the real $STACCANA holders (30 min)

1. Sign up free at **helius.dev** → create an API key → copy your mainnet RPC URL (looks like `https://mainnet.helius-rpc.com/?api-key=...`).
2. On the server as the **staccana** user:

```bash
mkdir ~/snapshot && cd ~/snapshot
npm init -y && npm pkg set type=module
npm install @solana/web3.js
nano snapshot.mjs
```

3. `nano` is a text editor. Paste the entire contents of **snapshot.mjs** (from the `scripts/` folder in this repo), then save: `Ctrl+O`, Enter, `Ctrl+X`.
4. Run it (paste your real Helius URL):

```bash
RPC_URL="https://mainnet.helius-rpc.com/?api-key=YOUR_KEY" \
MINT="73edX6xoGY4v5y2hzuKdrUbJXLntqgmo74au1Ki1pump" \
node snapshot.mjs
```

5. **The one manual review step.** The biggest balances are at the TOP of the file on purpose. Open it:

```bash
nano allocations.yml
```

Look up each of the top ~10 addresses on solscan.io. Anything labeled as a Raydium vault, PumpSwap pool, or bonding curve: delete its 5 lines (the address line + the 4 indented lines under it). Those are pools, not people. Save and exit.

## Step 8 — Distribute gas to every holder (20 min)

```bash
nano distribute.mjs
```

Paste the entire contents of **distribute.mjs** (from the `scripts/` folder in this repo), save, exit. Then:

```bash
node distribute.mjs
```

You'll watch it airdrop the treasury and then pay out every holder, with a progress line every 25 wallets. It's safe to re-run if it stops — already-paid wallets are skipped automatically.

**Back up the keys.** Run this and store the output somewhere safe (password manager):

```bash
cat ~/snapshot/treasury.json
```

Spot-check a real holder got paid (use any address from allocations.yml):

```bash
solana balance HOLDER_ADDRESS_HERE --url http://127.0.0.1:8899
```

## Step 9 — Make it usable by the community

**Explorer (zero setup):** share this link — it's the official Solana explorer pointed at YOUR chain:

```
https://explorer.solana.com/?cluster=custom&customUrl=https://rpc.yourdomain.com
```

**Wallet instructions for your community** (Phantom can't do custom networks — these can):
- **Backpack:** Settings → Solana → RPC Connection → Custom → `https://rpc.yourdomain.com`
- **Solflare:** Settings → Network → Add custom node

Holders who were in the snapshot will see their gas balance the moment they switch networks. (Wallets will label it "SOL" — that's cosmetic and hardcoded in their apps; your docs and branding say STACCANA.)

## Step 10 — Daily operations cheat sheet

```bash
systemctl status staccana          # is the chain running? (run as root)
journalctl -u staccana -f          # live logs
systemctl restart staccana         # restart WITHOUT losing the chain
df -h                              # disk space check (do this weekly)
```

The chain's history lives in `/home/staccana/staccana-ledger`. As long as that folder and your `treasury.json` survive, the chain survives reboots, crashes, and restarts.

---

## Before you announce ANYTHING — the checklist

- [ ] `solana epoch-info` shows the slot number climbing
- [ ] The curl test from your laptop returns `"result":"ok"`
- [ ] The explorer link loads and shows recent blocks
- [ ] You added the network to Backpack yourself and saw a balance
- [ ] You sent a test transfer between two of your own wallets on the chain
- [ ] `treasury.json` is backed up off the server
- [ ] You know the chain shows "SOL" as the ticker in wallets and you're ready to explain that

All six green? Now you can post. Not before.

---

## What this is and isn't (be straight with your community)

This is a **testnet**: one server, centralized, free tokens, for fun and missions. Say that openly — degens respect "testnet szn" and punish discovered shortcuts. What it is NOT: a place anyone should send real funds, and there is NO bridge. Anyone claiming to bridge real $STACCANA to this chain is scamming your community — say so preemptively.

**Upgrade path when it takes off:** the full runbook (the other document) replaces this with a proper genesis ceremony where the snapshot is baked into the chain's DNA — that's the "Staccana v2 mainnet-style relaunch" announcement waiting in your pocket. The lock-and-mint bridge to real $STACCANA remains Phase 2, only with audited tooling, multisig custody, and a third-party review. That's the one component that can genuinely hurt people.

## Costs

| Item | Cost |
|---|---|
| Server | ~$60/mo |
| Domain DNS record | $0 (you own the domain) |
| Helius | $0 (free tier, used once) |
| Everything else | $0 |
