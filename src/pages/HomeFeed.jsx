import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { getCurrentPosition, checkLocationPermission } from '@/lib/nativeGeolocation';
import { showPermissionPopup } from '@/lib/permissionPopup';
// HomeFeed — main dashboard
import { base44 } from '@/api/base44Client';
import { fetchPublicTasks } from '@/lib/publicTasks';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { Search, SlidersHorizontal, X, ChevronDown, ChevronUp, Check, History } from 'lucide-react';
import usePullToRefresh from '@/hooks/usePullToRefresh';
import PullToRefreshIndicator from '@/components/PullToRefreshIndicator';

import TaskCardWithSwipe from '@/components/TaskCardWithSwipe';
import TaskCardSkeleton from '@/components/TaskCardSkeleton';
import EmptySearchState from '@/components/EmptySearchState';
import EmptyFeedState from '@/components/empty/EmptyFeedState';
import FilterSheet from '@/components/FilterSheet';
import InstantMatchPopup from '@/components/InstantMatchPopup';
import StoriesBar from '@/components/StoriesBar';
import ActiveTaskBanner from '@/components/ActiveTaskBanner';
import ScheduleUpcomingCard from '@/components/schedule/ScheduleUpcomingCard';
import { getCategoryLabel } from '@/lib/categories';
import MarketServiceFilter from '@/components/MarketServiceFilter';
import { categoryKeyForTask, categoryMatches } from '@/lib/brand/categoryTree';
import { useBrandCategories } from '@/lib/brand/brandCategories';
import { useBrand } from '@/lib/brand/BrandProvider';
import { useNavigate, useLocation } from 'react-router-dom';
import PublishedTasksEmptyState from '@/components/empty/PublishedTasksEmptyState';
import PublishedTasksHeader from '@/components/myTasks/PublishedTasksHeader';
import WelcomeTutorial from '@/components/WelcomeTutorial';
import SignupGiftModal from '@/components/SignupGiftModal';
import { releaseFirstTaskFlow } from '@/lib/firstTaskFlow';
import { isPublisherContext } from '@/lib/publisherContext';
import { useJobaSettings } from '@/hooks/useJobaSettings';
import {
  myPublishedTasksQuery, workerTasksQuery, myApplicationsQuery,
  openTasksQuery,
  selectActiveWorkerTask, selectActiveClientTask,
} from '@/lib/queries';

import { rankFeedTasks, buildSmartSections, buildBehavioralProfile } from '@/lib/feedRanker';
import HomeBannersCarousel from '@/components/HomeBannersCarousel';
import { useLanguage } from '@/lib/LanguageContext';
import { hasAnnouncedBonus, rememberBonusAnnounced } from '@/lib/bonusAnnouncement';
import { recoverIosSubscriptionCredits } from '@/lib/iosIap';

export default function HomeFeed() {
  const { globalMap: categoryMap } = useBrandCategories();
  const { brandId, isPlatformBrand } = useBrand();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState(() => {
    try {return JSON.parse(localStorage.getItem('joba_searches') || '[]');} catch {return [];}
  });
  const [filters, setFilters] = useState({ minPrice: '', maxPrice: '', time: '', city: '', categories: [], approvalMode: '', sortBy: '', urgency_tag: '', payment_method: '', forYou: false, requires_invoice: false });
  // Keep backward compat: single-category filter reads from categories[0]
  const filterCategory = filters.categories?.[0] || filters.category || '';
  const [activeSection, setActiveSection] = useState('all'); // 'all' | 'nearby' | 'highpay' | 'urgent' | 'new'
  const [showFilters, setShowFilters] = useState(false);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);

  const [userLocation, setUserLocation] = useState(null);
  const [dismissedTasks, setDismissedTasks] = useState(new Set());
  const [newTaskIds, setNewTaskIds] = useState(new Set()); // for live pulse animation
  const [activeTab, setActiveTabRaw] = useState(() =>
    sessionStorage.getItem('homeTabChosen') === '1' ? (sessionStorage.getItem('homeTab') || 'available') : null
  );
  const setActiveTab = (tab) => { sessionStorage.setItem('homeTab', tab); sessionStorage.setItem('homeTabChosen', '1'); setActiveTabRaw(tab); };


  const [myPubTab, setMyPubTab] = useState('active'); // 'active' | 'completed' | 'other'

  // New task highlight — set when navigating back from CreateTask with ?newTaskId=
  const [highlightTaskId, setHighlightTaskId] = useState(() =>
    new URLSearchParams(window.location.search).get('newTaskId') || null
  );
  const [tapHintTaskId, setTapHintTaskId] = useState(null);
  const [showGiftModal, setShowGiftModal] = useState(false);

  const { t, isRTL } = useLanguage();

  const MY_PUB_TABS = [
    { key: 'active',    label: t('active'),    statuses: ['OPEN', 'TAKEN'] },
    { key: 'completed', label: t('completed'), statuses: ['COMPLETED'] },
    { key: 'other',     label: t('archive'),   statuses: ['CANCELLED', 'EXPIRED'] },
  ];
  const queryClient = useQueryClient();

  const { user: me, isAuthenticated } = useAuth();

  // iOS native: credit Apple subscription renewals that haven't been granted
  // yet (each renewal = a new transaction; the backend grants once per
  // renewal, deduped by transaction id). No-op on web and Android.
  useEffect(() => {
    if (!me?.id) return;
    recoverIosSubscriptionCredits().catch(() => {});
  }, [me?.id]);

  // Signup gift celebration — the visual celebration for the signup bonus that
  // AuthContext grants silently at login. Two hard rules:
  //   · AT MOST ONCE — the slot is claimed the moment it is scheduled, under a
  //     per-user key, so a re-render, a balance change or a new session can never
  //     bring it back. (The old code only wrote the flag on close, so an app
  //     closed mid-popup showed it again next session.)
  //   · NEVER AT ZERO — with the signup bonus switched off in the dashboard there
  //     is no gift to celebrate, so the popup does not appear at all.
  const { settings: jobaSettings, isLoading: settingsLoading } = useJobaSettings();
  const giftAmount = (jobaSettings.signup_bonus ?? 0) + (me?.referred_by_agent_code ? (jobaSettings.referral_signup_bonus ?? 0) : 0);
  const giftScheduledRef = useRef(false);
  useEffect(() => {
    if (giftScheduledRef.current) return;
    if (!me?.id) return;
    if (me?.worker_credits == null) return;
    // ── WAIT FOR THE ADMIN'S REAL NUMBERS ──────────────────────────────────
    // Until the settings read lands, useJobaSettings reports the built-in
    // defaults (60), and this effect then celebrated 60 while the live bonus was
    // 25 — the popup promised a number the balance did not contain. The slot is
    // claimed only once the real settings are known.
    if (settingsLoading) return;
    if (giftAmount <= 0) return;
    // Claim the slot now — no cleanup, so a balance change cannot cancel it.
    giftScheduledRef.current = true;
    // PER-USER AND DURABLE. The "already celebrated" marker lives on the user's
    // record, not in this browser's storage: a storage-only flag is lost on a
    // cleared cache, a reinstall or a second device, and the same welcome gift
    // was then announced again on every launch.
    (async () => {
      if (await hasAnnouncedBonus(me.id, 'welcome_gift')) return;
      // ── THE WELCOME CELEBRATION IS FOR A VISITOR WHO CAME TO FIND WORK ─────
      // Joba24 lets one person be both publisher and worker, so this is decided
      // by the CONTEXT the visitor is in — the publish flow they have entered —
      // and never by "has a task". Someone filling in the publish form is on a
      // different journey, and the signup celebration is not part of it.
      //
      // This decides ONE thing: whether the POPUP is shown. Eligibility,
      // balances and the granting of every bonus are untouched.
      //
      // ── AND SUPPRESSING IT MUST NOT BURN IT ────────────────────────────────
      // The one-time "already celebrated" marker used to be written HERE, before
      // the popup appeared — so a publisher's suppressed popup was marked as
      // announced for ever, on every device, and the welcome gift they were owed
      // could never be announced to them again. Suppression now returns WITHOUT
      // touching the marker: this session simply passes, and the celebration is
      // still waiting the next time they browse as a job-seeker.
      if (isPublisherContext()) return;
      setTimeout(() => {
        // Re-checked at the moment of showing: a visitor can open the publish
        // form in the second between scheduling and showing, and the welcome
        // celebration must never land on top of that.
        if (isPublisherContext()) return;
        // The marker is written only NOW — when the popup is genuinely about to
        // appear. Anything that stopped it before this line costs nothing, so a
        // closed app or a fast navigation can no longer swallow the gift.
        rememberBonusAnnounced(me.id, 'welcome_gift');
        setShowGiftModal(true);
      }, 800);
    })();
  }, [me?.id, me?.worker_credits, giftAmount, settingsLoading]);


  // ── My published tasks — the ONE shared list ──────────────────────────────
  // This screen used to run its own query (['myTasks'], limit 20) while the app
  // shell fetched the very same records under ['myPublishedTasks'] (limit 50) —
  // the same rows downloaded twice on every start. It now reads the canonical
  // query from @/lib/queries (identical key AND queryFn, so React Query issues a
  // single request) and applies the Brand scope in memory, which returns exactly
  // what the scoped query did.
  // Joba24 (the platform Brand) is the marketplace-wide surface: it aggregates
  // Tasks from every Brand. Any other Brand shows only its own Tasks — applied
  // in memory below, so the shared list stays a single request.
  const {
    data: allMyPublishedTasks = [],
    isLoading: myTasksLoading,
    isError: myTasksError,
    refetch: refetchMyTasks,
  } = useQuery(myPublishedTasksQuery(me?.id));
  const myTasks = useMemo(
    () => (isPlatformBrand
      ? allMyPublishedTasks
      : allMyPublishedTasks.filter(t => !t.origin_brand_id || t.origin_brand_id === brandId)),
    [allMyPublishedTasks, isPlatformBrand, brandId]
  );

  // A failed request may only ever REPLACE the screen when there is nothing to
  // show. A failed background refresh leaves the tasks already on screen — and
  // the empty state — exactly where they are.
  const myTasksLoadFailed = myTasksError && myTasks.length === 0;

  // ── Active tasks are DERIVED, never fetched ───────────────────────────────
  // Both used to be their own one-row query — plus a 30-second poll each — for
  // data already sitting in the two lists above. They are now read straight out
  // of those lists. The ['activeWorkerTask'] / ['activeClientTask'] caches are
  // untouched: the app shell seeds them and the realtime layer keeps them live,
  // so every other consumer of those caches behaves exactly as before.
  const { data: workerTasks = [] } = useQuery(workerTasksQuery(me?.id));
  const activeWorkerTask = useMemo(() => {
    const taken = selectActiveWorkerTask(workerTasks);
    if (!taken) return null;
    // Same Brand scope the query applied.
    return (isPlatformBrand || !taken.origin_brand_id || taken.origin_brand_id === brandId) ? taken : null;
  }, [workerTasks, isPlatformBrand, brandId]);
  const activeClientTask = useMemo(() => selectActiveClientTask(myTasks), [myTasks]);

  // Fetch the approved worker's user record so the owner's ActiveTaskBanner can
  // show a direct-dial phone button (workerUser.phone) right after approval.
  const { data: activeWorkerUser } = useQuery({
    queryKey: ['publicUser', activeClientTask?.worker_id],
    queryFn: async () => { const u = await base44.entities.User.filter({ id: activeClientTask.worker_id }); return u[0] || null; },
    enabled: !!me?.id && !!activeClientTask?.worker_id,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  // Auto-switch default tab — runs once, before the user manually picks a tab.
  // Has open/in-progress published tasks → "משימות שפרסמתי".
  // Otherwise → "כל המשימות" (so users with nothing active land on the feed).
  const didAutoSwitch = useRef(false);
  useEffect(() => {
    if (didAutoSwitch.current || sessionStorage.getItem('homeTabChosen')) return;
    if (myTasksLoading) return; // wait until published tasks are loaded before deciding
    didAutoSwitch.current = true;
    const hasActiveClientTask = myTasks.some(t => t.status === 'OPEN' || t.status === 'TAKEN');
    setActiveTabRaw(hasActiveClientTask ? 'my_published' : 'available');
  }, [myTasks.length, myTasksLoading]);

  // Entering "משימות שפרסמתי" always resets the sub-tab to "פעילות"
  useEffect(() => {
    if (activeTab === 'my_published') setMyPubTab('active');
  }, [activeTab]);

  // activeClientTask is now a dedicated useQuery above (with polling for instant updates)

  // Completion celebration is handled globally by Layout (after rating modal closes)

  // My applications — to show status on feed cards. The canonical list from
  // @/lib/queries, shared with the app shell and the inbox.
  const { data: myApplications = [] } = useQuery(myApplicationsQuery(me?.id));

  // Fetch actual task data for applications (feed cache only has OPEN tasks,
  // so we need this to build an accurate behavioral profile from ALL history)
  const appliedTaskIds = useMemo(
    () => myApplications.map(a => a.task_id).filter(Boolean),
    [myApplications]
  );
  const { data: appliedTasksData = [] } = useQuery({
    queryKey: ['appliedTasksData', me?.id],
    queryFn: () => fetchPublicTasks({ mode: 'byIds', taskIds: appliedTaskIds }),
    enabled: !!me?.id && appliedTaskIds.length > 0,
    staleTime: 300000,
    refetchOnWindowFocus: false,
  });

  // The marketplace feed — ONE shared definition for the feed, the map and the
  // daily goal (see @/lib/queries). It used to live under three different keys.
  const { data: tasks = [], isLoading } = useQuery(openTasksQuery());

  // Force refetch when auth state changes (e.g. user logs in) — only on actual login transition
  const prevAuthRef = useRef(null);
  useEffect(() => {
    if (prevAuthRef.current === false && isAuthenticated === true) {
      queryClient.invalidateQueries({ queryKey: ['allTasks'] });
    }
    if (isAuthenticated !== null) prevAuthRef.current = isAuthenticated;
  }, [isAuthenticated]);

  // Re-establish WebSocket subscriptions when app returns to foreground
  // (iOS/Android aggressively kill WS connections when backgrounded)
  const [wsTick, setWsTick] = useState(0);
  useEffect(() => {
    const handler = () => { if (document.visibilityState === 'visible') setWsTick(t => t + 1); };
    document.addEventListener('visibilitychange', handler);
    window.addEventListener('focus', handler);
    return () => {
      document.removeEventListener('visibilitychange', handler);
      window.removeEventListener('focus', handler);
    };
  }, []);

  // ── Real-time subscriptions ──────────────────────────────────────────────
  useEffect(() => {
    if (!me?.id) return;

    const unsubTask = base44.entities.Task.subscribe((event) => {
      const updatedTask = event.data || {};

      // 1. Update global tasks feed
      queryClient.setQueryData(['allTasks'], (old = []) => {
        // Safety: if cache is empty (not yet loaded), don't touch it — let queryFn handle the initial load
        if (event.type === 'create') {
          if (!updatedTask?.id) return old;
          // The realtime stream is global — a task from another Brand must never
          // enter this feed, even for the moment before a refetch corrects it.
          if (!isPlatformBrand && updatedTask.origin_brand_id && updatedTask.origin_brand_id !== brandId) return old;
          if (old.find((t) => t.id === event.id)) return old;
          // Only show OPEN tasks in feed
          if (updatedTask.status && updatedTask.status !== 'OPEN') return old;
          setNewTaskIds((prev) => new Set([...prev, event.id]));
          setTimeout(() => setNewTaskIds((prev) => {const n = new Set(prev);n.delete(event.id);return n;}), 4000);
          return [updatedTask, ...old];
        }
        if (event.type === 'update') {
          // Only update if we already have this task in cache (don't add unknown tasks)
          if (!old.find((t) => t.id === event.id)) return old;
          return old.map((t) => t.id === event.id ? { ...t, ...updatedTask } : t);
        }
        if (event.type === 'delete') {
          return old.filter((t) => t.id !== event.id);
        }
        return old;
      });

      // 2a. Keep myTasksPage in sync (MyTasks page cache)
      queryClient.setQueryData(['myTasksPage', me.id], (old = []) => {
        if (!old) return old;
        if (event.type === 'create') {
          if (updatedTask.client_id !== me.id) return old;
          if (!isPlatformBrand && updatedTask.origin_brand_id && updatedTask.origin_brand_id !== brandId) return old;
          if (old.find((t) => t.id === event.id)) return old;
          return [updatedTask, ...old];
        }
        if (event.type === 'update') return old.map((t) => t.id === event.id ? { ...t, ...updatedTask } : t);
        if (event.type === 'delete') return old.filter((t) => t.id !== event.id);
        return old;
      });

      // 3. The ['myPublishedTasks'], ['activeWorkerTask'] and ['activeClientTask']
      // caches are NOT patched here any more. The shared realtime layer
      // (useRealtimeSync, mounted by the app shell) already owns all three, so
      // this handler was doing the same work a second time for every event —
      // and its ['myTasks'] copy was a whole second cache of the same records.
      // What is left here is genuinely this screen's own concern: the global
      // feed, the My Tasks page cache, and the applicants arrays.
    });

    // Live application updates — sync immediately on create/update/delete
    const unsubApp = base44.entities.TaskApplication.subscribe((event) => {
      const appData = event.data || {};
      const isMyApp = appData.worker_id === me.id;

      if (isMyApp) {
        if (event.type === 'create') {
          queryClient.setQueryData(['myApplicationsFeed', me.id], (old = []) => {
            // Remove any optimistic/duplicate entry for this task, then add real record
            const filtered = old.filter(a =>
              !(a.task_id === appData.task_id && a.worker_id === me.id)
            );
            return [...filtered, appData];
          });
          queryClient.setQueryData(['myApp', appData.task_id, me.id], appData);
        }
        if (event.type === 'update') {
          queryClient.setQueryData(['myApplicationsFeed', me.id], (old = []) =>
            old.map(a => a.id === event.id ? { ...a, ...appData } : a)
          );
          // If cancelled/rejected, clear myApp so apply button re-appears
          if (appData.status === 'cancelled' || appData.status === 'rejected') {
            queryClient.setQueryData(['myApp', appData.task_id, me.id], null);
          } else {
            queryClient.setQueryData(['myApp', appData.task_id, me.id], (old) =>
              old?.id === event.id ? { ...old, ...appData } : old
            );
          }
        }
        if (event.type === 'delete') {
          queryClient.setQueryData(['myApplicationsFeed', me.id], (old = []) =>
            old.filter(a => a.id !== event.id)
          );
          queryClient.setQueryData(['myApp', appData.task_id, me.id], (old) =>
            old?.id === event.id ? null : old
          );
        }
        // Data already updated via setQueryData above — no extra network call needed
      }

      // Always update applicants array for both my tasks and all tasks (for live button color change)
      {
        const updateApplicantsGlobal = (old = []) => {
          if (!Array.isArray(old)) return old;
          if (event.type === 'create') {
            return old.map(t => {
              if (t.id !== appData.task_id) return t;
              const existing = t.applicants || [];
              const filtered = existing.filter(a => a.worker_id !== appData.worker_id);
              return { ...t, applicants: [...filtered, { worker_id: appData.worker_id, worker_name: appData.worker_name }] };
            });
          }
          if (event.type === 'update' && (appData.status === 'cancelled' || appData.status === 'rejected' || appData.status === 'declined')) {
            return old.map(t => t.id === appData.task_id
              ? { ...t, applicants: (t.applicants || []).filter(a => a.worker_id !== appData.worker_id) }
              : t
            );
          }
          return old;
        };
        queryClient.setQueryData(['myPublishedTasks', me.id], (old) => updateApplicantsGlobal(old || []));
        queryClient.setQueryData(['allTasks'], (old) => updateApplicantsGlobal(old || []));
      }

      // If it's an application for one of MY published tasks — sync the applicants panel
      // Read from cache (not closed-over myTasks) to always use the live task list
      {
        const liveMyTasks = queryClient.getQueryData(['myPublishedTasks', me.id]) || [];
        const isForMyTaskLive = appData.task_id && liveMyTasks.some(t => t.id === appData.task_id);
        if (isForMyTaskLive) {
          // Use setQueryData instead of invalidate to avoid extra API calls
          queryClient.setQueryData(['applications', appData.task_id], (old = []) => {
            if (!old) return old;
            if (event.type === 'create') return old.find(a => a.id === appData.id) ? old : [...old, appData];
            if (event.type === 'update') return old.map(a => a.id === appData.id ? { ...a, ...appData } : a);
            if (event.type === 'delete') return old.filter(a => a.id !== appData.id);
            return old;
          });
          // applicants array already updated by the global handler above
        }
      }
    });

    return () => {unsubTask();unsubApp();};
  }, [me?.id, queryClient, wsTick, brandId, isPlatformBrand]);

  // ── A BLOCKED LOCATION IS EXPLAINED, NOT SILENT ───────────────────────────
  // This is the app's first location request, and it had no error path at all:
  // when the device refused, every distance and every "near me" simply stayed
  // blank with nothing to explain it. A refusal (code 1) now raises the shared
  // permission sheet, whose retry runs this same request again.
  // ── LOCATION IS NEVER ASKED FOR AT STARTUP ───────────────────────────────
  // The feed used to request the position the moment it mounted, so every
  // visitor met the OS location dialog — or, once it had been refused, the
  // "location blocked" sheet — before they had asked the app for anything. The
  // feed orders itself without a position; only distances and the "nearby"
  // section need one.
  //
  // A position is collected in exactly two ways now:
  //   · silently, when the permission is ALREADY granted (no dialog can appear);
  //   · on the visitor's own request — the empty feed's "הפעילו מיקום" button —
  //     and only then is a refusal explained, because only then did they ask.
  const [locationPermission, setLocationPermission] = useState('prompt');
  const gotPositionRef = useRef(false);

  const locate = useCallback(({ interactive = false } = {}) => new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(false); return; }
    getCurrentPosition(
      (pos) => {
        gotPositionRef.current = true;
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocationPermission('granted');
        resolve(true);
      },
      (err) => {
        if (err?.code === 1) {
          setLocationPermission('denied');
          if (interactive) {
            showPermissionPopup({
              kind: 'location',
              mode: 'denied',
              onRetry: () => locate({ interactive: true }),
            });
          }
        }
        resolve(false);
      },
    );
  }), []);

  // Re-read the device's answer on every return to the app: a permission can be
  // changed in the phone's settings while the app is in the background.
  useEffect(() => {
    let alive = true;
    const sync = async () => {
      const state = await checkLocationPermission();
      if (!alive) return;
      if (state !== 'granted') {
        setLocationPermission(state === 'denied' ? 'denied' : 'prompt');
        return;
      }
      setLocationPermission('granted');
      if (!gotPositionRef.current) locate();
    };
    sync();
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [locate]);

  // Auto price bump is handled server-side by the "Auto Bump Task Prices" scheduled
  // automation (every 5 minutes) — see base44/functions/autoBumpTaskPrices. WebSocket
  // events propagate the updated price to all clients and caches in real time.

  // How many tasks are on offer AT ALL — the search and every filter ignored.
  // This is the question that decides which empty screen is honest: telling a
  // visitor to clear a filter they never set is worse than saying nothing.
  const availableTaskCount = useMemo(
    () => tasks.filter(t => t.status === 'OPEN' && !dismissedTasks.has(t.id)).length,
    [tasks, dismissedTasks],
  );

  const resetFeedFilters = useCallback(() => {
    setSearch('');
    setFilters({ minPrice: '', maxPrice: '', time: '', city: '', categories: [], approvalMode: '', sortBy: '', urgency_tag: '', payment_method: '', forYou: false, requires_invoice: false });
  }, []);

  // ── Smart Ranking Engine ──────────────────────────────────────────────────
  // Build worker profile for category matching
  // ── WHAT THIS USER ACTUALLY DOES ─────────────────────────────────────────
  // The history below is the WORKER's, so it must come from workerTasks — the
  // tasks this user was hired for. It used to read myTasks, which is the list of
  // tasks the user PUBLISHED as a client: a person who posts jobs would have
  // their own postings counted as their trade, and a person who only ever works
  // (never posts) contributed no history at all. The strongest personalisation
  // signal in the feed was therefore reading the wrong list.
  const workerProfile = useMemo(() => {
    const categoryHistory = {};
    (workerTasks || []).filter(t => t.status === 'COMPLETED').forEach(t => {
      if (t.category) categoryHistory[t.category] = (categoryHistory[t.category] || 0) + 1;
    });
    return {
      preferredCategories: me?.preferred_categories || [],
      preferredCities: me?.preferred_cities || [],
      categoryHistory,
      // The taxonomy, so a chosen TRADE still matches the exact service a task
      // asks for ("אינסטלציה" → "לתקן נזילה").
      globalMap: categoryMap,
    };
  }, [workerTasks, me?.preferred_categories, me?.preferred_cities, categoryMap]);

  // Build behavioral profile from applications + completed tasks
  // Uses fetched task data (appliedTasksData) instead of feed cache,
  // so completed/taken tasks still contribute to the learned profile.
  const behavioralProfile = useMemo(() => {
    // Same correction as workerProfile above: a COMPLETED task the user worked on
    // lives in workerTasks. Reading myTasks and requiring `worker_id === me.id`
    // inside the user's own PUBLISHED list could never match, so this list was
    // always empty and the learned profile was built from applications alone.
    const completedTasks = (workerTasks || []).filter(t => t.status === 'COMPLETED');
    const appliedTaskDetails = myApplications.map(a => {
      const task = appliedTasksData.find(t => t.id === a.task_id);
      return task || { category: null, price: null };
    });
    const profile = buildBehavioralProfile(appliedTaskDetails, completedTasks);
    // Merge user's explicit preferred categories into behavioral profile
    if (me?.preferred_categories?.length > 0) {
      profile.preferredCategories = [...new Set([...(profile.preferredCategories || []), ...me.preferred_categories])];
      profile.catCount = { ...profile.catCount };
      me.preferred_categories.forEach(cat => {
        if (!profile.catCount[cat]) profile.catCount[cat] = 1;
      });
      profile.hasStrongPattern = true;
    }
    profile.globalMap = categoryMap;
    return profile;
  }, [myApplications, workerTasks, appliedTasksData, me?.id, me?.preferred_categories, categoryMap]);

  // Categorize my applications — memoized to avoid recomputing every render
  const { approvedTaskIds, pendingTaskIds } = useMemo(() => {
    const approved = new Set();
    const pending = new Set();
    myApplications.forEach(a => {
      if (a.status === 'approved') approved.add(a.task_id);
      else if (a.status === 'pending') pending.add(a.task_id);
    });
    return { approvedTaskIds: approved, pendingTaskIds: pending };
  }, [myApplications]);

  // Filter: only OPEN tasks, not dismissed, matching search/filters — memoized
  const candidateTasks = useMemo(() => {
    return tasks.filter(t => {
      if (t.status !== 'OPEN') return false;
      if (dismissedTasks.has(t.id)) return false;
      const q = search.toLowerCase().replace('#', '');
      if (search && !(
        t.title?.toLowerCase().includes(q) ||
        t.description?.toLowerCase().includes(q) ||
        t.city?.toLowerCase().includes(q) ||
        t.location_name?.toLowerCase().includes(q) ||
        String(t.price).includes(search.trim()) ||
        t.id?.toLowerCase().includes(q) ||
        t.id?.slice(-8).toLowerCase() === q
      )) return false;
      if (filters.minPrice && t.price < Number(filters.minPrice)) return false;
      if (filters.maxPrice && t.price > Number(filters.maxPrice)) return false;
      if (filters.city && !t.city?.includes(filters.city) && !t.location_name?.includes(filters.city)) return false;
      if (filters.categories?.length > 0 && !filters.categories.some(k => categoryMatches(categoryKeyForTask(t), k, categoryMap))) return false;
      if (filters.approvalMode && t.approval_mode !== filters.approvalMode) return false;
      if (filters.urgency_tag && t.urgency_tag !== filters.urgency_tag) return false;
      if (filters.payment_method && t.payment_method !== filters.payment_method) return false;
      if (filters.requires_invoice && !t.requires_invoice) return false;
      return true;
    });
    // categoryMap belongs here: the category filter below resolves a chosen TRADE
    // against the task's exact service THROUGH this map. It arrives from an async
    // catalogue fetch, so without it the filter was computed once against an
    // empty map — where categoryMatches can only answer "no" — and never
    // recomputed. Picking a category could therefore show an empty feed that
    // stayed empty until something else happened to change.
  }, [tasks, search, filters, dismissedTasks, categoryMap]);

  // Run smart ranking — pass isLoggedIn + behavioralProfile + userPreferredCities
  // userPreferredCities enables location fallback when GPS is unavailable
  const rankedTasks = useMemo(() =>
    rankFeedTasks(candidateTasks, userLocation, workerProfile, {
      isLoggedIn: !!isAuthenticated,
      behavioralProfile,
      userPreferredCities: me?.preferred_cities || [],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [candidateTasks, userLocation?.lat, userLocation?.lng, workerProfile, isAuthenticated, behavioralProfile, me?.preferred_cities]
  );

  // Override sort if user manually picks one
  const sortedByFilter = useMemo(() => {
    if (filters.sortBy === 'newest') return [...rankedTasks].sort((a,b) => new Date(b.created_date) - new Date(a.created_date));
    // The other end of the same date order: the tasks that have been waiting
    // longest, so a publisher's older job is not buried under today's.
    if (filters.sortBy === 'oldest') return [...rankedTasks].sort((a,b) => new Date(a.created_date) - new Date(b.created_date));
    if (filters.sortBy === 'price_desc') return [...rankedTasks].sort((a,b) => b.price - a.price);
    if (filters.sortBy === 'price_asc') return [...rankedTasks].sort((a,b) => a.price - b.price);
    return rankedTasks;
  }, [rankedTasks, filters.sortBy]);

  // Pin approved/pending tasks to top (but NOT own published tasks — those stay in natural rank)
  const sortedTasks = useMemo(() => {
    return [...sortedByFilter].sort((a, b) => {
      const isOwnA = me?.id && a.client_id === me.id;
      const isOwnB = me?.id && b.client_id === me.id;
      const rankA = isOwnA ? 2 : approvedTaskIds.has(a.id) ? 0 : pendingTaskIds.has(a.id) ? 1 : 2;
      const rankB = isOwnB ? 2 : approvedTaskIds.has(b.id) ? 0 : pendingTaskIds.has(b.id) ? 1 : 2;
      return rankA - rankB;
    });
  }, [sortedByFilter, approvedTaskIds, pendingTaskIds, me?.id]);

  // Smart sections (only when not filtering/searching)
  const smartSections = useMemo(() =>
    (!search && !(filters.categories?.length > 0) && !filters.sortBy) ? buildSmartSections(rankedTasks) : null,
    [rankedTasks, search, filters.categories, filters.sortBy]
  );

  // Which tasks to show in the feed based on active section tab + forYou filter
  const displayedTasks = useMemo(() => {
    let base;
    // When any filter/search is active, always use sortedTasks (already filtered)
    const hasActiveFilter = search || (filters.categories?.length > 0) || filters.sortBy || filters.city || filters.minPrice || filters.maxPrice || filters.approvalMode || filters.urgency_tag || filters.payment_method || filters.forYou;
    if (!smartSections || activeSection === 'all' || hasActiveFilter) base = sortedTasks;
    else if (activeSection === 'nearby')  base = smartSections.nearby.length  ? smartSections.nearby  : sortedTasks;
    else if (activeSection === 'highpay') base = smartSections.highPaying.length ? smartSections.highPaying : sortedTasks;
    else if (activeSection === 'urgent')  base = smartSections.urgent.length  ? smartSections.urgent  : sortedTasks;
    else if (activeSection === 'new')     base = smartSections.newTasks.length ? smartSections.newTasks : sortedTasks;
    else base = sortedTasks;
    // Apply forYou filter — only tasks with isForYou badge
    if (filters.forYou && behavioralProfile?.hasStrongPattern) {
      base = base.filter(t => t._badges?.isForYou);
    }
    return base;
  }, [sortedTasks, smartSections, activeSection, filters, search, behavioralProfile]);

  // ── WHY THE CARDS ARE PREPARED ONCE, IN A useMemo ────────────────────────
  // TaskCard is memoized, but the feed handed it `{ ...task, _isFirstCard }` —
  // a BRAND NEW object on every render. A changed prop identity defeats memo, so
  // every card re-rendered whenever anything on this screen changed: a filter, a
  // section tab, a dismissal, a keystroke. Preparing the list once per DATA
  // change instead of once per render is what lets the card's memo actually
  // short-circuit — the single biggest win for feed smoothness.
  //
  // Declared AFTER displayedTasks on purpose: the factory runs during render, so
  // reading displayedTasks before its own declaration would throw.
  const preparedTasks = useMemo(
    () => displayedTasks.map((task, index) => ({ ...task, _isFirstCard: index === 0 })),
    [displayedTasks],
  );

  // The dismiss handler is stable too — an inline arrow here would be a new
  // function on every render and would break the same memo.
  const handleDismissTask = useCallback((taskId) => {
    setDismissedTasks((prev) => new Set([...prev, taskId]));
  }, []);

  // task_status_update is handled centrally by Layout (single broadcaster) — no duplicate here

  // Pull to refresh — refetch main tasks list
  const { refreshing, pullProgress } = usePullToRefresh(async () => {
    await queryClient.refetchQueries({ queryKey: ['allTasks'] });
    if (me?.id) {
      queryClient.invalidateQueries({ queryKey: ['myPublishedTasks', me.id] });
      queryClient.invalidateQueries({ queryKey: ['myApplicationsFeed', me.id] });
    }
  });

  const hasFilters = filters.city || filters.minPrice || filters.maxPrice || filters.approvalMode || filters.sortBy || filters.categories?.length > 0 || filters.payment_method || filters.forYou || filters.requires_invoice;
  const hasSheetFilters = !!(filters.city || filters.minPrice || filters.maxPrice || filters.approvalMode || filters.sortBy || filters.urgency_tag || filters.payment_method || filters.forYou || filters.requires_invoice);

  // Red dot: any OPEN published task has pending applicants
  const hasNewApplicants = useMemo(() =>
    isAuthenticated && myTasks.some(t => t.status === 'OPEN' && (t.applicants?.length ?? 0) > 0),
    [myTasks, isAuthenticated]
  );

  // ── New task highlight: auto-tab + scroll + glow ──────────────────────────
  const location = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const newId = params.get('newTaskId');
    if (newId) {
      setHighlightTaskId(newId);
      setActiveTab('my_published');
      setMyPubTab('active');
      window.history.replaceState({}, '', '/');
    }
  }, [location.search]);

  useEffect(() => {
    if (!highlightTaskId) return;
    const taskInCache = myTasks.find(t => t.id === highlightTaskId);
    if (!taskInCache) {
    if (me?.id) queryClient.invalidateQueries({ queryKey: ['myPublishedTasks', me.id] });
    return;
    }
    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(`task-card-${highlightTaskId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTapHintTaskId(highlightTaskId);
    }, 400);
    const tapClearTimer = setTimeout(() => setTapHintTaskId(null), 2800);
    const glowTimer = setTimeout(() => setHighlightTaskId(null), 5200);
    return () => { clearTimeout(scrollTimer); clearTimeout(tapClearTimer); clearTimeout(glowTimer); };
  }, [highlightTaskId, myTasks.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The first-task intro waits for the highlight to finish ────────────────
  // It used to open the instant the publisher landed on the feed, on top of the
  // glow that is telling them where their task is. It now FOLLOWS that phase:
  // `highlightTaskId` is the very state the glow is driven by, and the glow's own
  // timer is what clears it — so the popup trails the animation instead of racing
  // it, with no arbitrary delay of our own. `releaseFirstTaskFlow` consumes the
  // request, so a re-render, a navigation or a data refresh cannot open it twice.
  const prevHighlightRef = useRef(null);
  useEffect(() => {
    const had = prevHighlightRef.current;
    prevHighlightRef.current = highlightTaskId;
    if (had && !highlightTaskId) releaseFirstTaskFlow();
  }, [highlightTaskId]);

  // Nothing is being highlighted — the visitor reached the feed directly, so the
  // request must not be held back for ever.
  useEffect(() => { if (!highlightTaskId) releaseFirstTaskFlow(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearchSubmit = (val) => {
    if (!val.trim()) return;
    setSearch(val);
    setSearchFocused(false);
    setRecentSearches((prev) => {
      const updated = [val, ...prev.filter((s) => s !== val)].slice(0, 5);
      localStorage.setItem('joba_searches', JSON.stringify(updated));
      return updated;
    });
  };

  // While the default tab hasn't been decided yet (waiting on myTasks to load),
  // show a neutral skeleton instead of "All tasks" so users with active published
  // tasks never see a visible jump from "All tasks" → "My published tasks".
  if (activeTab === null) {
    return (
      <div style={{ background: 'var(--surface-1)', minHeight: '100%' }} dir={isRTL ? 'rtl' : 'ltr'}>
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <TaskCardSkeleton count={4} />
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: 'var(--surface-1)', minHeight: '100%' }} dir={isRTL ? 'rtl' : 'ltr'}>
      <PullToRefreshIndicator refreshing={refreshing} pullProgress={pullProgress} />

      {/* Segmented Control Tabs */}
      {(() => {
        const hasPublished = myTasks.length > 0;
        const myPubLabel = hasPublished ? t('hf_my_published') : t('nav_create_task').replace('+ ', '');
        const hasActiveWorkerTaskForBadge = !!activeWorkerTask;
        const hasActiveClientTaskForBadge = myTasks.some(t => t.status === 'TAKEN' || t.status === 'OPEN');
        // Red dot on "available" tab if worker has an active task there
        const availableDot = isAuthenticated && hasActiveWorkerTaskForBadge;
        // Red dot on "my_published" tab if client has active task or new applicants
        const myPubDot = isAuthenticated && (hasNewApplicants || hasActiveClientTaskForBadge);
        // The history the icon beside the tab opens — and ONLY when there is
        // something in it: an icon into two empty lists is a dead end.
        const historyCount = myTasks.filter(x =>
          x.status === 'COMPLETED' || x.status === 'CANCELLED' || x.status === 'EXPIRED'
        ).length;
        const showHistoryIcon = activeTab === 'my_published' && myPubTab === 'active' && historyCount > 0;
        return (
          <div dir={isRTL ? 'rtl' : 'ltr'} style={{ background: 'var(--brand-card-bg, var(--surface-2))', borderBottom: '1.5px solid var(--border-1)', padding: '6px 16px', position: 'sticky', top: 0, zIndex: 50, height: 50, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 8, marginTop: -1 }}>
            <div style={{ display: 'flex', background: 'var(--surface-3)', borderRadius: 99, padding: 3, flex: 1, minWidth: 0, position: 'relative', height: 38, alignItems: 'center' }}>
              <div style={{ position: 'absolute', top: 3, bottom: 3, width: 'calc(50% - 3px)', ...(isRTL ? { right: activeTab === 'available' ? 3 : 'calc(50%)' } : { left: activeTab === 'available' ? 3 : 'calc(50%)' }), background: 'linear-gradient(135deg,var(--brand-btn-primary-bg, var(--brand-primary)),var(--brand-btn-primary-bg, var(--brand-primary-dark)))', borderRadius: 99, transition: 'all 220ms cubic-bezier(0.16,1,0.3,1)', zIndex: 1, boxShadow: '0 4px 12px rgba(26,111,212,0.25)' }} />
              <button onClick={() => setActiveTab('available')} style={{ flex: 1, background: 'none', border: 'none', fontSize: 13.5, fontWeight: activeTab === 'available' ? 800 : 600, color: activeTab === 'available' ? 'white' : 'var(--text-2)', zIndex: 2, cursor: 'pointer', height: '100%', position: 'relative', transition: 'color 150ms ease' }}>
                {t('all_tasks')}
                {/* ── THE LIVE-TASK MARK ──────────────────────────────────────
                    It used to be an 8px dot at 1.5× pulse on a light surface:
                    at arm's length it read as a dust speck, so the one thing
                    that says "you have a job in progress" was the easiest thing
                    on the screen to miss. It is now clearly a badge — bigger,
                    ringed in white so it stands off the segmented control, with
                    a soft red glow — and it breathes instead of blinking. */}
                {availableDot && activeTab !== 'available' && (
                  <span style={{
                    position: 'absolute', top: '50%', left: 9,
                    transform: 'translateY(-50%)',
                    width: 11, height: 11, borderRadius: '50%',
                    background: '#ef4444',
                    border: '2px solid var(--surface-2, #fff)',
                    boxShadow: '0 0 0 3px rgba(239,68,68,0.28), 0 2px 8px rgba(239,68,68,0.45)',
                    animation: 'pulseRedDot 1.4s ease-in-out infinite',
                  }} />
                )}
              </button>
              <button onClick={() => setActiveTab('my_published')} style={{ flex: 1, background: 'none', border: 'none', fontSize: 13.5, fontWeight: activeTab === 'my_published' ? 800 : 600, color: activeTab === 'my_published' ? 'white' : 'var(--text-2)', zIndex: 2, cursor: 'pointer', height: '100%', position: 'relative', transition: 'color 150ms ease' }}>
                {myPubLabel}
                {myPubDot && activeTab !== 'my_published' && (
                  <span style={{
                    position: 'absolute', top: '50%', left: 9,
                    transform: 'translateY(-50%)',
                    width: 11, height: 11, borderRadius: '50%',
                    background: '#ef4444',
                    border: '2px solid var(--surface-2, #fff)',
                    boxShadow: '0 0 0 3px rgba(239,68,68,0.28), 0 2px 8px rgba(239,68,68,0.45)',
                    animation: 'pulseRedDot 1.4s ease-in-out infinite',
                  }} />
                )}
              </button>
            </div>

            {/* ── ההיסטוריה, צמודה לטאב "משימות שפרסמתי" ────────────────────
                It used to sit inside the screen body, below the list, so reaching
                it meant scrolling past the very screen it belongs to. It now sits
                right beside the tab it is about, and only when there really is a
                completed / archived task to open. The ICON alone: the tab next to
                it already says whose history this is. */}
            {showHistoryIcon && (
              <button
                type="button"
                onClick={() => setMyPubTab('completed')}
                aria-label={t('mypub_history')}
                title={t('mypub_history')}
                style={{
                  flexShrink: 0, width: 36, height: 36, minWidth: 36, minHeight: 36,
                  borderRadius: 12, cursor: 'pointer',
                  /* The ICON alone: a filled, bordered box beside the tab pulled
                     the eye away from the tab it belongs to. */
                  background: 'none', border: 'none', padding: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: 'var(--text-3)',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                <History size={17} strokeWidth={2.2} />
              </button>
            )}
          </div>
        );
      })()}

      {/* Active Task Banner — below segmented control */}
      {activeTab === 'available' && activeWorkerTask && (
        <div style={{ padding: '10px 16px 0' }}>
          <ActiveTaskBanner tasks={[{ ...activeWorkerTask, _roleHint: 'worker' }]} roleHint="worker" extraInfo={{ contactPhone: activeWorkerTask.contactPhone }} />
        </div>
      )}
      {activeTab === 'my_published' && activeClientTask && (
        <div style={{ padding: '10px 16px 0' }}>
          <ActiveTaskBanner tasks={[{ ...activeClientTask, _roleHint: 'client' }]} roleHint="client" extraInfo={{ workerUser: activeWorkerUser }} />
        </div>
      )}

      {/* Upcoming — a small heads-up that something is PLANNED. Deliberately
          separate from the Active Task banner, which is a job in EXECUTION.
          Renders nothing when the Upcoming window is empty. */}
      <ScheduleUpcomingCard />


      <div className="px-4" style={{ paddingTop: 12, paddingBottom: 8 }}>

        {/* ── Available Tasks Tab ────────────────────────────── */}
        {activeTab === 'available' && (
          <>
            {/* Search bar — sticky below tabs */}
            <div style={{ position: 'sticky', top: 49, zIndex: 49, background: 'var(--surface-1)', paddingTop: 12, paddingBottom: 4, marginTop: -12, marginLeft: -16, marginRight: -16, paddingLeft: 16, paddingRight: 16 }}>
            <div style={{ position: 'relative' }}>
              <div style={{
                background: 'var(--brand-card-bg, var(--surface-2))', borderRadius: 14,
                border: `1.5px solid ${searchFocused ? 'var(--brand-primary)' : 'var(--border-1)'}`,
                display: 'flex', alignItems: 'center', gap: 0, minWidth: 0,
                height: 44, boxSizing: 'border-box', overflow: 'hidden',
                transition: 'border-color 0.15s',
                boxShadow: searchFocused ? '0 0 0 3px rgba(26,111,212,0.1)' : 'none',
              }}>
                {/* Search icon + input + category chips */}
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6, paddingRight: 8, paddingLeft: 8, minWidth: 0, overflow: 'hidden' }}>
                  <Search size={14} style={{ color: searchFocused ? 'var(--brand-primary)' : '#b0bec5', flexShrink: 0 }} />
                  <input
                    placeholder={t('search_placeholder')}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearchSubmit(search)}
                    style={{ flex: 1, minWidth: 30, border: 'none', background: 'transparent', fontSize: '16px', fontFamily: 'inherit', outline: 'none', color: 'var(--text-1)', height: 28 }}
                  />
                  {search && (
                    /* Fixed square so the global 44px tap-target rule can't
                       stretch it and push the X off-centre. */
                    <button
                      onClick={() => setSearch('')}
                      aria-label={t('clear_search')}
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                        width: 22, height: 22, minWidth: 'unset', minHeight: 'unset',
                        borderRadius: '50%', display: 'flex', alignItems: 'center',
                        justifyContent: 'center', flexShrink: 0,
                      }}>
                      <X size={14} color="var(--text-3)" />
                    </button>
                  )}
                </div>

                {/* Divider */}
                <div style={{ width: 1, height: 24, background: 'var(--border-1)', flexShrink: 0 }} />

                {/* Category button */}
                <button
                  onClick={() => { if (tasks.some(t => t.status === 'OPEN')) setShowCategoryDropdown(v => !v); }}
                  disabled={!tasks.some(t => t.status === 'OPEN')}
                  style={{
                  display: 'flex', alignItems: 'center', gap: 3,
                  padding: '0 10px', height: '100%',
                  background: filters.categories?.length > 0 ? 'var(--brand-primary-light)' : 'transparent',
                  border: 'none', cursor: tasks.some(t => t.status === 'OPEN') ? 'pointer' : 'not-allowed', flexShrink: 0,
                  fontSize: 12, color: filters.categories?.length > 0 ? 'var(--brand-primary)' : 'var(--text-2)',
                  fontWeight: 600, whiteSpace: 'nowrap',
                  opacity: tasks.some(t => t.status === 'OPEN') ? 1 : 0.4,
                }}>
                  {filters.categories?.length > 0
                    ? <span style={{ background: 'var(--brand-primary)', color: 'white', borderRadius: 5, padding: '1px 6px', fontSize: 11, fontWeight: 800 }}>{filters.categories.length}</span>
                    : null}
                  {t('category')}
                  {showCategoryDropdown ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                </button>

                {/* Divider */}
                <div style={{ width: 1, height: 24, background: 'var(--border-1)', flexShrink: 0 }} />

                {/* Filters button */}
                <button onClick={() => setShowFilters(true)} style={{
                  flexShrink: 0, width: 44, height: '100%',
                  border: 'none', background: hasSheetFilters ? 'var(--brand-primary)' : 'transparent',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer', position: 'relative', transition: 'background 0.15s',
                }}>
                  <SlidersHorizontal size={14} color={hasSheetFilters ? 'white' : 'var(--text-2)'} strokeWidth={1.8} />
                  {hasSheetFilters && <span style={{ position: 'absolute', top: 6, right: 8, width: 7, height: 7, borderRadius: '50%', background: '#ef4444', border: '1.5px solid white' }} />}
                </button>
              </div>

              {/* Selected categories — docked row below the field. Keeping them
                  out of the input stops them from sliding around inside the
                  search bar while typing or scrolling. */}
              {(filters.categories || []).length > 0 && (
                <div className="cat-scroll" style={{ display: 'flex', alignItems: 'center', gap: 6, overflowX: 'auto', scrollbarWidth: 'none', paddingTop: 8 }}>
                  <style>{`.cat-scroll::-webkit-scrollbar{display:none}`}</style>
                  {(filters.categories || []).map(cat => (
                    <span key={cat} style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5, height: 28,
                      padding: '0 6px 0 10px', borderRadius: 999, flexShrink: 0,
                      background: 'linear-gradient(135deg,var(--brand-primary-light),var(--brand-primary-light))',
                      border: '1px solid #93c5fd', fontSize: 12, color: '#1d4ed8',
                      fontWeight: 700, whiteSpace: 'nowrap',
                    }}>
                      {categoryMap[cat]?.label || getCategoryLabel(cat, t)}
                      <button
                        onClick={() => setFilters(f => ({ ...f, categories: (f.categories || []).filter(c => c !== cat) }))}
                        aria-label="remove"
                        style={{
                          width: 18, height: 18, borderRadius: '50%', background: 'var(--brand-primary)',
                          border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center',
                          justifyContent: 'center', color: 'white', padding: 0, flexShrink: 0,
                          minHeight: 'unset', minWidth: 'unset',
                        }}
                      >
                        <X size={10} strokeWidth={3} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {searchFocused && !search && recentSearches.length > 0 && (
                <div style={{ position: 'absolute', top: 38, right: 0, left: 0, background: 'var(--brand-card-bg, var(--surface-2))', borderRadius: 8, border: '1px solid var(--border-1)', boxShadow: '0 6px 16px rgba(0,0,0,0.08)', zIndex: 50, overflow: 'hidden' }}>
                  {recentSearches.map((s, i) => (<button key={i} onClick={() => { setSearch(s); setSearchFocused(false); }} style={{ width: '100%', padding: '5px 10px', background: 'none', border: 'none', textAlign: 'right', fontSize: 11, color: '#475569', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}><Search size={9} color="var(--text-3)" /> {s}</button>))}
                </div>
              )}
              {showCategoryDropdown && (
                <>
                  <div onClick={() => setShowCategoryDropdown(false)} style={{ position: 'fixed', inset: 0, zIndex: 90 }} />
                  <div style={{ position: 'absolute', top: 38, right: 0, left: 0, background: 'var(--brand-card-bg, var(--surface-2))', borderRadius: 10, border: '1px solid var(--border-1)', boxShadow: '0 6px 20px rgba(0,0,0,0.1)', zIndex: 100, maxHeight: 280, overflowY: 'auto' }}>
                    <div style={{ position: 'sticky', top: 0, background: 'var(--brand-card-bg, var(--surface-2))', padding: '8px 10px', borderBottom: '1px solid var(--border-1)', display: 'flex', justifyContent: 'flex-end', zIndex: 5 }}>
                      <button className="j-icon-btn" onClick={() => setShowCategoryDropdown(false)} style={{ height: 32, paddingInline: 14, borderRadius: 16, background: 'linear-gradient(135deg,var(--brand-btn-primary-bg, var(--brand-primary)),var(--brand-btn-primary-bg, var(--brand-primary-dark)))', border: 'none', color: 'white', fontWeight: 800, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, boxShadow: '0 2px 8px rgba(26,111,212,0.3)' }}>
                        <Check size={15} strokeWidth={3} />
                      </button>
                    </div>
                    {(filters.categories?.length > 0) &&                    <button onClick={() => setFilters(f => ({ ...f, categories: [] }))} style={{ width: '100%', padding: '8px 14px', background: 'none', border: 'none', textAlign: 'right', fontSize: 12, color: '#dc2626', cursor: 'pointer', fontWeight: 700 }}>{t('clear_categories')}</button>}
                    <MarketServiceFilter tasks={tasks} selected={filters.categories || []} onChange={categories => setFilters(f => ({ ...f,categories }))} />
                  </div>
                </>
              )}
            </div>

            </div>{/* end sticky search wrapper */}

            {/* Verification + profile-completion banners — rotated side-by-side */}
            {isAuthenticated && me && <HomeBannersCarousel me={me} />}

            {/* Stories Bar — filtered by active category; 'all' shows all stories */}
            <StoriesBar filterCategory={filters.categories?.[0] || null} currentUserId={me?.id} />

            {isLoading ?
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
                <TaskCardSkeleton count={5} />
              </div> :
            displayedTasks.length === 0 ?
              (availableTaskCount > 0
                /* There ARE tasks — the visitor's own search or filters hide them */
                ? <EmptySearchState hasFilters={!!(search || hasFilters)} onReset={resetFeedFilters} />
                /* Nothing is available at all, filters or not */
                : <EmptyFeedState
                    onEnableLocation={() => locate({ interactive: true })}
                  />) :
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
                {preparedTasks.map((task, index) => {
                  const isOwn = !!me?.id && task.client_id === me.id;
                  const myApp = !isOwn ? myApplications.find((a) => a.task_id === task.id && (a.status === 'pending' || a.status === 'approved')) : undefined;
                  const isNew = newTaskIds.has(task.id);
                  return (
                    <div key={task.id} style={{ position: 'relative', animation: isNew ? 'slideInFresh 0.4s ease-out' : `slideInStagger 0.45s ease-out both`, animationDelay: isNew ? undefined : `${Math.min(index, 12) * 50}ms` }}>
                      <TaskCardWithSwipe task={task} myApp={myApp} isMyPublished={isOwn} currentUserId={isAuthenticated ? me?.id : null} workerName={me?.full_name} badges={isOwn ? undefined : task._badges}
                        onDismiss={isOwn ? undefined : handleDismissTask} />
                    </div>
                  );
                })}
              </div>
            }
          </>
        )}

        {/* ── My Published Tasks Tab ───────────────────────────── */}
        {/* ONE compact header replaces the three status tabs. "היסטוריה" opens
            the very same completed / archive views the tabs used to switch to,
            so no status, filter, task or action changed — only how they are
            reached. */}
        {activeTab === 'my_published' && (
          <PublishedTasksHeader
            view={myPubTab === 'active' || myTasks.length === 0 ? 'active' : 'history'}
            historyTab={myPubTab === 'other' ? 'other' : 'completed'}
            counts={{
              completed: myTasks.filter(x => x.status === 'COMPLETED').length,
              archive: myTasks.filter(x => x.status === 'CANCELLED' || x.status === 'EXPIRED').length,
            }}
            onBackToActive={() => setMyPubTab('active')}
            onChangeHistoryTab={setMyPubTab}
          />
        )}

        {/* The screen is decided by the DATA, never by a missing list: while the
            request is still running it shows skeletons, and a failed request
            shows its own message. Only a request that really came back empty
            shows the empty state, so it can never flash up while loading. */}
        {activeTab === 'my_published' && myTasksLoading && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <TaskCardSkeleton count={3} />
          </div>
        )}
        {activeTab === 'my_published' && !myTasksLoading && myTasksLoadFailed && (
          <div style={{ textAlign: 'center', padding: '24px 12px' }}>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, fontWeight: 600, color: 'var(--text-2)' }}>
              {t('mtempty_load_error')}
            </p>
            <button
              type="button"
              onClick={() => refetchMyTasks()}
              style={{
                marginTop: 10, height: 38, minHeight: 'unset', padding: '0 16px',
                borderRadius: 999, border: '1px solid var(--border-1)',
                background: 'var(--surface-2)', color: 'var(--brand-primary)',
                fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              {t('refresh')}
            </button>
          </div>
        )}
        {activeTab === 'my_published' && !myTasksLoading && !myTasksLoadFailed && myTasks.length === 0 && (
          <PublishedTasksEmptyState />
        )}
        {activeTab === 'my_published' && !myTasksLoading && myTasks.length > 0 && (() => {
          const pubTab = MY_PUB_TABS.find(t => t.key === myPubTab);
          const filteredPub = myTasks.filter(t => pubTab?.statuses.includes(t.status));
          return (
            <div>
              {filteredPub.length === 0 && myPubTab === 'active' ? (
                <PublishedTasksEmptyState />
              ) : filteredPub.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 0' }}>
                  <div style={{ fontSize: 40, marginBottom: 10 }}>📭</div>
                  <p style={{ fontWeight: 700, color: 'var(--text-1)', margin: 0 }}>{t('no_tasks')}</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {filteredPub.map((task, index) => {
                    const isHighlighted = highlightTaskId === task.id;
                    const hasTapHint = tapHintTaskId === task.id;
                    return (
                      <div
                        key={task.id}
                        id={`task-card-${task.id}`}
                        style={isHighlighted ? {
                          borderRadius: 18,
                          position: 'relative',
                          animation: hasTapHint
                            ? 'newTaskGlow 2s ease-in-out infinite, tapHintOnce 0.9s 0.3s ease-in-out'
                            : 'newTaskGlow 2s ease-in-out infinite',
                        } : {
                          animation: `slideInStagger 0.45s ease-out both`,
                          animationDelay: `${Math.min(index, 12) * 50}ms`,
                        }}
                      >
                        <TaskCardWithSwipe task={task} isMyPublished={true} currentUserId={me?.id} workerName={me?.full_name} />
                        {hasTapHint && (
                          <div style={{
                            position: 'absolute',
                            top: '50%', left: '50%',
                            pointerEvents: 'none',
                            zIndex: 20,
                            animation: 'fingerTap 1.2s 0.45s ease-in-out forwards',
                            opacity: 0,
                            filter: 'drop-shadow(0 4px 16px rgba(26,111,212,0.5))',
                          }}>
                            <svg width="44" height="44" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <circle cx="22" cy="22" r="20" fill="rgba(26,111,212,0.15)" stroke="rgba(26,111,212,0.4)" strokeWidth="1.5"/>
                              <path d="M22 10 L22 26 M16 20 L22 26 L28 20" stroke="var(--brand-primary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                              <circle cx="22" cy="30" r="2.5" fill="var(--brand-primary)"/>
                            </svg>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

      </div>


      <FilterSheet open={showFilters} onClose={() => setShowFilters(false)} filters={filters} onApply={setFilters} hasForYou={behavioralProfile?.hasStrongPattern} settings={jobaSettings} />



      <InstantMatchPopup userLocation={userLocation} currentUserId={me?.id} activeCategory={filters.categories?.[0] || null} />

      {/* Signup gift celebration — shows once on first app entry (before tutorial) */}
      {showGiftModal && <SignupGiftModal onClose={() => setShowGiftModal(false)} />}

      {/* First-visit welcome tutorial — self-gated by localStorage, no impact on existing flows */}
      <WelcomeTutorial />

      <style>{`
        @keyframes slideInFresh {
          from { opacity: 0; transform: translateY(-10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes slideInStagger {
          from { opacity: 0; transform: translateY(20px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes ping {
          0%, 100% { transform: scale(1); opacity: 0.75; }
          50% { transform: scale(2); opacity: 0; }
        }
        @keyframes pulseRedDot {
          0%, 100% { transform: translateY(-50%) scale(1); opacity: 1; }
          50% { transform: translateY(-50%) scale(1.35); opacity: 0.72; }
        }
        @keyframes newTaskGlow {
          0%, 100% { box-shadow: 0 0 0 2px rgba(26,111,212,0.18), 0 4px 24px rgba(26,111,212,0.08); }
          50% { box-shadow: 0 0 0 4px rgba(26,111,212,0.55), 0 6px 40px rgba(26,111,212,0.32); }
        }
        @keyframes tapHintOnce {
          0%   { transform: scale(1); }
          22%  { transform: scale(0.967); }
          52%  { transform: scale(1.018); }
          78%  { transform: scale(0.995); }
          100% { transform: scale(1); }
        }
        @keyframes fingerTap {
          0%   { opacity: 0; transform: translate(-50%, -50%) scale(0.7); }
          18%  { opacity: 1; transform: translate(-50%, -50%) scale(1); }
          42%  { transform: translate(-50%, -50%) scale(0.82); }
          60%  { transform: translate(-50%, -50%) scale(1); }
          82%  { opacity: 1; }
          100% { opacity: 0; transform: translate(-50%, -50%) scale(0.85); }
        }
      `}</style>
    </div>);

}