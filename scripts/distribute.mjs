// Distributes testnet gas to snapshot holders on the Staccana chain.
// Runs ON the VPS against the local test validator.
//
// Usage:  node distribute.mjs
// Re-run safe: holders who already received their allocation are skipped.
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import fs from "fs";

const RPC = "http://127.0.0.1:8899";
const ALLOCATIONS_FILE = "allocations.yml";
const TREASURY_FILE = "treasury.json";
const AIRDROP_CHUNK_SOL = 500_000; // top up treasury in chunks of 500k

// Parse the allocations.yml written by snapshot.mjs.
// Balances are read as BigInt straight from the text (never via float).
export function parseAllocations(text) {
  const allocations = [];
  let current = null;
  for (const line of text.split("\n")) {
    const keyMatch = line.match(/^([1-9A-HJ-NP-Za-km-z]{32,44}):\s*$/);
    if (keyMatch) {
      current = keyMatch[1];
      continue;
    }
    const balMatch = line.match(/^\s+balance:\s*(\d+)\s*$/);
    if (balMatch && current) {
      allocations.push({ owner: current, lamports: BigInt(balMatch[1]) });
      current = null;
    }
  }
  return allocations;
}

function loadOrCreateTreasury() {
  if (fs.existsSync(TREASURY_FILE)) {
    const secret = Uint8Array.from(JSON.parse(fs.readFileSync(TREASURY_FILE)));
    return Keypair.fromSecretKey(secret);
  }
  const kp = Keypair.generate();
  fs.writeFileSync(TREASURY_FILE, JSON.stringify(Array.from(kp.secretKey)));
  console.log(`Created new treasury keypair -> ${TREASURY_FILE} (back this up!)`);
  return kp;
}

async function topUpTreasury(conn, treasury, neededLamports) {
  let balance = BigInt(await conn.getBalance(treasury.publicKey));
  while (balance < neededLamports) {
    const sig = await conn.requestAirdrop(
      treasury.publicKey,
      AIRDROP_CHUNK_SOL * LAMPORTS_PER_SOL
    );
    await conn.confirmTransaction(sig, "confirmed");
    balance = BigInt(await conn.getBalance(treasury.publicKey));
    console.log(`Treasury topped up: ${balance / BigInt(LAMPORTS_PER_SOL)} gas`);
  }
}

async function main() {
  const conn = new Connection(RPC, "confirmed");
  const treasury = loadOrCreateTreasury();
  const allocations = parseAllocations(fs.readFileSync(ALLOCATIONS_FILE, "utf8"));
  console.log(`Loaded ${allocations.length} allocations from ${ALLOCATIONS_FILE}`);
  console.log(`Treasury: ${treasury.publicKey.toBase58()}`);

  const totalNeeded = allocations.reduce((s, a) => s + a.lamports, 0n);
  console.log(`Total to distribute: ${totalNeeded} lamports`);

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < allocations.length; i++) {
    const { owner, lamports } = allocations[i];
    try {
      const dest = new PublicKey(owner);
      const existing = BigInt(await conn.getBalance(dest));
      if (existing >= lamports) {
        skipped++;
      } else {
        const topUp = lamports - existing;
        // Make sure treasury can cover this transfer (+ fee headroom)
        await topUpTreasury(conn, treasury, topUp + 1_000_000_000n);
        const tx = new Transaction().add(
          SystemProgram.transfer({
            fromPubkey: treasury.publicKey,
            toPubkey: dest,
            lamports: topUp,
          })
        );
        await sendAndConfirmTransaction(conn, tx, [treasury]);
        sent++;
      }
    } catch (e) {
      failed++;
      console.error(`FAILED ${owner}: ${e.message}`);
    }
    if ((i + 1) % 25 === 0 || i === allocations.length - 1) {
      console.log(
        `Progress: ${i + 1}/${allocations.length} (sent ${sent}, already-funded ${skipped}, failed ${failed})`
      );
    }
  }

  console.log("\nDONE.");
  console.log(`Sent: ${sent} | Skipped (already funded): ${skipped} | Failed: ${failed}`);
  if (failed > 0) console.log("Re-run this script to retry failures — it is safe.");
}

if (process.argv[1] && process.argv[1].endsWith("distribute.mjs")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
