import React from 'react';
import { useGame, type HandSelection } from '../context/game';

const HANDS: ReadonlyArray<{ hand: HandSelection; label: string; title: string }> = [
    { hand: 'left', label: 'L', title: 'Left hand only' },
    { hand: 'both', label: 'L+R', title: 'Both hands' },
    { hand: 'right', label: 'R', title: 'Right hand only' },
];

/**
 * The piano's hands — left, both, right — as one control, in the two places
 * a piece is started from: the play bar (PlayControls.tsx) and, at the end of
 * a piece, beside the results' ↺ Replay (SessionResults.tsx).
 *
 * Both are the app's one choice of hands (context/game.ts `handSelection`),
 * remembered on the device. It is set as it is pressed, not when the piece
 * next starts: a change of hands takes the piece back to its start
 * (PlayControls.tsx), and that must have happened before anything plays.
 *
 * `compact`: a little lower, to sit among the results' buttons. `hint`: what
 * the choice is for, after each hand's name in its tooltip.
 */
export const HandSelector: React.FC<{ compact?: boolean; hint?: string; style?: React.CSSProperties }> = ({ compact, hint, style }) => {
    const { handSelection, setHandSelection } = useGame();
    return (
        <div
            role="radiogroup"
            aria-label="Hands"
            style={{
                display: 'flex',
                background: 'rgba(255, 255, 255, 0.05)',
                borderRadius: '20px',
                padding: '4px',
                ...style,
            }}
        >
            {HANDS.map(({ hand, label, title }) => {
                const active = handSelection === hand;
                return (
                    <button
                        key={hand}
                        role="radio"
                        aria-checked={active}
                        onClick={() => setHandSelection(hand)}
                        title={hint ? `${title} — ${hint}` : title}
                        style={{
                            background: active ? 'var(--color-accent)' : 'transparent',
                            color: active ? 'white' : 'var(--color-text-secondary)',
                            border: 'none',
                            borderRadius: '16px',
                            padding: compact ? '0.38rem 0.8rem' : '0.5rem 0.9rem',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            transition: 'all 0.2s',
                            minWidth: '2.5rem',
                        }}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
};
