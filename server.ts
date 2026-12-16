import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import QRCode from 'qrcode';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Capture rawBody for Razorpay webhook HMAC verification
app.use(
  express.json({
    limit: '4mb',
    verify: (req, _res, buf) => {
      (req as express.Request & {rawBody?: string}).rawBody = buf.toString('utf8');
    },
  }),
);

// Ensure uploads directory exists for admin product photo uploads
const uploadsDir = path.resolve(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, {recursive: true});
}
app.use('/uploads', express.static(uploadsDir));

// Health check
app.get('/api/health', (_req, res) => {
  const creds = getRazorpayCreds();
  res.json({
    ok: true,
    brand: 'AU Special Murmura Laddu',
    currency: 'INR',
    razorpayLive: creds.gatewayMode === 'live',
    razorpayConfigured: creds.isApiActive,
    razorpayMode: creds.gatewayMode,
    webhookConfigured: Boolean(creds.webhookSecret),
  });
});

// Firebase ID Token RS256 verification (uses Google public x509 certs, zero IAM needed)
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
let FIREBASE_PROJECT_ID = '';
try {
  const cfg = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {projectId?: string};
  FIREBASE_PROJECT_ID = cfg.projectId || '';
} catch {
  FIREBASE_PROJECT_ID = '';
}

let cachedGoogleCerts: {certs: Record<string, string>; expiresAt: number} | null = null;

async function getGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && Date.now() < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
  );
  if (!resp.ok) {
    throw new Error('Could not fetch Google Firebase signing certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  cachedGoogleCerts = {certs, expiresAt: Date.now() + maxAgeSec * 1000};
  return certs;
}

interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  phone_number?: string;
  firebase?: {sign_in_provider?: string};
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Firebase projectId is not configured on server.');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token algorithm or key identifier.');
  }

  const certs = await getGoogleSecureTokenCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown Firebase signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureOk = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
  if (!signatureOk) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    phone_number?: string;
    firebase?: {sign_in_provider?: string};
  };

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Token subject missing.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Token issued-at timestamp invalid.');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    email_verified: payload.email_verified,
    phone_number: payload.phone_number,
    firebase: payload.firebase,
  };
}

function getAllowedAdminEmails(): Set<string> {
  const list = new Set<string>(['flashbangfails07@gmail.com', 'abusaadshaikh08@gmail.com']);
  const primary = process.env.ADMIN_EMAIL?.trim();
  if (primary) list.add(primary.toLowerCase());
  const extra = process.env.ADMIN_EMAILS?.trim();
  if (extra) {
    for (const item of extra.split(',')) {
      const cleaned = item.trim().toLowerCase();
      if (cleaned) list.add(cleaned);
    }
  }
  return list;
}

function isAuthorizedAdminToken(decoded: VerifiedFirebaseToken): boolean {
  if (!decoded.email_verified || !decoded.email) return false;
  if (decoded.firebase?.sign_in_provider === 'phone') return false;
  const uidAllowlist = (process.env.ADMIN_UIDS || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  if (uidAllowlist.includes(decoded.uid)) return true;
  return getAllowedAdminEmails().has(decoded.email.toLowerCase());
}

async function extractVerifiedCaller(req: express.Request): Promise<VerifiedFirebaseToken | null> {
  const authHeader = req.header('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  return verifyFirebaseIdToken(match[1].trim());
}

// Server-side Admin role verification endpoint (never trusts client-side profile claims)
app.post('/api/auth/verify-admin', async (req, res) => {
  try {
    const caller = await extractVerifiedCaller(req);
    if (!caller) {
      res.status(401).json({
        authorized: false,
        role: 'guest',
        error: 'Authentication required. Please sign in with your Admin account.',
      });
      return;
    }
    if (!isAuthorizedAdminToken(caller)) {
      res.status(403).json({
        authorized: false,
        role: 'customer',
        uid: caller.uid,
        error: 'Access denied. Customer accounts cannot hold Admin privileges.',
      });
      return;
    }
    res.json({
      authorized: true,
      role: 'admin',
      uid: caller.uid,
      email: caller.email,
      verifiedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(401).json({
      authorized: false,
      role: 'guest',
      error: err instanceof Error ? err.message : 'Invalid authentication token.',
    });
  }
});

// Server-side session role inspection for Customers & Admins
app.post('/api/auth/session-role', async (req, res) => {
  try {
    const caller = await extractVerifiedCaller(req);
    if (!caller) {
      res.status(401).json({authenticated: false, role: 'guest'});
      return;
    }
    const adminAuthorized = isAuthorizedAdminToken(caller);
    res.json({
      authenticated: true,
      role: adminAuthorized ? 'admin' : 'customer',
      uid: caller.uid,
      email: caller.email || null,
      emailVerified: Boolean(caller.email_verified),
      phoneNumber: caller.phone_number || null,
      provider: caller.firebase?.sign_in_provider || 'unknown',
    });
  } catch (err) {
    res.status(401).json({
      authenticated: false,
      role: 'guest',
      error: err instanceof Error ? err.message : 'Token verification failed.',
    });
  }
});

// Product image upload endpoint (restricted to server-verified Admin only)
app.post('/api/upload', async (req, res) => {
  try {
    const caller = await extractVerifiedCaller(req);
    if (!caller || !isAuthorizedAdminToken(caller)) {
      res.status(403).json({error: 'Only authorized store administrators can upload product images.'});
      return;
    }
    const body = req.body as {filename?: string; dataUrl?: string};
    if (!body || typeof body.dataUrl !== 'string') {
      res.status(400).json({error: 'Missing image payload'});
      return;
    }

    const match = body.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({error: 'Unsupported image format. Please upload PNG, JPG, or WebP.'});
      return;
    }

    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength > 2.5 * 1024 * 1024) {
      res.status(413).json({error: 'Image size must be under 2.5MB.'});
      return;
    }

    const safeName = (body.filename || 'product')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 32);
    const finalName = `${safeName}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
    const resolvedUploadPath = path.resolve(uploadsDir, finalName);
    if (!resolvedUploadPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({error: 'Invalid upload file path.'});
      return;
    }
    fs.writeFileSync(resolvedUploadPath, buffer);

    res.json({url: `/uploads/${finalName}`});
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({error: 'Failed to store uploaded image.'});
  }
});

// Server-side authoritative payment session store (never trusted from client screenshots)
interface GatewaySession {
  id: string;
  orderNumber: string;
  amountPaise: number;
  status: 'pending' | 'paid' | 'failed';
  paymentReference?: string;
  failureReason?: string;
  upiIntentUrl?: string;
  mode: 'razorpay' | 'sandbox';
  gatewayMode: 'test' | 'live' | 'sandbox';
  expiresAt: number;
}

const gatewaySessions = new Map<string, GatewaySession>();

function getRazorpayCreds() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
  const allowLive = process.env.RAZORPAY_ALLOW_LIVE === 'true';
  const hasKeys = Boolean(keyId && keySecret);
  const isLiveKey = keyId.startsWith('rzp_live_');
  const blockedLiveAttempt = hasKeys && isLiveKey && !allowLive;
  const isApiActive = hasKeys && !blockedLiveAttempt;
  const gatewayMode: 'test' | 'live' | 'sandbox' = isApiActive
    ? isLiveKey
      ? 'live'
      : 'test'
    : 'sandbox';

  return {
    keyId,
    keySecret,
    webhookSecret,
    allowLive,
    blockedLiveAttempt,
    isApiActive,
    gatewayMode,
  };
}

const SANDBOX_SIGNING_SECRET =
  process.env.RAZORPAY_KEY_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

// 1. Create Razorpay Order (INR only) for UPI apps, Google Pay, PhonePe, Paytm, Cards & Standard Checkout
app.post('/api/payments/razorpay/create-order', async (req, res) => {
  const body = req.body as {
    amount?: number;
    method?: string;
    orderNumber?: string;
    customerMobile?: string;
  };
  const amountInr = Number(body?.amount);
  if (!Number.isFinite(amountInr) || amountInr <= 0 || amountInr > 1000000) {
    res.status(400).json({error: 'Invalid INR payment amount.'});
    return;
  }

  const amountPaise = Math.round(amountInr * 100);
  const orderNumber =
    typeof body?.orderNumber === 'string' && body.orderNumber.trim()
      ? body.orderNumber.trim().slice(0, 40)
      : `AU-${String(Date.now()).slice(-6)}`;
  const receipt = `rcpt_${orderNumber}_${crypto.randomBytes(3).toString('hex')}`;
  const {keyId, keySecret, isApiActive, blockedLiveAttempt, gatewayMode} = getRazorpayCreds();

  if (blockedLiveAttempt) {
    res.status(403).json({
      error:
        'Live Razorpay keys are locked while Test Mode verification is active. Please use Test Mode keys (rzp_test_...) first.',
    });
    return;
  }

  if (isApiActive) {
    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          payment_capture: 1,
          notes: {orderNumber, store: 'AU Special Murmura Laddu'},
        }),
      });

      if (!rzpRes.ok) {
        const errText = await rzpRes.text();
        console.error('Razorpay order API error:', errText);
        res.status(502).json({error: 'Razorpay gateway could not initialize order.'});
        return;
      }

      const rzpData = (await rzpRes.json()) as {id: string; amount: number; currency: string};
      gatewaySessions.set(rzpData.id, {
        id: rzpData.id,
        orderNumber,
        amountPaise: rzpData.amount,
        status: 'pending',
        mode: 'razorpay',
        gatewayMode,
        expiresAt: Date.now() + 20 * 60 * 1000,
      });

      res.json({
        mode: 'razorpay',
        gatewayMode,
        keyId,
        gatewayOrderId: rzpData.id,
        orderNumber,
        amountPaise: rzpData.amount,
        currency: 'INR',
        receipt,
      });
      return;
    } catch (err) {
      console.error('Razorpay order creation failed:', err);
      res.status(502).json({error: 'Unable to reach Razorpay payment gateway.'});
      return;
    }
  }

  // Built-in Test Mode simulator when RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not yet configured
  const gatewayOrderId = `order_AU${crypto.randomBytes(6).toString('hex')}`;
  gatewaySessions.set(gatewayOrderId, {
    id: gatewayOrderId,
    orderNumber,
    amountPaise,
    status: 'pending',
    mode: 'sandbox',
    gatewayMode: 'sandbox',
    expiresAt: Date.now() + 20 * 60 * 1000,
  });

  res.json({
    mode: 'sandbox',
    gatewayMode: 'sandbox',
    keyId: 'rzp_test_auspecial',
    gatewayOrderId,
    orderNumber,
    amountPaise,
    currency: 'INR',
    receipt,
  });
});

// 2. Create Dynamic Single-Use UPI QR Code per Order via Razorpay QR Codes API
app.post('/api/payments/razorpay/create-qr', async (req, res) => {
  const body = req.body as {
    amount?: number;
    orderNumber?: string;
    upiId?: string;
    customerName?: string;
  };
  const amountInr = Number(body?.amount);
  if (!Number.isFinite(amountInr) || amountInr <= 0 || amountInr > 1000000) {
    res.status(400).json({error: 'Invalid INR amount for QR generation.'});
    return;
  }

  const amountPaise = Math.round(amountInr * 100);
  const orderNumber =
    typeof body?.orderNumber === 'string' && body.orderNumber.trim()
      ? body.orderNumber.trim().slice(0, 40)
      : `AU-${String(Date.now()).slice(-6)}`;
  const closeBySec = Math.floor(Date.now() / 1000) + 15 * 60;
  const {keyId, keySecret, isApiActive, blockedLiveAttempt, gatewayMode} = getRazorpayCreds();

  if (blockedLiveAttempt) {
    res.status(403).json({
      error:
        'Live Razorpay keys are locked while Test Mode verification is active. Please use Test Mode keys (rzp_test_...).',
    });
    return;
  }

  if (isApiActive) {
    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const qrRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'upi_qr',
          name: `AU Special ${orderNumber}`,
          usage: 'single_use',
          fixed_amount: true,
          payment_amount: amountPaise,
          description: `AU Special Murmura Laddu Order ${orderNumber}`,
          close_by: closeBySec,
          notes: {orderNumber},
        }),
      });

      if (!qrRes.ok) {
        const errText = await qrRes.text();
        console.error('Razorpay QR API error:', errText);
        res.status(502).json({error: 'Failed to generate Razorpay dynamic UPI QR.'});
        return;
      }

      const qrData = (await qrRes.json()) as {
        id: string;
        image_url: string;
        payment_amount: number;
        close_by: number;
      };

      gatewaySessions.set(qrData.id, {
        id: qrData.id,
        orderNumber,
        amountPaise: qrData.payment_amount,
        status: 'pending',
        mode: 'razorpay',
        gatewayMode,
        expiresAt: qrData.close_by * 1000,
      });

      res.json({
        mode: 'razorpay',
        gatewayMode,
        qrId: qrData.id,
        orderNumber,
        amountInr,
        amountPaise: qrData.payment_amount,
        currency: 'INR',
        qrImageUrl: qrData.image_url,
        expiresAt: qrData.close_by * 1000,
      });
      return;
    } catch (err) {
      console.error('Razorpay dynamic QR creation error:', err);
      res.status(502).json({error: 'Could not connect to Razorpay QR API.'});
      return;
    }
  }

  // Dynamic single-use per-order QR generated via qrcode library when Razorpay env keys are unset
  const qrId = `qr_AU${crypto.randomBytes(6).toString('hex')}`;
  const uniqueTxRef = `AURZP${Date.now().toString().slice(-8)}${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
  const merchantUpi =
    typeof body?.upiId === 'string' && body.upiId.includes('@')
      ? body.upiId.trim()
      : 'auspecial@okaxis';

  const upiIntentUrl = `upi://pay?pa=${encodeURIComponent(merchantUpi)}&pn=${encodeURIComponent(
    'AU Special Murmura Laddu',
  )}&tr=${encodeURIComponent(uniqueTxRef)}&tn=${encodeURIComponent(
    `Order ${orderNumber}`,
  )}&am=${amountInr.toFixed(2)}&cu=INR`;

  const qrImageUrl = await QRCode.toDataURL(upiIntentUrl, {
    width: 320,
    margin: 2,
    color: {dark: '#0F3D2E', light: '#FFFFFF'},
  });

  gatewaySessions.set(qrId, {
    id: qrId,
    orderNumber,
    amountPaise,
    status: 'pending',
    upiIntentUrl,
    mode: 'sandbox',
    gatewayMode: 'sandbox',
    expiresAt: closeBySec * 1000,
  });

  res.json({
    mode: 'sandbox',
    gatewayMode: 'sandbox',
    qrId,
    orderNumber,
    uniqueTxRef,
    amountInr,
    amountPaise,
    currency: 'INR',
    upiIntentUrl,
    qrImageUrl,
    expiresAt: closeBySec * 1000,
  });
});

// 3. Automatic Dynamic QR Verification Polling Endpoint
app.get('/api/payments/razorpay/qr-status/:qrId', async (req, res) => {
  const qrId = req.params.qrId;
  const session = gatewaySessions.get(qrId);

  if (!session) {
    res.status(404).json({error: 'QR session not found or expired.'});
    return;
  }

  if (Date.now() > session.expiresAt && session.status === 'pending') {
    session.status = 'failed';
    res.json({
      qrId,
      status: 'failed',
      verified: false,
      reason: 'Dynamic QR expired. Please generate a new QR code.',
    });
    return;
  }

  // If webhook or sandbox event already updated status, return immediately
  if (session.status === 'paid') {
    res.json({
      qrId,
      status: 'paid',
      verified: true,
      paymentReference: session.paymentReference,
    });
    return;
  }
  if (session.status === 'failed') {
    res.json({
      qrId,
      status: 'failed',
      verified: false,
      reason: 'Payment failed or was declined.',
    });
    return;
  }

  // In Razorpay API mode, also poll Razorpay QR payments API directly as authoritative fallback
  const {keyId, keySecret, isApiActive} = getRazorpayCreds();
  if (isApiActive && session.mode === 'razorpay') {
    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const paymentsRes = await fetch(
        `https://api.razorpay.com/v1/payments/qr_codes/${encodeURIComponent(qrId)}/payments`,
        {
          headers: {Authorization: `Basic ${authHeader}`},
        },
      );
      if (paymentsRes.ok) {
        const list = (await paymentsRes.json()) as {
          items?: {id: string; status: string; amount: number}[];
        };
        const captured = list.items?.find(
          (p) => p.status === 'captured' && p.amount === session.amountPaise,
        );
        if (captured) {
          session.status = 'paid';
          session.paymentReference = captured.id;
          res.json({
            qrId,
            status: 'paid',
            verified: true,
            paymentReference: captured.id,
          });
          return;
        }
        const failed = list.items?.find((p) => p.status === 'failed');
        if (failed) {
          session.status = 'failed';
          res.json({
            qrId,
            status: 'failed',
            verified: false,
            reason: 'UPI payment failed.',
          });
          return;
        }
      }
    } catch (err) {
      console.error('QR status poll error:', err);
    }
  }

  res.json({qrId, status: 'pending', verified: false});
});

// 4. Server-Side Razorpay Payment Signature Verification
app.post('/api/payments/razorpay/verify', (req, res) => {
  const body = req.body as {
    gatewayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
    simulateStatus?: 'paid' | 'failed';
  };

  if (!body?.gatewayOrderId || typeof body.gatewayOrderId !== 'string') {
    res.status(400).json({verified: false, status: 'failed', error: 'Missing gatewayOrderId.'});
    return;
  }

  const session = gatewaySessions.get(body.gatewayOrderId);
  const {keySecret, isApiActive} = getRazorpayCreds();

  if (isApiActive) {
    if (!body.razorpayPaymentId || !body.razorpaySignature) {
      if (session) session.status = 'failed';
      res.status(400).json({
        verified: false,
        status: 'failed',
        error: 'Missing Razorpay payment ID or signature.',
      });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${body.gatewayOrderId}|${body.razorpayPaymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(body.razorpaySignature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      if (session) session.status = 'failed';
      res.status(400).json({
        verified: false,
        status: 'failed',
        error: 'Invalid Razorpay payment signature.',
      });
      return;
    }

    if (session) {
      session.status = 'paid';
      session.paymentReference = body.razorpayPaymentId;
    }
    res.json({
      verified: true,
      status: 'paid',
      gatewayOrderId: body.gatewayOrderId,
      paymentReference: body.razorpayPaymentId,
      verifiedAt: new Date().toISOString(),
    });
    return;
  }

  // Sandbox Test Mode verification (rejects when simulateStatus === 'failed' so PAYMENT FAILED path is testable)
  if (body.simulateStatus === 'failed') {
    if (session) {
      session.status = 'failed';
      session.failureReason = 'Payment declined by bank / UPI app.';
    }
    res.status(402).json({
      verified: false,
      status: 'failed',
      error: 'Payment declined by bank / UPI app.',
    });
    return;
  }

  const payId =
    body.razorpayPaymentId && body.razorpayPaymentId.trim()
      ? body.razorpayPaymentId.trim().slice(0, 64)
      : `pay_AU${crypto.randomBytes(6).toString('hex')}`;
  const sig = crypto
    .createHmac('sha256', SANDBOX_SIGNING_SECRET)
    .update(`${body.gatewayOrderId}|${payId}`)
    .digest('hex')
    .slice(0, 16);
  const paymentReference = `${payId} (${sig})`;

  if (session) {
    session.status = 'paid';
    session.paymentReference = paymentReference;
  }

  res.json({
    verified: true,
    status: 'paid',
    gatewayOrderId: body.gatewayOrderId,
    paymentReference,
    verifiedAt: new Date().toISOString(),
  });
});

// 4B. Order Payment Status Check (Read server-verified or webhook-updated status)
app.get('/api/payments/razorpay/order-status/:gatewayOrderId', (req, res) => {
  const session = gatewaySessions.get(req.params.gatewayOrderId);
  if (!session) {
    res.status(404).json({error: 'Payment order session not found.'});
    return;
  }
  res.json({
    gatewayOrderId: session.id,
    orderNumber: session.orderNumber,
    status: session.status,
    verified: session.status === 'paid',
    paymentReference: session.paymentReference,
    failureReason: session.failureReason,
  });
});

// 5. Sandbox Gateway Event Endpoint (ONLY active when Razorpay API keys are unset)
app.post('/api/payments/razorpay/sandbox-event', (req, res) => {
  const {isApiActive} = getRazorpayCreds();
  if (isApiActive) {
    res.status(403).json({error: 'Disabled when Razorpay API keys are active.'});
    return;
  }
  const body = req.body as {qrId?: string; outcome?: 'paid' | 'failed'};
  const session = body?.qrId ? gatewaySessions.get(body.qrId) : undefined;
  if (!session) {
    res.status(404).json({error: 'Session not found.'});
    return;
  }

  if (body.outcome === 'failed') {
    session.status = 'failed';
    session.failureReason = 'UPI test transaction failed.';
    res.json({ok: true, status: 'failed'});
    return;
  }

  const payId = `pay_QR${crypto.randomBytes(5).toString('hex')}`;
  const sig = crypto
    .createHmac('sha256', SANDBOX_SIGNING_SECRET)
    .update(`${session.id}|${payId}`)
    .digest('hex')
    .slice(0, 12);
  session.status = 'paid';
  session.paymentReference = `${payId} (${sig})`;
  res.json({ok: true, status: 'paid', paymentReference: session.paymentReference});
});

// 6. Razorpay Webhook Handler (Verifies x-razorpay-signature via HMAC-SHA256)
app.post('/api/payments/razorpay/webhook', (req, res) => {
  const {webhookSecret, isApiActive} = getRazorpayCreds();
  const signature = req.header('x-razorpay-signature') || '';
  const rawBody = (req as express.Request & {rawBody?: string}).rawBody || JSON.stringify(req.body);

  if (isApiActive && !webhookSecret) {
    res.status(503).json({error: 'RAZORPAY_WEBHOOK_SECRET is not configured on server.'});
    return;
  }

  if (webhookSecret) {
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(400).json({error: 'Invalid webhook signature.'});
      return;
    }
  }

  const event = req.body as {
    event?: string;
    payload?: {
      payment?: {
        entity?: {id?: string; order_id?: string; status?: string; error_description?: string};
      };
      qr_code?: {entity?: {id?: string}};
    };
  };

  const eventName = event?.event || '';
  const paymentEntity = event?.payload?.payment?.entity;
  const qrEntity = event?.payload?.qr_code?.entity;

  if (eventName === 'qr_code.credited' && qrEntity?.id) {
    const session = gatewaySessions.get(qrEntity.id);
    if (session) {
      session.status = 'paid';
      session.paymentReference = paymentEntity?.id || `qr_pay_${Date.now()}`;
    }
  } else if (
    (eventName === 'payment.captured' || eventName === 'order.paid') &&
    paymentEntity?.order_id
  ) {
    const session = gatewaySessions.get(paymentEntity.order_id);
    if (session) {
      session.status = 'paid';
      session.paymentReference = paymentEntity.id || `pay_${Date.now()}`;
    }
  } else if (eventName === 'payment.failed') {
    const targetId = qrEntity?.id || paymentEntity?.order_id;
    if (targetId && gatewaySessions.has(targetId)) {
      const s = gatewaySessions.get(targetId)!;
      s.status = 'failed';
      s.failureReason = paymentEntity?.error_description || 'Payment failed at gateway.';
    }
  }

  res.json({received: true, event: eventName});
});

function resolvePublicOrigin(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/+$/, '');
  }
  const proto = req.header('x-forwarded-proto')?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.header('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

app.get('/robots.txt', (req, res) => {
  const origin = resolvePublicOrigin(req);
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Allow: /products/',
      'Allow: /assets/',
      'Disallow: /api/',
      'Disallow: /admin',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
    ].join('\n'),
  );
});

app.get('/sitemap.xml', (req, res) => {
  const origin = resolvePublicOrigin(req);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url>
    <loc>${origin}/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
    <image:image>
      <image:loc>${origin}/assets/aistudio/image_c53c5f0a.png</image:loc>
      <image:title>AU Special Murmura Laddu — Handcrafted Bade and Chhote Laddu</image:title>
    </image:image>
  </url>
  <url>
    <loc>${origin}/products/bade-murmura-laddu-12</loc>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
    <image:image>
      <image:loc>${origin}/assets/aistudio/image_8f6c797d.png</image:loc>
      <image:title>AU Special Bade Murmura Laddu (12 Pieces) — ₹159</image:title>
    </image:image>
  </url>
  <url>
    <loc>${origin}/products/chhote-murmura-laddu-30</loc>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
    <image:image>
      <image:loc>${origin}/assets/aistudio/image_7c595723.png</image:loc>
      <image:title>AU Special Chhote Murmura Laddu (30 Pieces) — ₹99</image:title>
    </image:image>
  </url>
</urlset>`;
  res.type('application/xml').send(xml);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AU Special Murmura Laddu server listening on http://localhost:${PORT}`);
  });
}

startServer();
