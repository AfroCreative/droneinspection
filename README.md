# Drone roof inspection app

Public booking page, private dashboard and client report links for a drone roof inspection business in Columbus, Ohio.

- `/` public prices, live estimate and request form
- `/app` owner dashboard: jobs, preflight weather and airspace, photo markup, reports, quotes, invoices, clients, expenses, prices
- `/view#token` quote, report or invoice for one client, active only while the owner shares it

Plain HTML and JavaScript in `public/`, one serverless function in `api/index.js`, Postgres for data and photos. Prices and quote math live in `public/pricing.js`.

## Environment variables

| Name | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (Neon) |
| `SESSION_SECRET` | Long random string that signs logins |
| `SETUP_CODE` | One-time code for creating the owner login at `/app` |

Tables are created on first use. To reset a forgotten password, delete the row in the `owner` table and open `/app` with the setup code.

## Run it locally

`npm install`, then `npm run dev` (in-memory database, setup code `devcode`). `npm test` runs the API tests.
