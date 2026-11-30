'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Locale } from '@/lib/i18n/locale';
import { setDashboardViewAction } from '../../../actions/conversations';
import type { DashboardViewMode } from '../../../actions/conversations';
import { agentMessages } from '../../../messages';
import { VIEW_TRANSITION_SETTLE_MS } from '../constants';
import { startViewTransition } from '../start-view-transition';
import type { SwitchViewOptions } from '../types';

// What a view switch returns: null when it worked, or the message to show.
type SwitchViewResult = string | null;

/**
 * Switches the dashboard view behind the animated transition: it shows the
 * overlay, saves the preference, waits for the animation to finish, refreshes
 * (or opens a route) underneath and then fades the overlay out. On failure the
 * overlay leaves at once and the localized error is returned to the caller.
 */
export function useViewSwitch(locale: Locale): {
  switchView: (view: DashboardViewMode, options?: SwitchViewOptions) => Promise<SwitchViewResult>;
  isSwitching: boolean;
} {
  const router = useRouter();
  const [isSwitching, setIsSwitching] = useState(false);

  const switchView = useCallback(
    async (view: DashboardViewMode, options: SwitchViewOptions = {}): Promise<SwitchViewResult> => {
      setIsSwitching(true);
      const transition = startViewTransition({ locale, target: view });
      try {
        const result = await setDashboardViewAction({ view });
        if (result.response === 'error') {
          transition.close();
          return result.message;
        }
        await transition.complete();
        if (options.navigateTo) {
          router.push(options.navigateTo);
        }
        router.refresh();
        transition.close(VIEW_TRANSITION_SETTLE_MS);
        return null;
      } catch {
        transition.close();
        return agentMessages[locale].errors.unexpected;
      } finally {
        setIsSwitching(false);
      }
    },
    [locale, router],
  );

  return { switchView, isSwitching };
}
