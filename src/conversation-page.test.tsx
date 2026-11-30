import { beforeEach, describe, expect, it, vi } from 'vitest';
import ConversationPage from './conversation-page';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
  isActive: vi.fn(),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('./dashboard-view', () => ({ default: { isActive: mocks.isActive } }));

describe('ConversationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends signed-out visitors to the login page', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(ConversationPage()).rejects.toThrow('redirect:/auth/login');
    expect(mocks.isActive).not.toHaveBeenCalled();
  });

  it('sends people without the agent view to the agent settings', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
    mocks.isActive.mockResolvedValue(false);
    await expect(ConversationPage()).rejects.toThrow('redirect:/dashboard/extensions/agent');
    expect(mocks.isActive).toHaveBeenCalledWith({ id: 'u1' });
  });

  it('renders nothing when the agent view is active', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
    mocks.isActive.mockResolvedValue(true);
    await expect(ConversationPage()).resolves.toBeNull();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
