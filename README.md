# E-commerce-Platform

| Folder | What it is | Address |
| --- | --- | --- |
| `backend/` | API | http://localhost:4000/api |
| `frontend/` | Website for customers, with the admin dashboard at `/admin` | http://localhost:4001 |
| `mobile/` | Phone app (Expo) | |
| `packages/shared/` | Types used by all of them | |

## Database

The design is in [backend/src/entities.ts](backend/src/entities.ts), with tables
listed in foreign-key-safe order. [backend/src/seed.ts](backend/src/seed.ts) fills
them with sample data in that order. `cart_items` is one extra table for the saved cart.

`npm run setup` in `backend` creates the `shopkh` database and seeds it if it is empty.
To show product photos, put files in `backend/public` that match the paths in
`product_images`, for example `backend/public/img/buds.jpg`.

Stored and seeded, but not used by the apps yet: choosing a product variant,
coupons, online payment, shipment tracking, reviews, wishlists (the website keeps
its own in the browser), favorites, ratings, notifications and feedback.
