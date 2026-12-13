# Unit Test — Panganesia Frontend

Framework: **Jest + ts-jest**. Semua dependency eksternal (prisma, next-auth, midtrans, nodemailer, dll) di-mock,
jadi **tidak perlu database, `.env`, maupun internet** untuk menjalankan tes.

## Cara menjalankan

Dari root project (folder yang berisi `package.json`):

```bash
# 1. Install dependency project + Jest (sekali saja)
npm install --legacy-peer-deps
npm install -D --legacy-peer-deps jest ts-jest @types/jest

# 2. Jalankan semua tes (+ tabel hasil per file)
npm test

# 3. Jalankan dengan tabel coverage
npm run test:coverage

# Opsional
npx jest _tests/cart              # satu folder saja
npx jest _tests/cart/cart.test.ts # satu file saja
npx jest -t "TC-7"                # satu test case saja
SHOW_LOGS=1 npm test              # tampilkan console.log/error dari kode aplikasi
```

> `--legacy-peer-deps` diperlukan karena `next-auth@4` meminta `nodemailer@^7` sedangkan project memakai `nodemailer@^8`.

Laporan coverage HTML: `coverage/index.html`.

## File tes

| Folder / File | Cakupan | Jumlah tes |
|---|---|---|
| address/address.test.ts | /api/addresses | 13 |
| admin/admindashboard.test.ts | GET /api/admin/dashboard | 14 |
| admin/adminleaderboard.test.ts | /api/admin/leaderboard/{pengguna,produk,resep} | 23 |
| auth/login.test.ts | NextAuth authorize + callbacks signIn/jwt/session | 27 |
| auth/register.test.ts | POST /api/register | 7 |
| auth/resetpassword.test.ts | POST /api/reset-password (+ confirm) | 12 |
| cart/cart.test.ts | GET/POST/PUT/DELETE /api/cart + /bulk | 32 |
| checkout/checkout.test.ts | POST /api/checkout | 34 |
| orders/order.test.ts | GET /api/orders + PATCH /api/orders/[id]/status | 30 |
| orders/ordercancel.test.ts | /api/orders/[id]/cancel | 16 |
| products/products.test.ts | GET/POST/PUT/DELETE /api/products | 27 |
| profile/profile.test.ts | GET /api/profile | 7 |
| reviews/reviews.test.ts | /api/reviews | 16 |
| **Total** | **13 file** | **258** |

Folder `support/` berisi pembungkam log (`silence-console.js`) dan reporter tabel hasil (`table-reporter.js`).
