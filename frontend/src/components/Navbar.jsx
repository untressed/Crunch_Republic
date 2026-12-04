import React from 'react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { User, Bell, BellRing, Volume2, VolumeX } from 'lucide-react';

const Navbar = ({ title }) => {
  const { user } = useAuth();
  const {
    activeOrderAlerts,
    isMuted,
    notificationPermission,
    toggleMute,
    triggerTestChime,
    acknowledgeAllAlerts,
    requestNotificationPermission,
  } = useSocket();

  return (
    <header className="h-20 glass-topbar px-4 sm:px-8 flex items-center justify-between z-10 shrink-0 select-none gap-3">
      {/* Title */}
      <div className="flex items-center gap-3 min-w-0">
        <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-800 truncate">
          {title || 'Dashboard'}
        </h1>
      </div>

      {/* Live Order Alert Controls & User Profile */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {user && (
          <>
            {/* Active Ringing Indicator / One-Click Silence */}
            {activeOrderAlerts.length > 0 && (
              <button
                onClick={acknowledgeAllAlerts}
                title="Stop incoming order ringtone"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold shadow-md animate-pulse transition-colors cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5 animate-bounce" />
                <span>{activeOrderAlerts.length} New Order — Silence</span>
              </button>
            )}

            {/* Enable OS/Browser Notifications pill when permission has not been asked yet */}
            {notificationPermission === 'default' && (
              <button
                onClick={requestNotificationPermission}
                title="Enable browser desktop/mobile notifications for new orders"
                className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px] font-bold transition-colors cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Enable Desktop Alerts</span>
              </button>
            )}

            {/* Order Sound Mute / Unmute Toggle */}
            <button
              onClick={toggleMute}
              title={isMuted ? 'Order alert ringtone muted — click to unmute' : 'Order alert ringtone active — click to mute'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                isMuted
                  ? 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Tone ON'}</span>
            </button>

            {/* Test Kitchen Bell Ringtone Button */}
            <button
              onClick={triggerTestChime}
              title="Test kitchen bell sound & order notification"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-bold shadow-sm transition-colors cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 text-brand-600" />
              <span className="hidden lg:inline">Test Bell</span>
            </button>
          </>
        )}

        {/* User profile capsule */}
        {user && (
          <div className="flex items-center gap-3 pl-2 sm:pl-4 border-l border-slate-200/70">
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-bold text-slate-800 leading-tight">{user.name}</span>
              <span className="text-[10px] font-medium text-slate-400 capitalize leading-none mt-0.5">
                Admin
              </span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-500 shadow-sm shrink-0">
              <User className="w-4 h-4" />
            </div>
          </div>
        )}
      </div>
    </header>
  );
};

export default Navbar;
