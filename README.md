# Marks platform

Professors enter marks or drop in the sheet they already keep, see how the class did, and send every student a private email with their own mark and where they stand. No student ever sees another student's marks.

## What it does

| For the professor | |
| --- | --- |
| **Courses** | One sheet sets up the whole course: its sections, the class list, the components, and the marks that are already in it. Open one section, or all of them together. |
| **Marks** | Type into a grid or upload a spreadsheet. Every component has a name, a maximum and a weightage, asked for once it has marks. Scaled marks show beside the originals. Quizzes can count as "best 2 of 3", with the picked ones highlighted. A mark outside its range, from 0 to the maximum, is pointed out and not saved. |
| **Statistics** | Mean, median, standard deviation, minimum, maximum, percentiles, distribution, section comparison, top 10, ranking and the lowest 10% (adjustable) with their email addresses. Charts save as PNG or JPEG. |
| **Send out emails** | Click a column, look at the real email beside it, send. One component is compared within the student's own section, and the total so far across every section of the course. |
| **Corrections** | Change a mark later and only that student is offered a fresh email. |
| **Export and archive** | The institute's own results sheet, with its logo, as Excel or PDF. Finished courses stay in the archive. |
| **Guide** | A few tips play on the first visit to a page. "Guide" in the side bar plays them again. |

There is one kind of login, the professor's. A teaching assistant who helps uses it too, so share it only with someone you trust. A professor gets one by pressing **Get your login** on the sign-in page and typing their email address, or an administrator adds them. The administrator cannot open any course.

## Put it online

You need three free accounts: [Supabase](https://supabase.com) for the database, a Gmail address that sends the emails, and [Vercel](https://vercel.com) for the site.

1. **Database.** In Supabase create a project and note the database password. Press **Connect**, choose **Transaction pooler** and copy the address (it uses port 6543). Leave the gap `[YOUR-DATABASE-PASSWORD]` in it as it is. The site runs best next to its database, so `regions` in `vercel.json` should be the Vercel region nearest to the project: `dub1` for Ireland, `bom1` for Mumbai.
2. **Mailbox.** On the Gmail account turn on 2-Step Verification, then create an [app password](https://myaccount.google.com/apppasswords).
3. **Site.** In Vercel import this repository and add the environment variables below before the first deploy. The tables are created during the deploy.
4. **First account.** Open the site, go to `/start`, and enter your `BACKUP_KEY` as the setup code. This page works once, while there are no accounts.
5. **Professors.** A professor presses **Get your login** on the sign-in page and receives their login details by email. `OWNER_EMAIL` is told who it was, never the password. You can also add a professor yourself under **People**.
6. **Practise.** Until `MAIL_LIVE` is `yes`, every marks email goes to whoever pressed send, never to a student. When you are happy, set it to `yes` and redeploy. A professor who got their login on the sign-in page keeps practising until you press **Allow emails to students** beside their name under **People**, so a stranger can never write to students.

| Variable | What to put there |
| --- | --- |
| `DATABASE_URL` | The address from step 1 |
| `DATABASE_PASSWORD` | The database password, exactly as it is |
| `MAIL_USER`, `MAIL_PASSWORD` | The Gmail address and its app password |
| `MAIL_FROM_NAME` | The name students see, for example `Marks, IIM Lucknow` |
| `MAIL_LIVE` | `no` to practise, `yes` to email students |
| `CRON_SECRET` | A long random text. It protects the nightly job. |
| `BACKUP_KEY` | Another long random text. It locks the backups. **Keep a copy: nothing opens a backup without it.** |
| `OWNER_EMAIL` | Optional. Who is told by email about every new login, otherwise every administrator. |
| `SETUP_CODE` | Optional. A separate phrase for creating the first account, otherwise `BACKUP_KEY`. |
| `EMAIL_DOMAIN` | Optional, `iiml.ac.in` unless changed |
| `MAIL_DAILY_LIMIT` | Optional, 450. A send that reaches it pauses and carries on later. |
| `BACKUP_TO` | Optional. Where backups are mailed, otherwise `MAIL_USER`. |
| `APP_URL` | Optional. Only if the site gets its own address. |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_IMAP_HOST`, `MAIL_FROM` | Optional, for a mailbox that is not Gmail |

`openssl rand -base64 32` makes a good random text.

## How an email is kept right

- A mark above the maximum cannot be stored: the page, the server and the database each refuse it.
- An upload is all or nothing. A roll number that is unknown or appears twice, a mark that is not a number, or a column whose maximum and weightage were not entered stops it, with the exact row named.
- After every save the marks are read back from the database and compared.
- Emails wait until every student in the section has a mark, `Absent` or `Excused`.
- What the professor confirmed is what goes out. If anything changed in between, the send stops and asks again.
- Each email is checked against the database once more in the moment before it leaves. If a mark or the student's address has changed, that email is held back.
- Nobody is emailed twice for the same mark, even if the page is closed halfway or opened in two windows.
- Every change of a mark is recorded: what it was, what it became, who changed it and when.
- No AI is involved in reading, calculating or sending.

**Absent** (AB) counts as 0 in the student's own total and stays out of that component's statistics. **Excused** (EX) leaves the component out of that student's total.

## Backups

Every night at about 6 AM IST the platform emails an encrypted copy of the whole database to `BACKUP_TO`. To restore one into an empty database:

```sh
BACKUP_KEY=... DATABASE_URL=... npm run db:restore -- marks-2026-12-28.backup
```

The same nightly job finishes interrupted sends and marks the addresses that bounced.

## Work on it

Needs Node 20.9 or newer and Postgres.

```sh
npm install
cp .env.example .env.local   # then fill in DATABASE_URL and BACKUP_KEY
npm run db:migrate
npm run dev
```

| Command | |
| --- | --- |
| `npm run lint`, `npm run typecheck` | Code checks |
| `npm test` | Calculations, sheet reading, access, sending, backup and restore. It empties and uses the database `marks_test` on this computer, or the one in `TEST_DATABASE_URL`. |
| `npm run build && npm run test:e2e` | The whole professor journey in a browser, with a local mailbox |

Where things are: `src/lib` has the calculations, sheet reading, the export and the email texts; `src/server` has everything that touches the database or the mailbox; `src/app` has the pages; `db/migrations` has the tables. To change the database, add a new numbered file there and never edit an old one.

**Never commit a real marks sheet.** Spreadsheets, PDFs and backups are ignored by git, and every student in the tests and the sample course is made up.
