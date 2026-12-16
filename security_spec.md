# Security Specification & Dirty Dozen Audit — AU Special Murmura Laddu

## 1. Data Invariants
1. **Product Catalog Integrity**: Only verified admins (`isAdmin()`) may create, update, or delete `/products/{productId}`. Prices must be positive numbers (`> 0`), stock must be non-negative integers (`>= 0`), and `id` must match the path parameter and regex `^[a-zA-Z0-9_\-]+$`.
2. **Order Identity & PII Isolation**: Every order in `/orders/{orderId}` must have `userId == request.auth.uid` on creation, verified email (`email_verified == true`), valid 10-digit Indian mobile (`^[6-9][0-9]{9}$`), and valid 6-digit Indian PIN (`^[1-9][0-9]{5}$`). Only the owning customer or an admin may read (`get`/`list`) an order.
3. **Order State & Tamper Protection**: Customers create orders in `'pending'` status only. Customers cannot modify `items`, `subtotal`, `totalAmount`, `paymentStatus`, or advance fulfillment status (`confirmed`/`packed`/`shipped`/`delivered`); only admins may transition order status.
4. **Customer PII Isolation**: `/customers/{userId}` contains sensitive PII (`email`, `mobile`, `defaultAddress`, `defaultPinCode`). Read access is restricted strictly to `isOwner(userId)` or `isAdmin()`. Blanket `list` is restricted to `isAdmin()`.
5. **Store Settings Protection**: `/settings/store` is publicly readable for storefront shipping/payment toggles (`codEnabled`, `upiId`, `freeShippingThreshold`), and writable exclusively by `isAdmin()`.
6. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on creation and update.

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Admin Self-Promotion**: Customer writes `/admins/{uid}` with `{ email, role: 'admin' }` -> Rejected (`isAdmin()` required).
2. **Unverified Email Order Spoofing**: Attacker with `email_verified: false` attempts `POST /orders/{id}` -> Rejected (`isVerifiedUser()` fails).
3. **Spoofed Admin Email without Verification**: User sets token email matching admin with `email_verified: false` -> Rejected (`isVerifiedUser()` fails).
4. **Cross-User Order Hijacking**: User A creates order with `userId: userB` -> Rejected (`incoming().userId == request.auth.uid` fails).
5. **Price / Total Tampering After Creation**: User updates `/orders/{id}` changing `totalAmount: 1` -> Rejected (`affectedKeys().hasOnly(['status', 'updatedAt'])` and `status == 'cancelled'` enforced for non-admins).
6. **Order Status Escalation**: Customer updates own order to `status: 'delivered'` -> Rejected (only `'cancelled'` from `'pending'` allowed for customers).
7. **Shadow Ghost Field Injection on Product**: Payload adds `isApproved: true` or `discountHack: 99` -> Rejected (`keys().hasOnly(...)` fails).
8. **1MB String Resource Exhaustion (DoW)**: Attacker passes 100KB string into `customerName`, `address`, or `orderId` -> Rejected (`.size()` and `isValidId()` fail).
9. **Unbounded Items Array Attack**: Order submitted with 50 items or empty `items: []` -> Rejected (`items.size() >= 1 && items.size() <= 20`).
10. **PII Blanket Scraping**: Authenticated User A executes `list` on `/customers` or `/orders` without `userId == request.auth.uid` -> Rejected (`allow list` enforces `existing().userId == request.auth.uid` / `isAdmin()`).
11. **Backdated Timestamp Forgery**: Payload passes `createdAt: "2020-01-01"` -> Rejected (`incoming().createdAt == request.time`).
12. **Non-Admin Store Setting Tampering**: Customer updates `/settings/store` setting `shippingFee: 0` or `upiId: "attacker@upi"` -> Rejected (`isAdmin()` required).
