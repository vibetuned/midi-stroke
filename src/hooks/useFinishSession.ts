import { useCallback } from 'react';
import { useGame } from '../context/game';
import { useStats } from '../context/stats';
import { finishSession, settleSession } from '../utils/sessionLog';

/**
 * The end of a session — a piece reaching its end, a looping drum pattern
 * coming round: what was played is set aside for the results
 * (components/SessionResults.tsx), the counters in the header start again,
 * and the app is told. All at once, at the place in the order of things where
 * it is called: a key that arrives next is the next session's.
 *
 * `settle`: ask the judge for the notes nobody played first (the end of a
 * piece). A pattern coming round has been settled by the judge already, which
 * is what calls this.
 */
export function useFinishSession(): (settle: boolean) => void {
    const { setSongCompleted } = useGame();
    const { resetSession } = useStats();
    return useCallback((settle: boolean) => {
        if (settle) settleSession();
        finishSession();
        resetSession();
        setSongCompleted(true);
    }, [setSongCompleted, resetSession]);
}
