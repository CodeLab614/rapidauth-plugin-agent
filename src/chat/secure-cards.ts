import type { ChatToolDefinition } from '../gateway/chat-stream';

// Every secure card the chat can open inline; what the user types in them never reaches the model.
export const SECURE_CARD_KINDS = [
  'enableTwoFactor',
  'disableTwoFactor',
  'changePassword',
  'uploadAvatar',
  'deleteAccount',
] as const;

// One secure card kind.
export type SecureCardKind = (typeof SECURE_CARD_KINDS)[number];

// Provider-safe UI tool name that opens each secure card.
const SECURE_CARD_BY_TOOL: Readonly<Record<string, SecureCardKind>> = {
  ui_enable_two_factor: 'enableTwoFactor',
  ui_disable_two_factor: 'disableTwoFactor',
  ui_change_password: 'changePassword',
  ui_upload_avatar: 'uploadAvatar',
  ui_delete_account: 'deleteAccount',
};

// Empty strict object schema: the model passes nothing, the user types everything in the card.
const EMPTY_STRICT_INPUT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {},
  additionalProperties: false,
};

// Shared sentence telling the model it never sees what the user types in a card.
const BLIND_NOTE =
  'The user completes it in a secure card shown in the chat and you will never see what they type or upload.';

// Tool definitions appended to the model's tool list for every role.
export const SECURE_CARD_TOOL_DEFINITIONS: readonly ChatToolDefinition[] = [
  {
    name: 'ui_enable_two_factor',
    description: `Call when the user wants to turn on two-step verification (2FA, authenticator app). It opens RapidAuth's own setup flow (password, QR code, verification code, backup codes). ${BLIND_NOTE}`,
    inputSchema: EMPTY_STRICT_INPUT_SCHEMA,
  },
  {
    name: 'ui_disable_two_factor',
    description: `Call when the user wants to turn off two-step verification. It opens a card that asks for their password. ${BLIND_NOTE}`,
    inputSchema: EMPTY_STRICT_INPUT_SCHEMA,
  },
  {
    name: 'ui_change_password',
    description: `Call when the user wants to change their password. It opens a card with the current and new password fields. ${BLIND_NOTE}`,
    inputSchema: EMPTY_STRICT_INPUT_SCHEMA,
  },
  {
    name: 'ui_upload_avatar',
    description: `Call when the user wants to upload, change or remove their profile picture. It opens a card with the file picker. ${BLIND_NOTE}`,
    inputSchema: EMPTY_STRICT_INPUT_SCHEMA,
  },
  {
    name: 'ui_delete_account',
    description: `Call when the user wants to delete their own account permanently. It opens a card that asks for their password and a typed confirmation. ${BLIND_NOTE}`,
    inputSchema: EMPTY_STRICT_INPUT_SCHEMA,
  },
];

// Security state of the account that decides which secure cards apply right now.
export interface AccountSecurity {
  twoFactorEnabled: boolean;
  hasPassword: boolean;
}

/**
 * Returns only the secure card tools that apply to the account right now, so the
 * model cannot reopen the 2FA setup once it is on, offer to turn off a 2FA that
 * is off, or ask a social-only account for a password it does not have.
 */
export function getSecureCardToolDefinitions({
  twoFactorEnabled,
  hasPassword,
}: AccountSecurity): ChatToolDefinition[] {
  const unavailable = new Set<SecureCardKind>([
    twoFactorEnabled ? 'enableTwoFactor' : 'disableTwoFactor',
  ]);
  if (!hasPassword) {
    unavailable.add('changePassword');
  }
  return SECURE_CARD_TOOL_DEFINITIONS.filter(
    (tool) => !unavailable.has(SECURE_CARD_BY_TOOL[tool.name]),
  );
}

// Result fed back to the model after a secure card opens, so it can continue the turn.
export const SECURE_CARD_TOOL_RESULT = {
  status: 'card_opened',
  note: 'The user completes this in a secure card in the chat; you never see the values. Briefly tell them to complete the card.',
} as const;

/**
 * Returns the secure card a tool name opens, or null when it is not a UI tool.
 */
export function getSecureCardKind(toolName: string): SecureCardKind | null {
  return Object.hasOwn(SECURE_CARD_BY_TOOL, toolName) ? SECURE_CARD_BY_TOOL[toolName] : null;
}

/**
 * Tells whether a tool name is one of the UI tools that open a secure card.
 */
export function isSecureCardTool(toolName: string): boolean {
  return getSecureCardKind(toolName) !== null;
}

/**
 * Builds the trace action name of a secure card (`ui.enableTwoFactor`), which
 * the readable-label helper maps to the `uiEnableTwoFactor` label.
 */
export function getSecureCardActionName(card: SecureCardKind): string {
  return `ui.${card}`;
}
