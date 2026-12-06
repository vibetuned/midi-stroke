import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStats } from '../context/stats';
import { allBests, importBests } from '../games/progress';
import { loadProgress, saveProgress } from '../utils/course';
import {
    buildProgressFile, describeProgress, mergeTheory, parseProgressFile, progressFileName, type ProgressFile,
} from '../utils/progressFile';
import { isMobileApp } from '../utils/platform';
import { closeStyle } from './dialogStyles';

/**
 * Progress out of this device and into another (the statistics panel's
 * Backup): every song's statistics, the games' best results and the theory
 * course's progress, as one file (utils/progressFile.ts).
 *
 * Out: saved as a file where the system saves files from a page, shared where
 * it shares them (a phone), and always there as text to copy — the desktop
 * and phone apps are web views, and not every one of them saves a file.
 * In: a file chosen, or the text pasted; what it holds is shown before
 * anything is added, and adding merges — nothing on the device is lost.
 */
export const ProgressTransfer: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const { getAllStats, importStats } = useStats();
    const mine = useMemo(() => buildProgressFile({
        stats: Object.fromEntries(getAllStats().map(({ songPath, record }) => [songPath, record])),
        games: allBests(),
        theory: loadProgress(),
    }), [getAllStats]);
    const text = useMemo(() => JSON.stringify(mine), [mine]);

    const [said, setSaid] = useState<{ text: string; good: boolean } | null>(null);
    const [showText, setShowText] = useState(false);
    const [pasted, setPasted] = useState('');
    const [incoming, setIncoming] = useState<ProgressFile | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const textRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
        // Before the statistics panel's own Escape, which would close both.
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);

    const file = () => new File([text], progressFileName(), { type: 'application/json' });
    // A phone shares a file; a computer saves one.
    const canShare = (() => {
        try { return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file()] }); } catch { return false; }
    })();
    const share = async () => {
        try {
            await navigator.share({ files: [file()], title: 'midi-stroke progress' });
            setSaid({ text: 'Shared ✓', good: true });
        } catch (e) {
            if ((e as { name?: string }).name !== 'AbortError') setSaid({ text: 'Sharing did not work here. Copy the text instead.', good: false });
        }
    };
    const save = () => {
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = progressFileName();
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setSaid({ text: `Saved as ${progressFileName()} — look in your downloads. If nothing was saved, copy the text instead.`, good: true });
    };
    // The page may not write to the clipboard (Android's web view refuses): the text itself is
    // shown, selected, and copied the older way — or left selected, to copy by hand.
    const copyFromBox = () => {
        const box = textRef.current;
        if (!box) return;
        box.focus();
        box.select();
        let copied = false;
        try { copied = document.execCommand('copy'); } catch { /* not here either */ }
        setSaid(copied
            ? { text: 'Copied ✓ — paste it into a note, a message to yourself, or straight into Import on the other device.', good: true }
            : { text: 'The text is in the box above, selected: copy it (press and hold, then Copy).', good: true });
    };
    // Asked for before the box was on the page: done once it is.
    const copyWhenShown = useRef(false);
    useEffect(() => {
        if (!showText || !copyWhenShown.current) return;
        copyWhenShown.current = false;
        const id = requestAnimationFrame(copyFromBox);
        return () => cancelAnimationFrame(id);
    }, [showText]);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setSaid({ text: 'Copied ✓ — paste it into a note, a message to yourself, or straight into Import on the other device.', good: true });
        } catch {
            if (showText) { copyFromBox(); return; }
            copyWhenShown.current = true;
            setShowText(true);
        }
    };

    const read = (source: string) => {
        const parsed = parseProgressFile(source);
        if ('error' in parsed) { setIncoming(null); setSaid({ text: parsed.error, good: false }); return; }
        setIncoming(parsed.file);
        setSaid(null);
    };
    const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) read(await f.text());
    };
    const add = () => {
        if (!incoming) return;
        importStats(incoming.stats);
        importBests(incoming.games);
        saveProgress(mergeTheory(loadProgress(), incoming.theory));
        setSaid({ text: `Added ✓ — ${describeProgress(incoming)}.`, good: true });
        setIncoming(null);
        setPasted('');
    };
    const when = incoming?.exportedAt ? new Date(incoming.exportedAt) : null;

    return (
        <div style={backdropStyle} onClick={e => { e.stopPropagation(); onClose(); }}>
            <div role="dialog" aria-label="Back up or move your progress" style={panelStyle} onClick={e => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                    <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Back up or move your progress</h2>
                    <button onClick={onClose} title="Close (Esc)" style={closeStyle}>✕</button>
                </div>

                <section style={sectionStyle}>
                    <h3 style={headingStyle}>Export</h3>
                    <p style={leadStyle}>
                        On this device: <b style={{ color: 'white' }}>{describeProgress(mine)}</b>. Everything stays on the device
                        unless you take it out: as a file, or as text.
                    </p>
                    <div style={rowStyle}>
                        {canShare && <button onClick={() => void share()} style={buttonStyle(true)}>Share the file…</button>}
                        {!isMobileApp() && <button onClick={save} style={buttonStyle(!canShare)}>Save as a file</button>}
                        <button onClick={() => void copy()} style={buttonStyle(false)}>Copy as text</button>
                    </div>
                    {showText && <textarea ref={textRef} readOnly value={text} aria-label="Your progress, as text" style={{ ...textareaStyle, height: '5rem' }} onFocus={e => e.currentTarget.select()} />}
                </section>

                <section style={sectionStyle}>
                    <h3 style={headingStyle}>Import</h3>
                    <p style={leadStyle}>
                        Choose a progress file, or paste its text. What it holds is added to what is here: every session of
                        either device is kept, and nothing on this one is lost.
                    </p>
                    <div style={rowStyle}>
                        <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => void onFile(e)} />
                        <button onClick={() => fileRef.current?.click()} style={buttonStyle(false)}>Choose a file…</button>
                    </div>
                    <textarea
                        value={pasted}
                        onChange={e => { setPasted(e.target.value); setIncoming(null); }}
                        placeholder="…or paste the text here"
                        aria-label="A progress file's text"
                        style={{ ...textareaStyle, height: '3.6rem' }}
                    />
                    {pasted.trim() && !incoming && <div style={rowStyle}><button onClick={() => read(pasted)} style={buttonStyle(true)}>Read it</button></div>}
                    {incoming && (
                        <div style={{ ...rowStyle, padding: '0.7rem 0.8rem', borderRadius: '10px', border: '1px solid var(--color-accent)', background: 'color-mix(in srgb, var(--color-accent) 10%, transparent)' }}>
                            <span style={{ flex: 1, minWidth: '12rem', fontSize: '0.85rem' }}>
                                This holds <b>{describeProgress(incoming)}</b>
                                {when && !Number.isNaN(when.getTime()) ? `, exported ${when.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}.
                            </span>
                            <button onClick={add} style={buttonStyle(true)}>Add to this device</button>
                            <button onClick={() => setIncoming(null)} style={buttonStyle(false)}>Cancel</button>
                        </div>
                    )}
                </section>

                {said && <div role="status" style={{ fontSize: '0.85rem', color: said.good ? '#7bd88f' : '#f5a3ae' }}>{said.text}</div>}
            </div>
        </div>
    );
};

const backdropStyle: React.CSSProperties = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 210,
    display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem',
};
const panelStyle: React.CSSProperties = {
    background: '#1a1a1a', border: '1px solid #333', borderRadius: '12px', padding: '1.5rem', boxSizing: 'border-box',
    width: '100%', maxWidth: '560px', maxHeight: '100%', overflowY: 'auto', color: 'white',
    display: 'flex', flexDirection: 'column', gap: '1.1rem',
};
const sectionStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.6rem', minWidth: 0 };
const headingStyle: React.CSSProperties = { margin: 0, fontSize: '0.72rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-accent)' };
const leadStyle: React.CSSProperties = { margin: 0, fontSize: '0.85rem', color: '#9a9aa8', lineHeight: 1.45 };
const rowStyle: React.CSSProperties = { display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' };
const textareaStyle: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', resize: 'vertical', borderRadius: '8px', padding: '0.5rem 0.6rem',
    background: 'rgba(255,255,255,0.05)', color: '#d7d7e0', border: '1px solid rgba(255,255,255,0.15)',
    fontFamily: 'monospace', fontSize: '0.72rem',
};
const buttonStyle = (primary: boolean): React.CSSProperties => ({
    padding: '0.45rem 0.95rem', borderRadius: '9px', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer',
    background: primary ? 'var(--color-accent)' : 'transparent', color: 'white',
    border: `1px solid ${primary ? 'var(--color-accent)' : 'rgba(255,255,255,0.25)'}`,
});
