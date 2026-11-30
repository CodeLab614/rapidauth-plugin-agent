import { describe, expect, it, vi } from 'vitest';
import { postDictationAction } from './post-dictation-action';

describe('postDictationAction', () => {
  it('posts an action and parses its JSON response', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ok: true, sessionId: 'session-1' }));
    const result = await postDictationAction(fetchFn, { action: 'start' });
    expect(fetchFn).toHaveBeenCalledWith('/api/extensions/agent/dictation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start' }),
    });
    expect(result.body).toMatchObject({ ok: true, sessionId: 'session-1' });
  });

  it('returns an empty body for invalid JSON and lets network errors propagate', async () => {
    await expect(
      postDictationAction(
        vi.fn<typeof fetch>().mockResolvedValue(new Response('bad json', { status: 503 })),
        { action: 'finish', sessionId: 'session-1' },
      ),
    ).resolves.toMatchObject({ body: {} });
    await expect(
      postDictationAction(vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')), {
        action: 'start',
      }),
    ).rejects.toThrow('offline');
  });
});
