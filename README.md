# Community management

A small management portal for an apartment community. It runs entirely inside Firebase's free (Spark) plan: no card, no server, no build step.
Made for the Srimitra Springwoods Owners Association; the name and logo in `public/` and `brand/` are theirs, so put in your own.

- **Google sign-in.** Residents join with a weekly registration code, or ask and wait for approval.
- **Booking** of shared places and things (gym, ladder), without double bookings and with a daily limit for each flat.
- **Visitors.** Residents pre-approve; security records arrivals and exits; each flat sees its own log.
- **Complaints and issues**, private to the flat and the administrators.
- **Information centre** with text, YouTube links, and members-only videos that stream from Firestore and stay on the device.

## Set up
1. Create a Firebase project and a web app in it. Turn on Authentication › Google.
2. `npm install`, then copy `settings.example.json` to `settings.local.json` and fill it in. `adminEmail` becomes the first administrator. This file is never committed.
3. Set the flats: `FLATS` in `public/lib.js`, and the matching pattern `^[1-4]0[1-6]$` in `firestore.rules`.
4. `npx firebase login`, then `npm run deploy`.
5. Optional: to email the administrator about complaints and the weekly registration code, paste `build/Code.gs` and `mailer/appsscript.json` into a project at script.google.com under the administrator's account, and run `setup` once.

`npm test` runs the unit, permission and browser tests on local emulators (Java 21 and Chrome; no account needed).

## Good to know
- Every permission is in `firestore.rules`; the page only hides buttons.
- Cloud Storage and Cloud Functions need a paid plan, so neither is used. Uploaded videos (up to 40 MB) are kept in Firestore in 900 KB pieces.
- Never put a live registration code in the code or the tests.
