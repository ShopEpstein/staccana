// Staccana chain health checker
// Usage: node test.mjs [ADDRESS=<pubkey>]
// Exit code 0 = all checks passed, 1 = one or more checks failed
// No npm dependencies — uses only Node.js built-ins + fetch

const RPC = "http://127.0.0.1:8899";

async function rpc(method, params = []) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(JSON.stringify(json.error));
  return json.result;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  let allPassed = true;

  // Check 1: chain health
  try {
    const health = await rpc("getHealth");
    if (health === "ok") {
      console.log("PASS  getHealth -> ok");
    } else {
      console.log(`FAIL  getHealth returned unexpected value: ${health}`);
      allPassed = false;
    }
  } catch (e) {
    console.log(`FAIL  getHealth: ${e.message}`);
    allPassed = false;
  }

  // Check 2: slot is advancing
  try {
    const slot1 = await rpc("getSlot");
    await sleep(2000);
    const slot2 = await rpc("getSlot");
    if (slot2 > slot1) {
      console.log(`PASS  slot is advancing (${slot1} -> ${slot2})`);
    } else {
      console.log(`FAIL  slot not advancing (${slot1} -> ${slot2})`);
      allPassed = false;
    }
  } catch (e) {
    console.log(`FAIL  getSlot: ${e.message}`);
    allPassed = false;
  }

  // Check 3 (optional): address balance
  const address = process.env.ADDRESS;
  if (address) {
    try {
      const result = await rpc("getBalance", [address]);
      const lamports = result.value ?? result;
      console.log(`PASS  balance of ${address}: ${lamports} lamports`);
    } catch (e) {
      console.log(`FAIL  getBalance(${address}): ${e.message}`);
      allPassed = false;
    }
  }

  if (allPassed) {
    console.log("\nAll checks PASSED.");
    process.exit(0);
  } else {
    console.log("\nOne or more checks FAILED.");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(`Unexpected error: ${e.message}`);
  process.exit(1);
});
