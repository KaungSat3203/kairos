# Kairos frontend

## Local development

Start the backend (using the backend's ignored `.env` for database and auth
configuration):

```bash
cd backend
npx prisma migrate deploy
npm run start:dev
```

In another terminal, start the frontend:

```bash
cd frontend
npm run dev
```

The frontend is served at [http://localhost:3001](http://localhost:3001) and
uses the local API at `http://localhost:3000` by default. Set
`NEXT_PUBLIC_API_URL=https://kairos-zizq.onrender.com` in `frontend/.env.local`
to run the local frontend against the deployed API instead.

## Production

The production frontend defaults to
`https://kairos-zizq.onrender.com` for its API. To override it, set
`NEXT_PUBLIC_API_URL` in the Vercel project's environment variables and
redeploy.

The backend allows the production frontend and local development origin by
default. If setting `FRONTEND_URL` on Render, provide both as a
comma-separated list:

```text
https://thekairos-keys.vercel.app,http://localhost:3001
```

The frontend and API are on different sites, so the production refresh cookie
uses `SameSite=None; Secure`. If `AUTH_COOKIE_SAME_SITE` is explicitly set in
Render, set it to `none`. Redeploy the backend after changing these settings.

## Google sign-in setup

Configure an OAuth 2.0 **Web application** client in Google Cloud Console.
Add these authorized redirect URIs:

```text
https://kairos-zizq.onrender.com/auth/google/callback
http://localhost:3000/auth/google/callback
```

Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and the matching
`GOOGLE_CALLBACK_URL` in Render and local `backend/.env`. Production should use
the Render callback URL; local development should use the localhost callback.
The backend `.env.example` contains placeholders only. The flow requests only
`openid email profile`; Google access tokens are not retained.
Apply the additive Google identity migration with `npx prisma migrate deploy`
before serving the updated backend.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
