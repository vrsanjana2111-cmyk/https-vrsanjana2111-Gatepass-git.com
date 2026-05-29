# Gatepass & Outpass Permission Portal

This app supports student, faculty, and warden registration, login, pass requests, approvals, and history tracking.

## Features
- Student registration with required details and photo upload
- Student login with password-protected sessions
- Gatepass vs Outpass determination by duration
- Faculty approval for Gatepass requests
- Warden approval for Gatepass and Outpass requests, filtered by boys/girls hostel
- Notifications via email and SMS with optional Twilio SMS support
- Request history and approval slips

## Setup
1. Install dependencies:

   ```powershell
   npm install
   ```

2. Create the database automatically by running the app:

   ```powershell
   npm start
   ```

3. Optional email setup using environment variables:

   - `EMAIL_HOST`
   - `EMAIL_PORT`
   - `EMAIL_USER`
   - `EMAIL_PASS`
   - `SESSION_SECRET`

4. Optional Twilio SMS setup (if you want real SMS delivery):

   - `TWILIO_ACCOUNT_SID`
   - `TWILIO_AUTH_TOKEN`
   - `TWILIO_FROM`

5. Notification API endpoints (for testing):

   - `POST /api/notify/email` with JSON `{ "to":"email@example.com", "subject":"Subject", "message":"Body" }`
   - `POST /api/notify/sms` with JSON `{ "phone":"1234567890", "message":"Text" }`
   - `GET /api/notify/test` returns a simple availability check

If email is not configured, the app logs email content to the console.

## Run

```powershell
npm start
```

Then visit `http://localhost:3000`.
