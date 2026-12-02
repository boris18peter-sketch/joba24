import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Link } from 'react-router-dom';
import { Loader2, LifeBuoy } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { format, isToday, isYesterday } from 'date-fns';
import { useLanguage } from '@/lib/LanguageContext';
import { chatMessagePreview } from '@/lib/chatPreview';
import { threadCounterpart } from '@/lib/chatThread';
import ConversationRow from '@/components/chat/ConversationRow';
import { useUserProfiles } from '@/hooks/useUserProfiles';
import { useBrandIdentity } from '@/components/BrandIdentity';
import { workerTasksQuery, myPublishedTasksQuery, myApplicationsQuery } from '@/lib/queries';

const ACTIVE_STATUSES = ['TAKEN', 'APPROVED_PENDING_DEPARTURE', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'];

// Messages are read in chunks of tasks so every conversation gets its own
// headroom. A single flat limit could hide a conversation behind newer traffic
// elsewhere; a per-chunk limit scales with how many tasks the user has.
const CHUNK_SIZE = 8;
const PER_CHUNK = 150;

/**
 * One conversation per (task, other person) — never per task.
 * A task owner talking to two applicants gets two rows; each applicant gets
 * their own row with the owner and never shares a thread with the other.
 */
function buildConversations(messages, tasks, myId) {
  const taskById = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const map = {};

  const touch = (taskId, otherId) => {
    const task = taskById[taskId];
    if (!task || !otherId || otherId === myId) return null;
    const key = `${taskId}::${otherId}`;
    if (!map[key]) map[key] = { key, task, otherId, lastMsg: null, unread: 0, otherName: '' };
    return map[key];
  };

  messages.forEach((m) => {
    const task = taskById[m.task_id];
    if (!task) return;
    const otherId = m.thread_key
      ? threadCounterpart(m.thread_key, myId)
      : (myId === task.client_id ? task.worker_id : task.client_id);
    const conv = touch(m.task_id, otherId);
    if (!conv) return;
    if (!conv.lastMsg || new Date(m.created_date) > new Date(conv.lastMsg.created_date)) conv.lastMsg = m;
    if (m.sender_id === conv.otherId && m.sender_name) conv.otherName = m.sender_name;
    if (m.sender_id !== myId && !m.read) conv.unread += 1;
  });

  // An approved pairing with no messages yet still belongs in the inbox.
  tasks.forEach((t) => {
    if (!ACTIVE_STATUSES.includes(t.status)) return;
    touch(t.id, myId === t.client_id ? t.worker_id : t.client_id);
  });

  // Most recent conversation first — by its real last message, falling back to
  // the task's own last update when nothing has been said yet.
  const stamp = (c) => new Date(c.lastMsg?.created_date || c.task.updated_date || 0).getTime();
  return Object.values(map).sort((a, b) => stamp(b) - stamp(a));
}

function supportStamp(date, t) {
  if (!date) return '';
  const d = new Date(date);
  if (isToday(d)) return format(d, 'HH:mm');
  if (isYesterday(d)) return t('chat_yesterday');
  return format(d, 'd/M');
}

export default function ChatInbox() {
  const { t, isRTL } = useLanguage();
  // The official mark, resolved from the Brand — the support conversation is the
  // brand talking, so it wears the logo rather than a generic life-buoy icon.
  const { logoUrl } = useBrandIdentity();
  const { data: me } = useQuery({ queryKey: ['me'], queryFn: () => base44.auth.me() });

  // The ONE canonical lists (see @/lib/queries) — not hand-written copies.
  //
  // Both of these used to re-declare the SHARED keys with a different sort
  // ('-updated_date' instead of '-created_date'). A React Query key has exactly
  // one queryFn, decided by whichever screen mounted first, so the inbox could
  // silently change the ordering of the data the feed and the active-task banner
  // share — and the "reuse" this comment promised never actually happened. The
  // inbox re-sorts by last activity in memory below, so nothing here ever
  // depended on the server's order.
  const { data: workerTasks = [] } = useQuery(workerTasksQuery(me?.id));
  const { data: clientTasks = [] } = useQuery(myPublishedTasksQuery(me?.id));

  // Tasks the worker applied to (but isn't approved yet) — so conversations
  // started before approval still appear in the inbox.
  // Reads the ONE canonical applications list (see @/lib/queries), so this
  // screen and the feed share a single request instead of two caches that could
  // disagree on how much history they held.
  const { data: myApplications = [] } = useQuery(myApplicationsQuery(me?.id));

  const { data: appliedTasks = [] } = useQuery({
    queryKey: ['appliedTasks', me?.id],
    queryFn: async () => {
      if (!myApplications.length) return [];
      const taskIds = [...new Set(myApplications.map(a => a.task_id))];
      return base44.entities.Task.filter({ id: { $in: taskIds } });
    },
    enabled: !!me?.id && myApplications.length > 0,
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });

  // ── EVERY UNREAD MESSAGE GETS ITS ROW ─────────────────────────────────────
  // The task lists above are windows (50 records each). An unread message on a
  // task outside those windows was counted by the chat badge but had no row
  // here — a badge with nothing behind it, and no way to clear it. The tasks
  // behind the member's unread messages are always loaded, so the row and its
  // per-conversation badge always exist.
  const { data: unreadMsgs = [] } = useQuery({
    queryKey: ['unreadChatMessages', me?.id],
    queryFn: () => base44.entities.ChatMessage.filter({ recipient_id: me.id, read: false }, '-created_date', 50),
    enabled: !!me?.id,
    staleTime: 15000,
    refetchOnWindowFocus: false,
  });
  const unreadTaskIds = useMemo(
    () => [...new Set(unreadMsgs.map((m) => m.task_id).filter(Boolean))],
    [unreadMsgs],
  );
  const unreadTaskIdsKey = unreadTaskIds.join(',');
  const { data: unreadTasks = [] } = useQuery({
    queryKey: ['unreadChatTasks', me?.id, unreadTaskIdsKey],
    queryFn: () => base44.entities.Task.filter({ id: { $in: unreadTaskIds } }),
    enabled: !!me?.id && unreadTaskIds.length > 0,
    staleTime: 15000,
    refetchOnWindowFocus: false,
  });

  const { data: supportMsgs = [] } = useQuery({
    queryKey: ['supportMsgs', me?.id],
    queryFn: () => base44.entities.SupportMessage.filter({ user_id: me.id }, '-created_date', 50),
    enabled: !!me?.id,
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });

  // Merge and deduplicate — includes tasks the worker applied to (not yet approved)
  const allTasks = useMemo(() => {
    const map = {};
    [...workerTasks, ...clientTasks, ...appliedTasks, ...unreadTasks].forEach(t => { map[t.id] = t; });
    return Object.values(map).sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date));
  }, [workerTasks, clientTasks, appliedTasks, unreadTasks]);

  const taskIds = useMemo(() => allTasks.map(t => t.id), [allTasks]);
  const taskIdsKey = useMemo(() => [...taskIds].sort().join(','), [taskIds]);

  // One flat message store for the whole inbox; conversations are derived from
  // it. Realtime upserts into the store by id, so a read-receipt updates the
  // unread badge without any extra fetch.
  const [messages, setMessages] = useState([]);
  const storeRef = useRef(new Map());
  const taskIdsRef = useRef(taskIds);
  useEffect(() => { taskIdsRef.current = taskIds; }, [taskIds]);

  const mergeMessages = useCallback((incoming) => {
    if (!incoming?.length) return;
    for (const m of incoming) {
      if (!m?.id) continue;
      const prev = storeRef.current.get(m.id);
      storeRef.current.set(m.id, prev ? { ...prev, ...m } : m);
    }
    setMessages([...storeRef.current.values()]);
  }, []);

  const loadMessages = useCallback(async (ids) => {
    if (!ids.length) return;
    const chunks = [];
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) chunks.push(ids.slice(i, i + CHUNK_SIZE));
    const pages = await Promise.all(
      chunks.map(chunk =>
        base44.entities.ChatMessage
          .filter({ task_id: { $in: chunk } }, '-created_date', PER_CHUNK)
          .catch(() => [])
      )
    );
    mergeMessages(pages.flat());
  }, [mergeMessages]);

  useEffect(() => {
    if (!taskIdsKey) { setMessages([]); return; }
    loadMessages(taskIdsKey.split(','));
  }, [taskIdsKey, loadMessages]);

  // Realtime: creates AND updates (read receipts) — never deletes what we hold.
  useEffect(() => {
    if (!me?.id) return;
    const unsub = base44.entities.ChatMessage.subscribe(event => {
      if (event.type === 'delete') {
        if (storeRef.current.delete(event.id)) setMessages([...storeRef.current.values()]);
        return;
      }
      const m = event.data;
      if (!m?.id) return;
      if (!taskIdsRef.current.includes(m.task_id)) return;
      mergeMessages([m]);
    });
    return unsub;
  }, [me?.id, mergeMessages]);

  // Returning to the app re-reads the latest page so previews catch up.
  useEffect(() => {
    if (!me?.id) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && taskIdsRef.current.length) {
        loadMessages(taskIdsRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [me?.id, loadMessages]);

  const conversations = useMemo(
    () => (me?.id ? buildConversations(messages, allTasks, me.id) : []),
    [messages, allTasks, me?.id],
  );

  // Every counterpart, resolved live — one request for the whole list. The name,
  // the photo and the badge on each row come from here, so a rename or a new
  // verification shows up the next time the inbox is opened.
  const profileOf = useUserProfiles(conversations.map((c) => c.otherId));

  // Opening a conversation clears its badge immediately, without waiting for
  // the server round-trip.
  const markConversationRead = useCallback((conv) => {
    const touched = [];
    storeRef.current.forEach((m, id) => {
      if (m.task_id !== conv.task.id || m.read || m.sender_id === me?.id) return;
      const otherId = m.thread_key ? threadCounterpart(m.thread_key, me.id) : conv.otherId;
      if (otherId !== conv.otherId) return;
      storeRef.current.set(id, { ...m, read: true });
      touched.push(m.id);
      base44.entities.ChatMessage.update(m.id, { read: true }).catch(() => {});
    });
    if (touched.length) setMessages([...storeRef.current.values()]);
  }, [me?.id]);

  // Support chat preview
  const supportUnread = useMemo(() =>
    supportMsgs.filter(m => m.sender_role === 'admin' && !m.read).length,
  [supportMsgs]);
  const lastSupportMsg = supportMsgs[0];

  const isLoading = !me;
  const totalChats = conversations.length + 1; // +1 for support

  return (
    <div className="min-h-screen" style={{ background: 'var(--surface-1)' }} dir={isRTL ? 'rtl' : 'ltr'}>
      <PageHeader title={t('messages')} right={<span style={{ fontSize: 12, color: 'var(--text-3)', fontWeight: 600 }}>{totalChats} {t('chats')}</span>} />

      <div style={{ paddingBottom: 100 }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: 40 }}><Loader2 size={28} className="animate-spin text-primary mx-auto" /></div>
        ) : (
          <>
            {/* ── Support — always pinned at the top ── */}
            <Link to="/support" style={{ textDecoration: 'none' }}>
              <div className="chat-row-in" style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '12px 14px',
                background: 'rgba(26,111,212,0.055)',
                borderBottom: '1px solid var(--border-1)',
              }}>
                <div style={{
                  width: 48, height: 48, borderRadius: '50%', flexShrink: 0,
                  background: '#ffffff', overflow: 'hidden',
                  border: '1px solid var(--border-1)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 2px 8px rgba(15,40,107,0.14)',
                }}>
                  {logoUrl
                    ? <img src={logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    : <LifeBuoy size={22} color="var(--brand-primary)" />}
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                    <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>{t('ci_support')}</span>
                    <span style={{ marginInlineStart: 'auto', fontSize: 11, color: 'var(--text-3)', flexShrink: 0 }}>
                      {supportStamp(lastSupportMsg?.created_date, t)}
                    </span>
                  </div>
                  <div style={{
                    fontSize: 13.5, color: supportUnread > 0 ? 'var(--text-1)' : 'var(--text-2)',
                    fontWeight: supportUnread > 0 ? 600 : 400,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {lastSupportMsg ? chatMessagePreview(lastSupportMsg.content, t) : t('ci_support_available')}
                  </div>
                </div>

                {supportUnread > 0 && (
                  <div className="j-badge-pop" style={{
                    minWidth: 20, height: 20, padding: '0 6px', borderRadius: 999, flexShrink: 0,
                    background: 'linear-gradient(135deg,var(--brand-primary),#3b82f6)', color: '#fff',
                    fontSize: 11, fontWeight: 800,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: '0 2px 8px rgba(26,111,212,0.35)',
                  }}>{supportUnread > 9 ? '9+' : supportUnread}</div>
                )}
              </div>
            </Link>

            {/* ── Task conversations — one row per person ── */}
            {conversations.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '56px 24px' }}>
                <div style={{ fontSize: 34, marginBottom: 10 }}>💬</div>
                <p style={{ fontWeight: 700, color: 'var(--text-1)', margin: 0, fontSize: 15 }}>{t('no_active_conversations')}</p>
                <p style={{ color: 'var(--text-3)', fontSize: 13, marginTop: 6, lineHeight: 1.6 }}>{t('conversations_appear')}</p>
              </div>
            ) : (
              conversations.map((conv, i) => (
                <Link
                  key={conv.key}
                  to={`/chat/${conv.task.id}?with=${conv.otherId}`}
                  style={{ textDecoration: 'none' }}
                  onClick={() => markConversationRead(conv)}
                >
                  <div style={{ borderBottom: i < conversations.length - 1 ? '1px solid var(--border-1)' : 'none' }}>
                    <ConversationRow conv={conv} meId={me.id} t={t} profile={profileOf(conv.otherId)} />
                  </div>
                </Link>
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}