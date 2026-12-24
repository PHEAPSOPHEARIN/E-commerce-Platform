# How we work

## First-time setup

You need Node.js 22 and PostgreSQL.

```bash
cd backend
npm install
cp .env.example .env   # fill in DB_PASSWORD, ADMIN_PASSWORD and PAYMENT_WEBHOOK_SECRET
npm run setup          # creates the database, admin account and sample data
npm run dev            # http://localhost:4000/api
```

## Making a change

1. Start from the latest `main`: `git switch main && git pull`
2. Create a branch: `git switch -c fix/short-name` (or `feature/short-name`)
3. Make the change and add a test for it.
4. Run `npm test` in `backend`. It uses its own database, `ecommerce_test`, and empties it.
5. Commit with a short message that says what changed.
6. Push the branch: `git push -u origin HEAD`
7. Open a pull request on GitHub.
8. Merge when the CI check is green and a teammate has approved.

Do not commit directly to `main`. Never commit `.env` files or passwords.
