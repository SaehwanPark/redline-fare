export interface AudioMix {
  master: number;
  drive: number;
  traffic: number;
  guidance: number;
  radio: number;
}

export const DEFAULT_MIX: Readonly<AudioMix> = {
  master: 0.65,
  drive: 0.78,
  traffic: 0.65,
  guidance: 0.88,
  radio: 0.45,
};
