# Twiggy Genie frontend

React + TypeScript app built with Vite, Tailwind CSS, shadcn/ui, and Clerk.

## Run locally

1. Make sure `frontend/.env` contains `VITE_CLERK_PUBLISHABLE_KEY` from your Clerk instance.
2. From this directory, install dependencies and start Vite:

```bash
npm install
npm run dev
```

The auth pages are available at `/sign-in` and `/sign-up`. Clerk handles the authentication flow; the app redirects signed-in users to `/profile-setup` while the profile onboarding screen is built next.
