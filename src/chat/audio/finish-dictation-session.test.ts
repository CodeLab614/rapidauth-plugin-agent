import { describe, expect, it, vi } from 'vitest';
import { finishDictationSession } from './finish-dictation-session';

describe('finishDictationSession', () => {
  it('returns final phrases from a successful finish response', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ ok: true, finals: ['last phrase'], text: 'entire transcript' }),
      );
    await expect(finishDictationSession(fetchFn, 'session-1')).resolves.toEqual(['last phrase']);
  });

  it('rejects failed or malformed finish responses', async () => {
    await expect(
      finishDictationSession(
        vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ok: true, finals: 'bad' })),
        'session-1',
      ),
    ).rejects.toThrow('LIVE_DICTATION_UNAVAILABLE');
  });
});
