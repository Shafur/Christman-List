# Shafhaven Wish Lists

A welcome page with two large buttons: View Kristian's Christmas List and Open editor. Visitors need no key to view gifts or mark purchases; the editor requires OWNER_KEY. The editor always shows all gifts and receives no purchase status. The shopper view hides purchased gifts. A single conditional database update prevents two shoppers from marking the same gift purchased.

## Local preview

Use Node 24. Run npm install, then npm run dev.
Open http://127.0.0.1:4173/owner with editor key local-editor.
Share the welcome page: http://127.0.0.1:4173/ (local testing only).
Local changes are saved in a local SQLite file. Start with an empty list on the live site.

## Vercel deployment

1. Extract the ZIP, push the project to a GitHub repository, and import it into Vercel. Choose Other and Node 24. The included Vercel config serves the frontend and routes.
2. Connect a Neon Postgres database through the Vercel Marketplace. Set DATABASE_URL to the pooled Postgres connection URL. The database role needs permission to create the gifts table on first use.
3. Set OWNER_KEY to a private random secret and deploy. SHOPPER_KEY is no longer required. For each secret, run: node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
4. Bookmark /owner and sign in with OWNER_KEY. Add your gifts. Use Copy shopper link to copy the welcome page URL and send it to family. No shopper key is needed.

Photos are optional and accept JPEG, PNG, and WebP. The browser resizes and compresses photos before saving. Shoppers can undo new purchase marks from the same browser and device. Undo receipts survive refreshes unless browser storage is cleared or unavailable. Earlier purchase marks do not have undo receipts. The database role needs ALTER TABLE permission for the automatic undo_hash migration. Anyone who opens the website can see available gifts and mark purchases, including you. Keep the shopper link out of your bookmarks if you want to preserve the surprise.
