import type { CarId } from '../shared/fleet';
import { mediaFor, MediaSlot, readMedia, type Attachment } from '../shared/vehicle-media';

// Keep a permanent path through the existing drive fader, including during
// a slow decode or a retry. Only the parallel impulse response is optional.
export class Induction {
  readonly input: GainNode;
  private readonly slot = new MediaSlot<Attachment>();
  private last?: CarId;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly drive: AudioNode,
  ) {
    this.input = ctx.createGain();
    this.input.connect(drive);
  }

  update(id: CarId) {
    if (id === this.last) return;
    this.last = id;
    this.select(id);
  }

  retry() {
    this.slot.retry();
  }

  private select(id: CarId) {
    const media = mediaFor(id);
    if (!media) return this.slot.clear();
    const { ctx, input, drive } = this;
    void this.slot.replace(async (signal) => {
      const buffer = await ctx.decodeAudioData(await readMedia(media.induction, signal));
      signal.throwIfAborted();
      if (buffer.numberOfChannels !== 1 || Math.abs(buffer.duration - 0.16) > 0.001)
        throw Error('Invalid intake response');
      const impulse = ctx.createConvolver(),
        returnGain = ctx.createGain();
      impulse.buffer = buffer;
      returnGain.gain.value = 0;
      let connected = false;
      return {
        attach() {
          impulse.connect(returnGain).connect(drive);
          input.connect(impulse);
          connected = true;
          returnGain.gain.setTargetAtTime(0.13, ctx.currentTime, 0.025);
        },
        dispose() {
          if (connected) input.disconnect(impulse);
          impulse.disconnect();
          returnGain.disconnect();
        },
      };
    });
  }

  dispose() {
    this.slot.dispose();
    this.input.disconnect();
  }
}
