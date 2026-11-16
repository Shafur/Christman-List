# Shafhaven Wish Lists

The welcome page links directly to active lists in alphabetical order. Visitors can browse and mark purchases without signing in. Open editor uses Google sign-in and opens the signed-in owner's list. The editor keeps purchase status hidden.

## Local preview

Use Node 24. Run npm install, then npm run dev.
Open http://127.0.0.1:4173/. Under Open editor → Manage lists, use `local-editor` as the default local admin key. To try Google sign-in locally, set `APP_ORIGIN=http://127.0.0.1:4173` and provide `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for a Google OAuth web client with `http://127.0.0.1:4173/api/oauth` registered as a redirect URI.
Share the welcome page: http://127.0.0.1:4173/ (local testing only).
Local changes are saved in a local SQLite file. Start with an empty list on the live site.

## Vercel deployment

1. Extract the ZIP, push the project to a GitHub repository, and import it into Vercel. Choose Other and Node 24. The included Vercel config serves the frontend and routes.
2. Connect a Neon Postgres database through the Vercel Marketplace. Set DATABASE_URL to the pooled Postgres connection URL. The database role needs permission to create the gifts table on first use.
3. Keep `OWNER_KEY` for Manage lists. Create a Google OAuth web client with `https://christmas.shafehaven.com/api/oauth` as the authorized redirect URI. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `APP_ORIGIN=https://christmas.shafehaven.com` in Vercel Production and deploy. If the Google app is in Testing, add each editor as a test user in Google Cloud. Generate and open invites on the configured site origin.
4. Use Copy shopper link in either editor to share that list directly, or share the homepage to let family choose.

The database role needs permission to create and alter the app tables. Previously published lists and gifts stay public. Existing editor passwords are replaced by Google sign-in. Use Manage lists to create a connection link for Kristian and any existing owners. A new list appears after its owner connects a Google account. Each Google account can edit one list.

## Invite and account connection links

Open **Open editor → Manage lists** and enter `OWNER_KEY`. Enter a name, create an invite, then send the link privately. The recipient signs in with Google to connect their list. Links expire after 24 hours and are single use. You can revoke a pending link or generate a replacement.

Owners recover forgotten Google passwords through Google. If an owner needs to switch accounts, create a relink link from their row. Redeeming it transfers editing access and preserves the list, gifts, and purchase marks.

Photos are optional and accept JPEG, PNG, and WebP. The browser resizes and compresses photos before saving. Shoppers can undo new purchase marks from the same browser and device. Undo receipts survive refreshes unless browser storage is cleared or unavailable. Earlier purchase marks do not have undo receipts. The database role needs ALTER TABLE permission for the automatic undo_hash migration. Anyone who opens the website can see available gifts and mark purchases, including you. Keep the shopper link out of your bookmarks if you want to preserve the surprise.
