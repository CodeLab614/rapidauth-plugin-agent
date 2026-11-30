import type { AgentProvider, ProviderModel } from '../gateway/contract';

// Claude families in the order the Claude CLIs list them, most capable everyday model first.
export const CLAUDE_FAMILY_ORDER = ['opus', 'fable', 'mythos', 'sonnet', 'haiku'] as const;

// A Claude family name.
export type ClaudeFamily = (typeof CLAUDE_FAMILY_ORDER)[number];

// A model with its place in the picker: the latest of each family, or an earlier version.
export interface RankedModel extends ProviderModel {
  family: ClaudeFamily | null;
  latest: boolean;
}

// Parsed Claude id: family and version (`claude-opus-5-5` → opus 5.5, dated ids allowed).
const CLAUDE_ID_PATTERN = /^claude-([a-z]+)-(\d+)(?:-(\d))?(?:-\d{8})?$/;

// First version number inside any other provider's model id (`gpt-5.5-mini` → 5.5).
const VERSION_PATTERN = /(\d+(?:\.\d+)?)/;

/** Reads the family and version of a Claude model id, or null when it is not one. */
function parseClaude(id: string): { family: ClaudeFamily; version: number } | null {
  const match = CLAUDE_ID_PATTERN.exec(id);
  const family = match?.[1] as ClaudeFamily | undefined;
  if (!match || !family || !CLAUDE_FAMILY_ORDER.includes(family)) {
    return null;
  }
  return { family, version: Number(match[2]) + Number(match[3] ?? 0) / 10 };
}

/**
 * Orders a provider's models the way the CLIs do. For Anthropic: the latest
 * version of each family first (Opus, Fable, Mythos, Sonnet, Haiku), then every
 * earlier version from newest to oldest, then anything unrecognised. For the
 * other providers: newest version number first, then by name.
 */
export function sortProviderModels(
  provider: AgentProvider,
  models: readonly ProviderModel[],
): RankedModel[] {
  if (provider !== 'anthropic') {
    const versionOf = (model: ProviderModel) => Number(VERSION_PATTERN.exec(model.id)?.[1] ?? -1);
    return [...models]
      .sort((a, b) => versionOf(b) - versionOf(a) || a.name.localeCompare(b.name))
      .map((model) => ({ ...model, family: null, latest: false }));
  }

  const parsed = models.map((model) => ({ model, info: parseClaude(model.id) }));
  const latestByFamily = new Map<ClaudeFamily, number>();
  parsed.forEach(({ info }) => {
    if (info && info.version > (latestByFamily.get(info.family) ?? -1)) {
      latestByFamily.set(info.family, info.version);
    }
  });
  const rank = (family: ClaudeFamily) => CLAUDE_FAMILY_ORDER.indexOf(family);

  const known = parsed
    .filter((entry): entry is { model: ProviderModel; info: NonNullable<typeof entry.info> } =>
      Boolean(entry.info),
    )
    .map(({ model, info }) => ({
      ...model,
      family: info.family,
      latest: latestByFamily.get(info.family) === info.version,
      version: info.version,
    }));
  const latest = known
    .filter((item) => item.latest)
    .sort((a, b) => rank(a.family) - rank(b.family));
  const earlier = known
    .filter((item) => !item.latest)
    .sort((a, b) => b.version - a.version || rank(a.family) - rank(b.family));
  const unknown: RankedModel[] = parsed
    .filter((entry) => !entry.info)
    .map(({ model }) => ({ ...model, family: null, latest: false }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const ranked: RankedModel[] = [...latest, ...earlier].map((item) => ({
    id: item.id,
    name: item.name,
    family: item.family,
    latest: item.latest,
  }));

  return [...ranked, ...unknown];
}
