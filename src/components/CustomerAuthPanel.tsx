import type {ConfirmationResult, RecaptchaVerifier, User} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {useEffect, useId, useRef, useState, type FormEvent} from 'react';
import {
  createRecaptchaVerifier,
  linkCustomerPhoneOtp,
  sendCustomerPhoneOtp,
  signInWithGoogle,
  verifyOtpCode,
} from '../firebase';
import {syncCustomerOnAuth} from '../services/storeService';

interface CustomerAuthPanelProps {
  /** 'auth' for Customer Sign-In/Register, 'link' for verifying mobile OTP on an existing Google customer */
  mode?: 'auth' | 'link';
  linkUser?: User | null;
  compact?: boolean;
  onSuccess?: (user: User) => void;
}

export function CustomerAuthPanel({
  mode = 'auth',
  linkUser = null,
  compact = false,
  onSuccess,
}: CustomerAuthPanelProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const recaptchaContainerId = `recaptcha-container-${reactId}`;
  const verifierRef = useRef<RecaptchaVerifier | null>(null);

  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const cleanupVerifier = () => {
    if (verifierRef.current) {
      try {
        verifierRef.current.clear();
      } catch {
        // Ignore cleanup errors if DOM already unmounted
      }
      verifierRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupVerifier();
    };
  }, []);

  const handleSendOtp = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const clean10 = mobile.replace(/\D/g, '').slice(-10);
    if (!/^[6-9][0-9]{9}$/.test(clean10)) {
      setErrorMsg('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    setSendingOtp(true);
    try {
      cleanupVerifier();
      const verifier = createRecaptchaVerifier(recaptchaContainerId, 'invisible');
      verifierRef.current = verifier;
      const result =
        mode === 'link' && linkUser
          ? await linkCustomerPhoneOtp(linkUser, clean10, verifier)
          : await sendCustomerPhoneOtp(clean10, verifier);
      setConfirmation(result);
      setStatusMsg(`6-digit OTP sent to +91 ${clean10}.`);
    } catch (err) {
      cleanupVerifier();
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send SMS OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirmation) return;
    setErrorMsg('');
    setVerifyingOtp(true);
    try {
      const verifiedUser = await verifyOtpCode(confirmation, otp);
      await syncCustomerOnAuth(verifiedUser, fullName.trim() || undefined);
      setConfirmation(null);
      setOtp('');
      setStatusMsg('Mobile number verified successfully.');
      onSuccess?.(verifiedUser);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not verify OTP.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      // Customer profile syncs on auth state change or checkout
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in could not be completed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div
      className={
        compact
          ? 'bg-white border border-[#0F3D2E]/25 rounded-xl p-5 space-y-4'
          : 'bg-white border border-[#EAE1C8] rounded-2xl p-6 sm:p-8 max-w-lg mx-auto space-y-5 shadow-xs'
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A6B06]">
            {mode === 'link' ? 'Mobile Security Verification' : 'Customer Account'}
          </p>
          <h2
            className={`font-display font-semibold text-[#0F3D2E] ${
              compact ? 'text-lg mt-0.5' : 'text-2xl mt-1'
            }`}
          >
            {mode === 'link'
              ? 'Verify Mobile Number via OTP'
              : 'Customer Login & Registration'}
          </h2>
          <p className="text-xs text-[#4A5D52] mt-1">
            {mode === 'link'
              ? 'Verify your 10-digit mobile number with SMS OTP for faster checkout and order SMS updates.'
              : 'Sign in with your Indian mobile OTP or Google to manage saved addresses, payment history, and live orders.'}
          </p>
        </div>
        <div className="w-10 h-10 rounded-full bg-[#F5F0E1] text-[#0F3D2E] flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5" />
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-lg flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && !errorMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-3.5 py-2.5 rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {!confirmation ? (
        <form onSubmit={handleSendOtp} className="space-y-3">
          {mode === 'auth' && (
            <div>
              <label className="block text-xs font-medium text-[#354B40] mb-1">
                Full Name (for new registration)
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Priya Patel"
                maxLength={100}
                className="w-full px-3.5 py-2.5 bg-[#FCFBF7] border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#354B40] mb-1">
              Mobile Number (+91) *
            </label>
            <div className="flex items-stretch">
              <span className="inline-flex items-center px-3 bg-[#F5F0E1] border border-r-0 border-[#D8CEB4] rounded-l-lg text-sm font-semibold text-[#0F3D2E] tabular-nums">
                +91
              </span>
              <input
                type="tel"
                required
                maxLength={10}
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="9876543210"
                className="flex-1 px-3.5 py-2.5 bg-white border border-[#D8CEB4] rounded-r-lg text-sm text-[#0F3D2E] tabular-nums focus:outline-none focus:border-[#0F3D2E]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={sendingOtp}
            className="w-full py-2.5 px-4 min-h-[44px] bg-[#0F3D2E] text-white text-sm font-semibold rounded-lg hover:bg-[#16513D] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{sendingOtp ? 'Sending OTP...' : 'Send Mobile OTP'}</span>
            <ArrowRight className="w-4 h-4 text-[#F4CB4D]" />
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#354B40] mb-1">
              Enter 6-Digit SMS OTP *
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#546A5E] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit OTP"
                className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-[#0F3D2E] rounded-lg text-sm tracking-widest font-mono text-[#0F3D2E] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={verifyingOtp}
              className="flex-1 py-2.5 px-4 min-h-[44px] bg-[#EAB308] text-[#09261C] text-sm font-bold rounded-lg hover:bg-[#D99B16] disabled:opacity-50 cursor-pointer"
            >
              {verifyingOtp ? 'Verifying OTP...' : 'Verify OTP & Continue'}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmation(null);
                setOtp('');
                setStatusMsg('');
                cleanupVerifier();
              }}
              className="py-2.5 px-3 min-h-[44px] border border-[#D8CEB4] text-xs font-semibold text-[#354B40] rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
            >
              Change Number
            </button>
          </div>
        </form>
      )}

      {mode === 'auth' && (
        <>
          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#EAE1C8]" />
            <span className="shrink mx-3 text-[11px] font-medium text-[#7A8B82] uppercase">
              Or instant customer sign-in
            </span>
            <div className="flex-grow border-t border-[#EAE1C8]" />
          </div>

          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleSignIn}
            className="w-full py-2.5 px-4 min-h-[44px] border border-[#0F3D2E] bg-[#FCFBF7] text-[#0F3D2E] text-sm font-semibold rounded-lg hover:bg-[#F5F0E1] disabled:opacity-50 cursor-pointer"
          >
            {googleLoading ? 'Connecting Google...' : 'Continue with Google (Customer)'}
          </button>
        </>
      )}

      <div className="flex items-center gap-2 text-[11px] text-[#546A5E] pt-1">
        <ShieldCheck className="w-4 h-4 text-[#1E684E] shrink-0" />
        <span>
          Secured with Firebase OTP & Google authentication. Customer accounts are strictly
          isolated from Store Admin access.
        </span>
      </div>

      {/* Dedicated reCAPTCHA mount node for Firebase Phone Auth */}
      <div id={recaptchaContainerId} />
    </div>
  );
}
