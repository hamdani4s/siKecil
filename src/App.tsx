import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  Activity,
  AlertTriangle,
  Baby,
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  LineChart,
  Lock,
  LogOut,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Thermometer,
  Trash2,
  Utensils,
} from 'lucide-react';
import { ChildModal } from './components/ChildModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GrowthTab } from './components/GrowthTab';
import { GuideTab } from './components/GuideTab';
import { ImageLightbox } from './components/ImageLightbox';
import { NutritionTab } from './components/NutritionTab';
import { SettingsView } from './components/SettingsView';
import { StatisticsTab } from './components/StatisticsTab';
import { SymptomsTab } from './components/SymptomsTab';
import { calculateAgeAtDate } from './data/whoKemenkesStandards';
import { OfflineIndicator, PWAInstallButton } from './hooks/usePWAInstall';
import {
  APP_OWNER_EMAIL,
  deleteDummyChildrenForUser,
  emailToInviteId,
  isAppOwnerEmail,
  isDummyChildId,
  seedDummyChildrenForUser,
} from './lib/appAccess';
import {
  clearDemoSession,
  DEMO_IDLE_TIMEOUT_MS,
  DEMO_USER_UID,
  loadDemoSession,
  saveDemoSession,
  startFreshDemoSession,
  type DemoWorkspaceState,
} from './lib/demoStore';
import {
  auth,
  db,
  FIREBASE_PROJECT_ID,
  googleProvider,
  handleFirestoreError,
  OperationType,
  subscribeFirestoreOffline,
} from './lib/firebase';
import type {
  AppAccessConfig,
  AppGeneralAccessMode,
  AppInvite,
  BloodType,
  ChildProfile,
  Gender,
  GrowthLog,
  MilestoneCheck,
  SymptomEpisode,
  UserProfile,
  VitalSymptomLog,
} from './types/kia';

type ActiveTab =
  | 'statistics'
  | 'growth'
  | 'nutrition'
  | 'symptoms'
  | 'guide'
  | 'settings';

function formatDemoCountdown(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState('');
  const [heroImgError, setHeroImgError] = useState(false);

  // Ephemeral Demo Mode state (auto-resets on exit or 5-minute idle)
  const initialDemoSession = useMemo(() => loadDemoSession(), []);
  const [demoState, setDemoState] = useState<DemoWorkspaceState | null>(
    () => initialDemoSession?.state || null
  );
  const [demoLastActiveAt, setDemoLastActiveAt] = useState<number>(
    () => initialDemoSession?.lastActiveAt || Date.now()
  );
  const [demoRemainingSec, setDemoRemainingSec] = useState<number>(() => {
    if (!initialDemoSession) return DEMO_IDLE_TIMEOUT_MS / 1000;
    return Math.max(
      0,
      Math.ceil(
        (DEMO_IDLE_TIMEOUT_MS - (Date.now() - initialDemoSession.lastActiveAt)) /
          1000
      )
    );
  });
  const [demoNotice, setDemoNotice] = useState('');

  // App access control & owner dummy state
  const [generalAccessMode, setGeneralAccessMode] =
    useState<AppGeneralAccessMode>('anyone_with_link');
  const [accessConfigLoaded, setAccessConfigLoaded] = useState(false);
  const [myInviteStatus, setMyInviteStatus] = useState<'none' | 'active' | 'revoked'>('none');
  const [inviteCheckLoaded, setInviteCheckLoaded] = useState(false);
  const [ownedChildrenLoaded, setOwnedChildrenLoaded] = useState(false);
  const [sharedChildrenLoaded, setSharedChildrenLoaded] = useState(false);
  const [dummyMutating, setDummyMutating] = useState(false);
  const [confirmDeleteDummyBanner, setConfirmDeleteDummyBanner] = useState(false);
  const [heroLightboxOpen, setHeroLightboxOpen] = useState(false);
  const [firestoreErrorBanner, setFirestoreErrorBanner] = useState('');
  const [firestoreOfflineError, setFirestoreOfflineError] = useState('');
  const [firestoreOfflineDetected, setFirestoreOfflineDetected] = useState(false);
  const [accessCheckTimedOut, setAccessCheckTimedOut] = useState(false);
  const dummySeedAttemptedRef = React.useRef(false);

  useEffect(() => {
    return subscribeFirestoreOffline((offline) => {
      setFirestoreOfflineDetected(offline);
    });
  }, []);

  const captureFirestoreError = React.useCallback(
    (err: unknown, operationType: OperationType, path: string) => {
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      if (
        lower.includes('client is offline') ||
        lower.includes('unavailable') ||
        lower.includes('does not exist') ||
        lower.includes('not-found')
      ) {
        setFirestoreOfflineError(
          `Database Firestore "(default)" pada proyek ${FIREBASE_PROJECT_ID} belum ditemukan atau koneksi sedang offline.`
        );
      } else if (
        lower.includes('permission-denied') ||
        lower.includes('missing or insufficient permissions')
      ) {
        setFirestoreErrorBanner(
          `Akses Firestore ditolak pada "${path}". Jika Anda baru membuat database (default) di Firebase Console, pastikan Firestore Security Rules proyek ini sudah di-publish di menu Firestore Database → Rules.`
        );
      } else if (lower.includes('failed-precondition') || lower.includes('index')) {
        setFirestoreErrorBanner(
          `Database Firestore (${path}) memerlukan sinkronisasi rules atau index terlebih dahulu.`
        );
      }
      try {
        handleFirestoreError(err, operationType, path);
      } catch {
        // Already logged in handleFirestoreError; prevent unhandled async rejections
      }
    },
    []
  );

  const isInAppBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /FBAN|FBAV|Instagram|WhatsApp|Line|BytedanceWebview|TikTok/i.test(
      navigator.userAgent
    );
  }, []);

  // Multi-child state
  const [ownedChildren, setOwnedChildren] = useState<ChildProfile[]>([]);
  const [sharedChildren, setSharedChildren] = useState<ChildProfile[]>([]);
  const [pendingOwnedIds, setPendingOwnedIds] = useState<string[]>([]);
  const [pendingSharedIds, setPendingSharedIds] = useState<string[]>([]);
  const [activeChildId, setActiveChildId] = useState<string>('');
  const [childModalOpen, setChildModalOpen] = useState(false);
  const [editingChild, setEditingChild] = useState<ChildProfile | null>(null);

  // Subcollections for active child
  const [growthLogs, setGrowthLogs] = useState<GrowthLog[]>([]);
  const [milestoneChecks, setMilestoneChecks] = useState<MilestoneCheck[]>([]);
  const [episodes, setEpisodes] = useState<SymptomEpisode[]>([]);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string>('');
  const [vitalLogsByEpisode, setVitalLogsByEpisode] = useState<
    Record<string, VitalSymptomLog[]>
  >({});

  // Navigation
  const [activeTab, setActiveTab] = useState<ActiveTab>('statistics');
  const mobileBottomNavRef = React.useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateMobileNavScroll = React.useCallback(() => {
    const el = mobileBottomNavRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
  }, []);

  const isDemoMode = Boolean(demoState) && !user;
  const demoStateRef = React.useRef<DemoWorkspaceState | null>(demoState);
  demoStateRef.current = demoState;
  const demoLastActiveRef = React.useRef<number>(demoLastActiveAt);
  demoLastActiveRef.current = demoLastActiveAt;
  const lastActivitySaveRef = React.useRef<number>(0);

  const handleEnterDemo = React.useCallback(() => {
    const sess = startFreshDemoSession();
    setDemoNotice('');
    setDemoState(sess.state);
    setDemoLastActiveAt(sess.lastActiveAt);
    setDemoRemainingSec(Math.ceil(DEMO_IDLE_TIMEOUT_MS / 1000));
    const firstChildId = sess.state.children[0]?.id || '';
    setActiveChildId(firstChildId);
    const firstEp = sess.state.episodesByChild[firstChildId]?.[0]?.id || '';
    setSelectedEpisodeId(firstEp);
    setActiveTab('statistics');
  }, []);

  const handleResetDemo = React.useCallback(() => {
    const sess = startFreshDemoSession();
    setDemoState(sess.state);
    setDemoLastActiveAt(sess.lastActiveAt);
    setDemoRemainingSec(Math.ceil(DEMO_IDLE_TIMEOUT_MS / 1000));
    const firstChildId = sess.state.children[0]?.id || '';
    setActiveChildId(firstChildId);
    const firstEp = sess.state.episodesByChild[firstChildId]?.[0]?.id || '';
    setSelectedEpisodeId(firstEp);
    setDemoNotice('Data Mode Demo telah di-reset ulang ke kondisi awal.');
  }, []);

  const handleExitDemo = React.useCallback((reasonNotice?: string) => {
    clearDemoSession();
    setDemoState(null);
    setActiveChildId('');
    setSelectedEpisodeId('');
    setChildModalOpen(false);
    setEditingChild(null);
    setDemoNotice(
      reasonNotice ||
        'Anda telah keluar dari Mode Demo. Data contoh telah di-reset ulang.'
    );
  }, []);

  const updateDemoState = React.useCallback(
    (updater: (prev: DemoWorkspaceState) => DemoWorkspaceState) => {
      setDemoState((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        const ts = saveDemoSession(next, true);
        setDemoLastActiveAt(ts);
        setDemoRemainingSec(Math.ceil(DEMO_IDLE_TIMEOUT_MS / 1000));
        return next;
      });
    },
    []
  );

  // Track Demo Mode inactivity (5-minute auto reset & exit)
  useEffect(() => {
    if (!isDemoMode) return;

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastActivitySaveRef.current < 10000) {
        demoLastActiveRef.current = now;
        return;
      }
      lastActivitySaveRef.current = now;
      const current = demoStateRef.current;
      if (current) {
        saveDemoSession(current, true);
      }
      setDemoLastActiveAt(now);
      setDemoRemainingSec(Math.ceil(DEMO_IDLE_TIMEOUT_MS / 1000));
    };

    const checkExpiry = () => {
      const elapsed = Date.now() - demoLastActiveRef.current;
      const rem = Math.max(0, Math.ceil((DEMO_IDLE_TIMEOUT_MS - elapsed) / 1000));
      setDemoRemainingSec(rem);
      if (elapsed >= DEMO_IDLE_TIMEOUT_MS) {
        handleExitDemo(
          'Sesi Mode Demo berakhir otomatis karena tidak ada aktivitas selama 5 menit. Data contoh telah di-reset ulang.'
        );
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    events.forEach((ev) =>
      window.addEventListener(ev, recordActivity, { passive: true })
    );
    document.addEventListener('visibilitychange', checkExpiry);
    const timer = window.setInterval(checkExpiry, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
      document.removeEventListener('visibilitychange', checkExpiry);
      window.clearInterval(timer);
    };
  }, [isDemoMode, handleExitDemo]);

  useEffect(() => {
    if (!authReady || (!user && !isDemoMode)) return;
    const raf = requestAnimationFrame(updateMobileNavScroll);
    window.addEventListener('resize', updateMobileNavScroll);
    const el = mobileBottomNavRef.current;
    const ro =
      typeof ResizeObserver !== 'undefined' && el
        ? new ResizeObserver(updateMobileNavScroll)
        : null;
    if (ro && el) ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateMobileNavScroll);
      ro?.disconnect();
    };
  }, [authReady, user, isDemoMode, activeTab, updateMobileNavScroll]);

  // Auth listener & user profile sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        setUserProfile(null);
        setOwnedChildren([]);
        setSharedChildren([]);
        setFirestoreOfflineError('');
        setFirestoreErrorBanner('');
        return;
      }
      clearDemoSession();
      setDemoState(null);

      const userPath = `users/${fbUser.uid}`;
      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        const displayName =
          fbUser.displayName?.trim() ||
          fbUser.email?.split('@')[0] ||
          'Orang Tua';
        const email = fbUser.email || '';

        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: fbUser.uid,
            name: displayName.slice(0, 120),
            email: email.slice(0, 200),
            role: 'parent',
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          });
          setUserProfile({
            uid: fbUser.uid,
            name: displayName,
            email,
            role: 'parent',
          });
        } else {
          setUserProfile(snap.data() as UserProfile);
        }
        setFirestoreErrorBanner('');
        setFirestoreOfflineError('');
        setFirestoreOfflineDetected(false);
      } catch (err) {
        captureFirestoreError(err, OperationType.WRITE, userPath);
      }
    });
    return unsub;
  }, [captureFirestoreError]);

  useEffect(() => {
    if (!authReady || !user || isDemoMode) {
      setAccessCheckTimedOut(false);
      return;
    }
    if (accessConfigLoaded && inviteCheckLoaded && sharedChildrenLoaded) {
      setAccessCheckTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setAccessCheckTimedOut(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [
    authReady,
    user,
    isDemoMode,
    accessConfigLoaded,
    inviteCheckLoaded,
    sharedChildrenLoaded,
  ]);

  // Subscribe to app_config/access & user's own app_invites status
  useEffect(() => {
    if (!authReady || !user) {
      setGeneralAccessMode('anyone_with_link');
      setAccessConfigLoaded(false);
      setMyInviteStatus('none');
      setInviteCheckLoaded(false);
      return;
    }

    const unsubConfig = onSnapshot(
      doc(db, 'app_config', 'access'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as AppAccessConfig;
          setGeneralAccessMode(data.general_access || 'anyone_with_link');
        } else {
          setGeneralAccessMode('anyone_with_link');
        }
        setAccessConfigLoaded(true);
      },
      (err) => {
        setAccessConfigLoaded(true);
        captureFirestoreError(err, OperationType.GET, 'app_config/access');
      }
    );

    let unsubInvite = () => {};
    if (isAppOwnerEmail(user.email)) {
      setMyInviteStatus('active');
      setInviteCheckLoaded(true);
    } else if (user.email) {
      const invId = emailToInviteId(user.email);
      unsubInvite = onSnapshot(
        doc(db, 'app_invites', invId),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Omit<AppInvite, 'id'>;
            setMyInviteStatus(data.status === 'active' ? 'active' : 'revoked');
          } else {
            setMyInviteStatus('none');
          }
          setInviteCheckLoaded(true);
        },
        () => {
          setMyInviteStatus('none');
          setInviteCheckLoaded(true);
        }
      );
    } else {
      setInviteCheckLoaded(true);
    }

    return () => {
      unsubConfig();
      unsubInvite();
    };
  }, [authReady, user?.uid, user?.email]);

  // Load owned & shared children
  useEffect(() => {
    if (!authReady || !user) {
      setOwnedChildrenLoaded(false);
      setSharedChildrenLoaded(false);
      return;
    }

    const qOwned = query(
      collection(db, 'children'),
      where('parent_id', '==', user.uid),
      limit(30)
    );

    const unsubOwned = onSnapshot(
      qOwned,
      { includeMetadataChanges: true },
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChildProfile, 'id'>),
        }));
        const pending = snap.docs
          .filter((d) => d.metadata.hasPendingWrites)
          .map((d) => d.id);
        setOwnedChildren(items);
        setPendingOwnedIds(pending);
        setOwnedChildrenLoaded(true);
      },
      (err) => {
        setOwnedChildrenLoaded(true);
        captureFirestoreError(err, OperationType.LIST, 'children');
      }
    );

    let unsubShared = () => {};
    if (user.email) {
      const qShared = query(
        collection(db, 'children'),
        where('shared_emails', 'array-contains', user.email.toLowerCase()),
        limit(30)
      );
      unsubShared = onSnapshot(
        qShared,
        { includeMetadataChanges: true },
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChildProfile, 'id'>),
          }));
          const pending = snap.docs
            .filter((d) => d.metadata.hasPendingWrites)
            .map((d) => d.id);
          setSharedChildren(items);
          setPendingSharedIds(pending);
          setSharedChildrenLoaded(true);
        },
        (err) => {
          setSharedChildrenLoaded(true);
          captureFirestoreError(err, OperationType.LIST, 'children');
        }
      );
    } else {
      setSharedChildrenLoaded(true);
    }

    return () => {
      unsubOwned();
      unsubShared();
    };
  }, [authReady, user?.uid, user?.email, captureFirestoreError]);

  const handleSeedDummy = React.useCallback(async () => {
    if (!user) return;
    setDummyMutating(true);
    setFirestoreErrorBanner('');
    try {
      await seedDummyChildrenForUser(user.uid);
    } catch (err) {
      captureFirestoreError(err, OperationType.WRITE, 'children/dummy_seed');
    } finally {
      setDummyMutating(false);
    }
  }, [user, captureFirestoreError]);

  const handleDeleteDummy = React.useCallback(async () => {
    if (!user) return;
    dummySeedAttemptedRef.current = true;
    setDummyMutating(true);
    const currentChildIds = [...ownedChildren, ...sharedChildren].map((c) => c.id);
    setActiveChildId('');
    setSelectedEpisodeId('');
    setGrowthLogs([]);
    setMilestoneChecks([]);
    setEpisodes([]);
    setVitalLogsByEpisode({});
    await new Promise((r) => setTimeout(r, 80));
    try {
      await deleteDummyChildrenForUser(user.uid, currentChildIds);
    } catch (err) {
      captureFirestoreError(err, OperationType.DELETE, 'children/dummy_delete');
    } finally {
      setDummyMutating(false);
    }
  }, [user, ownedChildren, sharedChildren, captureFirestoreError]);

  // Auto-seed 2 dummy children once for owner (hamdaniclan@gmail.com) if empty & not dismissed
  useEffect(() => {
    if (!authReady || !user || !ownedChildrenLoaded || !sharedChildrenLoaded) return;
    if (!isAppOwnerEmail(user.email)) return;
    if (ownedChildren.length > 0 || sharedChildren.length > 0) return;
    if (dummySeedAttemptedRef.current) return;
    const dismissed =
      typeof window !== 'undefined' &&
      window.localStorage.getItem(`sikecil_dummy_dismissed_${user.uid}`) === '1';
    if (dismissed) return;

    dummySeedAttemptedRef.current = true;
    void handleSeedDummy();
  }, [
    authReady,
    user,
    ownedChildrenLoaded,
    sharedChildrenLoaded,
    ownedChildren.length,
    sharedChildren.length,
    handleSeedDummy,
  ]);

  const childrenList = useMemo(() => {
    if (isDemoMode) {
      return demoState?.children || [];
    }
    const map = new Map<string, ChildProfile>();
    for (const c of ownedChildren) map.set(c.id, c);
    for (const c of sharedChildren) {
      if (!map.has(c.id)) map.set(c.id, c);
    }
    return Array.from(map.values());
  }, [isDemoMode, demoState?.children, ownedChildren, sharedChildren]);

  const pendingChildIdsKey = useMemo(
    () => [...pendingOwnedIds, ...pendingSharedIds].sort().join(','),
    [pendingOwnedIds, pendingSharedIds]
  );
  const activeChildIsPendingServerCommit = useMemo(() => {
    if (isDemoMode || !activeChildId) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
    return (
      pendingOwnedIds.includes(activeChildId) ||
      pendingSharedIds.includes(activeChildId)
    );
  }, [isDemoMode, activeChildId, pendingChildIdsKey, pendingOwnedIds, pendingSharedIds]);

  useEffect(() => {
    if (dummyMutating) return;
    if (childrenList.length === 0) {
      setActiveChildId('');
      return;
    }
    if (!activeChildId || !childrenList.some((c) => c.id === activeChildId)) {
      setActiveChildId(childrenList[0].id);
    }
  }, [childrenList, activeChildId, dummyMutating]);

  const activeChild =
    childrenList.find((c) => c.id === activeChildId) || null;

  const activeGrowthLogs = isDemoMode
    ? demoState?.growthLogsByChild[activeChildId] || []
    : growthLogs;
  const activeMilestoneChecks = isDemoMode
    ? demoState?.milestonesByChild[activeChildId] || []
    : milestoneChecks;
  const activeEpisodes = isDemoMode
    ? demoState?.episodesByChild[activeChildId] || []
    : episodes;
  const activeVitalLogsByEpisode = isDemoMode
    ? demoState?.vitalLogsByEpisode || {}
    : vitalLogsByEpisode;

  useEffect(() => {
    if (!isDemoMode) return;
    setSelectedEpisodeId((prev) =>
      activeEpisodes.some((e) => e.id === prev) ? prev : activeEpisodes[0]?.id || ''
    );
  }, [isDemoMode, activeChildId, activeEpisodes]);

  // Subscribe to active child's subcollections only after parent child doc is confirmed on server
  useEffect(() => {
    if (
      !authReady ||
      !user ||
      !activeChildId ||
      dummyMutating ||
      activeChildIsPendingServerCommit
    ) {
      if (!activeChildId || dummyMutating) {
        setGrowthLogs([]);
        setMilestoneChecks([]);
        setEpisodes([]);
      }
      return;
    }

    const growthPath = `children/${activeChildId}/growth_logs`;
    const unsubGrowth = onSnapshot(
      query(collection(db, growthPath), limit(100)),
      (snap) => {
        setGrowthLogs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<GrowthLog, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, growthPath)
    );

    const kpspPath = `children/${activeChildId}/milestone_checks`;
    const unsubKpsp = onSnapshot(
      query(collection(db, kpspPath), limit(30)),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MilestoneCheck, 'id'>),
        }));
        items.sort((a, b) => b.checked_at.localeCompare(a.checked_at));
        setMilestoneChecks(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, kpspPath)
    );

    const epPath = `children/${activeChildId}/symptom_episodes`;
    const unsubEp = onSnapshot(
      query(collection(db, epPath), limit(30)),
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SymptomEpisode, 'id'>),
        }));
        items.sort((a, b) => b.started_at.localeCompare(a.started_at));
        setEpisodes(items);
        setSelectedEpisodeId((prev) =>
          items.some((e) => e.id === prev) ? prev : items[0]?.id || ''
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, epPath)
    );

    return () => {
      unsubGrowth();
      unsubKpsp();
      unsubEp();
    };
  }, [
    authReady,
    user?.uid,
    activeChildId,
    dummyMutating,
    activeChildIsPendingServerCommit,
  ]);

  const episodeIdsKey = useMemo(
    () =>
      episodes
        .slice(0, 10)
        .map((e) => e.id)
        .sort()
        .join(','),
    [episodes]
  );

  // Subscribe to vital_symptom_logs across recent episodes for complete 1/3/7 day curves
  useEffect(() => {
    if (
      !authReady ||
      !user ||
      !activeChildId ||
      !episodeIdsKey ||
      dummyMutating ||
      activeChildIsPendingServerCommit
    ) {
      return;
    }
    const epIds = episodeIdsKey.split(',').filter(Boolean);
    const unsubs = epIds.map((epId) => {
      const vitalsPath = `children/${activeChildId}/symptom_episodes/${epId}/vital_symptom_logs`;
      return onSnapshot(
        query(collection(db, vitalsPath), limit(60)),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<VitalSymptomLog, 'id'>),
          }));
          setVitalLogsByEpisode((prev) => ({
            ...prev,
            [epId]: items,
          }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, vitalsPath)
      );
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [
    authReady,
    user?.uid,
    activeChildId,
    episodeIdsKey,
    dummyMutating,
    activeChildIsPendingServerCommit,
  ]);

  const handleLogin = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Gagal masuk dengan Google.'
      );
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">
          Menyiapkan SiKecil...
        </div>
      </div>
    );
  }

  // Unauthenticated Welcome & Sign-In Screen
  if (!user && !isDemoMode) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="border-b border-slate-200 bg-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            SiKecil
          </div>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#fitur" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              Kurva KIA
            </a>
            <a href="#fitur" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              Log Demam
            </a>
            <a href="#fitur" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              Foto Buku KIA
            </a>
            <a href="#fitur" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              Gambar &amp; WA
            </a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              onClick={handleEnterDemo}
              className="inline-flex items-center gap-1.5 rounded-lg bg-apricot px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-apricot-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Coba Demo
            </button>
            <button
              type="button"
              onClick={handleLogin}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Masuk dengan Google
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 flex flex-col justify-center">
          {demoNotice && (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 flex items-center justify-between gap-3">
              <span>{demoNotice}</span>
              <button
                type="button"
                onClick={() => setDemoNotice('')}
                className="text-xs font-semibold text-amber-900 hover:underline shrink-0 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
              <div className="text-xs font-semibold text-teal-800">
                Buku KIA Digital · Standar Kemenkes RI &amp; WHO 0–60 Bulan
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 text-balance leading-tight">
                SiKecil - Pemantau Tumbuh Kembang &amp; Kesehatan Si Kecil
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Catat hasil penimbangan anak dari rumah maupun Posyandu, lampirkan foto catatan Buku KIA, pantau pola demam serta tanda bahaya, dan unduh ringkasan suhu &amp; gejala sebagai gambar PNG, PDF, atau bagikan langsung via WhatsApp.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleLogin}
                  className="rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Mulai Pantau dengan Akun Google
                </button>
                <button
                  type="button"
                  onClick={handleEnterDemo}
                  className="inline-flex items-center gap-2 rounded-lg bg-apricot px-5 py-3 text-sm font-semibold text-slate-900 hover:bg-apricot-hover transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  Coba Mode Demo (Data Dummy)
                </button>
                <PWAInstallButton variant="compact" />
              </div>

              <p className="text-xs text-slate-500">
                Mode Demo langsung masuk dengan data contoh lengkap tanpa login Google, dan otomatis di-reset ulang saat keluar atau tidak diakses selama 5 menit.
              </p>

              {isInAppBrowser && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 leading-relaxed">
                  <strong>Tips Masuk Google:</strong> Anda membuka tautan ini dari browser bawaan aplikasi (WhatsApp/Instagram). Jika login pop-up gagal, ketuk menu titik tiga (⋮) di pojok kanan atas lalu pilih <strong>Buka di Chrome / Safari</strong>.
                </div>
              )}

              {authError && (
                <p className="text-xs text-red-700 font-medium">{authError}</p>
              )}
            </div>

            <div className="lg:col-span-6">
              {!heroImgError ? (
                <button
                  type="button"
                  onClick={() => setHeroLightboxOpen(true)}
                  className="block w-full h-full cursor-zoom-in group"
                  title="Klik untuk memperbesar gambar"
                >
                  <img
                    src="/src/assets/images/hero_kia_family_1796908316596.jpg"
                    alt="Ibu dan balita bersama catatan Buku KIA"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full min-h-[300px] max-h-[420px] rounded-2xl object-cover border border-slate-200 group-hover:opacity-95 transition-opacity"
                  />
                </button>
              ) : (
                <div className="w-full h-full min-h-[300px] rounded-2xl border border-slate-200 bg-gradient-to-br from-teal-50 to-slate-100 flex items-center justify-center p-8 text-center">
                  <div className="text-base font-bold text-slate-800">
                    SiKecil — Buku KIA Digital &amp; Pemantau Kesehatan Anak
                  </div>
                </div>
              )}
            </div>
          </div>

          <ImageLightbox
            src={heroLightboxOpen ? '/src/assets/images/hero_kia_family_1796908316596.jpg' : null}
            caption="SiKecil — Buku KIA Digital & Pemantau Kesehatan Anak"
            onClose={() => setHeroLightboxOpen(false)}
          />

          <section
            id="fitur"
            className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 border-t border-slate-200 pt-10"
          >
            {[
              {
                title: 'Kurva 0–60 Bulan (L/P)',
                desc: 'Z-Score BB/U & PB/TB-U otomatis sesuai jenis kelamin dan tanggal pengukuran masa lalu.',
              },
              {
                title: 'Arsip Foto Buku KIA',
                desc: 'Lampirkan foto halaman penimbangan Posyandu langsung bersama catatan ukuran anak.',
              },
              {
                title: 'Pantau Suhu & Red Flags',
                desc: 'Catat suhu, dosis obat, napas, BAK/BAB, foto klinis, dan peringatan tanda bahaya.',
              },
              {
                title: 'Gambar WA & Laporan PDF',
                desc: 'Buat gambar kurva suhu 1/3/7 hari untuk dikirim via WhatsApp, PDF cetak, dan berbagi profil keluarga.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200 bg-white p-5"
              >
                <h2 className="text-sm font-bold text-slate-900">{item.title}</h2>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </section>
        </main>
        <OfflineIndicator />
      </div>
    );
  }

  const effectiveUid = isDemoMode ? DEMO_USER_UID : user?.uid || '';
  const isAppOwner = !isDemoMode && isAppOwnerEmail(user?.email);
  const accessCheckReady =
    isDemoMode || (accessConfigLoaded && inviteCheckLoaded && sharedChildrenLoaded);
  const hasAppAccess =
    isDemoMode ||
    isAppOwner ||
    generalAccessMode === 'anyone_with_link' ||
    myInviteStatus === 'active' ||
    sharedChildren.length > 0;

  if (
    !isDemoMode &&
    (firestoreOfflineError ||
      firestoreOfflineDetected ||
      (!accessCheckReady && accessCheckTimedOut))
  ) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-xl border border-amber-200 bg-white p-7 space-y-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-amber-50 p-2.5 text-amber-700 shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900">
                Database Firestore Belum Terhubung
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                {firestoreOfflineError ||
                  `Aplikasi tidak dapat terhubung ke database Firestore "(default)" pada proyek ${FIREBASE_PROJECT_ID}.`}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1.5 leading-relaxed">
            <div className="font-semibold text-slate-900">
              Cara mengaktifkan database di Firebase Console:
            </div>
            <div>
              1. Buka Firebase Console untuk proyek{' '}
              <span className="font-mono font-semibold">{FIREBASE_PROJECT_ID}</span>.
            </div>
            <div>
              2. Pilih menu <strong>Build → Firestore Database</strong> lalu klik{' '}
              <strong>Create database</strong> (gunakan database{' '}
              <span className="font-mono">(default)</span>).
            </div>
            <div>
              3. Buka tab <strong>Rules</strong>, tempel aturan dari{' '}
              <span className="font-mono">firestore.rules</span>, lalu klik{' '}
              <strong>Publish</strong>.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Coba Hubungkan Ulang
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut(auth);
                handleEnterDemo();
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-apricot px-4 py-2 text-xs sm:text-sm font-semibold text-slate-900 hover:bg-apricot-hover cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Masuk Mode Demo (Data Dummy)
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Keluar Akun
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!accessCheckReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">
          Memeriksa akses aplikasi...
        </div>
      </div>
    );
  }

  if (!hasAppAccess) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-7 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            Akses Aplikasi Terbatas
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Saat ini aplikasi SiKecil diatur ke mode terbatas. Akun{' '}
            <strong className="font-mono text-slate-800 break-all">{user?.email}</strong> belum
            terdaftar di daftar undangan.
          </p>
          <p className="text-xs text-slate-500">
            Minta pemilik aplikasi ({APP_OWNER_EMAIL}) untuk mengundang email Anda lewat menu Pengaturan → Bagikan Akses Aplikasi.
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar &amp; Ganti Akun Google
          </button>
        </div>
      </div>
    );
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const activeAge = activeChild
    ? calculateAgeAtDate(activeChild.birth_date, todayStr)
    : null;
  const latestGrowth =
    [...activeGrowthLogs].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))[0] ||
    null;

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'statistics', label: 'Statistik', icon: BarChart3 },
    { id: 'growth', label: 'Tumbuh Kembang', icon: LineChart },
    { id: 'nutrition', label: 'Gizi & Imunisasi', icon: Utensils },
    { id: 'symptoms', label: 'Suhu & Gejala', icon: Thermometer },
    { id: 'settings', label: 'Pengaturan', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Sidebar Navigation (Desktop) */}
      <aside className="hidden md:flex md:w-64 md:flex-col border-r border-slate-200 bg-white shrink-0">
        <div className="px-5 py-4 border-b border-slate-100">
          <div className="text-lg font-extrabold tracking-tight text-teal-800">
            SiKecil
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Pemantau Kesehatan Si Kecil
          </div>
        </div>

        {/* Multi-child Switcher */}
        <div className="p-4 border-b border-slate-100 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Profil Anak ({childrenList.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setEditingChild(null);
                setChildModalOpen(true);
              }}
              className="text-xs font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah
            </button>
          </div>
          {childrenList.length > 0 && (
            <div className="space-y-1.5">
              {childrenList.map((c) => {
                const isActive = c.id === activeChild?.id;
                return (
                  <div key={c.id} className="flex items-stretch gap-1">
                    <button
                      type="button"
                      onClick={() => setActiveChildId(c.id)}
                      className={`flex-1 min-w-0 text-left rounded-lg border px-3 py-2 text-xs transition-colors cursor-pointer ${
                        isActive
                          ? 'border-teal-700 bg-teal-50 text-teal-950 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="truncate">{c.full_name}</div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {c.gender === 'L' ? 'Laki-laki' : 'Perempuan'} · {c.birth_date}
                      </div>
                    </button>
                    {c.parent_id === effectiveUid && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingChild(c);
                          setChildModalOpen(true);
                        }}
                        title={`Edit profil ${c.full_name}`}
                        aria-label={`Edit profil ${c.full_name}`}
                        className="rounded-lg border border-slate-200 bg-white px-2 text-slate-500 hover:bg-slate-50 hover:text-teal-700 shrink-0 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Workspace Navigation */}
        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="text-xs text-slate-500 truncate">
            {isDemoMode
              ? 'Mode Demo (Data Sementara)'
              : user?.displayName || user?.email}
          </div>
          {isDemoMode ? (
            <button
              type="button"
              onClick={() => handleExitDemo()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar Mode Demo
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar Akun
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Compact 1-2 lines on mobile) */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-3.5 sm:px-6 py-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {childrenList.length > 1 ? (
                <div className="md:hidden min-w-0 flex-1 max-w-[175px]">
                  <select
                    aria-label="Pilih Profil Anak"
                    value={activeChild?.id || ''}
                    onChange={(e) => setActiveChildId(e.target.value)}
                    className="w-full h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-bold text-slate-900 focus:border-teal-600 focus:outline-none truncate"
                  >
                    {childrenList.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name} ({c.gender})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div
                className={`text-sm font-bold text-slate-900 truncate ${
                  childrenList.length > 1 ? 'hidden md:block' : ''
                }`}
              >
                {activeChild
                  ? `${activeChild.full_name} · ${activeAge?.label || ''}`
                  : 'SiKecil'}
              </div>
              {activeChild && activeChild.parent_id === effectiveUid && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingChild(activeChild);
                    setChildModalOpen(true);
                  }}
                  title="Edit profil anak"
                  aria-label="Edit profil anak"
                  className="inline-flex items-center justify-center gap-1 h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-teal-800 shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingChild(null);
                  setChildModalOpen(true);
                }}
                title="Tambah Profil Anak"
                aria-label="Tambah Profil Anak"
                className="inline-flex items-center justify-center gap-1 h-8 px-2.5 rounded-lg bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tambah Anak</span>
                <span className="sm:hidden">Anak</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              title="Panduan Penggunaan"
              aria-label="Panduan Penggunaan"
              className={`inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'guide'
                  ? 'border-teal-700 bg-teal-50 text-teal-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">Panduan</span>
            </button>
          </div>

          {activeChild && (
            <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
              <span className="sm:hidden">
                {activeAge?.label || ''}
                {latestGrowth
                  ? ` · BB ${latestGrowth.weight_kg} kg · Z ${latestGrowth.z_score_bb_u}`
                  : ` · Lahir ${activeChild.birth_date}`}
              </span>
              <span className="hidden sm:inline">
                {activeChild.gender === 'L' ? 'Laki-laki (L)' : 'Perempuan (P)'} · Lahir {activeChild.birth_date}
                {latestGrowth
                  ? ` · BB ${latestGrowth.weight_kg} kg (Z: ${latestGrowth.z_score_bb_u})`
                  : ''}
              </span>
            </div>
          )}
        </header>

        {/* Viewport Workspace */}
        <main className="flex-1 p-3 sm:p-6 pb-24 md:pb-6 max-w-7xl w-full mx-auto">
          {isDemoMode && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-amber-950">
                <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  <strong>Mode Demo Aktif:</strong> Data dummy otomatis di-reset saat keluar atau tidak aktif 5 menit (
                  <span className="font-mono font-bold tabular-nums">
                    {formatDemoCountdown(demoRemainingSec)}
                  </span>
                  ).
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Data
                </button>
                <button
                  type="button"
                  onClick={() => handleExitDemo()}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Keluar Demo
                </button>
              </div>
            </div>
          )}

          {firestoreErrorBanner && !isDemoMode && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{firestoreErrorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setFirestoreErrorBanner('')}
                className="text-xs font-semibold text-red-800 hover:underline shrink-0 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {!isDemoMode && activeChild && isDummyChildId(activeChild.id) && activeTab !== 'settings' && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-900">
                <strong>Data Dummy Simulasi:</strong> Anda sedang melihat contoh 2 anak (laki-laki 3 tahun &amp; perempuan 4 tahun).
              </div>
              <button
                type="button"
                disabled={dummyMutating}
                onClick={() => setConfirmDeleteDummyBanner(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {dummyMutating ? 'Menghapus...' : 'Hapus Data Dummy'}
              </button>
            </div>
          )}

          {!activeChild && activeTab !== 'settings' && activeTab !== 'guide' ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center max-w-xl mx-auto mt-8 space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <Baby className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                Selamat Datang di SiKecil
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Tambahkan profil anak pertama Anda (nama, tanggal lahir, dan jenis kelamin L/P) atau isi 2 data dummy contoh terlebih dahulu untuk mencoba fitur kurva pertumbuhan Buku KIA, KPSP, log suhu, dan laporan.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setChildModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Profil Anak Pertama
                </button>
                {!isDemoMode ? (
                  <button
                    type="button"
                    disabled={dummyMutating}
                    onClick={() => void handleSeedDummy()}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                  >
                    <Baby className="w-4 h-4 text-amber-700" />
                    {dummyMutating ? 'Membuat Data Dummy...' : 'Isi Data Dummy (2 Anak)'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleResetDemo}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 text-amber-700" />
                    Reset Data Demo
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'statistics' && activeChild && (
                <StatisticsTab
                  child={activeChild}
                  growthLogs={activeGrowthLogs}
                  milestoneChecks={activeMilestoneChecks}
                  episodes={activeEpisodes}
                  vitalLogsByEpisode={activeVitalLogsByEpisode}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}
              {activeTab === 'growth' && activeChild && (
                <GrowthTab
                  child={activeChild}
                  growthLogs={activeGrowthLogs}
                  milestoneChecks={activeMilestoneChecks}
                  demoCallbacks={
                    isDemoMode
                      ? {
                          onSaveGrowth: (log: GrowthLog, isEdit: boolean) => {
                            updateDemoState((prev) => {
                              const current = prev.growthLogsByChild[activeChild.id] || [];
                              const updated = isEdit
                                ? current.map((g) => (g.id === log.id ? log : g))
                                : [...current, log];
                              return {
                                ...prev,
                                growthLogsByChild: {
                                  ...prev.growthLogsByChild,
                                  [activeChild.id]: updated,
                                },
                              };
                            });
                          },
                          onDeleteGrowth: (id: string) => {
                            updateDemoState((prev) => ({
                              ...prev,
                              growthLogsByChild: {
                                ...prev.growthLogsByChild,
                                [activeChild.id]: (
                                  prev.growthLogsByChild[activeChild.id] || []
                                ).filter((g) => g.id !== id),
                              },
                            }));
                          },
                          onSaveKpsp: (check: MilestoneCheck) => {
                            updateDemoState((prev) => ({
                              ...prev,
                              milestonesByChild: {
                                ...prev.milestonesByChild,
                                [activeChild.id]: [
                                  check,
                                  ...(prev.milestonesByChild[activeChild.id] || []),
                                ],
                              },
                            }));
                          },
                        }
                      : undefined
                  }
                />
              )}
              {activeTab === 'nutrition' && activeChild && (
                <NutritionTab
                  child={activeChild}
                  latestGrowth={latestGrowth}
                  demoCallbacks={
                    isDemoMode
                      ? {
                          onUpdateChild: (patch: Partial<ChildProfile>) => {
                            updateDemoState((prev) => ({
                              ...prev,
                              children: prev.children.map((c) =>
                                c.id === activeChild.id ? { ...c, ...patch } : c
                              ),
                            }));
                          },
                        }
                      : undefined
                  }
                />
              )}
              {activeTab === 'symptoms' && activeChild && (
                <SymptomsTab
                  child={activeChild}
                  episodes={activeEpisodes}
                  selectedEpisodeId={selectedEpisodeId}
                  onSelectEpisode={setSelectedEpisodeId}
                  vitalLogs={activeVitalLogsByEpisode[selectedEpisodeId] || []}
                  demoCallbacks={
                    isDemoMode
                      ? {
                          onCreateEpisode: (ep: SymptomEpisode) => {
                            updateDemoState((prev) => ({
                              ...prev,
                              episodesByChild: {
                                ...prev.episodesByChild,
                                [activeChild.id]: [
                                  ep,
                                  ...(prev.episodesByChild[activeChild.id] || []),
                                ],
                              },
                              vitalLogsByEpisode: {
                                ...prev.vitalLogsByEpisode,
                                [ep.id]: [],
                              },
                            }));
                          },
                          onResolveEpisode: (epId: string) => {
                            updateDemoState((prev) => ({
                              ...prev,
                              episodesByChild: {
                                ...prev.episodesByChild,
                                [activeChild.id]: (
                                  prev.episodesByChild[activeChild.id] || []
                                ).map((ep) =>
                                  ep.id === epId
                                    ? {
                                        ...ep,
                                        status: 'resolved',
                                        ended_at: new Date().toISOString().slice(0, 16),
                                      }
                                    : ep
                                ),
                              },
                            }));
                          },
                          onSaveVital: (
                            epId: string,
                            log: VitalSymptomLog,
                            replaceId?: string
                          ) => {
                            updateDemoState((prev) => {
                              const list = prev.vitalLogsByEpisode[epId] || [];
                              const updated = replaceId
                                ? [...list.filter((v) => v.id !== replaceId), log]
                                : [...list, log];
                              return {
                                ...prev,
                                vitalLogsByEpisode: {
                                  ...prev.vitalLogsByEpisode,
                                  [epId]: updated,
                                },
                              };
                            });
                          },
                          onDeleteVital: (epId: string, logId: string) => {
                            updateDemoState((prev) => ({
                              ...prev,
                              vitalLogsByEpisode: {
                                ...prev.vitalLogsByEpisode,
                                [epId]: (prev.vitalLogsByEpisode[epId] || []).filter(
                                  (v) => v.id !== logId
                                ),
                              },
                            }));
                          },
                        }
                      : undefined
                  }
                />
              )}
              {activeTab === 'guide' && (
                <GuideTab onNavigateTab={(tab) => setActiveTab(tab)} />
              )}
              {activeTab === 'settings' && (
                <SettingsView
                  userProfile={userProfile}
                  childrenList={childrenList}
                  activeChild={activeChild}
                  generalAccessMode={generalAccessMode}
                  isDemo={isDemoMode}
                  demoRemainingSec={demoRemainingSec}
                  onResetDemo={handleResetDemo}
                  onExitDemo={() => handleExitDemo()}
                  onLogout={handleLogout}
                  onSeedDummy={handleSeedDummy}
                  onDeleteDummy={handleDeleteDummy}
                />
              )}
            </>
          )}

          {/* Compact summary footer metrics strip when child is active */}
          {activeChild && activeTab !== 'settings' && activeTab !== 'guide' && (
            <div className="mt-8 border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-teal-700" />
                <span>
                  SiKecil · Standar Antropometri Anak Kemenkes RI / WHO 0–60 Bulan
                </span>
              </div>
              <div className="font-mono tabular-nums">
                {activeGrowthLogs.length} catat ukur · {childKpspCount(activeMilestoneChecks)} KPSP · {activeEpisodes.length} riwayat sakit
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white flex items-center"
      >
        {canScrollLeft && (
          <button
            type="button"
            onClick={() =>
              mobileBottomNavRef.current?.scrollBy({
                left: -160,
                behavior: 'smooth',
              })
            }
            aria-label="Geser menu ke kiri"
            className="h-14 px-2 flex items-center justify-center border-r border-slate-100 bg-white text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
        <div
          ref={mobileBottomNavRef}
          onScroll={updateMobileNavScroll}
          className="flex-1 flex items-stretch overflow-x-auto no-scrollbar px-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={(e) => {
                  setActiveTab(item.id);
                  e.currentTarget.scrollIntoView({
                    behavior: 'smooth',
                    inline: 'center',
                    block: 'nearest',
                  });
                }}
                className={`flex flex-col items-center justify-center gap-1 flex-1 min-w-[66px] px-1 py-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-teal-700'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="text-[10.5px] font-medium leading-[1.15] text-center whitespace-normal break-words">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
        {canScrollRight && (
          <button
            type="button"
            onClick={() =>
              mobileBottomNavRef.current?.scrollBy({
                left: 160,
                behavior: 'smooth',
              })
            }
            aria-label="Geser menu ke kanan"
            className="h-14 px-2 flex items-center justify-center border-l border-slate-100 bg-white text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </nav>

      <ChildModal
        isOpen={childModalOpen}
        editingChild={editingChild}
        onClose={() => {
          setChildModalOpen(false);
          setEditingChild(null);
        }}
        onCreated={(id) => setActiveChildId(id)}
        demoCallbacks={
          isDemoMode
            ? {
                onSaveChild: (data: {
                  id?: string;
                  full_name: string;
                  birth_date: string;
                  gender: Gender;
                  blood_type: BloodType;
                  allergies: string[];
                }) => {
                  const targetId = data.id || `demo_child_${Date.now()}`;
                  updateDemoState((prev) => {
                    if (data.id) {
                      return {
                        ...prev,
                        children: prev.children.map((c) =>
                          c.id === data.id
                            ? {
                                ...c,
                                full_name: data.full_name,
                                birth_date: data.birth_date,
                                gender: data.gender,
                                blood_type: data.blood_type,
                                allergies: data.allergies,
                              }
                            : c
                        ),
                      };
                    }
                    const newChild: ChildProfile = {
                      id: targetId,
                      parent_id: DEMO_USER_UID,
                      shared_emails: [],
                      full_name: data.full_name,
                      birth_date: data.birth_date,
                      gender: data.gender,
                      blood_type: data.blood_type,
                      allergies: data.allergies,
                      immunization_notes: [],
                    };
                    return {
                      ...prev,
                      children: [...prev.children, newChild],
                    };
                  });
                  return targetId;
                },
              }
            : undefined
        }
      />
      <ConfirmDialog
        open={confirmDeleteDummyBanner}
        title="Hapus Seluruh Data Dummy?"
        message="Kedua profil contoh (Rafka Pratama & Nayla Putri) beserta seluruh riwayat tumbuh kembang dan catatan suhunya akan dihapus bersih."
        confirmLabel="Ya, Hapus Data Dummy"
        loading={dummyMutating}
        onConfirm={async () => {
          await handleDeleteDummy();
          setConfirmDeleteDummyBanner(false);
        }}
        onCancel={() => setConfirmDeleteDummyBanner(false)}
      />
      <OfflineIndicator />
    </div>
  );
}

function childKpspCount(checks: MilestoneCheck[]) {
  return checks.length;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
