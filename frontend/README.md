# Twiggy Genie frontend

React + TypeScript app built with Vite, Tailwind CSS, shadcn/ui, and Clerk.

## Run locally

1. Make sure frontend/.env contains VITE_CLERK_PUBLISHABLE_KEY from your Clerk instance.
2. Set VITE_API_BASE_URL to the FastAPI server URL. It defaults to http://localhost:8000.
3. From this directory, install dependencies and start Vite:

    npm install
    npm run dev

The auth pages are available at /sign-in and /sign-up. After signing in, users complete their profile at /profile-setup. Saving opens the Genie learns review and then the ordering chat at /genie. The chat streams assistant replies and tool traces and keeps the authenticated user's cart visible.
