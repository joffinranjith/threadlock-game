import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DemoScenarioResponse,
  FlairTier,
  InitResponse,
  ProbeResponse,
  RecordedProbe,
  ShareCommentResponse,
  SolutionReveal,
} from '@shared/types';
import { readableError, type ThreadlockApi } from './api';

export type GamePhase = 'loading' | 'ready' | 'error';

export const DEFAULT_HINT =
  'Probe any tile. Resonance points at the nearest live node — hit a node and follow its bearing.';

export interface GameController {
  phase: GamePhase;
  data: InitResponse | null;
  error: string | null;
  busy: boolean;
  feedback: string;
  lastProbe: RecordedProbe | null;
  solution: SolutionReveal | null;
  flairUpgraded: FlairTier | null;
  share: ShareCommentResponse | null;
  toast: string | null;
  drawerOpen: boolean;
  heatmapVisible: boolean;
  rulesOpen: boolean;
  probeTick: number;
  demoOrder: Record<number, number>;
  focusIndex: number;
  finished: boolean;
  setFocusIndex: (index: number) => void;
  probeTile: (index: number) => Promise<void>;
  selectVault: (vaultKey: string) => Promise<void>;
  cycleVault: () => Promise<void>;
  resetVault: () => Promise<void>;
  loadDemo: () => Promise<void>;
  seedCommunity: () => Promise<void>;
  sendSignalCard: () => Promise<void>;
  toggleHeatmap: () => void;
  toggleRules: () => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  dismissToast: () => void;
  retry: () => Promise<void>;
}

function withState(current: InitResponse, next: Partial<InitResponse>): InitResponse {
  return { ...current, ...next };
}

export function useGame(api: ThreadlockApi): GameController {
  const [data, setData] = useState<InitResponse | null>(null);
  const [phase, setPhase] = useState<GamePhase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(DEFAULT_HINT);
  const [lastProbe, setLastProbe] = useState<RecordedProbe | null>(null);
  const [solution, setSolution] = useState<SolutionReveal | null>(null);
  const [flairUpgraded, setFlairUpgraded] = useState<FlairTier | null>(null);
  const [share, setShare] = useState<ShareCommentResponse | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [heatmapVisible, setHeatmapVisible] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [probeTick, setProbeTick] = useState(0);
  const [demoOrder, setDemoOrder] = useState<Record<number, number>>({});
  const [focusIndex, setFocusIndex] = useState(12);
  const busyRef = useRef(false);

  const applyReset = useCallback(() => {
    setSolution(null);
    setShare(null);
    setFlairUpgraded(null);
    setLastProbe(null);
    setDemoOrder({});
    setFeedback(DEFAULT_HINT);
    setDrawerOpen(false);
  }, []);

  const load = useCallback(
    async (vaultKey: string | null) => {
      setPhase('loading');
      setError(null);
      try {
        const payload = await api.init(vaultKey);
        setData(payload);
        setPhase('ready');
        if (payload.session.status !== 'ACTIVE') setHeatmapVisible(true);
        return payload;
      } catch (caught) {
        setError(readableError(caught));
        setPhase('error');
        return null;
      }
    },
    [api],
  );

  // Initial hydration. State is only written after the await resolves, which keeps
  // the first paint on the skeleton instead of cascading synchronous renders.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const payload = await api.init(null);
        if (cancelled) return;
        setData(payload);
        setPhase('ready');
        if (payload.session.status !== 'ACTIVE') setHeatmapVisible(true);
      } catch (caught) {
        if (cancelled) return;
        setError(readableError(caught));
        setPhase('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api]);

  const probeTile = useCallback(
    async (index: number) => {
      if (!data || busyRef.current) return;
      if (data.session.status !== 'ACTIVE') return;
      if (data.session.probes.some((probe) => probe.tileIndex === index)) return;

      busyRef.current = true;
      setBusy(true);
      setProbeTick((tick) => tick + 1);
      setDemoOrder({});
      try {
        const response: ProbeResponse = await api.probe(data.vault.vaultKey, index);
        setData((current) =>
          current
            ? withState(current, {
                session: response.session,
                profile: response.profile,
                heatmap: response.heatmap,
                leaderboard: response.leaderboard,
                percentile: response.percentile,
              })
            : current,
        );
        setFeedback(response.message);
        setLastProbe(response.probe);
        if (response.flairUpgraded) setFlairUpgraded(response.flairUpgraded);
        if (response.solution) {
          setSolution(response.solution);
          setHeatmapVisible(true);
          setDrawerOpen(true);
        }
      } catch (caught) {
        setToast(readableError(caught));
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [api, data],
  );

  const selectVault = useCallback(
    async (vaultKey: string) => {
      if (!data || data.vault.vaultKey === vaultKey) return;
      applyReset();
      await load(vaultKey);
    },
    [applyReset, data, load],
  );

  const cycleVault = useCallback(async () => {
    if (!data) return;
    const options = data.vaults;
    const index = options.findIndex((option) => option.vaultKey === data.vault.vaultKey);
    const next = options[(index + 1) % options.length] ?? options[0];
    if (next) await selectVault(next.vaultKey);
  }, [data, selectVault]);

  const applyDemoState = useCallback(
    (response: DemoScenarioResponse) => {
      setData((current) => (current ? withState(current, response.state) : response.state));
      if (response.solution) {
        setSolution(response.solution);
        setDrawerOpen(true);
        setHeatmapVisible(true);
      }
      if (response.flairUpgraded) setFlairUpgraded(response.flairUpgraded);
      setLastProbe(response.sequence.length > 0 ? response.sequence[response.sequence.length - 1]! : null);
      setFeedback(response.message);
      setToast(response.message);
    },
    [],
  );

  const loadDemo = useCallback(async () => {
    if (!data || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProbeTick((tick) => tick + 1);
    try {
      const response = await api.demo('auto_solve_demo', data.vault.vaultKey);
      const order: Record<number, number> = {};
      response.sequence.forEach((probe, index) => {
        order[probe.tileIndex] = index;
      });
      setDemoOrder(order);
      applyDemoState(response);
    } catch (caught) {
      setToast(readableError(caught));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [api, applyDemoState, data]);

  const seedCommunity = useCallback(async () => {
    if (!data || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const response = await api.demo('seed_community', data.vault.vaultKey);
      applyDemoState(response);
      setHeatmapVisible(true);
    } catch (caught) {
      setToast(readableError(caught));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [api, applyDemoState, data]);

  const resetVault = useCallback(async () => {
    if (!data || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const response = await api.demo('reset_session', data.vault.vaultKey);
      applyReset();
      setData((current) => (current ? withState(current, response.state) : response.state));
      setFeedback('Session cleared. Six fresh probes loaded — the vault is re-armed.');
      setToast('Vault re-armed: 6/6 probes.');
    } catch (caught) {
      setToast(readableError(caught));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [api, applyReset, data]);

  const sendSignalCard = useCallback(async () => {
    if (!data || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const response = await api.share(data.vault.vaultKey);
      setShare(response);
      setToast(response.notice);
    } catch (caught) {
      setToast(readableError(caught));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [api, data]);

  const toggleHeatmap = useCallback(() => setHeatmapVisible((value) => !value), []);
  const toggleRules = useCallback(() => setRulesOpen((value) => !value), []);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const dismissToast = useCallback(() => setToast(null), []);
  const retry = useCallback(async () => {
    await load(data?.vault.vaultKey ?? null);
  }, [data, load]);

  const finished = data !== null && data.session.status !== 'ACTIVE';

  return useMemo(
    () => ({
      phase,
      data,
      error,
      busy,
      feedback,
      lastProbe,
      solution,
      flairUpgraded,
      share,
      toast,
      drawerOpen,
      heatmapVisible,
      rulesOpen,
      probeTick,
      demoOrder,
      focusIndex,
      finished,
      setFocusIndex,
      probeTile,
      selectVault,
      cycleVault,
      resetVault,
      loadDemo,
      seedCommunity,
      sendSignalCard,
      toggleHeatmap,
      toggleRules,
      openDrawer,
      closeDrawer,
      dismissToast,
      retry,
    }),
    [
      phase,
      data,
      error,
      busy,
      feedback,
      lastProbe,
      solution,
      flairUpgraded,
      share,
      toast,
      drawerOpen,
      heatmapVisible,
      rulesOpen,
      probeTick,
      demoOrder,
      focusIndex,
      finished,
      probeTile,
      selectVault,
      cycleVault,
      resetVault,
      loadDemo,
      seedCommunity,
      sendSignalCard,
      toggleHeatmap,
      toggleRules,
      openDrawer,
      closeDrawer,
      dismissToast,
      retry,
    ],
  );
}
