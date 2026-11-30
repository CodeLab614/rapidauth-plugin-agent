'use client';

import { useCallback, useEffect, useState } from 'react';
import { getBrowserMicrophoneEnv } from '../../../chat/audio/browser-microphone-env';
import type {
  MicrophoneProbeEnv,
  MicrophoneStatus,
  MicrophoneUnavailableReason,
} from '../../../chat/audio/types';

// Options accepted by the microphone availability hook.
export interface UseMicrophoneAvailabilityOptions {
  /** Replaces the browser probe environment (tests). */
  getEnv?: () => MicrophoneProbeEnv | null;
}

// State and controls returned by the microphone availability hook.
export interface UseMicrophoneAvailabilityResult {
  status: MicrophoneStatus;
  reason: MicrophoneUnavailableReason | null;
  markUnavailable: (reason: MicrophoneUnavailableReason) => void;
}

// Internal state: status and the reason that goes with it.
interface Availability {
  status: MicrophoneStatus;
  reason: MicrophoneUnavailableReason | null;
}

// State before the first probe, also what the server renders.
const CHECKING: Availability = { status: 'checking', reason: null };

/**
 * Probes whether dictation can work: secure context, audio APIs, a permission
 * that is not blocked and at least one audio input. It re-checks when devices
 * are plugged in or the permission changes, and lets the caller mark the
 * microphone unavailable after a failed start.
 */
export function useMicrophoneAvailability({
  getEnv = getBrowserMicrophoneEnv,
}: UseMicrophoneAvailabilityOptions = {}): UseMicrophoneAvailabilityResult {
  const [availability, setAvailability] = useState<Availability>(CHECKING);

  useEffect(() => {
    const env = getEnv();
    if (!env) {
      return undefined;
    }

    let cancelled = false;
    let permission: PermissionStatus | null = null;
    const unavailable = (reason: MicrophoneUnavailableReason) => {
      if (!cancelled) {
        setAvailability({ status: 'unavailable', reason });
      }
    };

    let onPermissionChange: (() => void) | null = null;
    const check = async (): Promise<void> => {
      if (!env.isSecureContext) {
        unavailable('insecureContext');
        return;
      }
      if (!env.hasGetUserMedia || !env.hasAudioContext) {
        unavailable('unsupported');
        return;
      }

      if (env.queryPermission && !permission) {
        try {
          permission = await env.queryPermission();
          onPermissionChange = () => {
            check().catch(() => undefined);
          };
          permission.addEventListener('change', onPermissionChange);
        } catch {
          permission = null;
        }
      }
      if (permission?.state === 'denied') {
        unavailable('permissionDenied');
        return;
      }

      try {
        const devices = (await env.enumerateDevices?.()) ?? [];
        if (env.enumerateDevices && !devices.some((device) => device.kind === 'audioinput')) {
          unavailable('noMicrophone');
          return;
        }
      } catch {
        // Listing devices is best effort; a failure must not block dictation.
      }
      if (!cancelled) {
        setAvailability({ status: 'available', reason: null });
      }
    };

    check().catch(() => undefined);
    const stopListening = env.onDeviceChange?.(() => {
      check().catch(() => undefined);
    });

    return () => {
      cancelled = true;
      if (onPermissionChange) {
        permission?.removeEventListener('change', onPermissionChange);
      }
      stopListening?.();
    };
  }, [getEnv]);

  const markUnavailable = useCallback((reason: MicrophoneUnavailableReason) => {
    setAvailability({ status: 'unavailable', reason });
  }, []);

  return { ...availability, markUnavailable };
}
