import {
  createDictationReactMock,
  flushDictationPromises,
} from '../../../testing/live-dictation-test-helpers';
import { mountComponent } from '../../../testing/react-hook-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLiveDictationSession } from './use-live-dictation-session';

vi.mock('react', async () => createDictationReactMock());

// Creates an action-aware gateway response for live session tests.
function responseFor(action: string, body: Record<string, unknown> = {}): Response {
  if (action === 'chunk') {
    return Response.json({ ok: true, finals: [], partial: '', ...body });
  }
  return Response.json({ ok: true, ...(action === 'finish' ? { finals: [] } : {}), ...body });
}

// Creates a gateway fetch double that responds to each request action.
function createFetch(
  resolve: (action: string, request: Record<string, unknown>) => Response | Promise<Response> = (
    action,
  ) => responseFor(action),
): typeof fetch {
  return vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return resolve(String(request.action), request);
  });
}

// Mounts the live session hook using the fake React runtime.
function mount(options: Parameters<typeof useLiveDictationSession>[0] = { draft: '' }) {
  return mountComponent(useLiveDictationSession, options);
}

describe('useLiveDictationSession', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('starts a session, sends queued audio in order, and composes transcript previews', async () => {
    const fetchFn = createFetch((action, request) =>
      action === 'chunk'
        ? responseFor(action, { finals: [`phrase-${request.seq}`], partial: 'draft' })
        : responseFor(action, { finals: ['finished'] }),
    );
    const onDraft = vi.fn();
    const session = mount({ draft: 'prefix', onDraft, fetchFn });

    session.current.start('session-1', 2, 16_000);
    session.current.enqueue(new Float32Array(16_000).fill(0.1));
    await vi.advanceTimersByTimeAsync(300);
    await flushDictationPromises();

    expect(session.current.isActive()).toBe(true);
    expect(onDraft).toHaveBeenLastCalledWith('prefix phrase-0 draft');
    const finished = await session.current.finish();
    expect(finished).toEqual({ text: 'phrase-0 finished', failed: false });
    expect(onDraft).toHaveBeenLastCalledWith(null);
    expect(session.current.isActive()).toBe(false);
  });

  it('waits for an in-flight request before sending the remaining bounded chunks', async () => {
    const seen: number[] = [];
    const fetchFn = createFetch((action, request) => {
      if (action === 'chunk') {
        seen.push(Number(request.seq));
        return responseFor(action);
      }
      return responseFor(action);
    });
    const session = mount({ draft: '', fetchFn });
    session.current.start('session-2', 1, 16_000);
    session.current.enqueue(new Float32Array(32_000).fill(0.1));

    const finishing = session.current.finish();
    await flushDictationPromises();

    expect(await finishing).toEqual({ text: '', failed: false });
    expect(seen).toEqual([0, 1]);
  });

  it('uses the global fetch and drains both periodic and final chunk queues', async () => {
    const actions: string[] = [];
    const globalFetch = createFetch((action) => {
      actions.push(action);
      return responseFor(action);
    });
    vi.stubGlobal('fetch', globalFetch);
    const session = mount();
    session.current.start('session-global-fetch', 1, 16_000);
    session.current.enqueue(new Float32Array(32_000).fill(0.1));

    await vi.advanceTimersByTimeAsync(300);
    await flushDictationPromises();
    await vi.advanceTimersByTimeAsync(300);
    await flushDictationPromises();
    session.current.enqueue(new Float32Array(16_000).fill(0.1));
    const finishing = session.current.finish();

    expect(await finishing).toEqual({ text: '', failed: false });
    expect(actions).toEqual(['chunk', 'chunk', 'chunk', 'finish']);
  });

  it('allows only one periodic chunk request at a time', async () => {
    let resolveChunk: ((response: Response) => void) | undefined;
    const fetchFn = createFetch((action) =>
      action === 'chunk'
        ? new Promise<Response>((resolve) => {
            resolveChunk = resolve;
          })
        : responseFor(action),
    );
    const session = mount({ draft: '', fetchFn });
    session.current.start('session-3', 2, 16_000);
    session.current.enqueue(new Float32Array(16_000).fill(0.1));
    await vi.advanceTimersByTimeAsync(300);
    session.current.enqueue(new Float32Array(16_000).fill(0.1));
    await vi.advanceTimersByTimeAsync(900);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    resolveChunk?.(responseFor('chunk'));
    await flushDictationPromises();
    session.current.cancel();
  });

  it('ignores a chunk response that arrives after the session was cancelled', async () => {
    let resolveChunk: ((response: Response) => void) | undefined;
    const fetchFn = createFetch((action) =>
      action === 'chunk'
        ? new Promise<Response>((resolve) => {
            resolveChunk = resolve;
          })
        : responseFor(action),
    );
    const onDraft = vi.fn();
    const session = mount({ draft: '', fetchFn, onDraft });
    session.current.start('session-4', 2, 16_000);
    session.current.enqueue(new Float32Array(16_000).fill(0.1));
    await vi.advanceTimersByTimeAsync(300);
    session.current.cancel();
    resolveChunk?.(responseFor('chunk', { finals: ['late'] }));
    await flushDictationPromises();

    expect(onDraft).not.toHaveBeenCalledWith(expect.stringContaining('late'));
    expect(session.current.isActive()).toBe(false);
  });

  it('ignores a chunk failure that arrives after the session was cancelled', async () => {
    let rejectChunk: ((reason: Error) => void) | undefined;
    const fetchFn = createFetch((action) =>
      action === 'chunk'
        ? new Promise<Response>((_resolve, reject) => {
            rejectChunk = reject;
          })
        : responseFor(action),
    );
    const onFailure = vi.fn();
    const session = mount({ draft: '', fetchFn, onFailure });
    session.current.start('session-9', 2, 16_000);
    session.current.enqueue(new Float32Array(16_000).fill(0.1));
    await vi.advanceTimersByTimeAsync(300);
    session.current.cancel();
    rejectChunk?.(new Error('late failure'));
    await flushDictationPromises();

    expect(onFailure).not.toHaveBeenCalled();
    expect(session.current.isActive()).toBe(false);
  });

  it('reports chunk failure with recognized text and clears the preview', async () => {
    const onFailure = vi.fn();
    const onDraft = vi.fn();
    let chunks = 0;
    const fetchFn = createFetch((action) => {
      if (action === 'chunk' && chunks === 0) {
        chunks += 1;
        return responseFor(action, { finals: ['recognized'] });
      }
      return Promise.reject(new Error('offline'));
    });
    const session = mount({ draft: '', fetchFn, onDraft, onFailure });
    session.current.start('session-5', 2, 16_000);
    session.current.enqueue(new Float32Array(16_000).fill(0.1));
    await vi.advanceTimersByTimeAsync(300);
    await flushDictationPromises();
    session.current.enqueue(new Float32Array(16_000).fill(0.1));
    await vi.advanceTimersByTimeAsync(300);
    await flushDictationPromises();

    expect(onFailure).toHaveBeenCalledWith('recognized');
    expect(onDraft).toHaveBeenLastCalledWith(null);
    expect(session.current.isActive()).toBe(false);
  });

  it('returns accumulated finals when finishing the gateway session fails', async () => {
    const fetchFn = createFetch((action) => {
      if (action === 'chunk') {
        return responseFor(action, { finals: ['kept'] });
      }
      if (action === 'finish') {
        return Promise.reject(new Error('offline'));
      }
      return responseFor(action);
    });
    const session = mount({ draft: '', fetchFn });
    session.current.start('session-6', 2, 16_000);
    session.current.enqueue(new Float32Array(16_000).fill(0.1));
    const finished = session.current.finish();

    expect(await finished).toEqual({ text: 'kept', failed: true });
    expect(session.current.isActive()).toBe(false);
  });

  it('cancels an active session and ignores a failed remote cancellation', async () => {
    const fetchFn = createFetch((action) =>
      action === 'cancel' ? Promise.reject(new Error('offline')) : responseFor(action),
    );
    const session = mount({ draft: '', fetchFn });
    session.current.start('session-7', 2, 16_000);
    session.current.cancel();
    await flushDictationPromises();

    expect(fetchFn).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({ action: 'cancel', sessionId: 'session-7' }),
      }),
    );
    expect(session.current.isActive()).toBe(false);
  });

  it('does not send cancellation when no remote session exists', async () => {
    const fetchFn = createFetch();
    const session = mount({ draft: '', fetchFn });
    session.current.enqueue(new Float32Array(8));
    session.current.cancel();

    expect(fetchFn).not.toHaveBeenCalled();
    await expect(session.current.finish()).resolves.toEqual({ text: '', failed: false });
  });

  it('clears the session interval when the hook unmounts', async () => {
    const session = mount();
    session.current.start('session-8', 2, 16_000);
    session.unmount();
    await vi.advanceTimersByTimeAsync(600);

    expect(vi.getTimerCount()).toBe(0);
  });
});
