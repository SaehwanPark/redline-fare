import { createInitialProgression } from '../../../src/shared/progression';
import { DEFAULT_SETTINGS } from '../../../src/shared/driver-settings';
import { SETTINGS_KEY } from '../../../src/settings-store';
import { saveKey } from '../../browser/keyboard';

export const settings = {
  [saveKey]: JSON.stringify({
    ...createInitialProgression('ff_compact', 875),
    ownedVehicleIds: ['ff_compact', 'fr_coupe'],
  }),
  [SETTINGS_KEY]: JSON.stringify({
    ...DEFAULT_SETTINGS,
    mix: { ...DEFAULT_SETTINGS.mix, radio: 0 },
  }),
};
