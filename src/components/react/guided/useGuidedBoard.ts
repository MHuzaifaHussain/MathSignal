import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type RefObject } from "react";
import { hasAnswered } from "./announcer.ts";
import type { CheckProgress } from "./guided.ts";
import useAnnouncer from "./useAnnouncer.ts";
import useCommittedSlider from "./useCommittedSlider.ts";
import type { SliderGuard } from "./sliderGuard.ts";

/**
 * What a guided board's wiring reads: its pure reducer and copy, and how its sliders map to actions. Read once, on the
 * first render, so pass module-level functions; `onSend` may touch only the island's own refs.
 */
export interface GuidedBoardWiring<S extends CheckProgress, A extends { type: string }, K extends string> {
  reducer: (state: S, action: A) => S;
  announcementFor: (state: S, action: A) => string | null;
  /** The action a slider's value stands for, so a move and its commit go through the same reducer. */
  sliderAction: (state: S, key: K, value: number) => A;
  /** True while the board still shows the value the slider committed. */
  sliderHolds: (state: S, key: K, value: number) => boolean;
  /** The island's own bookkeeping for a non-slider action, such as ending a drag. */
  onSend?: () => void;
  /**
   * How long to wait before saying a non-slider action, so a run of − or + presses is said once. A board that sets it
   * also drops a line still waiting whenever a later action has nothing to say.
   */
  announceDelay?: (state: S, action: A) => number;
  /** Why Check is refused now (a one-shot choice not made yet), or null. */
  checkRefusal?: (state: S) => string | null;
}

/** A board whose Check can be refused marks the state once a press was refused. */
type Refusable = { readonly refused?: boolean };

export interface GuidedBoard<S, A, K extends string> {
  state: S;
  /** The state of the last move, ahead of React's render: what a slider commit and a drag compare against. */
  stateRef: RefObject<S>;
  /** Dispatches without announcing, for an island's own silent updates (a drag's moves). */
  dispatchSilently: (action: A) => void;
  announcement: string;
  announce: (text: string) => void;
  sliderGuard: SliderGuard<K>;
  /** The verdict paragraph, which takes focus after Check (decision 0019). */
  feedbackRef: RefObject<HTMLParagraphElement | null>;
  /** A button, radio or switch: interrupts the slider guard, then the effect announces the new state. */
  send: (action: A) => void;
  moveSlider: (key: K, value: number) => void;
  commitSlider: (key: K, value: number) => void;
  /** A preset press; when it changes nothing no effect runs, so `alreadyShowing` is said here. */
  pickPreset: (action: A, alreadyShowing: string) => void;
  /** A Check press: a refused one is said once per press. */
  pressCheck: (action: A) => void;
}

/**
 * The wiring every week-3 guided island shares (ruling 20): the reducer and its state ref, the slider guard and the
 * announcer, announcements at interaction end only, and focus on the verdict once Check or "Show the answer" has
 * answered (decision 0019).
 */
export default function useGuidedBoard<S extends CheckProgress & Refusable, A extends { type: string }, K extends string, I>(
  wiringOnFirstRender: GuidedBoardWiring<S, A, K>,
  initialArg: I,
  init: (arg: I) => S,
): GuidedBoard<S, A, K> {
  const [wiring] = useState(() => wiringOnFirstRender);
  const [state, dispatch] = useReducer(wiring.reducer, initialArg, init);
  const [announcement, announce] = useAnnouncer();
  const lastAction = useRef<A | null>(null);
  const sliderGuard = useCommittedSlider<K>();
  const stateRef = useRef(state);
  // A layout effect, so a commit that ends a drag or a slider burst reads the state of its last move.
  useLayoutEffect(() => {
    stateRef.current = state;
  });
  const feedbackRef = useRef<HTMLParagraphElement>(null);

  const send = useCallback(
    (action: A) => {
      sliderGuard.interrupt();
      wiring.onSend?.();
      lastAction.current = action;
      dispatch(action);
    },
    [sliderGuard, wiring],
  );

  // The ref moves with each slider change, so a commit that follows at once compares against the value just set.
  const moveSlider = useCallback(
    (key: K, value: number) => {
      lastAction.current = null;
      sliderGuard.moved(key);
      const action = wiring.sliderAction(stateRef.current, key, value);
      stateRef.current = wiring.reducer(stateRef.current, action);
      dispatch(action);
    },
    [sliderGuard, wiring],
  );

  const commitSlider = useCallback(
    (key: K, value: number) => {
      const current = stateRef.current;
      if (!sliderGuard.take(key, wiring.sliderHolds(current, key, value))) return;
      const said = wiring.announcementFor(current, wiring.sliderAction(current, key, value));
      if (said) announce(said);
    },
    [announce, sliderGuard, wiring],
  );

  // Buttons, radios and switches speak at once.
  useEffect(() => {
    const action = lastAction.current;
    if (!action) return;
    const said = wiring.announcementFor(state, action);
    const delay = wiring.announceDelay?.(state, action);
    const answered = hasAnswered(action, state);
    if (said || answered || delay !== undefined) announce(said ?? "", delay);
    // Check and "Show the answer" disappear once they've answered, so keyboard focus moves to the verdict.
    if (answered) feedbackRef.current?.focus();
  }, [state, announce, wiring]);

  const dispatchSilently = useCallback((action: A) => {
    lastAction.current = null;
    dispatch(action);
  }, []);

  const pickPreset = useCallback(
    (action: A, alreadyShowing: string) => {
      // Picking the preset in view changes nothing, and then no effect runs: say so here, so the press is heard.
      if (wiring.reducer(stateRef.current, action) === stateRef.current) announce(alreadyShowing);
      send(action);
    },
    [announce, send, wiring],
  );

  const pressCheck = useCallback(
    (action: A) => {
      // The first refused press sets `refused`, and the effect speaks the reason. A repeat changes no state, so no effect
      // runs: the reason is spoken from here, and only then, so each press says it exactly once.
      const current = stateRef.current;
      const reason = wiring.checkRefusal?.(current) ?? null;
      if (reason && current.refused) announce(reason);
      send(action);
    },
    [announce, send, wiring],
  );

  return { state, stateRef, dispatchSilently, pressCheck, announcement, announce, sliderGuard, feedbackRef, send, moveSlider, commitSlider, pickPreset };
}
