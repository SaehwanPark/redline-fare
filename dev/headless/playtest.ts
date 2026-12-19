import { runPhase1ScenarioSuite } from './scenarios';

async function main(): Promise<void> {
  const seedArg = process.argv[2];
  const seed = seedArg !== undefined ? Number(seedArg) : 20261219;
  const safeSeed = Number.isFinite(seed) ? Math.floor(seed) : 20261219;

  const results = await runPhase1ScenarioSuite(safeSeed);
  const passedCount = results.filter((r) => r.passed).length;
  const totalAnomalies = results.reduce((sum, r) => sum + r.anomalies.length, 0);

  console.log(`# AI Playtest Report (Headless Phase 1, seed=${safeSeed})`);
  console.log('');
  console.log(`- Scenarios: ${passedCount}/${results.length} PASS`);
  console.log(`- Critical Physics Anomalies: ${totalAnomalies}`);
  console.log('');
  console.log('| Scenario | Preset | Mode | Status | Key Metrics |');
  console.log('| --- | --- | --- | --- | --- |');
  for (const r of results) {
    const metricsStr = Object.entries(r.metrics)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(', ');
    console.log(
      `| ${r.name} | ${r.presetId} | ${r.drivingMode} | ${r.passed ? 'Pass' : 'Fail'} | ${metricsStr} |`,
    );
  }

  const failed = results.filter((r) => !r.passed || r.anomalies.length > 0);
  if (failed.length > 0) {
    console.log('');
    console.log('## Failures / Anomalies');
    for (const f of failed) {
      console.log(`- **${f.name}** (${f.presetId}/${f.drivingMode}, seed=${f.seed}):`);
      for (const a of f.anomalies) {
        console.log(`  - [tick ${a.tick}] ${a.kind}: ${a.detail}`);
      }
    }
    console.log('');
    console.log(
      '- Human Check: Subjective driving feel (keyboard + mouse) remains pending human test drive.',
    );
    process.exit(1);
  }

  console.log('');
  console.log(
    '- Human Check: Subjective braking/weight-transfer/corner-exit feel (10+ min keyboard & mouse drive) pending human verification.',
  );
}

void main();
