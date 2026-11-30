// Length of the full transition when motion is allowed, so the change feels deliberate.
export const VIEW_TRANSITION_DURATION_MS = 5000;

// Length of the transition when the person asks the system to reduce motion.
export const VIEW_TRANSITION_REDUCED_DURATION_MS = 1200;

// Progress where the bar waits if the server has not confirmed the change yet.
export const VIEW_TRANSITION_HOLD_PROGRESS = 0.94;

// Time the bar takes to run from the hold point to 100 % once the server confirms.
export const VIEW_TRANSITION_FINISH_MS = 450;

// Fade in and fade out time of the overlay.
export const VIEW_TRANSITION_FADE_MS = 320;

// Time the overlay stays at 100 % after refreshing, so the new view renders underneath.
export const VIEW_TRANSITION_SETTLE_MS = 700;

// Progress at which each of the five steps starts; the last one means ready.
export const VIEW_TRANSITION_STEP_THRESHOLDS = [0, 0.2, 0.45, 0.7, 1] as const;

// Muted tone for placeholder text bars in the layout sketch, taken from the app's tokens.
export const SKETCH_MUTED = 'var(--muted-foreground)';

// Strong tone for titles and figures in the layout sketch.
export const SKETCH_STRONG = 'var(--foreground)';
