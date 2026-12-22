import { useState, useEffect, useRef, useCallback } from 'react';
import { getCurrentPosition } from '@/lib/nativeGeolocation';
import Map, { Marker, Source, Layer, NavigationControl } from 'react-map-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { openTasksQuery } from '@/lib/queries';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTaskSheet } from '@/lib/TaskSheetContext';
import { Navigation, X, MapPin, Clock, Star, ArrowRight, ArrowUp, ArrowUpRight, ArrowUpLeft, RotateCcw, Flag, SlidersHorizontal, ChevronDown, ChevronUp, Check } from 'lucide-react';
import VerifiedBadge from '@/components/VerifiedBadge';
import { haversineKm, formatDistance, formatTravelTime } from '@/lib/distance';
import { getCategoryLabel } from '@/lib/categories';
import MarketServiceFilter from '@/components/MarketServiceFilter';
import { categoryKeyForTask, categoryMatches } from '@/lib/brand/categoryTree';
import { useBrandCategories } from '@/lib/brand/brandCategories';
import { useAuth } from '@/lib/AuthContext';
import { useLanguage } from '@/lib/LanguageContext';
import { useTaskTranslation } from '@/hooks/useTaskTranslation';
import FilterSheet from '@/components/FilterSheet';
import CreditIcon from '@/components/CreditIcon';
import { useJobaSettings } from '@/hooks/useJobaSettings';
import { localizedCategoryLabel } from '@/lib/brand/categoryLabels';
import { useBrand } from '@/lib/brand/BrandProvider';
import { resolveTheme } from '@/lib/brand/themeTokens';

const CENTER = { longitude: 34.7818, latitude: 32.0853 };
// The base map's own place labels follow the UI language — a French user must
// not read Hebrew street names under their own task pins.
const MAP_LANG = { he: 'he', en: 'en', ar: 'ar', es: 'es', fr: 'fr', ru: 'ru', hi: 'hi', fil: 'en', zh: 'zh' };
const mapStyleFor = (lang) => `mapbox://styles/mapbox/standard?language=${MAP_LANG[lang] || 'en'}`;

function formatDist(meters, t) {
  if (meters < 1000) return `${Math.round(meters)}${t('m_short')}`;
  return `${(meters / 1000).toFixed(1)} ${t('km_short')}`;
}

function formatTime(seconds, t) {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}${t('min_short')}`;
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')} ${t('h_short')}`;
}

function getETA(seconds) {
  const d = new Date(Date.now() + seconds * 1000);
  return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
}

function ManeuverArrow({ type, modifier, size = 32 }) {
  const color = 'white';
  if (type === 'arrive') return <Flag size={size} color={color} />;
  if (modifier?.includes('sharp right') || modifier?.includes('right')) return <ArrowUpRight size={size} color={color} />;
  if (modifier?.includes('sharp left') || modifier?.includes('left')) return <ArrowUpLeft size={size} color={color} />;
  if (modifier?.includes('uturn')) return <RotateCcw size={size} color={color} />;
  return <ArrowUp size={size} color={color} />;
}

function NavArrowMarker({ bearing }) {
  return (
    <div style={{
      width: 0, height: 0,
      borderLeft: '14px solid transparent',
      borderRight: '14px solid transparent',
      borderBottom: '28px solid var(--brand-primary)',
      filter: 'drop-shadow(0 4px 12px rgba(26,111,212,0.8))',
      transform: `rotate(${bearing || 0}deg)`,
    }} />
  );
}

function TaskPin({ task, selected, isMyTask }) {
  const color = isMyTask ? '#f59e0b' : 'var(--brand-primary)';
  const colorDark = isMyTask ? '#d97706' : 'var(--brand-primary-dark)';
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'pointer',
      transform: selected ? 'scale(1.35)' : 'scale(1)',
      transition: 'transform 0.25s cubic-bezier(0.34,1.5,0.64,1)',
      filter: selected ? `drop-shadow(0 6px 18px ${color}cc)` : 'drop-shadow(0 2px 8px rgba(0,0,0,0.22))',
    }}>
      <div style={{
        background: selected ? `linear-gradient(135deg,${colorDark},${color})` : color,
        border: selected ? '3px solid white' : '2px solid white',
        borderRadius: 22, padding: '5px 12px',
        fontSize: 13, fontWeight: 900, color: 'white', whiteSpace: 'nowrap',
        boxShadow: selected ? '0 6px 22px rgba(0,0,0,0.3)' : '0 2px 10px rgba(0,0,0,0.18)',
      }}>
        {isMyTask ? '⭐ ' : ''}₪{task.price}
      </div>
      <div style={{ width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', borderTop: `9px solid ${selected ? colorDark : color}`, marginTop: -1 }} />
    </div>
  );
}

function UserDot() {
  return (
    <div style={{ position: 'relative', width: 30, height: 30 }}>
      <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'rgba(59,130,246,0.22)', animation: 'userPulse 2s ease-in-out infinite' }} />
      <div style={{ position: 'absolute', inset: 5, borderRadius: '50%', background: 'var(--brand-primary)', border: '2.5px solid white', boxShadow: '0 2px 12px rgba(59,130,246,0.65)' }} />
      <style>{`@keyframes userPulse{0%,100%{transform:scale(1);opacity:0.5}50%{transform:scale(2.5);opacity:0}}`}</style>
    </div>
  );
}

export default function MapView() {
  const { globalMap: categoryMap } = useBrandCategories();
  const { effective } = useBrand();
  const mapTheme = effective?.theme && Object.keys(effective.theme).length ? resolveTheme(effective.theme) : null;
  const mapRef = useRef(null);
  const seedRef = useRef({});
  const navigate = useNavigate();
  const location = useLocation();
  const { openTaskSheet } = useTaskSheet();
  const { isAuthenticated } = useAuth();
  const { t, lang, isRTL } = useLanguage();

  const [userLocation, setUserLocation] = useState(null);
  const [selectedTask, setSelectedTask] = useState(null);
  const [mounted, setMounted] = useState(false);
  const [mapToken, setMapToken] = useState('');

  // Filters
  const [filters, setFilters] = useState({ minPrice: '', maxPrice: '', time: '', city: '', categories: [], approvalMode: '', sortBy: '', urgency_tag: '', forYou: false });
  const [showFilters, setShowFilters] = useState(false);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);

  // Close the category dropdown immediately when navigating away —
  // otherwise it stays visible during the page-exit animation.
  useEffect(() => { setShowCategoryDropdown(false); }, [location.pathname]);

  // Route & nav state
  const [route, setRoute] = useState(null);
  const [navSteps, setNavSteps] = useState([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [navMode, setNavMode] = useState(false);
  const [navLoading, setNavLoading] = useState(false);
  const [routeMeta, setRouteMeta] = useState(null); // { totalDist (m), totalTime (s) }

  // Auto-translate the selected task bubble to the user's UI language
  const { translatedTask: translatedSelectedTask } = useTaskTranslation(selectedTask);

  // The pinned task's distance — one geometry for the whole interface, so the
  // popup, the feed card and the task sheet always print the same number.
  const popupKm = selectedTask && userLocation
    ? haversineKm(userLocation.lat, userLocation.lng, selectedTask.lat, selectedTask.lng)
    : null;

  const [viewState, setViewState] = useState({
    longitude: CENTER.longitude, latitude: CENTER.latitude,
    zoom: 11, pitch: 30, bearing: 0,
  });

  useEffect(() => {
    base44.functions.invoke('getMapboxToken', {}).then(res => {
      if (res.data?.token) setMapToken(res.data.token);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 300);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (navigator.geolocation) {
      getCurrentPosition(pos => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(loc);
        // Center map on user immediately
        setViewState(v => ({ ...v, longitude: loc.lng, latitude: loc.lat, zoom: 11, pitch: 30 }));
      });
    }
  }, []);

  const { data: me } = useQuery({
    queryKey: ['me'], queryFn: () => base44.auth.me(), enabled: isAuthenticated
  });
  // The SAME marketplace feed the home screen reads (see @/lib/queries) — the map
  // used to download its own full copy under a second key.
  const { data: tasks = [] } = useQuery(openTasksQuery());

  // The task form's own switches, so the filter sheet offers only the questions
  // the form actually asks (see FilterSheet).
  const { settings: jobaSettings } = useJobaSettings();

  // ── "FOR YOU" ON THE MAP ──────────────────────────────────────────────────
  // The map's filter sheet was missing the one filter the feed has. It is the
  // same idea here: the trades the worker chose and the cities they work in.
  // With neither chosen there is nothing to personalise from, so the toggle is
  // not offered at all rather than shown and then doing nothing.
  const forYouCategories = me?.preferred_categories || [];
  const forYouCities = me?.preferred_cities || [];
  const hasForYou = forYouCategories.length > 0 || forYouCities.length > 0;
  const matchesForYou = (t) => {
    if (forYouCategories.length && forYouCategories.some(c => categoryMatches(categoryKeyForTask(t), c, categoryMap))) return true;
    if (forYouCities.length && t.city && forYouCities.includes(t.city)) return true;
    return false;
  };

  const hasSheetFilters = !!(filters.city || filters.minPrice || filters.maxPrice || filters.time || filters.approvalMode || filters.sortBy || filters.urgency_tag || filters.forYou);

  const displayTasks = tasks.filter(t => {
    if (t.status !== 'OPEN') return false;
    if (filters.minPrice && t.price < Number(filters.minPrice)) return false;
    if (filters.maxPrice && t.price > Number(filters.maxPrice)) return false;
    if (filters.time && t.estimated_time !== filters.time) return false;
    if (filters.city && !t.city?.includes(filters.city) && !t.location_name?.includes(filters.city)) return false;
    if (filters.categories?.length > 0 && !filters.categories.some(k => categoryMatches(categoryKeyForTask(t), k, categoryMap))) return false;
    if (filters.approvalMode && t.approval_mode !== filters.approvalMode) return false;
    if (filters.urgency_tag && t.urgency_tag !== filters.urgency_tag) return false;
    if (filters.forYou && !matchesForYou(t)) return false;
    return true;
  }).map(t => {
    const lat = parseFloat(t.lat), lng = parseFloat(t.lng);
    if (isFinite(lat) && isFinite(lng)) return { ...t, lat, lng };
    if (!seedRef.current[t.id]) {
      seedRef.current[t.id] = {
        lat: CENTER.latitude + (Math.random() - 0.5) * 0.06,
        lng: CENTER.longitude + (Math.random() - 0.5) * 0.06,
      };
    }
    return { ...t, ...seedRef.current[t.id] };
  });

  // Fetch Mapbox Directions route
  const fetchRoute = useCallback(async (task) => {
    if (!userLocation || !mapToken) return;
    setNavLoading(true);
    setRoute(null);
    setNavSteps([]);
    setCurrentStep(0);
    setRouteMeta(null);
    try {
      const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${userLocation.lng},${userLocation.lat};${task.lng},${task.lat}?steps=true&overview=full&geometries=geojson&language=he&access_token=${mapToken}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.routes?.length > 0) {
        const r = data.routes[0];
        setRoute({ type: 'Feature', geometry: r.geometry });
        setNavSteps(r.legs[0]?.steps || []);
        setRouteMeta({ totalDist: r.distance, totalTime: r.duration });
      }
    } catch (e) { console.warn('Directions error:', e); }
    setNavLoading(false);
  }, [userLocation, mapToken]);

  // Fetch route when task selected
  useEffect(() => {
    if (selectedTask && userLocation) {
      fetchRoute(selectedTask);
    } else {
      setRoute(null);
      setNavSteps([]);
      setNavMode(false);
      setRouteMeta(null);
    }
  }, [selectedTask?.id]);

  // Helper: haversine distance in km
  const distKm = (lat1, lng1, lat2, lng2) => {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  // Smart fit: focus on closest tasks to user, zoom out only as needed
  const fitToClosestTasks = useCallback((tasks) => {
    const map = mapRef.current?.getMap();
    if (!map || !tasks.length) return;

    // If no user location, fit to all tasks
    if (!userLocation) {
      const lngs = tasks.map(t => t.lng), lats = tasks.map(t => t.lat);
      map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
        padding: { top: 130, bottom: 80, left: 60, right: 60 }, maxZoom: 14, duration: 1200,
      });
      return;
    }

    // Sort tasks by distance from user
    const sorted = [...tasks].sort((a, b) =>
      distKm(userLocation.lat, userLocation.lng, a.lat, a.lng) -
      distKm(userLocation.lat, userLocation.lng, b.lat, b.lng)
    );

    // Pick nearby tasks: all within 2x the closest task's distance, max 10
    const closestDist = distKm(userLocation.lat, userLocation.lng, sorted[0].lat, sorted[0].lng);
    const threshold = Math.max(closestDist * 2.5, 1); // at least 1km radius
    const nearbyTasks = sorted.filter(t => distKm(userLocation.lat, userLocation.lng, t.lat, t.lng) <= threshold).slice(0, 10);

    // Fit bounds to user + nearby tasks
    const points = nearbyTasks.map(t => ({ lat: t.lat, lng: t.lng }));
    points.push(userLocation);

    if (points.length === 1) {
      map.flyTo({ center: [points[0].lng, points[0].lat], zoom: 14, pitch: 40, duration: 1000 });
      return;
    }

    const lngs = points.map(p => p.lng), lats = points.map(p => p.lat);
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
      padding: { top: 130, bottom: 90, left: 60, right: 60 },
      maxZoom: 15,
      minZoom: 9,
      duration: 1300,
      pitch: 30,
    });
  }, [userLocation]);

  // Auto-fit on first load and when tasks/userLocation become available
  const fittedRef = useRef(false);
  useEffect(() => {
    if (!mapRef.current || !displayTasks.length || fittedRef.current) return;
    // Wait until we have userLocation (or a short timeout)
    fittedRef.current = true;
    fitToClosestTasks(displayTasks);
  }, [displayTasks.length, !!mapRef.current, !!userLocation, fitToClosestTasks]);

  // Re-fit when filters change (category, etc.)
  useEffect(() => {
    fittedRef.current = false;
    if (mapRef.current && displayTasks.length) {
      fittedRef.current = true;
      fitToClosestTasks(displayTasks);
    }
  }, [filters]);

  // Fly to task when selected
  useEffect(() => {
    if (!selectedTask || !mapRef.current) return;
    mapRef.current.getMap().flyTo({
      center: [selectedTask.lng, selectedTask.lat],
      zoom: 16, pitch: 62, bearing: 20, duration: 1300,
    });
  }, [selectedTask?.id]);

  const startNav = () => {
    setNavMode(true);
    setCurrentStep(0);
    const map = mapRef.current?.getMap();
    if (!map || !userLocation) return;
    map.flyTo({ center: [userLocation.lng, userLocation.lat], zoom: 17.5, pitch: 75, bearing: 0, duration: 1200 });
  };

  const stopNav = () => {
    setNavMode(false);
    setCurrentStep(0);
    setRoute(null);
    setSelectedTask(null);
    setRouteMeta(null);
    mapRef.current?.getMap()?.easeTo({ pitch: 52, bearing: 0, zoom: 13.5, duration: 900 });
  };

  const step = navSteps[currentStep];
  const nextStep = navSteps[currentStep + 1];
  // Remaining distance/time (approximate: sum from current step onward)
  const remainDist = navSteps.slice(currentStep).reduce((s, st) => s + (st.distance || 0), 0);
  const remainTime = navSteps.slice(currentStep).reduce((s, st) => s + (st.duration || 0), 0);

  return (
    <div data-no-zoom style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }} dir="rtl">
      {/* Map fills everything — header overlays on top */}
      <div style={{ position: 'absolute', inset: 0 }}>
        {mounted && mapToken && (
          <Map
            ref={mapRef}
            {...viewState}
            onMove={e => setViewState(e.viewState)}
            mapboxAccessToken={mapToken}
            mapStyle={mapStyleFor(lang)}
            style={{ width: '100%', height: '100%' }}
            maxPitch={85}
            minZoom={8}
            attributionControl={false}
            onLoad={() => {}}
          >
            {/* Road route */}
            {route && (
              <Source id="route" type="geojson" data={route}>
                <Layer id="route-shadow" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                  paint={{ 'line-color': '#000', 'line-width': 18, 'line-opacity': 0.12, 'line-blur': 4 }} />
                <Layer id="route-casing" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                  paint={{ 'line-color': mapTheme?.primary_dark || '#1255c0', 'line-width': 16, 'line-opacity': 1 }} />
                <Layer id="route-fill" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                  paint={{ 'line-color': mapTheme?.primary || '#4a90ff', 'line-width': 10, 'line-opacity': 1 }} />
                <Layer id="route-highlight" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                  paint={{ 'line-color': mapTheme?.accent || '#a8caff', 'line-width': 3.5, 'line-opacity': 0.85 }} />
              </Source>
            )}

            {/* User location */}
            {userLocation && (
              <Marker longitude={userLocation.lng} latitude={userLocation.lat} anchor="center">
                {navMode ? <NavArrowMarker bearing={viewState.bearing} /> : <UserDot />}
              </Marker>
            )}

            {/* Destination */}
            {navMode && selectedTask && (
              <Marker longitude={selectedTask.lng} latitude={selectedTask.lat} anchor="bottom">
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ background: '#ef4444', border: '3px solid white', borderRadius: '50%', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 3px 14px rgba(239,68,68,0.6)' }}>
                    <Flag size={15} color="white" />
                  </div>
                  <div style={{ width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', borderTop: '9px solid #ef4444', marginTop: -1 }} />
                </div>
              </Marker>
            )}

            {/* Task pins (hidden in nav mode) */}
            {!navMode && displayTasks.map(task => (
              <Marker key={task.id} longitude={task.lng} latitude={task.lat} anchor="bottom"
                onClick={e => { e.originalEvent.stopPropagation(); setSelectedTask(prev => prev?.id === task.id ? null : task); }}>
                <TaskPin task={task} selected={selectedTask?.id === task.id} isMyTask={task.client_id === me?.id} />
              </Marker>
            ))}

            {!navMode && <NavigationControl position="bottom-left" showCompass visualizePitch />}
          </Map>
        )}

        {/* ── Map Header ── */}
        {!navMode && (
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20,
            background: 'var(--header-bg)',
            backdropFilter: 'blur(12px)',
            borderBottom: '1.5px solid var(--border-1)',
            paddingTop: 8,
            paddingBottom: 8,
            paddingLeft: 14,
            paddingRight: 14,
            boxShadow: '0 2px 12px rgba(0,0,0,0.08)',
          }}>
            {/* Row 1: back + title + counter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 40, marginBottom: 8 }}>
              <button onClick={() => navigate(-1)} style={{
                width: 34, height: 34, borderRadius: 10,
                background: 'var(--surface-2)', border: '1.5px solid var(--border-1)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', boxShadow: '0 2px 8px rgba(26,111,212,0.08)', flexShrink: 0,
              }}>
                <ArrowRight size={15} color="var(--brand-primary)" />
              </button>
              <span style={{ fontWeight: 800, fontSize: 16, color: 'var(--brand-header-text, var(--text-1))', flex: 1 }}>{t('nav_map')}</span>
              <span style={{ background: 'var(--brand-primary)', color: 'white', borderRadius: 20, padding: '2px 10px', fontSize: 11, fontWeight: 800 }}>
                {displayTasks.length} {t('open_count')}
              </span>
            </div>

            {/* Row 2: category + filters — identical to HomeFeed */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, position: 'relative' }}>
              {/* Category button */}
              <button
                onClick={() => { if (tasks.some(t => t.status === 'OPEN')) setShowCategoryDropdown(v => !v); }}
                disabled={!tasks.some(t => t.status === 'OPEN')}
                style={{
                  flex: 1, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                  borderRadius: 10, border: `1px solid ${filters.categories?.length > 0 ? '#93c5fd' : '#e8edf5'}`,
                  background: filters.categories?.length > 0 ? 'var(--brand-primary-light)' : 'var(--surface-2)',
                  color: filters.categories?.length > 0 ? 'var(--brand-primary)' : 'var(--text-2)',
                  fontSize: 13, fontWeight: 600, cursor: tasks.some(t => t.status === 'OPEN') ? 'pointer' : 'not-allowed',
                  opacity: tasks.some(t => t.status === 'OPEN') ? 1 : 0.4,
                }}
              >
                {filters.categories?.length > 0
                  ? <span style={{ background: 'var(--brand-primary)', color: 'white', borderRadius: 5, padding: '1px 6px', fontSize: 11, fontWeight: 800 }}>{filters.categories.length}</span>
                  : null}
                {filters.categories?.length === 1 ? localizedCategoryLabel(filters.categories[0], categoryMap[filters.categories[0]], lang, t) : t('category')}
                {showCategoryDropdown ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>

              {/* Filters button */}
              <button
                onClick={() => setShowFilters(true)}
                style={{
                  width: 36, height: 36, borderRadius: 8,
                  border: `0.5px solid ${hasSheetFilters ? '#60a5fa' : '#e8edf5'}`,
                  background: hasSheetFilters ? 'var(--brand-primary)' : 'var(--surface-2)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer', position: 'relative', flexShrink: 0,
                }}
              >
                <SlidersHorizontal size={14} color={hasSheetFilters ? 'white' : 'var(--text-2)'} strokeWidth={1.8} />
                {hasSheetFilters && <span style={{ position: 'absolute', top: -2, right: -2, width: 7, height: 7, borderRadius: '50%', background: '#ef4444', border: '1.5px solid white' }} />}
              </button>

              {/* Category dropdown — multi-select + confirm (וי) button */}
              {showCategoryDropdown && (
                <>
                  <div onClick={() => setShowCategoryDropdown(false)} style={{ position: 'fixed', inset: 0, zIndex: 50 }} />
                  <div style={{
                    position: 'absolute', top: 42, right: 0, left: 0,
                    background: 'var(--card-bg)', borderRadius: 10, border: '1px solid var(--border-1)',
                    boxShadow: '0 6px 20px rgba(0,0,0,0.1)', zIndex: 100,
                    maxHeight: 280, overflowY: 'auto',
                  }}>
                    <div style={{ position: 'sticky', top: 0, background: 'var(--card-bg)', padding: '8px 10px', borderBottom: '1px solid var(--border-1)', display: 'flex', justifyContent: 'flex-end', zIndex: 5 }}>
                      <button className="j-icon-btn" onClick={() => setShowCategoryDropdown(false)} style={{ height: 32, paddingInline: 14, borderRadius: 16, background: 'linear-gradient(135deg,var(--brand-primary),var(--brand-primary-dark))', border: 'none', color: 'white', fontWeight: 800, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, boxShadow: '0 2px 8px rgba(26,111,212,0.3)' }}>
                        <Check size={15} strokeWidth={3} />
                      </button>
                    </div>
                    {(filters.categories?.length > 0) && (
                      <button onClick={() => setFilters(f => ({ ...f, categories: [] }))} style={{ width: '100%', padding: '8px 14px', background: 'none', border: 'none', textAlign: 'right', fontSize: 12, color: '#dc2626', cursor: 'pointer', fontWeight: 700 }}>
                        {t('clear_categories')}
                      </button>
                    )}
                    <MarketServiceFilter tasks={tasks} selected={filters.categories || []} onChange={categories => setFilters(f => ({ ...f,categories }))} />
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        <FilterSheet open={showFilters} onClose={() => setShowFilters(false)} filters={filters} onApply={setFilters} hasForYou={hasForYou} settings={jobaSettings} />

        {/* ════════════════════════════════
             WAZE-STYLE NAV HUD
            ════════════════════════════════ */}
        {navMode && step && (
          <>
            {/* TOP instruction bar */}
            <div style={{
              position: 'absolute', top: 0, left: 0, right: 0, zIndex: 30,
              background: 'linear-gradient(160deg, var(--brand-hero-bg, #0a1a4a) 0%, var(--brand-hero-bg, #1a3a8f) 100%)',
              paddingTop: 'max(18px, calc(env(safe-area-inset-top) + 10px))',
              paddingBottom: 16, paddingLeft: 18, paddingRight: 18,
              boxShadow: '0 6px 30px rgba(10,26,74,0.55)',
            }}>
              {/* Main instruction row */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 12 }}>
                {/* Maneuver box */}
                <div style={{
                  width: 64, height: 64, borderRadius: 18, flexShrink: 0,
                  background: 'rgba(255,255,255,0.15)',
                  border: '2px solid rgba(255,255,255,0.25)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  backdropFilter: 'blur(4px)',
                }}>
                  <ManeuverArrow type={step.maneuver?.type} modifier={step.maneuver?.modifier} size={30} />
                </div>

                {/* Distance + street */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 36, fontWeight: 900, color: 'white', lineHeight: 1, letterSpacing: -1.5, marginBottom: 4 }}>
                    {formatDist(step.distance || 0, t)}
                  </div>
                  <div style={{
                    fontSize: 15, color: 'rgba(255,255,255,0.9)', fontWeight: 600,
                    overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
                  }}>
                    {step.maneuver?.instruction || step.name || ''}
                  </div>
                </div>
              </div>

              {/* Next street row */}
              {nextStep && (
                <div style={{
                  background: 'rgba(255,255,255,0.1)', borderRadius: 12,
                  padding: '9px 14px', display: 'flex', alignItems: 'center', gap: 10,
                  border: '1px solid rgba(255,255,255,0.12)',
                }}>
                  <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <ManeuverArrow type={nextStep.maneuver?.type} modifier={nextStep.maneuver?.modifier} size={15} />
                  </div>
                  <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)', fontWeight: 500 }}>
                    {t('then_label') || 'Then'}: {nextStep.name || nextStep.maneuver?.instruction || (t('continue_straight') || 'Continue straight')}
                  </span>
                  <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)', marginRight: 'auto' }}>
                    {formatDist(nextStep.distance || 0, t)}
                  </span>
                </div>
              )}

              {/* Step nav buttons */}
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                {currentStep < navSteps.length - 1 && (
                  <button onClick={() => setCurrentStep(s => s + 1)} style={{
                    flex: 1, height: 38, borderRadius: 11, background: 'rgba(255,255,255,0.15)',
                    border: '1px solid rgba(255,255,255,0.2)', color: 'white', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  }}>
                    {t('next_instruction') || 'Next ›'}
                  </button>
                )}
                {currentStep > 0 && (
                  <button onClick={() => setCurrentStep(s => s - 1)} style={{
                    height: 38, padding: '0 14px', borderRadius: 11, background: 'rgba(255,255,255,0.1)',
                    border: '1px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.7)', fontSize: 13, cursor: 'pointer',
                  }}>
                    {t('previous_instruction') || '‹ Previous'}
                  </button>
                )}
              </div>
            </div>

            {/* BOTTOM ETA bar — Waze-style */}
            <div style={{
              position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 30,
              background: 'var(--card-bg)',
              borderRadius: '22px 22px 0 0',
              boxShadow: '0 -8px 40px rgba(0,0,0,0.18)',
              paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
              padding: '18px 22px',
              paddingBottom: 'max(22px, env(safe-area-inset-bottom))',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
                {/* ETA */}
                <div style={{ flex: 1, textAlign: 'center', borderRight: '1px solid var(--border-1)' }}>
                  <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--text-1)', letterSpacing: -1 }}>
                    {getETA(remainTime)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 500, marginTop: 1 }}>{t('est_arrival')}</div>
                </div>
                {/* Remaining distance */}
                <div style={{ flex: 1, textAlign: 'center', borderRight: '1px solid var(--border-1)' }}>
                  <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--brand-primary)', letterSpacing: -0.5 }}>
                    {formatDist(remainDist, t)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 500, marginTop: 1 }}>{t('remaining')}</div>
                </div>
                {/* Time */}
                <div style={{ flex: 1, textAlign: 'center', borderRight: '1px solid var(--border-1)' }}>
                  <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-1)', letterSpacing: -0.5 }}>
                    {formatTime(remainTime, t)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 500, marginTop: 1 }}>{t('travel_time')}</div>
                </div>
                {/* Stop */}
                <div style={{ paddingRight: 8 }}>
                  <button onClick={stopNav} style={{
                    width: 52, height: 52, borderRadius: 16,
                    background: '#fef2f2', border: '1.5px solid #fecaca',
                    color: '#dc2626', fontWeight: 900, fontSize: 11, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 2,
                  }}>
                    <X size={18} />
                    {t('stop')}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ── Task selection card ── */}
        {selectedTask && !navMode && (
          <div style={{
            position: 'absolute', bottom: 24, left: 16, right: 16, zIndex: 20,
            // The SAME card the feed uses — surface, radius, border and the
            // title-then-price hierarchy — so a pinned task reads as the task
            // the visitor already knows, only with navigation on it.
            background: 'var(--brand-card-bg, var(--surface-2))', borderRadius: 'var(--r-lg)',
            boxShadow: 'var(--shadow-lg)',
            padding: '14px 14px 12px', border: '1px solid var(--border-1)',
            animation: 'slideUpCard 0.25s cubic-bezier(0.34,1.3,0.64,1)',
          }} dir={isRTL ? 'rtl' : 'ltr'}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
              <h3 style={{ flex: 1, minWidth: 0, fontWeight: 800, color: 'var(--text-1)', fontSize: 16, lineHeight: 1.3, letterSpacing: -0.2, margin: 0, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                {translatedSelectedTask?.title || selectedTask.title}
              </h3>
              <span style={{ fontSize: 23, fontWeight: 900, color: 'var(--text-1)', lineHeight: 1, letterSpacing: -0.6, whiteSpace: 'nowrap', flexShrink: 0 }}>
                ₪{Math.round(selectedTask.price || 0)}
              </span>
              <button onClick={() => setSelectedTask(null)} aria-label="Close" className="j-icon-btn" style={{
                width: 28, height: 28, borderRadius: 9, background: 'var(--surface-3)',
                border: '1px solid var(--border-1)', color: 'var(--text-3)', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
              }}>
                <X size={14} />
              </button>
            </div>

            {/* The card's one facts line — the SAME order as the feed card and
                the task sheet: verification, rating, place, kind of job.
                The distance is NOT repeated here: it has its own box with the
                travel time right below, and printing it twice on one small card
                read as two different figures. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--text-2)', marginBottom: 10 }}>
              {selectedTask.client_verified ? <VerifiedBadge size="sm" /> : null}
              {Number(selectedTask.client_rating) > 0 && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: 'var(--text-2)', fontWeight: 700 }}>
                  <Star size={11} fill="#fbbf24" color="#fbbf24" />
                  {Number(selectedTask.client_rating).toFixed(1)}
                </span>
              )}
              {selectedTask.location_name && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, maxWidth: 160 }}>
                  <MapPin size={11} strokeWidth={2} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{translatedSelectedTask?.location_name || selectedTask.location_name}</span>
                </span>
              )}
              <span style={{ background: 'var(--brand-primary-light)', border: '1px solid var(--border-2)', color: 'var(--brand-primary)', borderRadius: 20, padding: '2px 8px', fontSize: 10.5, fontWeight: 700 }}>
                {localizedCategoryLabel(categoryKeyForTask(selectedTask), categoryMap[categoryKeyForTask(selectedTask)], lang, t)}
              </span>
              {/* ── WHAT IT COSTS TO APPLY ──────────────────────────────────
                  The worker standing on the map had no idea what committing to
                  this task would take from their balance until the apply sheet
                  opened. It is shown here, on the card itself, computed the way
                  the apply sheet and the task sheet compute it (a share of the
                  price, never less than one), so all three always agree. */}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, background: 'var(--surface-3)', border: '1px solid var(--border-1)', color: 'var(--text-1)', borderRadius: 20, padding: '2px 8px', fontSize: 10.5, fontWeight: 800 }}>
                <CreditIcon size={11} />
                {Math.max(1, Math.round((selectedTask.price || 0) * 0.05))}
                <span style={{ fontWeight: 600, color: 'var(--text-2)' }}>{t('credits_to_apply', "ג'ובות להגשה")}</span>
              </span>
            </div>

            {/* Distance and travel time — the SAME figure and the SAME wording
                the card, the sheet and its map bubble show. Both are derived
                from one distance, so they can never disagree; the driving route
                behind "start navigation" still measures the road itself. */}
            {popupKm != null ? (
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <div style={{ flex: 1, background: 'var(--surface-3)', border: '1px solid var(--border-1)', borderRadius: 12, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Navigation size={13} color="var(--text-2)" strokeWidth={2} />
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-1)' }}>{formatDistance(popupKm, t)}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-3)' }}>{t('distance_label')}</div>
                  </div>
                </div>
                <div style={{ flex: 1, background: 'var(--surface-3)', border: '1px solid var(--border-1)', borderRadius: 12, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Clock size={13} color="var(--text-2)" strokeWidth={2} />
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-1)' }}>{formatTravelTime(popupKm, t)}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-3)' }}>{t('travel_time')}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: '#92400e', display: 'flex', alignItems: 'center', gap: 6 }}>
                <MapPin size={13} /> {t('enable_location') || 'Allow location access to see distance and navigate'}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={startNav}
                disabled={navLoading || !route}
                style={{
                  flex: 2, height: 46, borderRadius: 14,
                  background: navLoading || !route ? '#93c5fd' : 'linear-gradient(135deg,var(--brand-hero-bg, #0a1a4a),var(--brand-primary))',
                  border: 'none', color: 'white', fontWeight: 800, fontSize: 14, cursor: navLoading || !route ? 'not-allowed' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                  boxShadow: navLoading || !route ? 'none' : '0 5px 18px rgba(26,111,212,0.45)',
                }}>
                <Navigation size={16} />
                {navLoading ? (t('computing_route')?.replace('...','') || 'Computing') : !route ? (t('no_location_short') || 'No location') : (t('start_nav') || 'Start navigation')}
              </button>
              <button onClick={() => openTaskSheet(selectedTask.id)} style={{
                flex: 1, height: 46, borderRadius: 14, background: 'var(--surface-3)',
                border: '1.5px solid var(--border-1)', color: 'var(--brand-primary)', fontWeight: 800, fontSize: 13, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
              }}>
                {t('details')}
              </button>
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes slideUpCard {
          from { transform: translateY(32px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
      `}</style>
    </div>
  );
}