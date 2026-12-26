import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { McpHeadlessSession } from './tools';
import metadata from '../../package.json' with { type: 'json' };

const vehicleIdSchema = z.enum([
  'ff_compact',
  'ff_exec',
  'fr_coupe',
  'fr_grand',
  'awd_hatch',
  'awd_rally',
  'rr_targa',
  'rr_classic',
]);
const drivingModeSchema = z.enum(['Comfort', 'Sport', 'Drift']);
const sceneSchema = z.enum(['whitebox', 'mini_city', 'philly']);
const timeOfDaySchema = z.enum(['morning_rush', 'midday', 'evening_rush', 'late_night']);
const tierSchema = z.enum(['standard_vip', 'late', 'thrill']);
const troubleSchema = z.enum(['accident', 'construction', 'congestion']);

async function main(): Promise<void> {
  const session = new McpHeadlessSession();
  const server = new McpServer({
    name: 'drive-lets-drive-headless',
    version: metadata.version,
  });

  server.tool(
    'reset',
    'Reset the headless 120Hz Drive, Let\'s Drive! simulation (scene: philly | mini_city | whitebox) with optional seed, vehicle preset, driving mode, and timeOfDay.',
    {
      scene: sceneSchema.optional(),
      seed: z.number().int().optional(),
      presetId: vehicleIdSchema.optional(),
      drivingMode: drivingModeSchema.optional(),
      timeOfDay: timeOfDaySchema.optional(),
    },
    async (args) => {
      const summary = await session.reset(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(summary) }],
      };
    },
  );

  server.tool(
    'step',
    'Advance the headless simulation by N fixed 120Hz ticks using constant input controls and return summary telemetry, nav/dispatch/traffic status, and anomalies.',
    {
      ticks: z.number().int().min(1).max(3600),
      throttle: z.number().min(0).max(1).optional(),
      brake: z.number().min(0).max(1).optional(),
      steer: z.number().min(-1).max(1).optional(),
      handbrake: z.number().min(0).max(1).optional(),
      isDigitalSteer: z.boolean().optional(),
      gearShiftRequest: z.union([z.literal(-1), z.literal(0), z.literal(1)]).optional(),
    },
    async (args) => {
      const summary = await session.step(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(summary) }],
      };
    },
  );

  server.tool(
    'get_snapshot',
    'Return the full snapshot (vehicle + nav + dispatch + traffic in philly or mini_city, or vehicle snapshot in whitebox).',
    {},
    async () => {
      const snapshot = await session.getSnapshot();
      return {
        content: [{ type: 'text', text: JSON.stringify(snapshot) }],
      };
    },
  );

  server.tool(
    'get_events',
    'Return simulation events (collisions, surface transitions, shifts, resets, reroutes, curb stops, settlements, troubles, deadlocks, near misses, exemptions) since the given tick.',
    {
      sinceTick: z.number().int().min(0).optional(),
    },
    async (args) => {
      const events = await session.getEvents(args.sinceTick ?? 0);
      return {
        content: [{ type: 'text', text: JSON.stringify(events) }],
      };
    },
  );

  server.tool(
    'load_preset',
    'Load a built-in vehicle preset ID or validated custom preset JSON and optional driving mode.',
    {
      presetId: vehicleIdSchema.optional(),
      presetJson: z.unknown().optional(),
      drivingMode: drivingModeSchema.optional(),
      resetPose: z.boolean().optional(),
    },
    async (args) => {
      const result = await session.loadPreset(args);
      return {
        isError: !result.ok,
        content: [{ type: 'text', text: JSON.stringify(result) }],
      };
    },
  );

  server.tool(
    'capture_replay',
    'Export the current session deterministic seed and RLE input log as ReplayDocument JSON.',
    {},
    async () => {
      const replay = await session.captureReplay();
      return {
        content: [{ type: 'text', text: JSON.stringify(replay) }],
      };
    },
  );

  server.tool(
    'list_scenarios',
    'List all built-in Phase 1 and Phase 2 automated AI playtest scenarios.',
    {},
    async () => {
      return {
        content: [{ type: 'text', text: JSON.stringify(session.listScenarios()) }],
      };
    },
  );

  server.tool(
    'spawn_call',
    'Spawn a passenger call on the philly or mini_city road graph (tier: standard_vip | late | thrill).',
    {
      tier: tierSchema.optional(),
      pickupAnchorId: z.string().optional(),
      dropoffAnchorId: z.string().optional(),
      autoAccept: z.boolean().optional(),
    },
    async (args) => {
      const result = await session.spawnCall(args);
      return {
        isError: !result.ok,
        content: [{ type: 'text', text: JSON.stringify(result) }],
      };
    },
  );

  server.tool(
    'trigger_trouble',
    'Spawn a road trouble (accident | construction | congestion) on an explicit edge or 2-3 blocks ahead on the active route.',
    {
      kind: troubleSchema,
      edgeId: z.string().optional(),
    },
    async (args) => {
      const result = await session.triggerTrouble(args);
      return {
        isError: !result.ok,
        content: [{ type: 'text', text: JSON.stringify(result) }],
      };
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

void main();
