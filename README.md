# RentNest Server: Equipment Rental Platform API

The Express + MongoDB API behind **RentNest**, an equipment rental marketplace where owners list construction, photography, vehicle, agriculture, electronics and event equipment, and customers book it for a period and pay with Stripe.

- **Live API:** https://equipment-rental-server-theta.vercel.app
- **Live site:** https://equipment-rental-client-one.vercel.app
- **Client repo:** https://github.com/Ikhlasrahman/equipment-rental-client

## Key features

- **JWT verification**: `verifyToken` checks BetterAuth-issued JWTs against the client's JWKS (`jose`).
- **Role-based middlewares**: `verifyRenter`, `verifyOwner` and `verifyAdmin` read the role from the database, so role changes apply at once.
- **Equipment CRUD with approval**: owners create listings as `pending`; admins approve, reject, update or delete them. An owner's edit sends the listing back to `pending`.
- **Server-side search, filters, sorting and pagination**: one aggregation pipeline handles search by name, location or category; filters for category, rental type, price range and availability; sorting by price or newest; and `$facet` paging.
- **Live availability**: units free today and for any date range are calculated from paid and in-checkout bookings, so overlapping bookings can't overbook.
- **Bookings and Stripe Checkout**: the server prices the booking (days → weekly/monthly periods × quantity), creates a Checkout Session, and confirms payment with Stripe before marking the booking paid and recording a payment.
- **Stripe webhook** (optional) as a backup confirmation path.
- **Favorites** for customers.
- **Admin tools**: list users, change roles, delete users; monitor and manage every rental.
- **Analytics**: admin (users, equipment, bookings, pending approvals, completed rentals, revenue, monthly bookings and revenue) and owner (listings, completed rentals, earnings, monthly earnings) via MongoDB aggregation.
- **Cron job**: `node-cron` locally and Vercel Cron in production mark paid bookings as `completed` after their end date.
- JSON 404 and error handlers.

## API overview

| Method | Path | Access |
|---|---|---|
| GET | `/equipment` (search, filters, sort, page) · `/equipment/featured` · `/equipment/categories` · `/stats` | public |
| GET | `/equipment/:id` | logged in |
| POST · GET | `/equipment` · `/equipment/mine` | owner |
| PATCH · DELETE | `/equipment/:id` | owner (own) / admin |
| GET · POST · DELETE | `/favorites`, `/favorites/ids`, `/favorites/:equipmentId` | customer |
| POST | `/bookings/checkout` | customer |
| GET | `/bookings/mine` · PATCH `/bookings/:id/cancel` | customer |
| GET | `/bookings/owner` · `/owner/analytics` | owner |
| POST | `/payments/confirm` · GET `/payments/mine` | customer |
| GET · PATCH · DELETE | `/admin/users…`, `/admin/equipment…`, `/admin/bookings…`, `/admin/analytics` | admin |

## npm packages

`express` · `mongodb` (native driver) · `cors` · `jose` · `stripe` · `node-cron`

## Run locally

```bash
npm install
cp .env.example .env   # then fill in the values
npm run dev
```
