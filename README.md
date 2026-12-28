# Marks platform

Professors enter marks or drop in the sheet they already keep, see how the class did, and send every student a private mail with their own mark and where they stand. No student ever sees another student's marks.

## What it does

| For the professor | |
| --- | --- |
| **Courses** | One class sheet creates the course, its sections and the class list. Open one section, or all of them together. |
| **Marks** | Type into a grid or upload a spreadsheet. Every exam has a name, a maximum and a weightage. Quizzes can count as "best 2 of 3". |
| **Statistics** | Mean, median, standard deviation, minimum, maximum, distribution, section comparison, ranking and the lowest 10% (adjustable). Charts save as PNG or JPEG. |
| **Send out mails** | After an exam, within the student's own section. For cumulative standing, across every section of the course. A preview and a summary come first. |
| **Corrections** | Change a mark later and only that student is offered a fresh mail. |
| **Export and archive** | The filled sheet as Excel or PDF in the institute's layout. Finished courses stay in the archive. |

Teaching assistants get their own login, limited to entering marks and sending exam mails. An administrator creates accounts and cannot open any course.

## Put it online

You need three free accounts: [Supabase](https://supabase.com) for the database, a Gmail address that sends the mails, and [Vercel](https://vercel.com) for the site.

1. **Database.** In Supabase create a project and note the database password. Press **Connect**, choose **Transaction pooler** and copy the address (it uses port 6543). Leave the gap `[YOUR-DATABASE-PASSWORD]` in it as it is. The site runs best next to its database, so `regions` in `vercel.json` should be the Vercel region nearest to the project: `dub1` for Ireland, `bom1` for Mumbai.
2. **Mailbox.** On the Gmail account turn on 2-Step Verification, then create an [app password](https://myaccount.google.com/apppasswords).
3. **Site.** In Vercel import this repository and add the environment variables below before the first deploy. The tables are created during the deploy.
4. **First account.** Open the site, go to `/start`, and enter your `BACKUP_KEY` as the setup code. This page works once, while there are no accounts.
5. **Professors.** Under **People**, add a professor. They get a mail with a link to choose a password.
6. **Practise.** Until `MAIL_LIVE` is `yes`, every marks mail goes to whoever pressed send, never to a student. When you are happy, set it to `yes` and redeploy.

| Variable | What to put there |
| --- | --- |
| `DATABASE_URL` | The address from step 1 |
| `DATABASE_PASSWORD` | The database password, exactly as it is |
| `MAIL_USER`, `MAIL_PASSWORD` | The Gmail address and its app password |
| `MAIL_FROM_NAME` | The name students see, for example `Marks, IIM Lucknow` |
| `MAIL_LIVE` | `no` to practise, `yes` to mail students |
| `CRON_SECRET` | A long random text. It protects the nightly job. |
| `BACKUP_KEY` | Another long random text. It locks the backups. **Keep a copy: nothing opens a backup without it.** |
| `SETUP_CODE` | Optional. A separate phrase for creating the first account, otherwise `BACKUP_KEY`. |
| `EMAIL_DOMAIN` | Optional, `iiml.ac.in` unless changed |
| `MAIL_DAILY_LIMIT` | Optional, 450. A send that reaches it pauses and carries on later. |
| `BACKUP_TO` | Optional. Where backups are mailed, otherwise `MAIL_USER`. |
| `APP_URL` | Optional. Only if the site gets its own address. |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_IMAP_HOST`, `MAIL_FROM` | Optional, for a mailbox that is not Gmail |

`openssl rand -base64 32` makes a good random text.

## How a mail is kept right

- A mark above the maximum cannot be stored: the page, the server and the database each refuse it.
- An upload is all or nothing. A roll number that is unknown or appears twice, a mark that is not a number, or a column whose maximum and weightage were not entered stops it, with the exact row named.
- After every save the marks are read back from the database and compared.
- Mails wait until every student in the section has a mark, `Absent` or `Excused`.
- What the professor confirmed is what goes out. If anything changed in between, the send stops and asks again.
- Each mail is checked against the database once more in the moment before it leaves. If a mark or the student's address has changed, that mail is held back.
- Nobody is mailed twice for the same mark, even if the page is closed halfway or opened in two windows.
- Every change of a mark is recorded: what it was, what it became, who changed it and when.
- No AI is involved in reading, calculating or sending.

**Absent** earns no marks in the cumulative total and stays out of that exam's statistics. **Excused** leaves the exam out of that student's total.

## Backups

Every night at about 6 AM IST the platform mails an encrypted copy of the whole database to `BACKUP_TO`. To restore one into an empty database:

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

Where things are: `src/lib` has the calculations, sheet reading and mail texts; `src/server` has everything that touches the database or the mailbox; `src/app` has the pages; `db/migrations` has the tables. To change the database, add a new numbered file there and never edit an old one.

**Never commit a real marks sheet.** Spreadsheets, PDFs and backups are ignored by git, and every student in the tests and the sample course is made up.
