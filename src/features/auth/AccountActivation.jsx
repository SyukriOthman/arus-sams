import { useState, useEffect, useRef } from "react";
import QRCode from "qrcode";
import { supabase } from "../../supabaseClient";
import Input from "../../components/ui/Input";
import Button from "../../components/ui/Button";
import {
  AcademicCapIcon,
  ShieldCheckIcon,
  PaperAirplaneIcon,
  ArrowRightIcon,
  ArrowLeftIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  KeyIcon,
  LockClosedIcon,
  EyeIcon,
  EyeSlashIcon,
} from "@heroicons/react/24/outline";

// Vite exposes client-side env vars with the VITE_ prefix (not NEXT_PUBLIC_).
const BOT_USERNAME = (import.meta.env.VITE_TELEGRAM_BOT_USERNAME || "")
  .replace(/^@/, "")
  .trim();

const RESEND_COOLDOWN_SECONDS = 60;
const POLL_INTERVAL_MS = 3000;

function computeRemainingCooldown(otpSentAt) {
  if (!otpSentAt) return 0;
  const elapsedSec = Math.floor(
    (Date.now() - new Date(otpSentAt).getTime()) / 1000
  );
  return elapsedSec < RESEND_COOLDOWN_SECONDS
    ? Math.max(0, RESEND_COOLDOWN_SECONDS - elapsedSec)
    : 0;
}

async function extractFunctionError(error, fallbackMessage) {
  let message = error?.message || fallbackMessage;
  try {
    if (error?.context && typeof error.context.json === "function") {
      const payload = await error.context.json();
      if (typeof payload?.error === "string" && payload.error) {
        message = payload.error;
      } else if (payload?.error?.message) {
        message = payload.error.message;
      }
    }
  } catch {
    // Keep fallback message when body is not JSON
  }
  return message;
}

export default function AccountActivation({
  session,
  onSessionUpdate,
  onActivationComplete,
  onSignOut,
}) {
  const [telegramChatId, setTelegramChatId] = useState(
    session?.telegram_chat_id || null
  );
  const [linkToken, setLinkToken] = useState(
    session?.telegram_link_token || null
  );
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(() =>
    computeRemainingCooldown(session?.otp_sent_at)
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [infoMessage, setInfoMessage] = useState("");

  const onSessionUpdateRef = useRef(onSessionUpdate);
  const onActivationCompleteRef = useRef(onActivationComplete);

  useEffect(() => {
    onSessionUpdateRef.current = onSessionUpdate;
    onActivationCompleteRef.current = onActivationComplete;
  }, [onSessionUpdate, onActivationComplete]);

  const telegramUrl =
    BOT_USERNAME && linkToken
      ? `https://t.me/${BOT_USERNAME}?start=${encodeURIComponent(linkToken)}`
      : "";

  const displayQrUrl = telegramUrl ? qrDataUrl : "";

  // Generate QR code image whenever the Telegram deep link is available
  useEffect(() => {
    if (!telegramUrl) return;
    let cancelled = false;

    QRCode.toDataURL(telegramUrl, {
      width: 260,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error("Failed to generate Telegram QR code:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [telegramUrl]);

  // Listen for telegram_chat_id updates via Supabase Realtime + short polling fallback
  useEffect(() => {
    if (telegramChatId || !session?.id) return;
    let cancelled = false;

    const applyRow = (row) => {
      if (cancelled || !row) return;
      if (row.telegram_link_token) {
        setLinkToken((prev) =>
          prev === row.telegram_link_token ? prev : row.telegram_link_token
        );
      }
      if (row.telegram_chat_id) {
        setTelegramChatId(row.telegram_chat_id);
        setResendCooldown(
          row.otp_sent_at
            ? computeRemainingCooldown(row.otp_sent_at)
            : RESEND_COOLDOWN_SECONDS
        );
        setErrorMessage("");
        setInfoMessage("");
        onSessionUpdateRef.current?.({
          telegram_chat_id: row.telegram_chat_id,
          otp_sent_at: row.otp_sent_at ?? null,
          telegram_link_token: row.telegram_link_token ?? null,
        });
      }
    };

    const checkLinkStatus = async () => {
      try {
        const { data, error } = await supabase
          .from("staff")
          .select(
            "telegram_chat_id, telegram_link_token, otp_sent_at, must_change_password"
          )
          .eq("id", session.id)
          .maybeSingle();

        if (!error && data) {
          applyRow(data);
        }
      } catch {
        // Ignore transient polling errors
      }
    };

    const channel = supabase
      .channel(`staff-activation-${session.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "staff",
          filter: `id=eq.${session.id}`,
        },
        (payload) => {
          applyRow(payload.new);
        }
      )
      .subscribe();

    const pollTimer = window.setInterval(checkLinkStatus, POLL_INTERVAL_MS);
    checkLinkStatus();

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      supabase.removeChannel(channel);
    };
  }, [telegramChatId, session?.id]);

  const isCooldownActive = resendCooldown > 0;

  // 60-second countdown timer for the Resend Code button
  useEffect(() => {
    if (!isCooldownActive) return;

    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isCooldownActive]);

  const handleResendCode = async () => {
    if (resending || resendCooldown > 0) return;
    setResending(true);
    setErrorMessage("");
    setInfoMessage("");

    try {
      const { error } = await supabase.functions.invoke("resend-telegram-otp");

      if (error) {
        const message = await extractFunctionError(
          error,
          "Could not resend verification code. Please try again."
        );
        const waitMatch = message.match(/(\d+)\s*s/i);
        if (waitMatch) {
          setResendCooldown(
            Math.min(RESEND_COOLDOWN_SECONDS, parseInt(waitMatch[1], 10))
          );
        }
        setErrorMessage(message);
        return;
      }

      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      onSessionUpdateRef.current?.({
        otp_sent_at: new Date().toISOString(),
      });
      setInfoMessage(
        "A new 6-digit verification code has been sent to your Telegram."
      );
    } catch (err) {
      setErrorMessage(
        err?.message || "Failed to resend verification code. Please try again."
      );
    } finally {
      setResending(false);
    }
  };

  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");
    setInfoMessage("");

    const trimmedOtp = otpCode.trim();
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setErrorMessage("Please enter the 6-digit verification code.");
      return;
    }

    if (newPassword.length < 8) {
      setErrorMessage("New password must be at least 8 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage("Passwords do not match. Please re-enter carefully.");
      return;
    }

    setSubmitting(true);

    try {
      const { error } = await supabase.functions.invoke("verify-telegram-otp", {
        body: {
          otp_code: trimmedOtp,
          new_password: newPassword,
        },
      });

      if (error) {
        const message = await extractFunctionError(
          error,
          "Verification failed. Please check your code and try again."
        );
        setErrorMessage(message);
        return;
      }

      // Silently refresh the Supabase auth session with the newly set password
      if (session?.email) {
        try {
          await supabase.auth.signInWithPassword({
            email: session.email,
            password: newPassword,
          });
        } catch {
          // Non-fatal: still proceed into the dashboard
        }
      }

      onActivationCompleteRef.current?.();
    } catch (err) {
      setErrorMessage(
        err?.message || "Activation failed. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isStepB = Boolean(telegramChatId);

  const cardHeader = (
    <div className="flex items-center gap-3.5">
      <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-600 flex items-center justify-center text-white shrink-0 shadow-md shadow-teal-600/25">
        <ShieldCheckIcon className="w-6 h-6" />
      </div>
      <div>
        <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 leading-tight tracking-tight">
          Account Activation
        </h2>
        <p className="text-xs sm:text-[13px] text-slate-600 mt-0.5 leading-snug">
          {isStepB
            ? "Enter your Telegram verification code and create your new password."
            : "Link your Telegram account to receive flood alerts and verify your identity."}
        </p>
      </div>
    </div>
  );

  const stepIndicator = (
    <div className="flex items-center gap-2">
      <div
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
          isStepB
            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
            : "bg-teal-50 text-teal-800 border-teal-200"
        }`}
      >
        {isStepB ? (
          <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        ) : (
          <span className="w-4 h-4 rounded-full bg-teal-600 text-white text-[10px] inline-flex items-center justify-center">
            1
          </span>
        )}
        <span>Connect Telegram</span>
      </div>

      <div className="flex-1 h-px bg-slate-200" />

      <div
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
          isStepB
            ? "bg-teal-50 text-teal-800 border-teal-200"
            : "bg-slate-50 text-slate-400 border-slate-200"
        }`}
      >
        <span
          className={`w-4 h-4 rounded-full text-[10px] inline-flex items-center justify-center ${
            isStepB ? "bg-teal-600 text-white" : "bg-slate-300 text-white"
          }`}
        >
          2
        </span>
        <span>Verify &amp; Password</span>
      </div>
    </div>
  );

  const signOutRow = (
    <div className="pt-3 border-t border-slate-200/80">
      <button
        type="button"
        onClick={onSignOut}
        className="w-full md:w-auto inline-flex items-center justify-center md:justify-start gap-2 text-sm font-bold text-slate-600 hover:text-teal-700 transition-colors cursor-pointer"
      >
        <ArrowLeftIcon className="w-4 h-4" />
        Sign Out
      </button>
    </div>
  );

  return (
    <div className="min-h-screen w-full flex items-center justify-center relative overflow-hidden px-4 sm:px-6 py-4 sm:py-6 auth-backdrop text-slate-800">
      {/* AMBIENT BACKGROUND LAYER (Centralized in index.css) */}
      <div
        className="absolute inset-0 z-0 pointer-events-none overflow-hidden"
        aria-hidden="true"
      >
        <div className="auth-glow-1 absolute -top-28 -left-24 w-[480px] h-[480px] rounded-full blur-3xl opacity-35" />
        <div className="auth-glow-2 absolute -bottom-24 -right-20 w-[420px] h-[420px] rounded-full blur-3xl opacity-30" />
        <div className="auth-glow-3 absolute top-1/2 left-[60%] w-[320px] h-[320px] rounded-full blur-3xl opacity-25" />

        <div className="auth-orb-1 absolute top-[14%] left-[8%] w-44 h-44 rounded-full border border-teal-600/15" />
        <div className="auth-orb-2 absolute top-[70%] left-[76%] w-28 h-28 rounded-full border border-emerald-600/15" />
        <div className="auth-orb-3 absolute top-[38%] left-[84%] w-16 h-16 rounded-full border border-teal-500/20" />
      </div>

      {/* WIDE RESPONSIVE CONTENT WRAPPER */}
      <div className="fade-in relative z-10 w-full max-w-4xl flex flex-col items-center gap-3.5 sm:gap-4">
        {/* COMPACT TOP HEADER */}
        <header className="w-full flex flex-col sm:flex-row items-center justify-between gap-2 px-1">
          <div className="flex flex-wrap items-baseline justify-center sm:justify-start gap-x-2.5 gap-y-0.5">
            <h1 className="font-display text-2xl sm:text-[1.75rem] font-extrabold text-slate-900 leading-tight tracking-tight">
              Arus-SAMS
            </h1>
            <span className="font-light italic text-sm sm:text-base text-teal-600">
              Asset &amp; Flood Mitigation
            </span>
          </div>

          <div className="flex items-center gap-2.5 bg-white/80 backdrop-blur-md px-3 py-1.5 rounded-xl border border-teal-900/10 shadow-xs shrink-0">
            <div className="w-7 h-7 rounded-lg bg-teal-600/10 border border-teal-600/20 flex items-center justify-center text-teal-700 shrink-0">
              <AcademicCapIcon className="w-4 h-4" />
            </div>
            <p className="text-[11px] font-bold text-slate-800 uppercase tracking-wider leading-tight">
              SK Rantau Panjang, Kuching
            </p>
          </div>
        </header>

        {/* FROSTED GLASS CARD */}
        <div className="glass-card w-full rounded-[24px] px-6 sm:px-8 pb-6 sm:pb-7 overflow-hidden relative">
          {/* Top Gradient Accent Bar */}
          <div className="glass-accent-bar -mx-6 sm:-mx-8 mb-5 sm:mb-6" />

          {!isStepB ? (
            /* STEP A: CONNECT TELEGRAM (2-COLUMN ON DESKTOP) */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 items-center">
              {/* Left Column: Title, Progress, Status, Actions */}
              <div className="flex flex-col gap-3.5">
                {cardHeader}
                {stepIndicator}

                {!BOT_USERNAME && (
                  <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3 text-xs font-medium leading-relaxed">
                    <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Missing{" "}
                      <code className="font-mono font-bold">
                        VITE_TELEGRAM_BOT_USERNAME
                      </code>{" "}
                      environment variable. Add it to your{" "}
                      <code className="font-mono">.env.local</code> file and
                      restart the dev server.
                    </span>
                  </div>
                )}

                {!linkToken && (
                  <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3 text-xs font-medium leading-relaxed">
                    <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Your account does not have a Telegram activation token
                      yet. Please contact your Headmaster or Ministry
                      administrator.
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-center md:justify-start gap-2 py-2 px-3.5 rounded-xl bg-teal-50/75 border border-teal-200/70 text-xs font-semibold text-teal-800">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-teal-600" />
                  </span>
                  Waiting for Telegram connection...
                </div>

                {telegramUrl && (
                  <a
                    href={telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group w-full flex items-center gap-3.5 px-4 py-3 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-semibold text-base shadow-lg shadow-teal-600/25 hover:shadow-xl hover:shadow-teal-600/30 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
                  >
                    <div className="w-9 h-9 rounded-xl bg-white/15 group-hover:bg-white/25 flex items-center justify-center shrink-0 transition-colors">
                      <PaperAirplaneIcon className="w-5 h-5 text-white -rotate-45" />
                    </div>
                    <span className="flex-1 text-left tracking-wide">
                      Open in Telegram
                    </span>
                    <ArrowRightIcon className="w-5 h-5 text-white/80 group-hover:text-white group-hover:translate-x-1 transition-all" />
                  </a>
                )}

                <p className="text-center md:text-left text-xs text-slate-500 leading-relaxed">
                  Don&apos;t have Telegram installed?{" "}
                  <a
                    href="https://telegram.org/apps"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-teal-700 hover:text-teal-800 underline underline-offset-2"
                  >
                    Download Telegram
                  </a>{" "}
                  for iOS, Android, or Desktop.
                </p>

                {signOutRow}
              </div>

              {/* Right Column: Centered QR Card */}
              <div className="flex flex-col items-center justify-center">
                <div className="w-full max-w-[320px] flex flex-col items-center bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs">
                  {displayQrUrl ? (
                    <img
                      src={displayQrUrl}
                      alt="Telegram activation QR code"
                      className="w-52 h-52 sm:w-56 sm:h-56 rounded-lg"
                    />
                  ) : (
                    <div className="w-52 h-52 sm:w-56 sm:h-56 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex items-center justify-center px-4 text-center text-xs font-medium text-slate-500">
                      {!BOT_USERNAME || !linkToken
                        ? "QR code unavailable until bot username and activation token are configured."
                        : "Generating QR code..."}
                    </div>
                  )}
                  <p className="text-xs font-medium text-slate-500 mt-3 text-center leading-relaxed">
                    Scan with your phone camera or Telegram app, then tap{" "}
                    <strong className="text-slate-700">Start</strong>.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            /* STEP B: VERIFY OTP & SET NEW PASSWORD (2-COLUMN ON DESKTOP) */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 items-center">
              {/* Left Column: Header, Progress, Connection Status & Guidance */}
              <div className="flex flex-col gap-3.5">
                {cardHeader}
                {stepIndicator}

                <div className="flex items-start gap-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3.5 text-xs sm:text-[13px] font-medium leading-snug">
                  <CheckCircleIcon className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Telegram Connected!</strong> Enter the 6-digit
                    verification code sent by{" "}
                    <span className="font-semibold">Arus-SAMS Alert Bot</span>.
                  </span>
                </div>

                <div className="bg-slate-50/90 border border-slate-200/80 rounded-xl p-3.5 text-xs text-slate-600 leading-relaxed space-y-1">
                  <p className="font-bold text-slate-700 uppercase tracking-wider text-[11px]">
                    Security Reminder
                  </p>
                  <p>
                    The 6-digit verification code expires after 15 minutes. Your
                    new password must be at least 8 characters long.
                  </p>
                </div>

                {signOutRow}
              </div>

              {/* Right Column: OTP & Password Form */}
              <div className="bg-slate-50/75 border border-slate-200/80 rounded-2xl p-5">
                <form onSubmit={handleVerifySubmit} className="space-y-3.5">
                  {errorMessage && (
                    <div className="text-red-700 text-xs sm:text-sm font-semibold bg-red-50 p-3 rounded-xl border border-red-200">
                      {errorMessage}
                    </div>
                  )}

                  {infoMessage && (
                    <div className="text-emerald-800 text-xs sm:text-sm font-semibold bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                      {infoMessage}
                    </div>
                  )}

                  <Input
                    id="telegram-otp"
                    label="6-Digit Verification Code"
                    icon={KeyIcon}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) =>
                      setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="000000"
                    className="font-mono tracking-[0.25em] text-center"
                  />

                  <Input
                    id="activation-new-password"
                    label="New Password"
                    icon={LockClosedIcon}
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    rightElement={
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        className="p-1 text-slate-400 hover:text-teal-600 transition-colors cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeSlashIcon className="w-5 h-5" />
                        ) : (
                          <EyeIcon className="w-5 h-5" />
                        )}
                      </button>
                    }
                  />

                  <Input
                    id="activation-confirm-password"
                    label="Confirm New Password"
                    icon={LockClosedIcon}
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                  />

                  <div className="pt-1.5 space-y-2">
                    <Button
                      type="submit"
                      variant="primary"
                      className="w-full py-2.5"
                      disabled={submitting}
                    >
                      {submitting ? (
                        <>
                          <ArrowPathIcon className="w-5 h-5 animate-spin" />
                          Activating Account...
                        </>
                      ) : (
                        <>
                          <CheckCircleIcon className="w-5 h-5" />
                          Verify &amp; Activate Account
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full py-2"
                      disabled={resending || resendCooldown > 0}
                      onClick={handleResendCode}
                    >
                      {resending ? (
                        <>
                          <ArrowPathIcon className="w-4 h-4 animate-spin" />
                          Sending Code...
                        </>
                      ) : resendCooldown > 0 ? (
                        `Resend Code (${resendCooldown}s)`
                      ) : (
                        "Resend Code"
                      )}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>

        {/* COMPACT BOTTOM TAGLINE */}
        <p className="text-center text-[11px] text-slate-500">
          SK Rantau Panjang, Kuching &bull; Arus-SAMS Initiative
        </p>
      </div>
    </div>
  );
}
