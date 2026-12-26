import { isVehicleId } from '../presets';
import type { Model } from './grid';
import { parseSetup, type CourseId, type Setup } from './setup';

// Fixed competition cars never overwrite the two solo selections or tune.
export function eventSetup(id: CourseId, model: Model, solo?: Setup): Setup {
  return parseSetup({
    id,
    group: isVehicleId(model) ? 'road' : 'legends',
    car: model,
    legend: model,
    time: solo?.time,
    guide: solo?.guide,
    guideDetail: solo?.guideDetail,
    guidePace: solo?.guidePace,
    hood: solo?.hood,
    attack: false,
  });
}

export interface EventPage {
  tab: 'crown' | 'rivals';
  model: Model;
  selected: number;
  leader: 0 | 1;
  reset: boolean;
}

export type SaveNotice = 'saved' | 'recovered' | 'invalid' | 'tab' | 'conflict';
