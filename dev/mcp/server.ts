import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { McpHeadlessSession } from './tools';

const vehicleIdSchema = z.enum(['ff_compact', 'fr_coupe', 'awd_hatch', 'rr_classic']);
const drivingModeSchema = z.enum(['Comfort', 'Sport', 'Drift']);

async function main(): Promise<void> {
  const session = new McpHeadlessSession();
  const server = new McpServer({
    name: 'philly-fare-headless',
    version: '0.2.0',
  });

  server.tool(
    'reset',
    'Reset the headless 120Hz Philly Fare simulation with optional seed, vehicle preset, and driving mode.',
    {
      seed: z.number().int().optional(),
      presetId: vehicleIdSchema.optional(),
      drivingMode: drivingModeSchema.optional(),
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
    'Advance the headless simulation by N fixed 120Hz ticks using constant input controls and return summary telemetry plus anomalies.',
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
    'Return the full vehicle, wheel, weight-transfer, and Phase 0 test-box snapshot.',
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
    'Return simulation events (collisions, surface transitions, shifts, resets) since the given tick.',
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

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

void main();
