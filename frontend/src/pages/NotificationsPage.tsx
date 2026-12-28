import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, RefreshCw } from 'lucide-react';
import { apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';
import { EmptyState, LoadingState } from '../components/ui';
import type { NotificationItem, UserProfile } from '../types';

export default function NotificationsPage({ token }: { user: UserProfile; token: string }) {
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchNotifications = useCallback(
    (notify = false) => {
      apiFetch<{ notifications: NotificationItem[] }>('/notifications/', token)
        .then((d) => {
          setItems(d.notifications || []);
          if (notify) showToast('Notifications refreshed', 'info');
        })
        .catch((err: unknown) =>
          showToast(getErrorMessage(err, 'Failed to load notifications'), 'error')
        )
        .finally(() => setLoading(false));
    },
    [token, showToast]
  );

  useEffect(() => {
    fetchNotifications(false);
  }, [fetchNotifications]);

  const markRead = async (id: string) => {
    try {
      await apiFetch(`/notifications/${id}/read`, token, { method: 'PATCH' });
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, status: 'Read' } : n)));
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to mark as read'), 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Notifications</h2>
          <p>Appointment updates, prescription alerts, and system messages.</p>
        </div>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => {
            setLoading(true);
            fetchNotifications(true);
          }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Bell size={17} /> Inbox ({items.length})
          </div>
          <span className="badge badge-teal">
            {items.filter((i) => i.status !== 'Read').length} unread
          </span>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          {loading ? (
            <LoadingState label="Loading notifications..." />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Bell size={22} />}
              title="No notifications yet"
              description="Booking, rescheduling, prescriptions, and claim updates will appear here."
            />
          ) : (
            items.map((n) => {
              const unread = n.status !== 'Read';
              return (
                <div
                  key={n.id}
                  style={{
                    padding: '16px 20px',
                    borderBottom: '1px solid var(--border)',
                    background: unread ? 'var(--teal-50)' : 'var(--white)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 14,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <div
                      className="stat-icon"
                      style={{
                        width: 36,
                        height: 36,
                        background: unread ? 'var(--teal-600)' : 'var(--surface-2)',
                        color: unread ? 'white' : 'var(--muted)',
                      }}
                    >
                      <Bell size={16} />
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="badge badge-navy">{n.type}</span>
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{n.sent_at}</span>
                      </div>
                      <div
                        style={{
                          fontSize: 14,
                          color: 'var(--navy-900)',
                          fontWeight: unread ? 600 : 400,
                          marginTop: 4,
                        }}
                      >
                        {n.message}
                      </div>
                    </div>
                  </div>
                  {unread && (
                    <button className="btn btn-outline btn-sm" onClick={() => markRead(n.id)}>
                      <Check size={13} /> Mark Read
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
