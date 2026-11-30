import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPTURE_WORKLET_SOURCE, registerCaptureWorklet } from './capture-worklet';

describe('capture-worklet', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('registers the processor under its constant name', () => {
    expect(CAPTURE_WORKLET_SOURCE).toContain("registerProcessor('rapidauth-agent-capture'");
  });

  it('adds the module from a Blob URL and revokes it afterwards', async () => {
    const createObjectURL = vi.fn(() => 'blob:worklet');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    const addModule = vi.fn().mockResolvedValue(undefined);

    await registerCaptureWorklet({ audioWorklet: { addModule } } as unknown as AudioContext);

    expect(addModule).toHaveBeenCalledWith('blob:worklet');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:worklet');
  });

  it('revokes the Blob URL even when addModule fails', async () => {
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL });
    const addModule = vi.fn().mockRejectedValue(new Error('fail'));

    await expect(
      registerCaptureWorklet({ audioWorklet: { addModule } } as unknown as AudioContext),
    ).rejects.toThrow('fail');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });
});
