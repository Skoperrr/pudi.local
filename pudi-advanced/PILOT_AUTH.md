# Limited Pudi Local pilot

This is invite-only login for a small live pilot. Demo mode remains fictional and
doesn't call the auth, live listing, or live chat services. Creating a participant
doesn't check the seller's identity, livestock health or ownership. There is no
public signup, address sharing, payment, or automatic invitation delivery.

1. Configure the Vercel services, FastAPI/PostGIS/Redis and exact allowed HTTPS
   origins as documented in the [advanced README](README.md). Use a separate,
   access-controlled staging database and Redis namespace for test accounts.
   Start with the demo enabled; use the live mode switch to test real accounts.
2. Apply the reviewed database migrations in order as the database owner. Set
   `PILOT_AUTH_ENABLED=true` on the FastAPI service only once 004 is applied.
   Leave `SESSION_COOKIE` at `__Host-pudi_session` for HTTPS. For local HTTP only,
   use `SESSION_COOKIE=pudi_session` and an exact localhost origin, e.g.
   `ALLOWED_ORIGINS=["http://localhost:5173"]`.
3. From the advanced project directory, issue one unique code per participant:
   ```sh
   python -m backend.issue_pilot_invite --new-display-name "Pilot buyer"
   python -m backend.issue_pilot_invite --new-display-name "Pilot farmer"
   ```
   The CLI prompts without echo for the database administration DSN unless the
   separate `PUDI_PILOT_ADMIN_DATABASE_URL` is set. Use a trusted machine, not a CI
   run or shared terminal. Keep the plaintext code private, hand it to the
   intended participant using an approved channel, and keep only the account
   UUID in an access-controlled participant list for reissue.
   `python -m backend.issue_pilot_invite --user-id ACCOUNT_UUID` issues a
   replacement without creating a duplicate account. A new code invalidates any
   previous unused code for that account.
4. Codes expire after 24 hours by default (configurable from 1–72 hours) and can
   be used once. Sessions expire after eight hours; issue a fresh invitation
   when a participant needs to return. Until a permanent login provider is
   connected, treat the pilot as a supervised, limited test. To remove access,
   a trusted administrator can disable the account. Session validation and
   active WebSocket participant checks then reject the account.
5. In two separate browsers, sign in, publish one staging-only listing from the
   farmer account, find it by town from the buyer account, and initiate a
   conversation. Reopen chat as both users and confirm replies and history. Test
   that a third account cannot access the room, and that sign-out revokes access.
   Chat uses HTTPS to send and poll for updates. Separately validate
   sending as well as receiving on the deployed domain before
   inviting participants. Do not use public seller photos or contact details
   during the test.

Once staging passes, start with a few consenting farmers around Polokwane and
track whether buyers can find stock and arrange viewings. Have a way to remove
test or withdrawn listings. Keep existing chat authentication and rate limits,
and add host-level request limits if the Vercel edge delegates to a shared peer
address. A pilot code proves possession of the invitation, not a civil identity
or an email/phone number.
