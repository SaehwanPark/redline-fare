import { runPhase2ScenarioSuite } from './city-scenarios';
import { runPhase1ScenarioSuite } from './scenarios';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const phaseArg = args.find((a) => a.startsWith('--phase='))?.split('=')[1];
  const seedArg = args.find((a) => !a.startsWith('--'));
  const seed = seedArg !== undefined ? Number(seedArg) : 20261219;
  const safeSeed = Number.isFinite(seed) ? Math.floor(seed) : 20261219;

  const runP1 = phaseArg === undefined || phaseArg === '1' || phaseArg === 'all';
  const runP2 = phaseArg === undefined || phaseArg === '2' || phaseArg === 'all';

  let anyFailed = false;

  if (runP1) {
    const results = await runPhase1ScenarioSuite(safeSeed);
    const passedCount = results.filter((r) => r.passed).length;
    const totalAnomalies = results.reduce((sum, r) => sum + r.anomalies.length, 0);

    console.log(`# AI Playtest Report — Phase 1 Whitebox (seed=${safeSeed})`);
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
    if (results.some((r) => !r.passed || r.anomalies.length > 0)) {
      anyFailed = true;
    }
    console.log('');
  }

  if (runP2) {
    const p2Results = await runPhase2ScenarioSuite(safeSeed);
    const passedCount = p2Results.filter((r) => r.passed).length;
    const totalAnomalies = p2Results.reduce((sum, r) => sum + r.anomalies.length, 0);

    console.log(`# AI Playtest Report — Phase 2 Mini City (seed=${safeSeed})`);
    console.log('');
    console.log(`- Scenarios: ${passedCount}/${p2Results.length} PASS`);
    console.log(`- Critical Physics Anomalies: ${totalAnomalies}`);
    console.log('');
    console.log('| Scenario | Category | Status | Key Metrics |');
    console.log('| --- | --- | --- | --- |');
    for (const r of p2Results) {
      const metricsStr = Object.entries(r.metrics)
        .map(([k, v]) => `${k}=${String(v)}`)
        .join(', ');
      console.log(`| ${r.name} | ${r.category} | ${r.passed ? 'Pass' : 'Fail'} | ${metricsStr} |`);
    }
    if (p2Results.some((r) => !r.passed || r.anomalies.length > 0)) {
      anyFailed = true;
      console.log('');
      console.log('## Phase 2 Failures / Anomalies');
      for (const f of p2Results.filter((r) => !r.passed || r.anomalies.length > 0)) {
        console.log(`- **${f.name}**: ${JSON.stringify(f.metrics)}`);
        for (const a of f.anomalies) {
          console.log(`  - [tick ${a.tick}] ${a.kind}: ${a.detail}`);
        }
      }
    }
    console.log('');
  }

  console.log(
    '- Human driving and external feedback are optional, asynchronous evaluations. This run makes no judgment on driving feel or enjoyment.',
  );

  if (anyFailed) {
    process.exit(1);
  }
}

void main();
