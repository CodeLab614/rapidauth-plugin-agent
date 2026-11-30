import { prisma } from '@/lib/prisma';

/**
 * Tells whether the user has a credential account with a password. Social-only
 * accounts have none, so the chat never offers them the change-password card.
 */
export async function readHasPassword(userId: string): Promise<boolean> {
  const credentialAccount = await prisma.account.findFirst({
    where: { userId, providerId: 'credential', password: { not: null } },
    select: { id: true },
  });
  return credentialAccount !== null;
}
