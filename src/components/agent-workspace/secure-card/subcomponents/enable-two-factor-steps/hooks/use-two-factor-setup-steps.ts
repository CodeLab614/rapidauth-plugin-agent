import { useState } from 'react';

// The three steps of the setup, in order.
export type TwoFactorSetupStep = 'password' | 'scan' | 'backup';

// Secret material of the setup, kept only in this browser's memory.
export interface TwoFactorSetupData {
  totpURI: string;
  backupCodes: string[];
}

// Current step, its data and the moves between steps.
export interface TwoFactorSetupStepsHandle {
  step: TwoFactorSetupStep;
  totpURI: string;
  backupCodes: string[];
  receiveSetupData: (data: TwoFactorSetupData) => void;
  showBackupCodes: () => void;
  backToPassword: () => void;
}

/**
 * Walks the two-step verification setup: password, scan and verify, backup
 * codes. The secret and the codes stay in this hook and never leave the browser.
 */
export function useTwoFactorSetupSteps(): TwoFactorSetupStepsHandle {
  const [step, setStep] = useState<TwoFactorSetupStep>('password');
  const [totpURI, setTotpURI] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);

  const receiveSetupData = (data: TwoFactorSetupData) => {
    setTotpURI(data.totpURI);
    setBackupCodes(data.backupCodes);
    setStep('scan');
  };

  return {
    step,
    totpURI,
    backupCodes,
    receiveSetupData,
    showBackupCodes: () => setStep('backup'),
    backToPassword: () => setStep('password'),
  };
}
