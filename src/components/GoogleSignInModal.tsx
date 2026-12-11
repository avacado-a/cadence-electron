import { useState } from 'react';
import { ExternalLink, KeyRound, LogOut, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { AuthSessionState } from '../api/cadenceApi';

interface GoogleSignInModalProps {
  isElectron: boolean;
  session: AuthSessionState;
  onElectronGoogleSignIn: () => Promise<{ ok: boolean; error?: string }>;
  onSubmitCookie: (cookie: string) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}

export function GoogleSignInModal({
  isElectron,
  session,
  onElectronGoogleSignIn,
  onSubmitCookie,
  onSignOut,
  onClose,
}: GoogleSignInModalProps) {
  const [cookieInput, setCookieInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showManualCookie, setShowManualCookie] = useState(!isElectron);

  const handleElectronLogin = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const result = await onElectronGoogleSignIn();
      if (!result.ok && result.error) {
        setErrorMsg(result.error);
      } else if (result.ok) {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCookieSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cookieInput.trim()) {
      setErrorMsg('Paste your YouTube Music request Cookie header (must contain SAPISID).');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const result = await onSubmitCookie(cookieInput.trim());
      if (!result.ok) {
        setErrorMsg(result.error || 'Could not verify YouTube Music session.');
      } else {
        setCookieInput('');
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Google and YouTube Music Account Sign In"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#16161D] border border-white/12 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#8C7AFF]/20 border border-[#8C7AFF]/35 flex items-center justify-center">
              <UserCheck className="w-4 h-4 text-[#8C7AFF]" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Google &amp; YouTube Music Account
              </h2>
              <p className="text-xs text-white/55">
                Sync your real playlists, liked songs, and personalized home feed
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Sign In Modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {session.isSignedIn ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3.5 p-4 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                {session.accountAvatar ? (
                  <img
                    src={session.accountAvatar}
                    alt={session.accountName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border border-white/15 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-[#8C7AFF]/30 flex items-center justify-center text-base font-bold text-white shrink-0">
                    {session.accountName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white truncate">
                    {session.accountName}
                  </div>
                  {session.accountHandle && (
                    <div className="text-xs text-white/55 truncate">{session.accountHandle}</div>
                  )}
                  <div className="mt-1 text-xs text-emerald-300">
                    Connected to YouTube Music · Session verified
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-white transition-colors"
                >
                  Done
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await onSignOut();
                    setBusy(false);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-xs font-semibold text-rose-200 transition-colors disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Native Electron Windows Google Sign-In */}
              {isElectron && (
                <div className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.08] space-y-3">
                  <div className="text-sm font-semibold text-white">
                    Native Windows Sign-In
                  </div>
                  <p className="text-xs text-white/60 leading-relaxed">
                    Opens Google&rsquo;s official sign-in window inside Electron and connects
                    directly to your YouTube Music library.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleElectronLogin()}
                    className="w-full py-2.5 px-4 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {busy ? 'Waiting for Google Sign-In...' : 'Sign in with Google'}
                  </button>
                </div>
              )}

              {/* Browser Preview / Cookie Session Connect */}
              <div className="space-y-3">
                {isElectron ? (
                  <button
                    type="button"
                    onClick={() => setShowManualCookie((v) => !v)}
                    className="text-xs font-medium text-[#8C7AFF] hover:underline"
                  >
                    {showManualCookie ? 'Hide manual session connect' : 'Or connect with a YouTube Music session cookie'}
                  </button>
                ) : (
                  <div className="p-3.5 rounded-xl bg-[#8C7AFF]/10 border border-[#8C7AFF]/25 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        Connect your Google / YouTube Music session
                      </span>
                      <a
                        href="https://music.youtube.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#87EDFF] hover:underline whitespace-nowrap shrink-0"
                      >
                        <span>Open YouTube Music</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <p className="text-xs text-white/65 leading-relaxed">
                      In the packaged Windows Electron app, clicking Sign In opens Google directly.
                      Because web browsers block embedded Google login frames, paste your signed-in
                      YouTube Music <code className="font-mono text-white/90">Cookie</code> header
                      below to verify and load your real account.
                    </p>
                  </div>
                )}

                {showManualCookie && (
                  <form onSubmit={(e) => void handleCookieSubmit(e)} className="space-y-3">
                    <div className="text-xs text-white/55 space-y-1">
                      <div className="font-medium text-white/75">How to get your session header:</div>
                      <ol className="list-decimal list-inside space-y-0.5 text-[11px] text-white/55">
                        <li>Sign in at music.youtube.com in a browser tab and open DevTools (F12 → Network).</li>
                        <li>Click any <code className="font-mono text-white/80">browse</code> or <code className="font-mono text-white/80">next</code> request and copy the <code className="font-mono text-white/80">Cookie</code> request header.</li>
                        <li>Paste it below — Cadence verifies your SAPISID against YouTube Music on the server.</li>
                      </ol>
                    </div>

                    <div>
                      <label htmlFor="ytm-cookie-input" className="sr-only">
                        YouTube Music Cookie Header
                      </label>
                      <textarea
                        id="ytm-cookie-input"
                        rows={3}
                        value={cookieInput}
                        onChange={(e) => setCookieInput(e.target.value)}
                        placeholder="SAPISID=...; __Secure-3PAPISID=...; SID=..."
                        className="w-full px-3 py-2 rounded-lg bg-black/45 border border-white/12 text-xs font-mono text-white placeholder:text-white/30 focus:border-[#8C7AFF] focus:outline-none resize-none"
                      />
                    </div>

                    {errorMsg && (
                      <div
                        role="alert"
                        className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200"
                      >
                        {errorMsg}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-white/45">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Held in server memory only, never saved to browser storage</span>
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C7AFF] hover:bg-[#7A67F5] text-xs font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>{busy ? 'Verifying...' : 'Verify & Sign In'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
