import { renamePaths } from '../utils/renamedCollections';
import { sanitizeGames } from '../utils/progressFile';

/** Best result per level, on this device. */

const KEY = 'midi-stroke-games-progress';

export interface Best { accuracy: number; stars: number }

function read(): Record<string, Best> {
    try {
        // Only what is well formed gets in (utils/progressFile.ts).
        const all = sanitizeGames(JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}'));
        // A groove's level is its pattern's path: a renamed collection keeps its bests (utils/renamedCollections.ts).
        const renamed = renamePaths(all);
        if (renamed) globalThis.localStorage?.setItem(KEY, JSON.stringify(renamed));
        return renamed ?? all;
    } catch { return {}; }
}

/** Every level's best, for a progress file (utils/progressFile.ts). */
export function allBests(): Record<string, Best> {
    return read();
}

/** Bests from a progress file: each kept where it beats the device's own. */
export function importBests(incoming: Record<string, Best>): void {
    const all = read();
    for (const [level, theirs] of Object.entries(sanitizeGames(incoming))) {
        const ours = all[level];
        if (!ours || theirs.accuracy > ours.accuracy) all[level] = theirs;
    }
    try { globalThis.localStorage?.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
}

export function getBest(levelId: string): Best | null {
    return read()[levelId] ?? null;
}

/** Keep a result if it beats the best so far. Returns whether it did. */
export function recordResult(levelId: string, result: Best): boolean {
    const all = read();
    const old = all[levelId];
    if (old && old.accuracy >= result.accuracy) return false;
    all[levelId] = result;
    try { globalThis.localStorage?.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
    return true;
}
