# GoTravels

GoTravels is a MERN stack travel booking website with personalized package recommendations for each user.

## Features

- User signup and login with Clerk
- Admin role for package management
- Travel package listing and details
- Booking system
- My bookings page
- Post-booking customer feedback with comment and 5-star review
- Customer support enquiry form
- Personalized package recommendations based on budget, interests, travel style, and preferred destinations
- National and international package/custom trip customization
- Sandbox payment validation with successful and failed payment states, plus optional Stripe Checkout
- Optional AI chatbot route that can use OpenRouter free models, OpenAI, or a local package-aware fallback

## Project Structure

```text
gotravels/
  client/   React + Vite frontend
  server/   Node.js + Express + MongoDB backend
```

## Setup

1. Install dependencies:

```bash
npm install
npm run install:all
```

2. Create a real server env file:

```bash
copy .env.example server\.env
```

3. Update `server/.env` with your MongoDB Atlas connection string and JWT secret.

4. Start both apps:

```bash
npm run dev
```

Optional: create a demo admin and sample travel packages:

```bash
npm run seed --prefix server
```

Frontend: `http://localhost:5173`

Backend: `http://localhost:5000`

## Admin User

Set these values in `server/.env`, then run the seed command:

```env
ADMIN_NAME=GoTravels Admin
ADMIN_EMAIL=admin@gotravels.test
ADMIN_PASSWORD=admin123
```

Then login through the app with that email and password.

## Environment Variables

```env
PORT=5000
MONGODB_URI=
JWT_SECRET=
CLIENT_URL=http://localhost:5173
OPENAI_API_KEY=
OPENROUTER_API_KEY=
OPENROUTER_MODEL=openrouter/free
ADMIN_NAME=
ADMIN_EMAIL=
ADMIN_PASSWORD=
STRIPE_SECRET_KEY=
STRIPE_CURRENCY=inr
CLERK_SECRET_KEY=
VITE_CLERK_PUBLISHABLE_KEY=
```


