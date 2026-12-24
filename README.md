# E-commerce-Platform

| Folder | What it is | Address |
| --- | --- | --- |
| `backend/` | API | http://localhost:4000/api |
| `frontend/` | Website for customers, with the admin dashboard at `/admin` | http://localhost:4001 |
| `mobile/` | Phone app (Expo) | |
| `packages/shared/` | Types used by all of them | |

The website and phone app are in Khmer, with a switch to English.

## Database

PostgreSQL. The 14 tables are defined in [backend/src/entities.ts](backend/src/entities.ts).
Ids are UUIDs and money is stored in whole cents.

`npm run setup` in `backend` creates the `shop` database, the admin account and,
if the shop is empty, sample data ([backend/src/seed.ts](backend/src/seed.ts)).
It does not convert a database made by an earlier version: use a new one.

To show the sample product photos, add `s25.jpg`, `buds.jpg` and `tshirt.jpg`
to `backend/public/img`.

## How it works

- **Roles:** `customer`, `shop` (given when a shop application is approved),
  `admin` (runs the dashboard) and `master` (an admin who also changes roles).
  `npm run setup` makes the `ADMIN_EMAIL` account the master. On the Users page
  the master adds, edits, blocks and deletes accounts. An account with orders
  or a shop can be blocked but not deleted.
- **Cart:** visitors can fill a cart before logging in. It moves into their
  account when they log in or register.
- **Shops:** a logged-in customer applies on `/open-shop`; an admin approves or
  rejects it (with a reason) on `/admin/shops`. A rejected customer can apply
  again. An approved shop has its own dashboard at `/shop` for its payment QR
  code, products and orders.
- **Paying a shop:** checkout makes one order for each shop, each with its own
  delivery fee. The customer scans the shop's QR code and uploads the receipt;
  the shop checks its bank account and approves or rejects it. The website's own
  products are still paid to the account in `.env` and checked by an admin.
- **Google sign-in:** set `GOOGLE_CLIENT_ID` in `backend/.env`. If a password
  account already uses the same Gmail address, signing in with Google takes it
  over and the old password stops working. Admin accounts are never linked.
  The phone app shows the button only in a development or store build, not in
  Expo Go. In the same Google project, create an **Android** client (package
  `com.shopkh.app` and the build's SHA-1) and, for iPhone, an **iOS** client
  (bundle ID `com.shopkh.app`). Put the iOS client ID in `mobile/.env` as
  `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` before building (for a cloud build, add it with
  `eas env:create`). Set it before any iPhone build.
- **Orders:** `pending_payment` → `paid` → `shipped` → `delivered`, and can end
  as `cancelled` or `refunded`. Stock is taken when the order is placed.
- **Payment:** an admin can mark an order as paid. A payment service can also
  report it, see below.

### Payment messages

`POST /api/webhooks/payments/<provider>` with the header `X-Signature`: the
hex HMAC-SHA256 of the request body, keyed with `PAYMENT_WEBHOOK_SECRET`.

```json
{ "eventId": "evt_1", "orderNumber": "ORD-XXXXXXXX", "providerRef": "pay_1", "status": "succeeded", "amount": 15700 }
```

`status` is `pending`, `succeeded`, `failed` or `refunded`; `amount` is in cents.
A repeated `eventId` is ignored.

## Not built yet

- A connection to a real payment service (each one needs its own adapter).
- Password reset: the table is there, but sending email is not.
- QR payments are not detected automatically: someone checks each receipt.
- Unpaid orders keep their stock until an admin cancels them.
