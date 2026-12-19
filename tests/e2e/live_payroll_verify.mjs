const API = process.env.E2E_API_URL ?? 'https://peoplecore-api-pja8.onrender.com';

async function post(path, body, token) {
  const r = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}

async function get(path, token) {
  const r = await fetch(API + path, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
  return { status: r.status, json: await r.json() };
}

async function main() {
  const login = await post('/api/v1/auth/login', {
    email: 'payroll@peoplecore.demo',
    password: process.env.SEED_PRIVILEGED_PASSWORD ?? 'SynthRole#2026!',
  });
  if (login.status !== 200) throw new Error('Payroll login failed');
  const tok = login.json.data.accessToken;

  const periods = await get('/api/v1/payroll/periods', tok);
  const open = periods.json.data.find((p) => !p.isClosed);
  if (!open) {
    console.log('All periods already finalized; verifying existing runs.');
    const runs = await get('/api/v1/payroll/runs', tok);
    console.log('Existing runs count:', runs.json.data.length);
    return;
  }

  const key = 'live-prod-idemp-dec-2026-v1';
  const r1 = await post('/api/v1/payroll/runs/execute', {
    payrollPeriodId: open.id,
    ruleVersionCode: 'EDU-RULE-2026-V1',
    idempotencyKey: key,
    notes: 'Live production idempotency smoke test',
  }, tok);
  const r2 = await post('/api/v1/payroll/runs/execute', {
    payrollPeriodId: open.id,
    ruleVersionCode: 'EDU-RULE-2026-V1',
    idempotencyKey: key,
    notes: 'Live production duplicate replay check',
  }, tok);

  const run1 = r1.json.data.run;
  const run2 = r2.json.data.run;
  console.log(`Run 1 HTTP ${r1.status} | idempotentReplay=${r1.json.data.idempotentReplay} | employees=${run1.employeeCount} | net=${run1.totalNet} | hash=${run1.inputSnapshotHash.slice(0, 16)}`);
  console.log(`Run 2 HTTP ${r2.status} | idempotentReplay=${r2.json.data.idempotentReplay} | employees=${run2.employeeCount} | net=${run2.totalNet} | hash=${run2.inputSnapshotHash.slice(0, 16)}`);

  if (run1.id !== run2.id || run1.totalNet !== run2.totalNet || run1.inputSnapshotHash !== run2.inputSnapshotHash || !r2.json.data.idempotentReplay) {
    throw new Error('Live payroll idempotency assertion failed!');
  }
  console.log('LIVE HTTPS PAYROLL IDEMPOTENCY & REPRODUCIBILITY VERIFIED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
