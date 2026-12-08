const UNITS: Record<string, number> = {
    ms: 1,
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
};

export function ttlToMs(ttl: string): number {
    const match = /^(\d+)(ms|s|m|h|d)$/.exec(ttl.trim());
    if (!match) {
        throw new Error(`Unsupported TTL format: ${ttl}`);
    }
    return Number(match[1]) * UNITS[match[2]];
}
