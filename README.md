# Sri Label: Online Store

Storefront and admin panel for **Sri Label**, built as a static site (HTML, CSS, JavaScript) on **Firebase**. No build step is required.

## Features

- Customer storefront: home, shop, product detail, cart, checkout, order confirmation, about, contact
- Products and orders stored in **Cloud Firestore** (`products`, `orders` collections)
- Order confirmation emails via **EmailJS**
- Push notification service worker (`firebase-messaging-sw.js`, Firebase Cloud Messaging)
- Admin panel with **Firebase Authentication** (email and password) to manage products, stock and order status
- Hosted on **Firebase Hosting** (two targets: storefront and admin)

## Project structure

```
.
├── index.html, shop.html, product-detail.html, cart.html,
│   checkout.html, order-success.html, about.html, contact.html, 404.html
├── app.js                       # storefront logic (Firestore, cart, checkout, EmailJS)
├── admin.html                   # admin panel (served by the "main" hosting target)
├── admin/index.html             # admin panel (served by the "admin" hosting target)
├── firebase-messaging-sw.js     # FCM service worker
├── firebase.json                # Hosting configuration (targets: main, admin)
├── .firebaserc                  # Firebase project and hosting target mapping
├── img/                         # images
└── vid/                         # hero videos
```

## Run locally

Serve the folder with any static server:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Product and order features need network access to the Firebase project.

## Deploy

Requires the [Firebase CLI](https://firebase.google.com/docs/cli) and access to the Firebase project.

```bash
firebase login
firebase deploy --only hosting
```

Hosting targets are defined in `.firebaserc`: `main` (storefront) and `admin` (admin panel).

## Configuration notes

- The Firebase web config and the EmailJS public key are in client-side code (`app.js`, `admin.html`, `admin/index.html`, `firebase-messaging-sw.js`). Those values are public by design, so data access must be protected by **Firestore Security Rules** and Firebase Auth. The rules file is not part of this repository; keep a copy under version control (for example `firestore.rules`).
- Never commit service account keys, private keys or `.env` files. The `.gitignore` excludes them.
