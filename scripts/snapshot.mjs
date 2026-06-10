// $STACCANA holder snapshot -> solana-genesis primordial accounts file
// Usage: RPC_URL=... MINT=73edX6xoGY4v5y2hzuKdrUbJXLntqgmo74au1Ki1pump node snapshot.mjs
import { Connection, PublicKey } from "@solana/web3.js";
import fs from "fs";

const TOKEN_PROGRAM = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
);

// Pump.fun tokens use 6 decimals; native gas uses 9 (lamports).
// 1 STACCANA (raw, 6dp) -> 1 gas token (raw, 9dp): multiply by 1_000.
export const DECIMAL_SHIFT = 1000n;
export const MIN_BALANCE_RAW = 1_000_000n; // ignore dust below 1 whole token
const U64_MAX = 18446744073709551615n;

// Parse a raw 165-byte SPL token account: mint[0..32], owner[32..64], amount u64 LE[64..72]
export function parseTokenAccount(data) {
  if (data.length !== 165) throw new Error(`unexpected size ${data.length}`);
  const owner = new PublicKey(data.subarray(32, 64)).toBase58();
  const amount = data.readBigUInt64LE(64);
  return { owner, amount };
}

// Aggregate token accounts into per-owner totals
export function aggregateHolders(accounts) {
  const holders = new Map();
  for (const { account } of accounts) {
    const { owner, amount } = parseTokenAccount(account.data);
    if (amount === 0n) continue;
    holders.set(owner, (holders.get(owner) ?? 0n) + amount);
  }
  return holders;
}

// Emit YAML manually so u64 balances are exact (JS Number loses precision > 2^53)
export function buildAllocationsYaml(holders) {
  let out = "---\n";
  let totalLamports = 0n;
  let included = 0;
  // Sort descending so the top of the file = biggest holders (easy LP-vault review)
  const sorted = [...holders.entries()].sort((a, b) => (b[1] > a[1] ? 1 : -1));
  for (const [owner, raw] of sorted) {
    if (raw < MIN_BALANCE_RAW) continue;
    const lamports = raw * DECIMAL_SHIFT;
    if (lamports > U64_MAX) throw new Error(`balance overflow for ${owner}`);
    out += `${owner}:\n`;
    out += `  owner: "11111111111111111111111111111111"\n`;
    out += `  balance: ${lamports.toString()}\n`;
    out += `  executable: false\n`;
    out += `  data: ""\n`;
    totalLamports += lamports;
    included++;
  }
  return { yaml: out, totalLamports, included };
}

async function main() {
  const conn = new Connection(process.env.RPC_URL, "confirmed");
  const mint = new PublicKey(process.env.MINT);

  const accounts = await conn.getProgramAccounts(TOKEN_PROGRAM, {
    filters: [
      { dataSize: 165 },
      { memcmp: { offset: 0, bytes: mint.toBase58() } },
    ],
  });
  console.log(`Token accounts found: ${accounts.length}`);

  const holders = aggregateHolders(accounts);
  const { yaml, totalLamports, included } = buildAllocationsYaml(holders);

  fs.writeFileSync("allocations.yml", yaml);
  fs.writeFileSync(
    "snapshot-report.json",
    JSON.stringify(
      {
        takenAt: new Date().toISOString(),
        mint: mint.toBase58(),
        tokenAccounts: accounts.length,
        holdersIncluded: included,
        totalGasLamports: totalLamports.toString(),
      },
      null,
      2
    )
  );
  console.log(`Holders included: ${included}`);
  console.log(`Total gas allocated (lamports): ${totalLamports}`);
  console.log("Wrote allocations.yml + snapshot-report.json");
  console.log(
    "REMINDER: review the TOP of allocations.yml and delete LP/pool vault entries before genesis."
  );
}

if (process.env.RPC_URL && process.env.MINT) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
