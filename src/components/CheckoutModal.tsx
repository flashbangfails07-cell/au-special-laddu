import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Truck,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {extractIndianMobile10} from '../firebase';
import {
  createOrder,
  fetchCustomerProfile,
  markOrderPaidAfterRetry,
} from '../services/storeService';
import type {CartItem, Order, PaymentMethod, SavedAddress, StoreSettings} from '../types';
import {CustomerAuthPanel} from './CustomerAuthPanel';

interface CheckoutModalProps {
  open: boolean;
  user: User | null;
  items: CartItem[];
  settings: StoreSettings;
  onClose: () => void;
  onOrderSuccess: (order: Order) => void;
  onViewOrderHistory: () => void;
}

type PrimaryPaymentChoice = 'online' | 'cod';
type OnlineSubOption = 'qr' | 'razorpay';

interface DynamicQrSession {
  mode: 'live' | 'sandbox';
  qrId: string;
  orderNumber: string;
  qrImageUrl: string;
  upiIntentUrl?: string;
  expiresAt: number;
  amountInr: number;
}

interface SandboxCheckoutSheet {
  gatewayOrderId: string;
  orderNumber: string;
  method: PaymentMethod;
  amountInr: number;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: unknown) => void) => void;
    };
  }
}

async function loadRazorpayScript(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CheckoutModal({
  open,
  user,
  items,
  settings,
  onClose,
  onOrderSuccess,
  onViewOrderHistory,
}: CheckoutModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [notes, setNotes] = useState('');

  // Two primary checkout choices: 1. Online Payment, 2. Cash on Delivery (COD)
  const [primaryChoice, setPrimaryChoice] = useState<PrimaryPaymentChoice>('online');
  const [onlineSubOption, setOnlineSubOption] = useState<OnlineSubOption>('razorpay');
  const [preferredAppMethod, setPreferredAppMethod] = useState<PaymentMethod>('Razorpay');

  // Dynamic QR state
  const [qrSession, setQrSession] = useState<DynamicQrSession | null>(null);
  const [qrStatus, setQrStatus] = useState<'idle' | 'waiting' | 'paid' | 'failed'>('idle');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(0);

  // Sandbox Razorpay Modal Sheet (when live keys aren't set yet)
  const [sandboxSheet, setSandboxSheet] = useState<SandboxCheckoutSheet | null>(null);

  // Failed/Unpaid order tracked for retry
  const [unpaidOrder, setUnpaidOrder] = useState<Order | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [saveToAddressBook, setSaveToAddressBook] = useState(true);

  const applySavedAddress = (addr: SavedAddress) => {
    setSelectedAddressId(addr.id);
    setCustomerName(addr.recipientName);
    setMobile(addr.mobile);
    setAddress(addr.address);
    setCity(addr.city || '');
    setStateName(addr.state || '');
    setPinCode(addr.pinCode);
  };

  useEffect(() => {
    if (!open || !user) {
      setSavedAddresses([]);
      setSelectedAddressId('');
      return;
    }
    setCustomerName((prev) => prev || user.displayName || '');
    const phone10 = extractIndianMobile10(user.phoneNumber);
    if (/^[6-9][0-9]{9}$/.test(phone10)) {
      setMobile((prev) => prev || phone10);
    }
    fetchCustomerProfile(user.uid)
      .then((profile) => {
        if (!profile) return;
        const list = profile.savedAddresses || [];
        setSavedAddresses(list);
        const def = list.find((a) => a.isDefault) || list[0];
        if (def) {
          setSelectedAddressId(def.id);
          setCustomerName((prev) => prev || def.recipientName);
          setMobile((prev) => prev || def.mobile);
          setAddress((prev) => prev || def.address);
          setCity((prev) => prev || def.city || '');
          setStateName((prev) => prev || def.state || '');
          setPinCode((prev) => prev || def.pinCode);
        } else {
          if (profile.name) setCustomerName((prev) => prev || profile.name);
          if (profile.mobile) setMobile((prev) => prev || profile.mobile || '');
          if (profile.defaultAddress) setAddress((prev) => prev || profile.defaultAddress || '');
          if (profile.defaultPinCode) setPinCode((prev) => prev || profile.defaultPinCode || '');
        }
      })
      .catch(() => {
        // Ignore non-fatal prefill error
      });
  }, [open, user]);

  useEffect(() => {
    if (!settings.codEnabled && primaryChoice === 'cod') {
      setPrimaryChoice('online');
    }
    if (!settings.onlineGatewayEnabled && primaryChoice === 'online') {
      setPrimaryChoice('cod');
    }
  }, [settings.codEnabled, settings.onlineGatewayEnabled, primaryChoice]);

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shippingFee =
    subtotal === 0 || subtotal >= settings.freeShippingThreshold ? 0 : settings.shippingFee;
  const totalAmount = subtotal + shippingFee;

  const finalizePaidOrder = useCallback(
    async (
      orderNumber: string,
      paymentMethod: PaymentMethod,
      paymentReference: string,
    ) => {
      if (!user) return;
      const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
      const cleanPin = pinCode.replace(/\D/g, '');

      if (unpaidOrder) {
        await markOrderPaidAfterRetry({
          orderId: unpaidOrder.id,
          paymentMethod,
          paymentReference,
        });
        const updated: Order = {
          ...unpaidOrder,
          paymentMethod,
          paymentStatus: 'paid',
          paymentReference,
          status: 'confirmed',
        };
        setUnpaidOrder(null);
        setConfirmedOrder(updated);
        onOrderSuccess(updated);
        return;
      }

      const order = await createOrder({
        user,
        orderNumber,
        customerName: customerName.trim(),
        mobile: cleanMobile,
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pinCode: cleanPin,
        items,
        subtotal,
        shippingFee,
        totalAmount,
        paymentMethod,
        paymentStatus: 'paid',
        paymentReference,
        status: 'confirmed',
        notes: notes.trim(),
        saveToAddressBook,
      });
      setConfirmedOrder(order);
      onOrderSuccess(order);
    },
    [
      user,
      mobile,
      pinCode,
      unpaidOrder,
      customerName,
      address,
      city,
      stateName,
      items,
      subtotal,
      shippingFee,
      totalAmount,
      notes,
      saveToAddressBook,
      onOrderSuccess,
    ],
  );

  const recordUnpaidFailedOrder = useCallback(
    async (orderNumber: string, paymentMethod: PaymentMethod, reason: string) => {
      setErrorMsg(reason);
      if (!user || unpaidOrder) return;
      const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
      const cleanPin = pinCode.replace(/\D/g, '');
      try {
        const failedOrder = await createOrder({
          user,
          orderNumber,
          customerName: customerName.trim(),
          mobile: cleanMobile,
          address: address.trim(),
          city: city.trim(),
          state: stateName.trim(),
          pinCode: cleanPin,
          items,
          subtotal,
          shippingFee,
          totalAmount,
          paymentMethod,
          paymentStatus: 'failed',
          status: 'pending',
          notes: notes.trim(),
        });
        setUnpaidOrder(failedOrder);
      } catch {
        // Ignore secondary write failure
      }
    },
    [
      user,
      unpaidOrder,
      mobile,
      pinCode,
      customerName,
      address,
      city,
      stateName,
      items,
      subtotal,
      shippingFee,
      totalAmount,
      notes,
    ],
  );

  // Automatic Dynamic QR Polling & Countdown Timer
  useEffect(() => {
    if (!qrSession || qrStatus !== 'waiting') return;

    const countdownInterval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((qrSession.expiresAt - Date.now()) / 1000));
      setQrSecondsLeft(remaining);
    }, 1000);

    const pollInterval = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/payments/razorpay/qr-status/${encodeURIComponent(qrSession.qrId)}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          status: 'pending' | 'paid' | 'failed';
          verified: boolean;
          paymentReference?: string;
          reason?: string;
        };

        if (data.status === 'paid' && data.verified && data.paymentReference) {
          setQrStatus('paid');
          await finalizePaidOrder(qrSession.orderNumber, 'UPI QR', data.paymentReference);
        } else if (data.status === 'failed') {
          setQrStatus('failed');
          await recordUnpaidFailedOrder(
            qrSession.orderNumber,
            'UPI QR',
            data.reason || 'QR payment failed or expired. Order marked PAYMENT FAILED.',
          );
        }
      } catch {
        // Retry silently on transient network blip
      }
    }, 2500);

    return () => {
      clearInterval(countdownInterval);
      clearInterval(pollInterval);
    };
  }, [qrSession, qrStatus, finalizePaidOrder, recordUnpaidFailedOrder]);

  if (!open) return null;

  const validateDeliveryForm = (): {cleanMobile: string; cleanPin: string} | null => {
    if (!user) {
      setErrorMsg('Please sign in via Mobile OTP or Google first to place and track your order.');
      return null;
    }
    if (items.length === 0) {
      setErrorMsg('Your cart is empty.');
      return null;
    }
    const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
    const cleanPin = pinCode.replace(/\D/g, '');

    if (customerName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return null;
    }
    if (!/^[6-9][0-9]{9}$/.test(cleanMobile)) {
      setErrorMsg('Please enter a valid 10-digit Indian mobile number.');
      return null;
    }
    if (address.trim().length < 5) {
      setErrorMsg('Please enter your complete delivery address.');
      return null;
    }
    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setErrorMsg('Please enter a valid 6-digit Indian PIN code.');
      return null;
    }
    return {cleanMobile, cleanPin};
  };

  const handleGenerateDynamicQr = async () => {
    setErrorMsg('');
    const valid = validateDeliveryForm();
    if (!valid) return;

    setSubmitting(true);
    try {
      const orderNumber = unpaidOrder?.orderNumber || `AU-${String(Date.now()).slice(-6)}`;
      const res = await fetch('/api/payments/razorpay/create-qr', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          amount: totalAmount,
          orderNumber,
          upiId: settings.upiId,
          customerName: customerName.trim(),
        }),
      });
      const data = (await res.json()) as DynamicQrSession & {error?: string};
      if (!res.ok || !data.qrId) {
        throw new Error(data.error || 'Could not generate dynamic payment QR.');
      }
      setQrSession(data);
      setQrStatus('waiting');
      setQrSecondsLeft(Math.max(0, Math.floor((data.expiresAt - Date.now()) / 1000)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'QR generation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSandboxQrTrigger = async (outcome: 'paid' | 'failed') => {
    if (!qrSession) return;
    await fetch('/api/payments/razorpay/sandbox-event', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({qrId: qrSession.qrId, outcome}),
    });
  };

  const handleSandboxGatewayAuthorize = async (simulateStatus: 'paid' | 'failed') => {
    if (!sandboxSheet) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const verifyRes = await fetch('/api/payments/razorpay/verify', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          gatewayOrderId: sandboxSheet.gatewayOrderId,
          simulateStatus,
        }),
      });
      const verified = (await verifyRes.json()) as {
        verified: boolean;
        paymentReference?: string;
        error?: string;
      };
      const sheet = sandboxSheet;
      setSandboxSheet(null);

      if (!verifyRes.ok || !verified.verified || !verified.paymentReference) {
        await recordUnpaidFailedOrder(
          sheet.orderNumber,
          sheet.method,
          verified.error || 'Online payment failed. Order marked PAYMENT FAILED — retry safely below.',
        );
        return;
      }

      await finalizePaidOrder(sheet.orderNumber, sheet.method, verified.paymentReference);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCheckout = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const valid = validateDeliveryForm();
    if (!valid) return;

    const {cleanMobile, cleanPin} = valid;

    // OPTION 2: Cash on Delivery (COD) -> Marks order as PAYMENT PENDING
    if (primaryChoice === 'cod') {
      setSubmitting(true);
      try {
        const order = await createOrder({
          user: user!,
          customerName: customerName.trim(),
          mobile: cleanMobile,
          address: address.trim(),
          city: city.trim(),
          state: stateName.trim(),
          pinCode: cleanPin,
          items,
          subtotal,
          shippingFee,
          totalAmount,
          paymentMethod: 'Cash on Delivery',
          paymentStatus: 'cod_pending',
          status: 'pending',
          notes: notes.trim(),
          saveToAddressBook,
        });
        setConfirmedOrder(order);
        onOrderSuccess(order);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to place COD order.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // OPTION 1A: Dynamic UPI QR Code
    if (onlineSubOption === 'qr') {
      await handleGenerateDynamicQr();
      return;
    }

    // OPTION 1B: Razorpay Standard Checkout (UPI, GPay, PhonePe, Paytm, Debit/Credit Cards)
    setSubmitting(true);
    const orderNumber = unpaidOrder?.orderNumber || `AU-${String(Date.now()).slice(-6)}`;
    try {
      const createRes = await fetch('/api/payments/razorpay/create-order', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          amount: totalAmount,
          method: preferredAppMethod,
          orderNumber,
          customerMobile: cleanMobile,
        }),
      });
      const gatewayData = (await createRes.json()) as {
        mode: 'razorpay' | 'sandbox';
        gatewayMode?: 'test' | 'live' | 'sandbox';
        keyId: string;
        gatewayOrderId: string;
        orderNumber: string;
        amountPaise: number;
        error?: string;
      };
      if (!createRes.ok || !gatewayData.gatewayOrderId) {
        throw new Error(gatewayData.error || 'Could not start Razorpay checkout.');
      }

      if (gatewayData.mode === 'razorpay') {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          throw new Error('Could not load Razorpay Checkout script.');
        }

        const rzpResult = await new Promise<{
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }>((resolve, reject) => {
          const rzp = new window.Razorpay!({
            key: gatewayData.keyId,
            amount: gatewayData.amountPaise,
            currency: 'INR',
            name: 'AU Special Murmura Laddu',
            description: `Order #${gatewayData.orderNumber}`,
            order_id: gatewayData.gatewayOrderId,
            prefill: {
              name: customerName.trim(),
              email: user?.email || '',
              contact: cleanMobile,
            },
            notes: {
              orderNumber: gatewayData.orderNumber,
              preferredMethod: preferredAppMethod,
            },
            theme: {color: '#0F3D2E'},
            modal: {
              ondismiss: () =>
                reject(
                  new Error(
                    'Checkout was closed before payment completed. Order marked PAYMENT FAILED — you can safely retry below.',
                  ),
                ),
            },
            handler: (resp: {
              razorpay_payment_id: string;
              razorpay_order_id: string;
              razorpay_signature: string;
            }) => resolve(resp),
          });
          rzp.on('payment.failed', (resp: unknown) => {
            const errObj = resp as {error?: {description?: string}};
            const desc = errObj?.error?.description;
            reject(
              new Error(
                desc
                  ? `Payment failed (${desc}). Order marked PAYMENT FAILED — retry safely.`
                  : 'Payment failed inside Razorpay. Order marked PAYMENT FAILED — retry safely.',
              ),
            );
          });
          rzp.open();
        });

        const verifyRes = await fetch('/api/payments/razorpay/verify', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            gatewayOrderId: rzpResult.razorpay_order_id || gatewayData.gatewayOrderId,
            razorpayPaymentId: rzpResult.razorpay_payment_id,
            razorpaySignature: rzpResult.razorpay_signature,
          }),
        });
        const verified = (await verifyRes.json()) as {
          verified: boolean;
          paymentReference?: string;
          error?: string;
        };
        if (!verifyRes.ok || !verified.verified || !verified.paymentReference) {
          await recordUnpaidFailedOrder(
            gatewayData.orderNumber,
            preferredAppMethod,
            verified.error || 'Server signature verification failed. Order marked PAYMENT FAILED.',
          );
          return;
        }
        await finalizePaidOrder(
          gatewayData.orderNumber,
          preferredAppMethod,
          verified.paymentReference,
        );
      } else {
        // Open Razorpay Test Mode Simulator Sheet when rzp_test_ keys aren't configured in Secrets yet
        setSandboxSheet({
          gatewayOrderId: gatewayData.gatewayOrderId,
          orderNumber: gatewayData.orderNumber,
          method: preferredAppMethod,
          amountInr: totalAmount,
        });
      }
    } catch (err) {
      await recordUnpaidFailedOrder(
        orderNumber,
        preferredAppMethod,
        err instanceof Error
          ? err.message
          : 'Online payment failed. Order marked PAYMENT FAILED — retry safely.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setConfirmedOrder(null);
    setQrSession(null);
    setQrStatus('idle');
    setSandboxSheet(null);
    setUnpaidOrder(null);
    setErrorMsg('');
    onClose();
  };

  const mins = Math.floor(qrSecondsLeft / 60);
  const secs = qrSecondsLeft % 60;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Checkout"
    >
      <div className="bg-[#FCFBF7] border border-[#EAE1C8] rounded-2xl max-w-4xl w-full max-h-[94vh] overflow-y-auto shadow-2xl">
        {/* Top Bar */}
        <div className="sticky top-0 z-10 bg-white border-b border-[#EAE1C8] px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-[#1E684E]" />
            <h2 className="font-display text-xl font-semibold text-[#0F3D2E]">
              {confirmedOrder ? 'Order Confirmed' : 'Secure Checkout (INR)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close checkout"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#354B40] hover:bg-[#F5F0E1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Confirmed Receipt */}
        {confirmedOrder ? (
          <div className="p-6 sm:p-10 max-w-2xl mx-auto text-center space-y-6">
            <div className="w-16 h-16 rounded-full bg-[#0F3D2E] text-[#F4CB4D] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div>
              <p className="text-xs font-semibold text-[#1E684E] uppercase tracking-wider">
                Order #{confirmedOrder.orderNumber} ·{' '}
                {confirmedOrder.paymentStatus === 'paid' ? 'PAID & CONFIRMED' : 'PAYMENT PENDING (COD)'}
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#0F3D2E] mt-1">
                Thank you, {confirmedOrder.customerName}!
              </h3>
              <p className="text-sm text-[#4A5D52] mt-2">
                {confirmedOrder.paymentStatus === 'paid'
                  ? 'Your online payment has been verified by our server and your order is confirmed for dispatch.'
                  : 'Your Cash on Delivery order is recorded as Payment Pending and awaiting admin confirmation.'}
              </p>
            </div>

            <div className="bg-white border border-[#EAE1C8] rounded-xl p-5 text-left space-y-3">
              <div className="flex justify-between text-xs text-[#546A5E]">
                <span>Payment Status</span>
                <span className="font-bold text-[#0F3D2E]">
                  {confirmedOrder.paymentStatus === 'paid' ? 'PAID' : 'PAYMENT PENDING'} ·{' '}
                  {confirmedOrder.paymentMethod}
                </span>
              </div>
              {confirmedOrder.paymentReference && (
                <div className="flex justify-between text-xs text-[#546A5E]">
                  <span>Verified Ref</span>
                  <span className="font-mono text-[#0F3D2E]">{confirmedOrder.paymentReference}</span>
                </div>
              )}
              <div className="flex justify-between text-xs text-[#546A5E]">
                <span>Delivery Address</span>
                <span className="font-medium text-[#0F3D2E] text-right max-w-xs">
                  {confirmedOrder.address} — {confirmedOrder.pinCode}
                </span>
              </div>
              <div className="pt-3 border-t border-[#F0EAE0] space-y-2">
                {confirmedOrder.items.map((item) => (
                  <div key={item.productId} className="flex justify-between text-sm">
                    <span className="text-[#354B40]">
                      {item.name} × {item.quantity}
                    </span>
                    <span className="font-semibold tabular-nums text-[#0F3D2E]">
                      ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t border-[#EAE1C8] flex justify-between font-bold text-[#0F3D2E]">
                <span>
                  {confirmedOrder.paymentStatus === 'paid' ? 'Total Paid (INR)' : 'Payable on Delivery'}
                </span>
                <span className="tabular-nums">
                  ₹{confirmedOrder.totalAmount.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onViewOrderHistory();
                }}
                className="px-6 py-3 min-h-[44px] bg-[#0F3D2E] text-white text-sm font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
              >
                Track Order History
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="px-6 py-3 min-h-[44px] border border-[#0F3D2E] text-[#0F3D2E] text-sm font-semibold rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitCheckout} className="grid grid-cols-1 lg:grid-cols-5">
            {/* Left Delivery & Payment Column */}
            <div className="lg:col-span-3 p-6 sm:p-8 space-y-6">
              {!user && <CustomerAuthPanel mode="auth" compact />}

              {errorMsg && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-xl flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="font-medium">{errorMsg}</div>
                    {unpaidOrder && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-red-700">
                        <span>
                          Order #{unpaidOrder.orderNumber} status:{' '}
                          <strong>PAYMENT FAILED</strong>. A fresh payment order will be created
                          when you retry.
                        </span>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="px-3 py-1 bg-[#0F3D2E] text-white font-semibold rounded-md hover:bg-[#16513D] cursor-pointer"
                        >
                          Retry Payment Now
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 1. Delivery Details */}
              <div>
                <h3 className="font-display text-lg font-semibold text-[#0F3D2E] mb-4">
                  1. Delivery Details
                </h3>

                {user && savedAddresses.length > 0 && (
                  <div className="mb-4 space-y-2">
                    <div className="text-xs font-medium text-[#354B40]">
                      Saved Delivery Addresses (tap to select)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {savedAddresses.map((addr) => (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => applySavedAddress(addr)}
                          className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                            selectedAddressId === addr.id
                              ? 'border-[#0F3D2E] bg-[#F5F0E1]'
                              : 'border-[#EAE1C8] bg-white hover:border-[#C9BC9C]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-bold text-[#0F3D2E]">
                            <span>{addr.label}</span>
                            {addr.isDefault && (
                              <span className="text-[10px] text-[#1E684E]">Default</span>
                            )}
                          </div>
                          <div className="text-xs text-[#354B40] truncate mt-0.5">
                            {addr.recipientName} · {addr.pinCode}
                          </div>
                          <div className="text-[11px] text-[#546A5E] truncate">
                            {addr.address}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#354B40] mb-1.5">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Aarav Sharma"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#354B40] mb-1.5">
                      Mobile Number (10 digits) *
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="9876543210"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] tabular-nums focus:outline-none focus:border-[#0F3D2E]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#354B40] mb-1.5">
                      Full Delivery Address *
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="House/Flat No., Street, Landmark, Area"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#354B40] mb-1.5">City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Jaipur"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#354B40] mb-1.5">
                      PIN Code (6 digits) *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="302006"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] tabular-nums focus:outline-none focus:border-[#0F3D2E]"
                    />
                  </div>
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="State (optional)"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
                    />
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Delivery note (optional)"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#D8CEB4] rounded-lg text-sm text-[#0F3D2E] focus:outline-none focus:border-[#0F3D2E]"
                    />
                  </div>
                  {user && savedAddresses.length < 5 && (
                    <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[#354B40] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveToAddressBook}
                        onChange={(e) => setSaveToAddressBook(e.target.checked)}
                        className="w-4 h-4 accent-[#0F3D2E]"
                      />
                      <span>Save this delivery address to my customer account</span>
                    </label>
                  )}
                </div>
              </div>

              {/* 2. Two Checkout Payment Options: Online Payment & Cash on Delivery (COD) */}
              <div className="pt-4 border-t border-[#EAE1C8] space-y-4">
                <h3 className="font-display text-lg font-semibold text-[#0F3D2E]">
                  2. Select Payment Option
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {settings.onlineGatewayEnabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setPrimaryChoice('online');
                        setErrorMsg('');
                      }}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                        primaryChoice === 'online'
                          ? 'border-[#0F3D2E] bg-[#F5F0E1] ring-1 ring-[#0F3D2E]'
                          : 'border-[#EAE1C8] bg-white hover:border-[#C9BC9C]'
                      }`}
                    >
                      <CreditCard className="w-5 h-5 text-[#0F3D2E] shrink-0 mt-0.5" />
                      <div>
                        <div className="text-sm font-bold text-[#0F3D2E]">1. Online Payment</div>
                        <div className="text-xs text-[#546A5E]">
                          Dynamic UPI QR · GPay · PhonePe · Paytm · Cards
                        </div>
                      </div>
                    </button>
                  )}

                  {settings.codEnabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setPrimaryChoice('cod');
                        setQrSession(null);
                        setQrStatus('idle');
                        setErrorMsg('');
                      }}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                        primaryChoice === 'cod'
                          ? 'border-[#0F3D2E] bg-[#F5F0E1] ring-1 ring-[#0F3D2E]'
                          : 'border-[#EAE1C8] bg-white hover:border-[#C9BC9C]'
                      }`}
                    >
                      <Truck className="w-5 h-5 text-[#0F3D2E] shrink-0 mt-0.5" />
                      <div>
                        <div className="text-sm font-bold text-[#0F3D2E]">
                          2. Cash on Delivery (COD)
                        </div>
                        <div className="text-xs text-[#546A5E]">
                          Pay cash upon delivery · Marked Payment Pending
                        </div>
                      </div>
                    </button>
                  )}
                </div>

                {/* Online Payment Mode Selector */}
                {primaryChoice === 'online' && settings.onlineGatewayEnabled && (
                  <div className="bg-white border border-[#EAE1C8] rounded-xl p-4 sm:p-5 space-y-4">
                    <div className="flex items-center gap-2 p-1 bg-[#F5F0E1] rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setOnlineSubOption('razorpay');
                          setQrSession(null);
                          setQrStatus('idle');
                        }}
                        className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          onlineSubOption === 'razorpay'
                            ? 'bg-white text-[#0F3D2E] shadow-xs'
                            : 'text-[#4A5D52] hover:text-[#0F3D2E]'
                        }`}
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>Razorpay Checkout (UPI / Cards)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOnlineSubOption('qr');
                          setSandboxSheet(null);
                        }}
                        className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          onlineSubOption === 'qr'
                            ? 'bg-white text-[#0F3D2E] shadow-xs'
                            : 'text-[#4A5D52] hover:text-[#0F3D2E]'
                        }`}
                      >
                        <QrCode className="w-4 h-4" />
                        <span>Dynamic UPI QR Code</span>
                      </button>
                    </div>

                    {onlineSubOption === 'qr' ? (
                      !qrSession ? (
                        <div className="space-y-3 text-xs text-[#4A5D52]">
                          <p>
                            Generates a unique single-use Razorpay UPI QR code for ₹
                            {totalAmount.toLocaleString('en-IN')}. Scan with Google Pay, PhonePe,
                            Paytm, or any UPI app — your order confirms automatically once verified.
                          </p>
                          <button
                            type="button"
                            disabled={submitting || !user}
                            onClick={handleGenerateDynamicQr}
                            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F3D2E] text-white text-xs font-semibold rounded-lg hover:bg-[#16513D] disabled:opacity-50 cursor-pointer"
                          >
                            <QrCode className="w-4 h-4 text-[#F4CB4D]" />
                            <span>
                              {submitting
                                ? 'Generating Unique QR...'
                                : `Generate Dynamic QR for ₹${totalAmount.toLocaleString('en-IN')}`}
                            </span>
                          </button>
                        </div>
                      ) : (
                        <div className="bg-[#FCFBF7] border border-[#EAE1C8] rounded-xl p-4 sm:p-5 space-y-4">
                          <div className="flex flex-col sm:flex-row items-center gap-5">
                            <div className="bg-white p-3 rounded-xl border border-[#D8CEB4] shrink-0">
                              <img
                                src={qrSession.qrImageUrl}
                                alt={`Dynamic UPI QR Code for Order ${qrSession.orderNumber}`}
                                className="w-44 h-44 object-contain"
                              />
                            </div>
                            <div className="flex-1 space-y-2.5 text-center sm:text-left">
                              <div className="text-xs font-semibold text-[#1E684E]">
                                Order #{qrSession.orderNumber} · ₹
                                {qrSession.amountInr.toLocaleString('en-IN')} INR
                              </div>
                              <h4 className="font-display text-lg font-semibold text-[#0F3D2E]">
                                Scan with any UPI App
                              </h4>
                              <p className="text-xs text-[#4A5D52]">
                                Automatic server verification active. Do not close until confirmed.
                              </p>
                              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0F3D2E]">
                                {qrStatus === 'waiting' ? (
                                  <>
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#D99B16]" />
                                    <span className="tabular-nums">
                                      Waiting for verification ({mins}:
                                      {String(secs).padStart(2, '0')})
                                    </span>
                                  </>
                                ) : qrStatus === 'failed' ? (
                                  <span className="text-red-700 font-semibold">
                                    Payment Failed — Order Unpaid
                                  </span>
                                ) : null}
                              </div>

                              {/* Mobile UPI Intent Launcher */}
                              {qrSession.upiIntentUrl && (
                                <div className="pt-2 flex flex-wrap justify-center sm:justify-start gap-2">
                                  <a
                                    href={qrSession.upiIntentUrl}
                                    className="px-3 py-1.5 bg-[#0F3D2E] text-white text-xs font-semibold rounded-lg hover:bg-[#16513D]"
                                  >
                                    Pay via UPI App Intent
                                  </a>
                                  <button
                                    type="button"
                                    onClick={handleGenerateDynamicQr}
                                    className="px-3 py-1.5 border border-[#D8CEB4] bg-white text-xs font-semibold text-[#0F3D2E] rounded-lg hover:bg-[#F5F0E1] cursor-pointer"
                                  >
                                    Regenerate QR
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Sandbox Verification Simulator (hidden when live Razorpay keys are set) */}
                          {qrSession.mode === 'sandbox' && qrStatus === 'waiting' && (
                            <div className="pt-3 border-t border-[#EAE1C8] flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="text-[#546A5E]">
                                Sandbox Mode (add Razorpay keys in Secrets for live UPI):
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleSandboxQrTrigger('paid')}
                                  className="px-3 py-1.5 bg-[#1E684E] text-white font-semibold rounded-md hover:bg-[#0F3D2E] cursor-pointer"
                                >
                                  Verify Test Payment
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSandboxQrTrigger('failed')}
                                  className="px-3 py-1.5 border border-red-300 text-red-700 font-semibold rounded-md hover:bg-red-50 cursor-pointer"
                                >
                                  Simulate Failure
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {(
                            [
                              'Google Pay',
                              'PhonePe',
                              'Paytm',
                              'UPI',
                              'Debit / Credit Card',
                              'Razorpay',
                            ] as PaymentMethod[]
                          ).map((method) => (
                            <button
                              key={method}
                              type="button"
                              onClick={() => setPreferredAppMethod(method)}
                              className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                preferredAppMethod === method
                                  ? 'border-[#0F3D2E] bg-[#F5F0E1] text-[#0F3D2E]'
                                  : 'border-[#EAE1C8] bg-[#FCFBF7] text-[#4A5D52] hover:border-[#C9BC9C]'
                              }`}
                            >
                              {method}
                            </button>
                          ))}
                        </div>

                        {sandboxSheet && (
                          <div className="bg-[#FCFBF7] border border-[#0F3D2E] rounded-xl p-4 space-y-3">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-[#0F3D2E]">
                                Razorpay INR Verification ({sandboxSheet.method})
                              </span>
                              <span className="font-mono text-[#546A5E]">
                                {sandboxSheet.gatewayOrderId}
                              </span>
                            </div>
                            <p className="text-xs text-[#4A5D52]">
                              Complete server-signed verification for ₹
                              {sandboxSheet.amountInr.toLocaleString('en-IN')}:
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleSandboxGatewayAuthorize('paid')}
                                className="px-4 py-2 bg-[#0F3D2E] text-white text-xs font-semibold rounded-lg hover:bg-[#16513D] cursor-pointer"
                              >
                                Authorize & Verify Payment
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleSandboxGatewayAuthorize('failed')}
                                className="px-4 py-2 border border-red-300 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-50 cursor-pointer"
                              >
                                Simulate Payment Failed
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2 text-[11px] text-[#546A5E]">
                      <ShieldCheck className="w-4 h-4 text-[#1E684E] shrink-0" />
                      <span>
                        Server-verified Razorpay INR integration. Orders are marked PAID only after
                        cryptographic payment confirmation.
                      </span>
                    </div>
                  </div>
                )}

                {primaryChoice === 'cod' && settings.codEnabled && (
                  <div className="bg-[#F5F0E1] border border-[#EAE1C8] rounded-xl p-4 flex items-start gap-3 text-xs text-[#354B40]">
                    <Clock className="w-4 h-4 text-[#9A6B06] shrink-0 mt-0.5" />
                    <span>
                      Your Cash on Delivery order will be marked <strong>PAYMENT PENDING</strong>{' '}
                      and confirmed by our team before dispatch.
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Right Summary Column */}
            <div className="lg:col-span-2 bg-[#F5F0E1] p-6 sm:p-8 border-t lg:border-t-0 lg:border-l border-[#EAE1C8] flex flex-col justify-between gap-6">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#0F3D2E] mb-4">
                  Order Summary (INR)
                </h3>
                <div className="space-y-3">
                  {items.map((item) => (
                    <div key={item.productId} className="flex items-center gap-3">
                      <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-white border border-[#EAE1C8] shrink-0">
                        {item.imageUrl.includes('image_8f6c797d') ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="absolute left-0 bottom-[-6%] w-[204%] max-w-none h-auto"
                          />
                        ) : (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-[#0F3D2E] truncate">
                          {item.name}
                        </div>
                        <div className="text-xs text-[#546A5E]">
                          {item.subtitle} · Qty {item.quantity}
                        </div>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-[#0F3D2E]">
                        ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-6 pt-4 border-t border-[#D8CEB4] space-y-2 text-sm">
                  <div className="flex justify-between text-[#4A5D52]">
                    <span>Subtotal</span>
                    <span className="tabular-nums">₹{subtotal.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-[#4A5D52]">
                    <span>Shipping</span>
                    <span className="tabular-nums">
                      {shippingFee === 0 ? 'FREE' : `₹${shippingFee.toLocaleString('en-IN')}`}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#D8CEB4] flex justify-between text-base font-bold text-[#0F3D2E]">
                    <span>Total Payable</span>
                    <span className="tabular-nums">₹{totalAmount.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {!(primaryChoice === 'online' && onlineSubOption === 'qr' && qrSession) && (
                  <button
                    type="submit"
                    disabled={submitting || !user}
                    className="w-full py-3.5 px-5 min-h-[48px] bg-[#EAB308] text-[#09261C] text-sm font-bold rounded-lg hover:bg-[#D99B16] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {submitting
                      ? 'Processing...'
                      : primaryChoice === 'cod'
                      ? `Confirm COD Order · ₹${totalAmount.toLocaleString('en-IN')}`
                      : onlineSubOption === 'qr'
                      ? `Generate QR to Pay ₹${totalAmount.toLocaleString('en-IN')}`
                      : unpaidOrder
                      ? `Retry Razorpay Payment · ₹${totalAmount.toLocaleString('en-IN')}`
                      : `Pay ₹${totalAmount.toLocaleString('en-IN')} via ${preferredAppMethod}`}
                  </button>
                )}
                <p className="text-xs text-center text-[#546A5E]">
                  100% Pure · Homemade · No Preservatives
                </p>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
