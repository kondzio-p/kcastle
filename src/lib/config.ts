/** Reguły ochrony projektu: credential stuffing, velocity i wyzwanie ALTCHA. */
export interface RulesConfig {
  credentialStuffing: {
    enabled: boolean
    windowSeconds: number
    cooldownSeconds: number
    /** Ile różnych kont musi pojawić się w nieudanych logowaniach z IP, żeby to był atak na wiele kont. */
    minDistinctAccounts: number
    thresholds: { challenge: number; block: number }
  }
  velocity: {
    enabled: boolean
    windowSeconds: number
    cooldownSeconds: number
    maxSignInsPerIp: number
    maxPasswordResetsPerIp: number
    thresholds: { challenge: number; block: number }
  }
  challenge: { baseDifficulty: number; maxDifficulty: number; expiresSeconds: number }
  /** Adresy IP, które nigdy nie dostają wyzwania ani blokady (np. studio). */
  allowlist: string[]
  /** Ile dni trzymać zdarzenia. */
  retentionDays: number
}

export const DEFAULT_RULES: RulesConfig = {
  credentialStuffing: {
    enabled: true,
    windowSeconds: 900,
    cooldownSeconds: 300,
    minDistinctAccounts: 3,
    thresholds: { challenge: 10, block: 30 },
  },
  velocity: {
    enabled: true,
    windowSeconds: 900,
    cooldownSeconds: 300,
    maxSignInsPerIp: 30,
    maxPasswordResetsPerIp: 10,
    thresholds: { challenge: 20, block: 60 },
  },
  challenge: { baseDifficulty: 50_000, maxDifficulty: 600_000, expiresSeconds: 300 },
  allowlist: [],
  retentionDays: 180,
}

type Partialish<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : Partialish<T[K]>) : T[K] }

function merge<T>(base: T, extra: unknown): T {
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return base
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [key, value] of Object.entries(extra as Record<string, unknown>)) {
    if (!(key in out)) continue
    const current = out[key]
    if (current && typeof current === 'object' && !Array.isArray(current)) out[key] = merge(current, value)
    else if (typeof value === typeof current) out[key] = value
  }
  return out as T
}

/** Reguły projektu: domyślne nadpisane tym, co zapisano w project.config. */
export function rulesFor(config: unknown): RulesConfig {
  return merge(DEFAULT_RULES, config as Partialish<RulesConfig>)
}
