import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../context/game';
import { useStats } from '../context/stats';
import { buildSongUrl, catalogUrl, resolveSongUrl } from '../utils/songUrl';
import { OPFS_PREFIX, isOpfsSupported, listOpfsSongs, importZipToOpfs, deleteOpfsCollection } from '../utils/opfs';
import { removeAccompaniment, removeAccompanimentsUnder } from '../utils/accompaniment';
import { useAccompaniments } from '../hooks/useAccompaniment';
import { describeSong } from '../hooks/useSongNeighbours';
import { rememberedSong } from '../utils/remembered';
import { acceptedScores, importScore } from '../utils/scoreImport';
import { keepLocalScore } from '../utils/localScores';
import { ScaleBuilder } from './ScaleBuilder';
import { JazzScaleBuilder } from './saxo/JazzScaleBuilder';
import { JazzLickBuilder } from './saxo/JazzLickBuilder';
import { DrumPatternBuilder } from './drums/DrumPatternBuilder';
import { GrooveBrowser } from './drums/GrooveBrowser';

// Must match the server's slug rule for instruments/categories (server/src/app.ts).
const CATEGORY_RE = /^[a-z0-9][a-z0-9_-]*$/i;
const NEW_CATEGORY = '__new__';
// Rail entry for the generated exercises — not a catalog path. Piano gets the
// conservatory scale generator, saxo the jazz one; the other instruments have
// no generator and never show the entry.
const SCALES_PATH = '__scales__';
// The saxophone's and the piano's second generator: the Jazzomat licks.
const LICKS_PATH = '__licks__';
const LICKS = { title: 'Jazz Licks', label: '🎷 Jazz licks', sub: '653 patterns · Jazzomat' };
// The drums' second: the Groove MIDI Dataset's performances.
const GROOVES_PATH = '__grooves__';
const GROOVES = { title: 'Grooves', label: '🥁 Grooves', sub: '1,150 takes · Magenta' };

const GENERATORS: Record<string, { title: string; label: string; sub: string }> = {
    piano: { title: 'Scale Generator', label: '🎼 Scale generator', sub: 'scales · arpeggios · cadences' },
    saxo: { title: 'Jazz Scale Generator', label: '🎼 Jazz generator', sub: 'bebop · patterns · enclosures' },
    drums: { title: 'Pattern Generator', label: '🎛 Pattern generator', sub: 'euclidean · automata · 16 steps' },
};

interface SongFile {
    path: string;
    name: string;
}

interface SongSelectorProps {
    // Fix 9: optional dismiss handler — shown as a close button and wired to Escape.
    // Only provided when a song was already loaded (i.e. user clicked "Change Song"),
    // so first-launch flow still requires a selection.
    onDismiss?: () => void;
}

// Precision ratio (0..1) of a persisted mode record, or -1 when never played.
const modePct = (m: { plays: number; scoreAccum: number }): number =>
    m.plays > 0 ? m.scoreAccum / m.plays : -1;

// Same thresholds StatsPanel uses for its precision column.
function scoreColor(pct: number): string {
    if (pct >= 0.8) return '#4ade80';
    if (pct >= 0.6) return '#facc15';
    return '#f87171';
}

// "piano/first_two_hand_exercises" -> "first two hand exercises"
function collectionLabel(path: string): string {
    const tail = path.split('/').slice(1).join('/');
    return (tail || path).replace(/_/g, ' ');
}

// "001_Czerny_Carl_-_Op_824.mei" -> "001 Czerny Carl - Op 824"
function niceName(raw: string): string {
    let s = raw;
    try { s = decodeURIComponent(raw); } catch { /* keep raw on malformed escapes */ }
    return s.replace(/\.mei$/i, '').replace(/_/g, ' ');
}

export const SongSelector: React.FC<SongSelectorProps> = ({ onDismiss }) => {
    const { isAudioStarted, pianoRange, selectedSong, setSelectedSong, instrument, serverBase, setServerBase } = useGame();
    const generator = GENERATORS[instrument];
    const { getSongStats } = useStats();
    const [files, setFiles] = useState<SongFile[]>([]);
    const [selectedPath, setSelectedPath] = useState<string>('');
    const [isLoading, setIsLoading] = useState(true);

    // ZIP-uploaded collections stored in the Origin Private File System.
    const [opfsFiles, setOpfsFiles] = useState<SongFile[]>([]);
    const [opfsRefresh, setOpfsRefresh] = useState(0);
    const [zipStatus, setZipStatus] = useState<string | null>(null);
    const [isImportingZip, setIsImportingZip] = useState(false);
    // Offline-cache presence for the pieces of the visible collection, keyed by record name.
    const [cacheMap, setCacheMap] = useState<Record<string, boolean>>({});

    // Score-server connection: when connected the catalog and the files come
    // from the server (see server/README.md) instead of the bundled public/ assets.
    const [serverInput, setServerInput] = useState<string>(
        // Default to the host serving the app (works from other devices, e.g. a
        // tablet on the LAN) with the same protocol to avoid mixed-content blocks.
        () => localStorage.getItem('mei-server-url')
            ?? `${window.location.protocol}//${window.location.hostname}:3001`
    );
    const [serverError, setServerError] = useState<string | null>(null);
    const [isConnecting, setIsConnecting] = useState(false);
    // The connect field is for those who run a score server (server/README.md),
    // not for everyone who opens the picker: it shows in a development build,
    // on a device that has connected to one before, and when the page is
    // opened with ?server — and stays while one is connected.
    const [serverKnown] = useState<boolean>(() => {
        try {
            return localStorage.getItem('mei-server-url') !== null
                || new URLSearchParams(window.location.search).has('server');
        } catch { return false; }
    });
    const showServer = import.meta.env.DEV || serverKnown || !!serverBase;

    // Upload-to-server form state
    const [uploadCategory, setUploadCategory] = useState('');
    const [newCategory, setNewCategory] = useState('');
    const [isUploading, setIsUploading] = useState(false);
    const [uploadStatus, setUploadStatus] = useState<string | null>(null);
    const [catalogRefresh, setCatalogRefresh] = useState(0);

    // Load the song catalog — from the score server when connected, else the bundled files.json
    useEffect(() => {
        setIsLoading(true);
        fetch(catalogUrl(serverBase, instrument))
            .then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            })
            .then((data: SongFile[]) => {
                setFiles(data);
                setIsLoading(false);
            })
            .catch(err => {
                console.error(`Failed to load ${instrument} song catalog:`, err);
                if (serverBase) setServerError('Failed to load catalog from server');
                setIsLoading(false);
            });
    }, [instrument, serverBase, catalogRefresh]);

    // ZIP-uploaded collections live in OPFS alongside the catalog.
    useEffect(() => {
        let cancelled = false;
        listOpfsSongs(instrument)
            .then(list => { if (!cancelled) setOpfsFiles(list); })
            .catch(() => { if (!cancelled) setOpfsFiles([]); });
        return () => { cancelled = true; };
    }, [instrument, opfsRefresh]);

    const allFiles = useMemo(() => [...files, ...opfsFiles], [files, opfsFiles]);
    const availablePaths = useMemo(
        () => Array.from(new Set(allFiles.map(f => f.path))),
        [allFiles],
    );

    // The piece last played on this instrument (utils/remembered.ts), offered
    // again — "Continue" — when it is still there to open: a piece of the
    // library or of an imported collection that is still listed, or a
    // generated exercise, a lick, a groove, which its key alone rebuilds.
    const lastSong = rememberedSong(instrument);
    const lastFile = useMemo(
        () => (lastSong && !serverBase
            ? allFiles.find(f => buildSongUrl(null, instrument, f.path, f.name) === lastSong) ?? null
            : null),
        [lastSong, serverBase, allFiles, instrument],
    );
    const lastGenerated = !!lastSong && /^(scale|sax|drums|lick|groove):/.test(lastSong);
    // Where it is in the picker: its collection, or the builder that made it.
    const lastPath = lastFile ? lastFile.path
        : !lastGenerated || !lastSong ? null
            : lastSong.startsWith('lick:') ? LICKS_PATH
                : lastSong.startsWith('groove:') ? GROOVES_PATH
                    : SCALES_PATH;

    // Keep the current selection when it survives a reload (e.g. after an
    // upload or ZIP import); otherwise open on the collection of the piece
    // last played, or failing that the first one.
    useEffect(() => {
        if (isLoading) return;
        setSelectedPath(prev =>
            (prev === SCALES_PATH || prev === LICKS_PATH || prev === GROOVES_PATH || (prev && availablePaths.includes(prev)))
                ? prev
                : (lastPath ?? availablePaths[0] ?? '')
        );
    }, [availablePaths, isLoading, lastPath]);

    // Pieces of the currently-selected collection.
    const recordsForPath = useMemo(
        () => selectedPath && selectedPath !== SCALES_PATH ? allFiles.filter(f => f.path === selectedPath) : [],
        [selectedPath, allFiles],
    );

    const isOpfsPath = selectedPath.startsWith(OPFS_PREFIX);

    // Batch-check offline cache status for every piece in the visible collection.
    // Uploaded (OPFS) collections are already on-device — no cache handling.
    useEffect(() => {
        if (!('caches' in window) || recordsForPath.length === 0 || selectedPath.startsWith(OPFS_PREFIX)) {
            setCacheMap({});
            return;
        }
        let cancelled = false;
        caches.open('mei-files').then(async cache => {
            const entries = await Promise.all(recordsForPath.map(async f => {
                const url = resolveSongUrl(buildSongUrl(serverBase, instrument, f.path, f.name));
                const hit = await cache.match(url);
                return [f.name, !!hit] as const;
            }));
            if (!cancelled) setCacheMap(Object.fromEntries(entries));
        }).catch(() => { if (!cancelled) setCacheMap({}); });
        return () => { cancelled = true; };
    }, [recordsForPath, serverBase, instrument, selectedPath]);

    const cacheRecord = async (name: string) => {
        if (!('caches' in window)) return;
        const url = resolveSongUrl(buildSongUrl(serverBase, instrument, selectedPath, name));
        const cache = await caches.open('mei-files');
        await cache.put(url, await fetch(url));
        setCacheMap(m => ({ ...m, [name]: true }));
    };

    const evictRecord = async (name: string) => {
        if (!('caches' in window)) return;
        const url = resolveSongUrl(buildSongUrl(serverBase, instrument, selectedPath, name));
        const cache = await caches.open('mei-files');
        await cache.delete(url);
        setCacheMap(m => ({ ...m, [name]: false }));
    };

    // Best persisted precision across modes for a piece, or null if never played.
    const bestScore = (path: string, name: string): number | null => {
        const rec = getSongStats(buildSongUrl(serverBase, instrument, path, name));
        if (!rec) return null;
        const best = Math.max(modePct(rec.rhythm), modePct(rec.practice));
        return best >= 0 ? best : null;
    };

    // Piece count + how many have been played, for a collection's rail entry.
    const collectionStats = (path: string): { total: number; played: number } => {
        const recs = allFiles.filter(f => f.path === path);
        const played = recs.filter(f => bestScore(path, f.name) !== null).length;
        return { total: recs.length, played };
    };

    const zipInputRef = useRef<HTMLInputElement>(null);

    const handleZipImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = ''; // allow re-picking the same zip later
        if (!file) return;
        setIsImportingZip(true);
        setZipStatus(null);
        try {
            const { collection, count, skipped, notes } = await importZipToOpfs(instrument, file);
            setZipStatus([
                `Imported ${count} piece${count === 1 ? '' : 's'} into "${collection}" ✓`,
                ...notes,
                ...(skipped.length ? [`${skipped.length} left out — ${skipped[0]}`] : []),
            ].join(' · '));
            setOpfsRefresh(n => n + 1);
            setSelectedPath(`${OPFS_PREFIX}${instrument}/${collection}`);
        } catch (err) {
            console.error('ZIP import failed:', err);
            setZipStatus(err instanceof Error ? err.message : 'ZIP import failed');
        } finally {
            setIsImportingZip(false);
        }
    };

    const handleDeleteCollection = async (path: string) => {
        if (!window.confirm(`Delete the uploaded collection "${collectionLabel(path)}" from this device?`)) return;
        try {
            await deleteOpfsCollection(path);
            // Its songs go, so their accompaniments go with them.
            await removeAccompanimentsUnder(`${path}/`);
            setOpfsRefresh(n => n + 1);
        } catch (err) {
            console.error('Failed to delete uploaded collection:', err);
        }
    };

    const handleConnect = async () => {
        const trimmed = serverInput.trim().replace(/\/+$/, '');
        if (!trimmed) return;
        const base = /^https?:\/\//i.test(trimmed) ? trimmed : `${window.location.protocol}//${trimmed}`;
        setIsConnecting(true);
        setServerError(null);
        try {
            const res = await fetch(`${base}/api/health`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            localStorage.setItem('mei-server-url', base);
            setServerBase(base);
        } catch (err) {
            console.error('Score server connection failed:', err);
            setServerError(`Could not reach ${base}`);
        } finally {
            setIsConnecting(false);
        }
    };

    const handleDisconnect = () => {
        setServerBase(null);
        setServerError(null);
        setUploadCategory('');
        setNewCategory('');
        setUploadStatus(null);
    };

    // Existing categories on the server (manifest paths are "<instrument>/<category>")
    const categories = serverBase
        ? availablePaths.map(p => p.split('/').slice(1).join('/'))
        : [];
    const categoryValue = categories.includes(uploadCategory)
        ? uploadCategory
        : (uploadCategory === NEW_CATEGORY ? NEW_CATEGORY : (categories[0] ?? NEW_CATEGORY));
    const effectiveCategory = categoryValue === NEW_CATEGORY ? newCategory.trim() : categoryValue;

    const uploadInputRef = useRef<HTMLInputElement>(null);

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const fileList = Array.from(e.target.files ?? []);
        e.target.value = ''; // allow re-picking the same files later
        if (!serverBase || fileList.length === 0) return;
        const category = effectiveCategory;
        if (!CATEGORY_RE.test(category)) {
            setUploadStatus('Category must be letters/digits with "-" or "_" (e.g. my_songs)');
            return;
        }
        setIsUploading(true);
        setUploadStatus(null);
        let uploaded = 0;
        const failed: string[] = [];
        for (const file of fileList) {
            try {
                const res = await fetch(
                    `${serverBase}/api/${instrument}/files/${encodeURIComponent(category)}/${encodeURIComponent(file.name)}`,
                    { method: 'PUT', headers: { 'Content-Type': 'application/xml' }, body: file },
                );
                if (!res.ok) {
                    const body = await res.json().catch(() => null);
                    throw new Error(body?.error ?? `HTTP ${res.status}`);
                }
                uploaded++;
            } catch (err) {
                console.error(`Upload of ${file.name} failed:`, err);
                failed.push(file.name);
            }
        }
        setIsUploading(false);
        setUploadStatus(
            failed.length === 0
                ? `Uploaded ${uploaded} file${uploaded === 1 ? '' : 's'} ✓`
                : `Uploaded ${uploaded}, failed: ${failed.join(', ')}`
        );
        if (uploaded > 0) {
            setUploadCategory(category);
            setNewCategory('');
            // Jump the pickers to the uploaded category and reload the catalog
            setSelectedPath(`${instrument}/${category}`);
            setCatalogRefresh(n => n + 1);
        }
    };

    // Fix 9: Escape key to dismiss (only when onDismiss is provided)
    useEffect(() => {
        if (!onDismiss) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onDismiss();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onDismiss]);

    const fileInputRef = useRef<HTMLInputElement>(null);

    const songKeyFor = (name: string) => buildSongUrl(serverBase, instrument, selectedPath, name);
    const startPiece = (name: string) => {
        setSelectedSong(songKeyFor(name));
    };

    // Pieces with a recording to play along with (🎧 → Accompaniment).
    const accompaniments = useAccompaniments();
    const deleteAccompaniment = (name: string) => {
        const key = songKeyFor(name);
        const meta = accompaniments.get(key);
        if (!meta) return;
        if (!window.confirm(`Delete the accompaniment "${meta.fileName}" of ${niceName(name)}?`)) return;
        void removeAccompaniment(key);
    };

    // A file opened for the session. MusicXML becomes MEI on the way in
    // (utils/scoreImport.ts): what the app holds, and plays, is the MEI.
    const handleLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = ''; // the same file can be chosen again
        if (!file) return;
        setZipStatus(null);
        try {
            const score = await importScore({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) }, instrument);
            if (score.note) setZipStatus(`${score.note} ✓`);
            // Under its own name: what the header shows, and what its statistics are kept under.
            setSelectedSong(keepLocalScore(score.name, score.text));
        } catch (err) {
            console.error('Could not open the file:', err);
            setZipStatus(err instanceof Error ? err.message : 'This file could not be opened');
        }
    };

    // The piece last played, brought into view in its collection's list — and
    // its collection in the list of collections, which on a phone is short.
    const lastRowRef = useRef<HTMLButtonElement>(null);
    const activeCollectionRef = useRef<HTMLButtonElement>(null);
    const visible = isAudioStarted && !selectedSong && !(instrument === 'piano' && !pianoRange);
    useEffect(() => {
        if (!visible || isLoading) return;
        activeCollectionRef.current?.scrollIntoView({ block: 'nearest' });
        lastRowRef.current?.scrollIntoView({ block: 'center' });
    }, [visible, isLoading, selectedPath, lastFile]);

    if (!visible) return null;
    const continueLabel = lastFile ? niceName(lastFile.name) : lastGenerated && lastSong ? describeSong(lastSong) : null;

    return (
        <div style={overlayStyle}>
            <div style={cardStyle}>
                {/* Panel header */}
                <div style={headerStyle}>
                    <h2 style={{ margin: 0, fontSize: '1.15rem' }}>🎵 Select Music</h2>
                    {!isLoading && (
                        <span style={{ color: 'var(--color-text-secondary, #9a9aa8)', fontSize: '0.85rem' }}>
                            {allFiles.length} pieces · {availablePaths.length} collections
                        </span>
                    )}
                    {lastSong && continueLabel && (
                        <button
                            onClick={() => setSelectedSong(lastSong)}
                            title={`Open the piece you played last: ${continueLabel}`}
                            style={continueButtonStyle}
                        >
                            <span aria-hidden="true">▶</span>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>Continue: {continueLabel}</span>
                        </button>
                    )}
                    {onDismiss && (
                        <button
                            onClick={onDismiss}
                            title="Cancel (Esc)"
                            style={{ ...closeButtonStyle, marginLeft: lastSong && continueLabel ? 0 : 'auto' }}
                        >
                            ✕
                        </button>
                    )}
                </div>

                {isLoading ? (
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-secondary, #9a9aa8)' }}>
                        Loading Catalog…
                    </div>
                ) : (
                    <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
                        {/* Collection list */}
                        <div style={railStyle}>
                            {generator && (
                                <button
                                    onClick={() => setSelectedPath(SCALES_PATH)}
                                    style={collectionButtonStyle(selectedPath === SCALES_PATH)}
                                >
                                    <div style={{ fontSize: '0.9rem', fontWeight: selectedPath === SCALES_PATH ? 600 : 400 }}>
                                        {generator.label}
                                    </div>
                                    <div style={subLabelStyle}>{generator.sub}</div>
                                </button>
                            )}
                            {(instrument === 'saxo' || instrument === 'piano') && (
                                <button onClick={() => setSelectedPath(LICKS_PATH)} style={collectionButtonStyle(selectedPath === LICKS_PATH)}>
                                    <div style={{ fontSize: '0.9rem', fontWeight: selectedPath === LICKS_PATH ? 600 : 400 }}>{LICKS.label}</div>
                                    <div style={subLabelStyle}>{LICKS.sub}</div>
                                </button>
                            )}
                            {instrument === 'drums' && (
                                <button onClick={() => setSelectedPath(GROOVES_PATH)} style={collectionButtonStyle(selectedPath === GROOVES_PATH)}>
                                    <div style={{ fontSize: '0.9rem', fontWeight: selectedPath === GROOVES_PATH ? 600 : 400 }}>{GROOVES.label}</div>
                                    <div style={subLabelStyle}>{GROOVES.sub}</div>
                                </button>
                            )}
                            {availablePaths.length === 0 && !generator && <Empty>No collections found.</Empty>}
                            {availablePaths.map(p => {
                                const isActive = p === selectedPath;
                                const isUploaded = p.startsWith(OPFS_PREFIX);
                                const { total, played } = collectionStats(p);
                                return (
                                    <button key={p} ref={isActive ? activeCollectionRef : undefined} onClick={() => setSelectedPath(p)} style={collectionButtonStyle(isActive)}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                            <div style={{ flex: 1, minWidth: 0, fontSize: '0.9rem', fontWeight: isActive ? 600 : 400 }}>
                                                {isUploaded && '📦 '}{collectionLabel(p)}
                                            </div>
                                            {isUploaded && (
                                                // role=button (not a nested <button>) so it can live inside the row button
                                                <span
                                                    role="button"
                                                    tabIndex={-1}
                                                    title="Delete this uploaded collection from this device"
                                                    onClick={(e) => { e.stopPropagation(); handleDeleteCollection(p); }}
                                                    style={deleteChipStyle}
                                                >
                                                    🗑
                                                </span>
                                            )}
                                        </div>
                                        <div style={subLabelStyle}>
                                            🎵 {total}{played > 0 && ` · ✓ ${played}`}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Piece list — or the exercise builder for the generator entry */}
                        {selectedPath === LICKS_PATH && (instrument === 'saxo' || instrument === 'piano') ? (
                            <div style={detailStyle}>
                                <h3 style={sectionTitleStyle}>{LICKS.title}</h3>
                                <JazzLickBuilder onStart={setSelectedSong} instrument={instrument} />
                            </div>
                        ) : selectedPath === GROOVES_PATH && instrument === 'drums' ? (
                            <div style={detailStyle}>
                                <h3 style={sectionTitleStyle}>{GROOVES.title}</h3>
                                <GrooveBrowser onStart={setSelectedSong} />
                            </div>
                        ) : selectedPath === SCALES_PATH && generator ? (
                            <div style={detailStyle}>
                                <h3 style={sectionTitleStyle}>{generator.title}</h3>
                                {instrument === 'saxo' ? <JazzScaleBuilder onStart={setSelectedSong} />
                                    : instrument === 'drums' ? <DrumPatternBuilder onStart={setSelectedSong} />
                                        : <ScaleBuilder onStart={setSelectedSong} />}
                            </div>
                        ) : (
                        <div style={detailStyle}>
                            <h3 style={sectionTitleStyle}>
                                {selectedPath ? `Pieces — ${collectionLabel(selectedPath)}` : 'Pieces'}
                            </h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                {recordsForPath.length === 0 && <Empty>No pieces in this collection.</Empty>}
                                {recordsForPath.map(f => {
                                    const cached = !!cacheMap[f.name];
                                    const score = bestScore(f.path, f.name);
                                    const isLast = lastFile === f;
                                    return (
                                        <button
                                            key={f.name}
                                            ref={isLast ? lastRowRef : undefined}
                                            onClick={() => startPiece(f.name)}
                                            title={`Play ${niceName(f.name)}`}
                                            style={isLast ? { ...pieceButtonStyle, border: '1px solid var(--color-accent)' } : pieceButtonStyle}
                                        >
                                            <span style={{ fontSize: '0.88rem', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {niceName(f.name)}
                                            </span>
                                            {isLast && (
                                                <span style={{ fontSize: '0.7rem', color: 'var(--color-accent)', flexShrink: 0 }}>last played</span>
                                            )}
                                            {score !== null && (
                                                <span style={scoreBadgeStyle(score)} title="Best precision recorded">
                                                    {Math.round(score * 100)}%
                                                </span>
                                            )}
                                            {/* Uploaded (OPFS) pieces are already on-device — no offline-cache chip.
                                                role=button (not a nested <button>) so it can live inside the row button */}
                                            {accompaniments.has(songKeyFor(f.name)) && (
                                                <span
                                                    role="button"
                                                    tabIndex={-1}
                                                    title={`Accompaniment: ${accompaniments.get(songKeyFor(f.name))!.fileName} — click to delete it`}
                                                    aria-label="Delete the accompaniment"
                                                    onClick={(e) => { e.stopPropagation(); deleteAccompaniment(f.name); }}
                                                    style={cacheChipStyle(true)}
                                                >
                                                    🎶🗑
                                                </span>
                                            )}
                                            {!isOpfsPath && (
                                                <span
                                                    role="button"
                                                    tabIndex={-1}
                                                    title={cached ? 'Cached offline — click to remove' : 'Save for offline'}
                                                    onClick={(e) => { e.stopPropagation(); (cached ? evictRecord : cacheRecord)(f.name); }}
                                                    style={cacheChipStyle(cached)}
                                                >
                                                    {cached ? '💾' : '📥'}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        )}
                    </div>
                )}

                {/* Footer: local file + score-server connection / upload */}
                <div style={footerStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <input ref={fileInputRef} type="file" accept={acceptedScores(instrument)} style={{ display: 'none' }} onChange={e => void handleLocalFile(e)} />
                        <button
                            onClick={() => fileInputRef.current?.click()}
                            title={instrument === 'drums'
                                ? 'Open an MEI score from this device, for this session'
                                : 'Open a score from this device, for this session: MEI, or MusicXML (.musicxml, .xml, .mxl), which is converted as it opens'}
                            style={secondaryButtonStyle}
                        >
                            📁 Open a file
                        </button>
                        {/* ZIP of scores → permanent on-device collection (OPFS), kept as MEI */}
                        {isOpfsSupported() && (
                            <>
                                <input ref={zipInputRef} type="file" accept=".zip" style={{ display: 'none' }} onChange={handleZipImport} />
                                <button
                                    onClick={() => zipInputRef.current?.click()}
                                    disabled={isImportingZip}
                                    title={instrument === 'drums'
                                        ? 'Import a ZIP of MEI scores as a new collection stored on this device'
                                        : 'Import a ZIP of scores — MEI or MusicXML — as a new collection stored on this device. MusicXML is converted: what is kept is the MEI.'}
                                    style={{ ...secondaryButtonStyle, cursor: isImportingZip ? 'wait' : 'pointer' }}
                                >
                                    {isImportingZip ? 'Importing…' : '📦 Import ZIP'}
                                </button>
                            </>
                        )}
                        <div style={{ flex: 1 }} />
                        {!showServer ? null : serverBase ? (
                            <>
                                <span style={{ fontSize: '0.85rem', color: '#7bd88f', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    🟢 {serverBase}
                                </span>
                                <button onClick={handleDisconnect} style={secondaryButtonStyle}>Disconnect</button>
                            </>
                        ) : (
                            <>
                                <input
                                    type="text"
                                    value={serverInput}
                                    onChange={(e) => setServerInput(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') handleConnect(); }}
                                    placeholder={`${window.location.protocol}//${window.location.hostname}:3001`}
                                    style={{ ...inputStyle, flex: '0 1 200px', minWidth: 0 }}
                                />
                                <button
                                    onClick={handleConnect}
                                    disabled={isConnecting || !serverInput.trim()}
                                    style={{ ...secondaryButtonStyle, cursor: isConnecting ? 'wait' : 'pointer' }}
                                >
                                    {isConnecting ? 'Connecting…' : 'Connect'}
                                </button>
                            </>
                        )}
                    </div>

                    {zipStatus && (
                        <div style={{ fontSize: '0.85rem', color: zipStatus.includes('✓') ? '#7bd88f' : '#e66' }}>
                            {zipStatus}
                        </div>
                    )}

                    {serverError && (
                        <div style={{ fontSize: '0.85rem', color: '#e66' }}>{serverError}</div>
                    )}

                    {/* Upload MEI files to the server, into an existing or new category */}
                    {serverBase && (
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <select
                                value={categoryValue}
                                onChange={(e) => setUploadCategory(e.target.value)}
                                title="Category for uploaded files"
                                style={{ ...selectStyle, flex: '1 1 160px', minWidth: 0 }}
                            >
                                {categories.map(c => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                                <option value={NEW_CATEGORY}>➕ New category…</option>
                            </select>
                            {categoryValue === NEW_CATEGORY && (
                                <input
                                    type="text"
                                    value={newCategory}
                                    onChange={(e) => setNewCategory(e.target.value)}
                                    placeholder="new_category_name"
                                    style={{ ...inputStyle, flex: '1 1 160px', minWidth: 0 }}
                                />
                            )}
                            <button
                                onClick={() => uploadInputRef.current?.click()}
                                disabled={isUploading || (categoryValue === NEW_CATEGORY && !CATEGORY_RE.test(newCategory.trim()))}
                                title="Upload MEI files into the selected category"
                                style={{ ...secondaryButtonStyle, cursor: isUploading ? 'wait' : 'pointer' }}
                            >
                                {isUploading ? 'Uploading…' : '📤 Upload'}
                            </button>
                            <input ref={uploadInputRef} type="file" accept=".mei" multiple style={{ display: 'none' }} onChange={handleUpload} />
                            {uploadStatus && (
                                <div style={{ width: '100%', fontSize: '0.85rem', color: uploadStatus.includes('✓') ? '#7bd88f' : '#e66' }}>
                                    {uploadStatus}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

const overlayStyle: React.CSSProperties = {
    position: 'absolute', inset: 0, zIndex: 150,
    background: 'rgba(8, 8, 12, 0.88)', backdropFilter: 'blur(6px)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: 'white', padding: '1rem',
};

const cardStyle: React.CSSProperties = {
    width: 'min(1000px, 94vw)', height: 'min(720px, 88vh)',
    background: 'var(--color-bg-primary, #16161c)',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: '14px', display: 'flex', flexDirection: 'column',
    overflow: 'hidden', boxShadow: '0 12px 60px rgba(0,0,0,0.6)',
};

const headerStyle: React.CSSProperties = {
    padding: '0.9rem 1.25rem', borderBottom: '1px solid rgba(255,255,255,0.1)',
    display: 'flex', alignItems: 'center', gap: '1rem',
};

const railStyle: React.CSSProperties = {
    width: '300px', flexShrink: 0, overflowY: 'auto',
    borderRight: '1px solid rgba(255,255,255,0.1)', padding: '0.5rem',
};

const detailStyle: React.CSSProperties = {
    flex: 1, minWidth: 0, overflowY: 'auto', padding: '1rem 1.25rem',
};

const footerStyle: React.CSSProperties = {
    borderTop: '1px solid rgba(255,255,255,0.1)',
    padding: '0.75rem 1.25rem',
    display: 'flex', flexDirection: 'column', gap: '0.6rem',
};

const sectionTitleStyle: React.CSSProperties = {
    margin: '0 0 0.6rem',
    fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.06em',
    color: 'var(--color-text-secondary, #9a9aa8)',
};

const subLabelStyle: React.CSSProperties = {
    fontSize: '0.72rem', color: 'var(--color-text-secondary, #9a9aa8)', marginTop: '2px',
};

const collectionButtonStyle = (active: boolean): React.CSSProperties => ({
    display: 'block', width: '100%', textAlign: 'left',
    padding: '0.55rem 0.7rem', marginBottom: '2px',
    background: active ? 'rgba(255,255,255,0.08)' : 'transparent',
    border: 'none', borderLeft: `3px solid ${active ? 'var(--color-accent)' : 'transparent'}`,
    borderRadius: '6px', color: 'white', cursor: 'pointer',
});

const pieceButtonStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: '0.6rem', width: '100%',
    padding: '0.5rem 0.75rem', textAlign: 'left',
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '8px', color: 'white', cursor: 'pointer',
};

const scoreBadgeStyle = (pct: number): React.CSSProperties => ({
    fontSize: '0.7rem', fontFamily: 'monospace', fontWeight: 700,
    padding: '1px 7px', borderRadius: '9px', flexShrink: 0,
    color: scoreColor(pct), border: `1px solid ${scoreColor(pct)}55`,
});

const deleteChipStyle: React.CSSProperties = {
    fontSize: '0.8rem', lineHeight: 1, flexShrink: 0,
    padding: '2px 5px', borderRadius: '8px', cursor: 'pointer',
    opacity: 0.65,
    border: '1px solid rgba(255,255,255,0.15)',
};

const cacheChipStyle = (cached: boolean): React.CSSProperties => ({
    fontSize: '0.9rem', lineHeight: 1, flexShrink: 0,
    padding: '2px 5px', borderRadius: '8px', cursor: 'pointer',
    opacity: cached ? 1 : 0.55,
    background: cached ? 'rgba(255,255,255,0.06)' : 'transparent',
    border: `1px solid ${cached ? 'var(--color-accent)' : 'rgba(255,255,255,0.15)'}`,
});

const selectStyle: React.CSSProperties = {
    width: '100%', padding: '0.7rem 1.6rem 0.7rem 0.8rem', borderRadius: '8px',
    backgroundColor: '#22222a', color: 'white',
    border: '1px solid rgba(255,255,255,0.15)', fontSize: '0.95rem',
};

const inputStyle: React.CSSProperties = { ...selectStyle, padding: '0.7rem 0.8rem' };

const secondaryButtonStyle: React.CSSProperties = {
    padding: '0.7rem 1.2rem', fontSize: '0.9rem',
    background: 'transparent', color: 'var(--color-text-secondary, #cfcfd8)',
    border: '1px solid rgba(255,255,255,0.2)', borderRadius: '50px',
    cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0,
};

const continueButtonStyle: React.CSSProperties = {
    marginLeft: 'auto', minWidth: 0, maxWidth: '55%',
    display: 'flex', alignItems: 'center', gap: '0.45rem',
    padding: '0.4rem 0.9rem', fontSize: '0.85rem', whiteSpace: 'nowrap',
    background: 'color-mix(in srgb, var(--color-accent) 14%, transparent)', color: 'white',
    border: '1px solid var(--color-accent)', borderRadius: '50px', cursor: 'pointer',
};

const closeButtonStyle: React.CSSProperties = {
    marginLeft: 'auto', width: '32px', height: '32px', borderRadius: '50%',
    border: '1px solid rgba(255,255,255,0.25)', background: 'transparent',
    color: 'white', cursor: 'pointer', flexShrink: 0,
};

const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <span style={{ color: 'var(--color-text-secondary, #666)', fontSize: '0.85rem' }}>{children}</span>
);
