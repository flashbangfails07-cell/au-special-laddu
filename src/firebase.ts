import {initializeApp} from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  linkWithPhoneNumber,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {doc, getDocFromServer, getFirestore} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

export const PRIMARY_ADMIN_EMAIL = 'abusaadshaikh08@gmail.com';
export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'abusaadshaikh08@gmail.com',
  'flashbangfails07@gmail.com',
];

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return BOOTSTRAPPED_ADMIN_EMAILS.includes(normalized);
}

export function getFriendlyAdminAuthError(err: unknown): Error {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as {code?: string}).code)
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return new Error(
        'Email/Password sign-in is not yet enabled in Firebase Console. Enable Email/Password under Authentication -> Sign-in method, and create the Admin account under Users.',
      );
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return new Error(
        'Invalid Admin email or password. Please check your credentials or use Google Admin Sign-In.',
      );
    case 'auth/invalid-email':
      return new Error('Please enter a valid Admin email address.');
    case 'auth/too-many-requests':
      return new Error('Too many login attempts. Please wait a few minutes before retrying.');
    case 'auth/user-disabled':
      return new Error('This administrator account is disabled in Firebase Authentication.');
    default:
      return err instanceof Error ? err : new Error('Admin sign-in could not be completed.');
  }
}

export async function signInAdminWithEmailPassword(
  email: string,
  password: string,
): Promise<User> {
  const cleanEmail = email.trim();
  if (!cleanEmail || !password) {
    throw new Error('Please enter both Admin email and password.');
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return cred.user;
  } catch (err) {
    throw getFriendlyAdminAuthError(err);
  }
}

export async function sendAdminPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter your Admin email address first.');
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err) {
    throw getFriendlyAdminAuthError(err);
  }
}

export async function sendAdminVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function signInWithGoogle(): Promise<void> {
  await signInWithPopup(auth, googleProvider);
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export function extractIndianMobile10(raw?: string | null): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function formatIndianPhoneE164(mobileInput: string): string {
  const clean10 = extractIndianMobile10(mobileInput);
  if (!/^[6-9][0-9]{9}$/.test(clean10)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number (starting with 6-9).');
  }
  return `+91${clean10}`;
}

export function getFriendlyPhoneAuthError(err: unknown): Error {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as {code?: string}).code)
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return new Error(
        'Mobile OTP sign-in is not enabled in Firebase Console yet. Enable Phone under Authentication -> Sign-in method.',
      );
    case 'auth/unauthorized-domain':
      return new Error(
        'This app domain is not in Firebase Authorized Domains. Add it in Firebase Console -> Authentication -> Settings.',
      );
    case 'auth/invalid-phone-number':
      return new Error('Please enter a valid 10-digit Indian mobile number.');
    case 'auth/invalid-verification-code':
      return new Error('Invalid 6-digit OTP code. Please check your SMS and try again.');
    case 'auth/code-expired':
      return new Error('This OTP has expired. Please request a fresh OTP.');
    case 'auth/too-many-requests':
      return new Error('Too many OTP requests right now. Please wait a minute and try again.');
    case 'auth/credential-already-in-use':
      return new Error('This mobile number is already registered with another customer account.');
    default:
      return err instanceof Error ? err : new Error('Mobile OTP verification failed.');
  }
}

export function createRecaptchaVerifier(
  containerId: string,
  size: 'invisible' | 'normal' = 'invisible',
): RecaptchaVerifier {
  return new RecaptchaVerifier(auth, containerId, {size});
}

export async function sendCustomerPhoneOtp(
  mobileInput: string,
  verifier: RecaptchaVerifier,
): Promise<ConfirmationResult> {
  try {
    const e164 = formatIndianPhoneE164(mobileInput);
    return await signInWithPhoneNumber(auth, e164, verifier);
  } catch (err) {
    throw getFriendlyPhoneAuthError(err);
  }
}

export async function linkCustomerPhoneOtp(
  user: User,
  mobileInput: string,
  verifier: RecaptchaVerifier,
): Promise<ConfirmationResult> {
  try {
    const e164 = formatIndianPhoneE164(mobileInput);
    return await linkWithPhoneNumber(user, e164, verifier);
  } catch (err) {
    throw getFriendlyPhoneAuthError(err);
  }
}

export async function verifyOtpCode(
  confirmationResult: ConfirmationResult,
  otpCode: string,
): Promise<User> {
  const cleanOtp = otpCode.replace(/\D/g, '').trim();
  if (cleanOtp.length !== 6) {
    throw new Error('Please enter the 6-digit OTP sent to your mobile.');
  }
  try {
    const cred = await confirmationResult.confirm(cleanOtp);
    return cred.user;
  } catch (err) {
    throw getFriendlyPhoneAuthError(err);
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    phoneNumber?: string | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      phoneNumber: auth.currentUser?.phoneNumber,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
