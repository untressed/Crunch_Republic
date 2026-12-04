import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { BellRing, Volume2, VolumeX, CheckCircle2, ArrowRight, X, Receipt } from 'lucide-react';

const SocketContext = createContext();

export const useSocket = () => useContext(SocketContext);

const MUTE_STORAGE_KEY = 'cr_order_sound_muted';

// Persistent singleton AudioContext so browser autoplay unlock stays active across alerts
let sharedAudioCtx = null;

const getAudioContext = () => {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioContextClass();
  }
  return sharedAudioCtx;
};

/**
 * Synthesizes a crisp, loud kitchen service bell ringtone (triple harmonic bell strike pattern)
 * designed to be clearly heard across a busy kitchen/counter.
 */
const playKitchenBellTone = async () => {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') {
      return false;
    }

    const playBellStrike = (baseFreq, startTime, duration, volume = 0.28) => {
      // Harmonic partials give a metallic service-bell ring instead of a dull beep
      const partials = [
        { mult: 1, gain: volume },
        { mult: 2, gain: volume * 0.45 },
        { mult: 3.01, gain: volume * 0.2 },
      ];

      partials.forEach(({ mult, gain }) => {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * mult, startTime);

        gainNode.gain.setValueAtTime(0.001, startTime);
        gainNode.gain.linearRampToValueAtTime(gain, startTime + 0.015);
        gainNode.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.02);
      });
    };

    const now = ctx.currentTime;
    // Double ding + bright resolving bell chime (Zomato/POS kitchen alert cadence)
    playBellStrike(880, now, 0.36, 0.26);         // A5
    playBellStrike(880, now + 0.19, 0.36, 0.26);  // A5
    playBellStrike(1174.66, now + 0.40, 0.65, 0.32); // D6
    return true;
  } catch (error) {
    console.error('Kitchen bell audio error:', error);
    return false;
  }
};

/**
 * Softer two-note chime for bill requests / secondary alerts.
 */
const playBillRequestTone = async () => {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') return false;

    const playNote = (freq, start, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.22, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    const now = ctx.currentTime;
    playNote(659.25, now, 0.35);
    playNote(987.77, now + 0.16, 0.45);
    return true;
  } catch {
    return false;
  }
};

const formatOrderChannelLabel = (order) => {
  if (!order) return 'Cafe Order';
  if (order.orderType === 'delivery') return 'Online Delivery';
  if (order.orderType === 'company_delivery') {
    return order.companyName ? `Corporate • ${order.companyName}` : 'Corporate Desk';
  }
  if (order.orderType === 'takeaway') return 'Takeaway QR';
  if (order.orderType === 'counter' || order.source === 'pos_counter') return 'Counter POS';
  return order.tableNumber ? `Dine-In • ${order.tableNumber}` : 'Dine-In';
};

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const { user } = useAuth();

  // Active unacknowledged incoming order alerts (keeps repeating bell until acknowledged)
  const [activeOrderAlerts, setActiveOrderAlerts] = useState([]);
  // General ephemeral notifications (e.g. bill requests or test confirmation)
  const [notifications, setNotifications] = useState([]);

  const [isMuted, setIsMuted] = useState(() => {
    try {
      return localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [soundUnlocked, setSoundUnlocked] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const originalTitleRef = useRef(typeof document !== 'undefined' ? document.title : 'Crunch Republic');
  const isMutedRef = useRef(isMuted);
  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const unlockAudio = useCallback(async () => {
    const ctx = getAudioContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const unlocked = ctx.state === 'running';
      setSoundUnlocked(unlocked);
      return unlocked;
    } catch {
      return false;
    }
  }, []);

  // Automatically unlock Web Audio on first user gesture anywhere in the admin UI
  useEffect(() => {
    const handleGesture = () => {
      unlockAudio();
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    window.addEventListener('touchstart', handleGesture, { passive: true });

    const ctx = getAudioContext();
    if (ctx && ctx.state === 'running') {
      setSoundUnlocked(true);
    }

    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
    };
  }, [unlockAudio]);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
      return result;
    } catch {
      return Notification.permission;
    }
  }, []);

  const showBrowserNotification = useCallback((title, body, tag, onClickPath = '/orders') => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    try {
      const notif = new Notification(title, {
        body,
        icon: '/assets/logo.png',
        badge: '/assets/logo.png',
        tag,
        requireInteraction: true,
        silent: true, // We play our own custom kitchen bell tone
      });
      notif.onclick = () => {
        window.focus();
        notif.close();
        if (onClickPath && window.location.pathname !== onClickPath) {
          window.location.assign(onClickPath);
        }
      };
    } catch (err) {
      console.warn('Browser Notification failed:', err?.message);
    }
  }, []);

  // Initialize Socket.IO connection
  useEffect(() => {
    let newSocket = null;
    const timer = setTimeout(() => {
      const socketUrl = window.location.origin;
      newSocket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        autoConnect: true,
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 2000,
      });
      setSocket(newSocket);
    }, 400);

    return () => {
      clearTimeout(timer);
      if (newSocket) newSocket.disconnect();
    };
  }, []);

  const acknowledgeAlert = useCallback((id) => {
    setActiveOrderAlerts((prev) => prev.filter((item) => item.id !== id && item.orderId !== id));
  }, []);

  const acknowledgeAllAlerts = useCallback(() => {
    setActiveOrderAlerts([]);
  }, []);

  const clearNotification = useCallback((id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  // Join owner room (and auto-rejoin on reconnect) + subscribe to real-time order alerts
  useEffect(() => {
    if (!socket || !user || !user._id) return;

    const joinOwnerRoom = () => {
      socket.emit('join', user._id);
    };

    if (socket.connected) {
      joinOwnerRoom();
    }
    socket.on('connect', joinOwnerRoom);

    const handleNewOrder = async (newOrder) => {
      if (!newOrder || !newOrder._id) return;

      const isSelfPosScreen =
        window.location.pathname === '/pos' &&
        (newOrder.source === 'pos_counter' || newOrder.orderType === 'counter');

      // Avoid blaring a kitchen alarm on the same POS screen that just submitted a walk-in bill
      if (isSelfPosScreen) return;

      const total = Number(newOrder.grandTotal ?? newOrder.subtotal ?? 0);
      const shortId = newOrder._id.slice(-6).toUpperCase();
      const channelLabel = formatOrderChannelLabel(newOrder);
      const itemCount = Array.isArray(newOrder.items)
        ? newOrder.items.reduce((sum, item) => sum + (item.quantity || 1), 0)
        : 0;

      setActiveOrderAlerts((prev) => {
        if (prev.some((a) => a.orderId === newOrder._id)) return prev;
        return [
          {
            id: newOrder._id,
            orderId: newOrder._id,
            shortId,
            title: `New Order #${shortId}`,
            channelLabel,
            customerName: newOrder.customerName || 'Guest',
            customerMobile: newOrder.customerMobile || '',
            total,
            itemCount,
            items: newOrder.items || [],
            tableNumber: newOrder.tableNumber || '',
            createdAt: new Date(),
          },
          ...prev,
        ];
      });

      if (!isMutedRef.current) {
        const played = await playKitchenBellTone();
        if (played) setSoundUnlocked(true);
      }

      showBrowserNotification(
        `🛎️ New Order #${shortId} — ₹${total.toFixed(2)}`,
        `${newOrder.customerName || 'Guest'} • ${channelLabel} (${itemCount} item${itemCount === 1 ? '' : 's'})`,
        `cr-order-${newOrder._id}`,
        '/orders'
      );
    };

    const handleTableBillRequested = async (billData) => {
      if (!billData) return;
      if (!isMutedRef.current) {
        const played = await playBillRequestTone();
        if (played) setSoundUnlocked(true);
      }

      const notifId = `bill-${Date.now()}`;
      const total = Number(billData.grandTotal ?? billData.subtotal ?? 0);
      setNotifications((prev) => [
        {
          id: notifId,
          type: 'bill',
          title: `🧾 Bill Requested — ${billData.tableNumber || 'Table'}`,
          message: `Settlement of ₹${total.toFixed(2)} requested via ${(billData.paymentMethod || 'cash').toUpperCase()}.`,
        },
        ...prev,
      ]);

      showBrowserNotification(
        `🧾 Bill Requested — ${billData.tableNumber || 'Table'}`,
        `Customer requested bill settlement of ₹${total.toFixed(2)}.`,
        `cr-bill-${billData.tableNumber || 'table'}`,
        '/orders'
      );

      setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      }, 9000);
    };

    socket.on('new_order', handleNewOrder);
    socket.on('table_bill_requested', handleTableBillRequested);

    return () => {
      socket.off('connect', joinOwnerRoom);
      socket.off('new_order', handleNewOrder);
      socket.off('table_bill_requested', handleTableBillRequested);
    };
  }, [socket, user, showBrowserNotification]);

  // Repeating kitchen bell ringtone loop while unacknowledged orders exist and audio is unmuted
  useEffect(() => {
    if (activeOrderAlerts.length === 0 || isMuted) {
      document.title = originalTitleRef.current;
      return;
    }

    document.title = `(${activeOrderAlerts.length}) NEW ORDER! — ${originalTitleRef.current}`;

    const intervalId = setInterval(async () => {
      const played = await playKitchenBellTone();
      if (played) setSoundUnlocked(true);
    }, 3500);

    return () => {
      clearInterval(intervalId);
      document.title = originalTitleRef.current;
    };
  }, [activeOrderAlerts.length, isMuted]);

  const toggleMute = useCallback(async () => {
    const nextMuted = !isMutedRef.current;
    setIsMuted(nextMuted);
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, String(nextMuted));
    } catch {
      // ignore storage errors
    }
    if (!nextMuted) {
      await unlockAudio();
    }
  }, [unlockAudio]);

  const triggerTestChime = useCallback(async () => {
    await unlockAudio();
    if (isMutedRef.current) {
      setIsMuted(false);
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, 'false');
      } catch {
        // ignore
      }
    }
    const played = await playKitchenBellTone();
    setSoundUnlocked(played);

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      await requestNotificationPermission();
    }

    showBrowserNotification(
      '🛎️ Order Alert Test — Crunch Republic',
      'Kitchen bell ringtone & live notifications are active!',
      'cr-test-alert',
      '/orders'
    );

    const testId = `test-${Date.now()}`;
    setNotifications((prev) => [
      {
        id: testId,
        type: 'test',
        title: '🔔 Order Alert Tone Tested',
        message: played
          ? 'Kitchen bell sound and live popup notifications are active.'
          : 'Click anywhere in the window once to enable browser audio playback.',
      },
      ...prev,
    ]);
    setTimeout(() => {
      setNotifications((prev) => prev.filter((n) => n.id !== testId));
    }, 5000);
  }, [unlockAudio, requestNotificationPermission, showBrowserNotification]);

  const value = {
    socket,
    notifications,
    activeOrderAlerts,
    isMuted,
    soundUnlocked,
    notificationPermission,
    toggleMute,
    unlockAudio,
    requestNotificationPermission,
    clearNotification,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    triggerTestChime,
  };

  return (
    <SocketContext.Provider value={value}>
      {children}

      {/* Floating Real-Time Order & Kitchen Alert Stack */}
      {user && (activeOrderAlerts.length > 0 || notifications.length > 0) && (
        <div className="fixed bottom-5 right-5 z-[9999] flex flex-col gap-3 max-w-sm w-full px-3 sm:px-0 pointer-events-none">
          {/* Silence All header bar when multiple orders are ringing */}
          {activeOrderAlerts.length > 1 && (
            <div className="pointer-events-auto flex items-center justify-between bg-rose-950 text-white px-4 py-2 rounded-xl border border-rose-500/60 shadow-2xl">
              <span className="text-xs font-extrabold tracking-wide flex items-center gap-2">
                <BellRing className="w-4 h-4 text-amber-400 animate-bounce" />
                {activeOrderAlerts.length} Pending Order Alerts
              </span>
              <button
                onClick={acknowledgeAllAlerts}
                className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors"
              >
                Silence All
              </button>
            </div>
          )}

          {/* Active Repeating New Order Alert Cards */}
          {activeOrderAlerts.map((alert) => (
            <div
              key={alert.id}
              className="pointer-events-auto bg-slate-950 border-2 border-amber-400 text-white p-4 rounded-2xl shadow-2xl flex flex-col gap-2.5 relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-400 via-rose-500 to-amber-400 animate-pulse" />

              <div className="flex items-start justify-between gap-2 pt-1">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                    <BellRing className="w-5 h-5 text-amber-400 animate-bounce" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black uppercase tracking-wider text-amber-400">
                        New Order #{alert.shortId}
                      </span>
                      {!isMuted && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-300 border border-rose-500/40 animate-pulse">
                          RINGING
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-bold text-slate-300 mt-0.5">{alert.channelLabel}</p>
                  </div>
                </div>

                <button
                  onClick={() => acknowledgeAlert(alert.id)}
                  title="Dismiss & stop ringtone"
                  className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{alert.customerName}</p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {alert.itemCount} item{alert.itemCount === 1 ? '' : 's'}
                    {alert.items?.[0]?.name ? ` • ${alert.items[0].name}` : ''}
                    {alert.items?.length > 1 ? ` +${alert.items.length - 1} more` : ''}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-base font-black text-emerald-400">
                    ₹{alert.total.toFixed(2)}
                  </span>
                </div>
              </div>

              {!soundUnlocked && !isMuted && (
                <button
                  onClick={async () => {
                    await unlockAudio();
                    await playKitchenBellTone();
                  }}
                  className="w-full py-1.5 px-3 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-bold flex items-center justify-center gap-1.5 hover:bg-amber-500/30 transition-colors"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Tap here to enable kitchen bell audio
                </button>
              )}

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  onClick={() => acknowledgeAlert(alert.id)}
                  className="flex-1 text-xs font-bold px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors flex items-center justify-center gap-1.5"
                >
                  <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                  Stop Ring
                </button>
                <button
                  onClick={() => {
                    acknowledgeAlert(alert.id);
                    if (window.location.pathname !== '/orders') {
                      window.location.assign('/orders');
                    }
                  }}
                  className="flex-1 text-xs font-extrabold px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center justify-center gap-1.5 shadow-lg"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  View Order
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}

          {/* Secondary Ephemeral Notifications (Bill Requests / Test Chimes) */}
          {notifications.map((notif) => (
            <div
              key={notif.id}
              className="pointer-events-auto bg-slate-900 border border-slate-700 text-white p-3.5 rounded-xl shadow-2xl flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center shrink-0 mt-0.5">
                  <Receipt className="w-4 h-4 text-indigo-300" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white">{notif.title}</p>
                  <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">{notif.message}</p>
                </div>
              </div>
              <button
                onClick={() => clearNotification(notif.id)}
                className="text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </SocketContext.Provider>
  );
};
