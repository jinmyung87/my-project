/**
 * npm run vapid — prints new web-push keys + a CRON_SECRET as .env lines (nothing is written to disk).
 * Paste them into .env.local (local) or the hosting provider's environment variables (Vercel).
 * Keep VAPID_PRIVATE_KEY and CRON_SECRET secret. Changing the VAPID keys later invalidates every subscription
 * (browsers re-subscribe automatically on their next visit).
 */
import { randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";

const { publicKey, privateKey } = generateVAPIDKeys();
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log(`VAPID_SUBJECT=mailto:you@example.com`);
console.log(`CRON_SECRET=${randomBytes(32).toString("base64url")}`);
