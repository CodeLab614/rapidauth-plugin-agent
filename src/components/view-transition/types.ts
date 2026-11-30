import type { Locale } from '@/lib/i18n/locale';

// Dashboard view the transition is switching into.
export type ViewTransitionTarget = 'agent' | 'dashboard';

// Props of the full-screen overlay shown while the dashboard view changes.
export interface ViewTransitionProps {
  locale: Locale;
  target: ViewTransitionTarget;
  // The server saved the new view, so progress may run past its hold point.
  settled: boolean;
  // The caller asked the overlay to leave (after success or failure).
  closing: boolean;
  onComplete: () => void;
  onClosed: () => void;
}

// Options accepted when starting an imperative view transition.
export interface StartViewTransitionOptions {
  locale: Locale;
  target: ViewTransitionTarget;
}

// Controls returned by startViewTransition to drive the overlay from async code.
export interface ViewTransitionHandle {
  // Marks the work as done and resolves once the overlay reaches 100 %.
  complete: () => Promise<void>;
  // Fades the overlay out after an optional delay and removes it.
  close: (delayMs?: number) => void;
}

// Options of one view switch requested through useViewSwitch.
export interface SwitchViewOptions {
  // Route to open after the switch, for example the agent workspace home.
  navigateTo?: string;
}
