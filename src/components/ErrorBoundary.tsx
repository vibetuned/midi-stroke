import React from 'react';
import * as Tone from 'tone';
import { openExternal } from '../utils/platform';

const ISSUES_URL = 'https://github.com/vibetuned/midi-stroke/issues';

/**
 * The last resort: an error thrown while the app draws itself. React then
 * takes the whole page down, and it used to stay empty — on a phone, an app
 * that had simply gone blank. This stops the music, says what happened, and
 * offers the way back: reload. Nothing is lost by it — statistics, settings
 * and imported scores are on the device, not in the page.
 *
 * Around the whole app (main.tsx). It catches what is thrown while rendering;
 * an error in a handler or a promise stays in the console, as before.
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
    state: { error: Error | null } = { error: null };

    static getDerivedStateFromError(error: unknown): { error: Error } {
        return { error: error instanceof Error ? error : new Error(String(error)) };
    }

    componentDidCatch(error: unknown, info: React.ErrorInfo): void {
        console.error('The app stopped on an error:', error, info.componentStack);
        // Nothing is left on screen to stop it with.
        try { Tone.getTransport().pause(); } catch { /* no audio yet */ }
    }

    render(): React.ReactNode {
        const { error } = this.state;
        if (!error) return this.props.children;
        return (
            <div
                role="alert"
                style={{
                    position: 'fixed', inset: 0, boxSizing: 'border-box', padding: '1.5rem', overflowY: 'auto',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem',
                    background: 'var(--color-bg-primary, #121216)', color: 'white', textAlign: 'center',
                }}
            >
                <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Something went wrong</h1>
                <p style={{ margin: 0, maxWidth: '34rem', lineHeight: 1.5, color: 'var(--color-text-secondary, #b5b5c0)' }}>
                    Midi Stroke stopped on an error. Your statistics, settings and imported scores are kept on this device; reloading brings the app back.
                </p>
                <pre style={{
                    margin: 0, maxWidth: 'min(40rem, 100%)', padding: '0.6rem 0.9rem', borderRadius: '8px',
                    background: 'rgba(255,255,255,0.06)', color: '#f0a0a0', fontSize: '0.8rem',
                    whiteSpace: 'pre-wrap', wordBreak: 'break-word', textAlign: 'left',
                }}>
                    {error.message || String(error)}
                </pre>
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button
                        onClick={() => window.location.reload()}
                        style={{
                            padding: '0.7rem 1.6rem', fontSize: '1rem', borderRadius: '50px', cursor: 'pointer',
                            background: 'var(--color-accent, #646cff)', color: 'white', border: 'none',
                        }}
                    >
                        Reload
                    </button>
                    <button
                        onClick={() => openExternal(ISSUES_URL)}
                        style={{
                            padding: '0.7rem 1.4rem', fontSize: '0.95rem', borderRadius: '50px', cursor: 'pointer',
                            background: 'transparent', color: 'var(--color-text-secondary, #cfcfd8)', border: '1px solid rgba(255,255,255,0.25)',
                        }}
                    >
                        Report it
                    </button>
                </div>
            </div>
        );
    }
}
