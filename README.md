# Shafhaven Wish Lists

The welcome page links directly to active lists in alphabetical order. Visitors can view lists and mark purchases without a key. Open editor lets each owner choose their list and enter their private key. Each editor shows all gifts on its own list and keeps purchase status hidden.

## Local preview

Use Node 24. Run npm install, then npm run dev.
Open http://127.0.0.1:4173/ and choose Open editor. Use `local-editor` for Kristian and for Manage lists.
Share the welcome page: http://127.0.0.1:4173/ (local testing only).
Local changes are saved in a local SQLite file. Start with an empty list on the live site.

## Vercel deployment

1. Extract the ZIP, push the project to a GitHub repository, and import it into Vercel. Choose Other and Node 24. The included Vercel config serves the frontend and routes.
2. Connect a Neon Postgres database through the Vercel Marketplace. Set DATABASE_URL to the pooled Postgres connection URL. The database role needs permission to create the gifts table on first use.
3. Keep the existing `OWNER_KEY` as the admin key and Kristian's initial editor key. Deploy with the existing database connection.
4. Use Copy shopper link in either editor to share that list directly, or share the homepage to let family choose.

The database creates the list directory and adds the gift list column on first use. Existing gifts without a list are assigned to Kristian. Existing `/shop` and `/owner` links still open Kristian's list. Jaime will appear after redeeming an invite created with the name Jaime, which also reconnects any gifts already stored under his original list ID. The site no longer reads `JAIME_OWNER_KEY`.

## Invite and reset links

Open **Open editor → Manage lists** and enter `OWNER_KEY`. Enter a name, create an invite, then send the link privately. The recipient sets their editor key and their list appears on the homepage. Links expire after 24 hours and are single use. You can revoke a pending link or generate a replacement from the list's row.

If someone forgets their editor key, create a reset link from their row. Redeeming it replaces the editor key while preserving the list, gifts, and purchase marks. Resetting Kristian's editor key leaves `OWNER_KEY` as the admin key.

Photos are optional and accept JPEG, PNG, and WebP. The browser resizes and compresses photos before saving. Shoppers can undo new purchase marks from the same browser and device. Undo receipts survive refreshes unless browser storage is cleared or unavailable. Earlier purchase marks do not have undo receipts. The database role needs ALTER TABLE permission for the automatic undo_hash migration. Anyone who opens the website can see available gifts and mark purchases, including you. Keep the shopper link out of your bookmarks if you want to preserve the surprise.
