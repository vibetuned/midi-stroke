import React, { useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { StatsContext, type ModeStats, type SessionStats, type SongRecord } from './stats';
import { clearSessionLog } from '../utils/sessionLog';
import { appendHistory, type SessionRecord } from '../utils/sessionResults';
import { renamePaths } from '../utils/renamedCollections';

const emptyMode = (): ModeStats => ({ plays: 0, hits: 0, wrongs: 0, goods: 0, maxCombo: 0, scoreAccum: 0 });

type StatsStore = Record<string, SongRecord>; // key = songPath

// ── localStorage helpers ──────────────────────────────────────────────────────

const STORAGE_KEY = 'midi-stroke-stats';

function loadStore(): StatsStore {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const store = raw ? (JSON.parse(raw) as StatsStore) : {};
        // Songs whose collection was renamed keep their statistics (utils/renamedCollections.ts).
        const renamed = renamePaths(store);
        if (renamed) saveStore(renamed);
        return renamed ?? store;
    } catch {
        return {};
    }
}

function saveStore(store: StatsStore): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
        // private browsing / quota — stats are best-effort
    }
}

// ── Provider ──────────────────────────────────────────────────────────────────

const emptySession = (): SessionStats => ({ hits: 0, wrongs: 0, goods: 0, combo: 0, maxCombo: 0, score: 0 });

/** How long the store may wait to be written while keys are coming. */
const SAVE_DELAY_MS = 2000;

export const StatsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [store, setStore] = useState<StatsStore>(loadStore);
    const [sessionStats, setSessionStats] = useState<SessionStats>(emptySession);

    // Writing the store out — every song, every session kept — is not done on
    // each key: a count changes with every note played, and serialising all of
    // it on the path of a key press is work the timing does not need. It is
    // written a moment later, at most every SAVE_DELAY_MS, and at once
    // whenever it must not be lost: at the end of a piece, when statistics are
    // cleared, when the page is hidden or left, and when the instrument is
    // closed (each app has its own provider, which reads the store as it opens).
    const latestRef = useRef(store);
    const savedRef = useRef(store);
    const urgentRef = useRef(false);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const flush = useCallback(() => {
        if (timerRef.current !== null) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }
        if (savedRef.current === latestRef.current) return;
        savedRef.current = latestRef.current;
        saveStore(latestRef.current);
    }, []);
    useEffect(() => {
        latestRef.current = store;
        if (store === savedRef.current) return;
        if (urgentRef.current) {
            urgentRef.current = false;
            flush();
        } else if (timerRef.current === null) {
            timerRef.current = setTimeout(flush, SAVE_DELAY_MS);
        }
    }, [store, flush]);
    useEffect(() => {
        const onHidden = () => { if (document.visibilityState === 'hidden') flush(); };
        window.addEventListener('pagehide', flush);
        document.addEventListener('visibilitychange', onHidden);
        return () => {
            window.removeEventListener('pagehide', flush);
            document.removeEventListener('visibilitychange', onHidden);
            flush();
        };
    }, [flush]);

    /** Change the store; it is written to localStorage a moment later, or at once when `now`. */
    const updateStore = useCallback((updater: (s: StatsStore) => StatsStore, now = false) => {
        if (now) urgentRef.current = true;
        setStore(updater);
    }, []);

    /** Ensure a record exists for this song before mutating it. */
    const ensure = (s: StatsStore, songPath: string, songName: string): StatsStore => {
        if (s[songPath]) return s;
        return { ...s, [songPath]: { songName, rhythm: emptyMode(), practice: emptyMode() } };
    };

    const recordHit = useCallback((songPath: string, songName: string, firstAttempt = true) => {
        updateStore(s => {
            s = ensure(s, songPath, songName);
            return {
                ...s,
                [songPath]: {
                    ...s[songPath],
                    rhythm: { ...s[songPath].rhythm, hits: s[songPath].rhythm.hits + 1 },
                },
            };
        });
        setSessionStats(p => {
            const combo = p.combo + 1;
            return { ...p, hits: p.hits + 1, combo, maxCombo: Math.max(p.maxCombo, combo), score: p.score + (firstAttempt ? 1 : 0) };
        });
    }, [updateStore]);

    const recordWrong = useCallback((songPath: string, songName: string, mode: 'rhythm' | 'practice') => {
        updateStore(s => {
            s = ensure(s, songPath, songName);
            return {
                ...s,
                [songPath]: {
                    ...s[songPath],
                    [mode]: { ...s[songPath][mode], wrongs: s[songPath][mode].wrongs + 1 },
                },
            };
        });
        setSessionStats(p => ({ ...p, wrongs: p.wrongs + 1, combo: 0 }));
    }, [updateStore]);

    const recordGood = useCallback((songPath: string, songName: string, firstAttempt = true) => {
        updateStore(s => {
            s = ensure(s, songPath, songName);
            return {
                ...s,
                [songPath]: {
                    ...s[songPath],
                    practice: { ...s[songPath].practice, goods: s[songPath].practice.goods + 1 },
                },
            };
        });
        setSessionStats(p => {
            const combo = p.combo + 1;
            return { ...p, goods: p.goods + 1, combo, maxCombo: Math.max(p.maxCombo, combo), score: p.score + (firstAttempt ? 1 : 0) };
        });
    }, [updateStore]);

    const recordPlay = useCallback((songPath: string, songName: string, mode: 'rhythm' | 'practice') => {
        updateStore(s => {
            s = ensure(s, songPath, songName);
            return {
                ...s,
                [songPath]: {
                    ...s[songPath],
                    [mode]: { ...s[songPath][mode], plays: s[songPath][mode].plays + 1 },
                },
            };
        });
    }, [updateStore]);

    const recordSessionEnd = useCallback((
        songPath: string,
        songName: string,
        mode: 'rhythm' | 'practice',
        record: SessionRecord,
    ) => {
        updateStore(s => {
            s = ensure(s, songPath, songName);
            const m = s[songPath][mode];
            return {
                ...s,
                [songPath]: {
                    ...s[songPath],
                    [mode]: {
                        ...m,
                        maxCombo: Math.max(m.maxCombo, record.maxCombo),
                        scoreAccum: m.scoreAccum + record.precision,
                        sessions: appendHistory(m.sessions, record),
                    },
                },
            };
        }, true);
    }, [updateStore]);

    const getSongStats = useCallback((songPath: string): SongRecord | null => {
        return store[songPath] ?? null;
    }, [store]);

    const getAllStats = useCallback((): Array<{ songPath: string; record: SongRecord }> => {
        return Object.entries(store).map(([songPath, record]) => ({ songPath, record }));
    }, [store]);

    const clearStats = useCallback((songPath?: string) => {
        updateStore(s => {
            if (songPath) {
                const next = { ...s };
                delete next[songPath];
                return next;
            }
            return {};
        }, true);
    }, [updateStore]);

    const resetSession = useCallback(() => {
        setSessionStats(emptySession());
        // Where and when, with the counts (utils/sessionLog.ts).
        clearSessionLog();
    }, []);

    return (
        <StatsContext.Provider value={{
            recordHit, recordWrong, recordGood, recordPlay, recordSessionEnd,
            getSongStats, getAllStats, clearStats,
            sessionStats, resetSession,
        }}>
            {children}
        </StatsContext.Provider>
    );
};
