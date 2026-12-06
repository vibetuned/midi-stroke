/**
 * Scores opened for the session — the song picker's "Open a file" — kept in
 * memory under the file's own name: "local:Tune.mei". The name is what the
 * header shows and what the statistics are kept under, so a file opened again
 * another day adds to its own history; the score itself is not stored, and is
 * gone when the page is (utils/remembered.ts does not offer it again).
 *
 * It used to be a blob: address, a random id each time: the header showed the
 * id, and every opening started a new line of statistics under it.
 */

export const LOCAL_PREFIX = 'local:';

const scores = new Map<string, string>();

/** Keep a score for the session; returns the song key to open it by. */
export function keepLocalScore(name: string, text: string): string {
    const key = `${LOCAL_PREFIX}${name}`;
    scores.set(key, text);
    return key;
}

/** The score kept under a key, or null when the page has been reloaded since. */
export function localScoreText(key: string): string | null {
    return scores.get(key) ?? null;
}

/** A song opened for the session: in no collection, not kept, not offered again. */
export function isSessionSong(song: string): boolean {
    return song.startsWith(LOCAL_PREFIX) || song.startsWith('blob:');
}

/** A song's file name, from its key: what follows the last slash, or the name a local file was opened under. */
export function songFileName(song: string): string {
    if (song.startsWith(LOCAL_PREFIX)) return song.slice(LOCAL_PREFIX.length);
    return song.split('/').pop() ?? song;
}
