import { describe, expect, it, vi } from 'vitest';
import { sendDictationChunk } from './send-dictation-chunk';

describe('sendDictationChunk', () => {
  it('sends an ordered chunk and returns the updated transcript state', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ok: true, seq: 2, partial: 'open', finals: ['closed'] }));
    await expect(sendDictationChunk(fetchFn, 'session-1', 2, 'AAAA')).resolves.toEqual({
      partial: 'open',
      finals: ['closed'],
    });
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({
      action: 'chunk',
      sessionId: 'session-1',
      seq: 2,
      audio: 'AAAA',
    });
  });

  it('rejects malformed or failed chunk responses', async () => {
    await expect(
      sendDictationChunk(
        vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ok: true, finals: [] })),
        'session-1',
        0,
        'AAAA',
      ),
    ).rejects.toThrow('LIVE_DICTATION_UNAVAILABLE');
  });
});
