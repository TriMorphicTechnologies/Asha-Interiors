# Asha Interiors

This project contains the website, 29 original image assets, the quotation form and the private admin dashboard. It supports two independent setups.

| Run it | Data and images | When to use it |
| --- | --- | --- |
| Open `Start-Asha.cmd` on Windows or run `npm start` | SQLite and a media folder on your computer | Try the site privately without a cloud account |
| Import the project into Vercel | Supabase Postgres and a private Storage bucket | Hosted website with persistent enquiries, settings and uploads |

The package starts with a clean database. It contains no local customer data, passwords or API keys. Your earlier site's records, uploaded files and notification settings do not transfer automatically.

## Pehle laptop par try karein

1. Install [Node.js 24 with npm](https://nodejs.org/). Extract the whole ZIP.
2. On Windows, double-click **Start-Asha.cmd**. Alternatively, open a terminal in the extracted folder and run the commands below.

```sh
npm ci --ignore-scripts
npm start
```

3. Open [the local website](http://127.0.0.1:4196/) or [the local admin panel](http://127.0.0.1:4196/admin). Sign in as **admin**. The terminal shows the path to your private `admin-password.txt` on first use.
4. Keep the terminal open. Press Ctrl+C to stop. The same project path reuses your local data. To reopen your older SQLite data, back it up, stop the old server, then set `DATA_DIR` in a local `.env` to the original data folder with its original keys. Keep that folder outside Git.

## Vercel par deploy karne ke 4 steps

For a business launch choose a plan that permits commercial use. Vercel Hobby is for personal or non-commercial use. Check [Vercel terms](https://vercel.com/legal/terms) and [Supabase limits](https://supabase.com/pricing) before launch.

### 1. Supabase mein database banayein

- Create a dedicated project in [Supabase](https://supabase.com/dashboard). Keep its Data API enabled and the default `public` schema exposed.
- Open SQL Editor, start a new query, paste all of [supabase/setup.sql](supabase/setup.sql) and select **Run**. This creates the private tables, indexes, a server-only database function and the private **asha-media** bucket. Running the script again preserves your rows.
- In Table Editor select the **asha_private** schema to inspect the tables. Keep that schema private. In Storage, confirm **asha-media** is private. Leave its public access switch off.
- Copy your Project URL and the server-side **Secret key** from the project's Connect / API Keys settings. Use the key beginning with `sb_secret_`. Keep the secret off GitHub, in a private password manager. A legacy service_role JWT also works.

### 2. GitHub par extracted files upload karein

Use a clean repository or branch. The root must contain `package.json`, `vercel.json`, `api/`, `worker/`, `scripts/`, `templates/`, `public/` and `supabase/`. Upload the extracted contents. Include the lockfile, local server, migrations and dotfiles. If updating the old version, remove the obsolete `public/index.html` from that branch. The template now lives in `templates/` and the backend fills in the catalogue and contacts.

Keep `.env`, local data, generated `dist/`, `node_modules/` and all private credentials out of commits. Use a private repository if you want to restrict access to your source and designs.

### 3. Vercel mein 4 variables set karein

On your own computer, open the extracted folder in a private terminal and run this once. No package installation is required for this command.

```sh
node scripts/keys.mjs
```

In [Vercel](https://vercel.com/new), import the repository. Select **Other** for the framework and Node.js **24.x**. Use the folder containing `vercel.json` as the project root. Leave build and output overrides off so Vercel reads that file. Under **Environment Variables**, add these to Production.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Your Supabase Project URL, for example `https://your-project-ref.supabase.co` |
| `SUPABASE_SECRET_KEY` | Supabase server secret from step 1 |
| `ADMIN_PASSWORD` | The first generated value. Username is always **admin** |
| `STUDIO_KEY` | The second generated value, exactly 64 hex characters. Keep it unchanged to read saved notification credentials |

Save all four privately. Use separate test credentials and a separate Supabase project for previews. Grant production secrets only to trusted code. An optional `SITE_URL` can set the production HTTPS origin used in emails. Otherwise Vercel's production domain is used.

### 4. Deploy karke check karein

Select **Deploy**, then visit the domain and append **/admin** to open the dashboard. The HTTPS login prompt takes **admin** and your Vercel `ADMIN_PASSWORD`. Use a private browser window on shared computers and close it after use.

- Check **Contact & links** for the phone number, public WhatsApp number, email, Instagram and Facebook. These are independent of private alert recipients.
- Under **Catalogue** and **Hero carousel**, add a test image and refresh the homepage. Test removing it. Use JPEG, PNG or WebP up to 4 MB. Original designs can be hidden and restored. Removing an uploaded photo deletes its stored file.
- Open the homepage in another window. Submit a sample quotation with your own test details. Under **Quotations**, check the name, phone, address, rooms, city, budget, timing, notes and saved designs. Change the status and refresh.
- Check **Traffic** and **Overview** for page views and WhatsApp/call clicks. Times use IST. Location is approximate and depends on the hosting headers. A click does not confirm a completed call or message.

## Gmail and WhatsApp alerts

Alerts start switched off. Quotations are saved first, so the owner can still review the request if a notification fails.

1. In **Admin → Notifications → Gmail**, set **Sender Gmail address** and **Send quotations to**. They can be the same address. You can edit both here later.
2. Enable [2-Step Verification](https://myaccount.google.com/signinoptions/two-step-verification) for the sending account. Create a [Google App Password](https://myaccount.google.com/apppasswords) if eligible and enter the 16 characters in the private admin form. Keep your regular Google password private.
3. Use **Send test email** and check the recipient inbox and spam. Enable **automatic email alerts** and **Save notification settings**. Changing the sender requires its own App Password. Changing only the recipient keeps the saved password.
4. Nodemailer uses Gmail SMTP over TLS on port 465. **Accepted** means the provider accepted the message. Confirm delivery in the inbox. Check the original inbox before retrying an unconfirmed alert.
5. For automatic WhatsApp alerts, enter the **private** recipient number with country code under **Notifications → WhatsApp**. Configure a separate Meta Cloud API sender, approved nine-variable template, language and token there. The public WhatsApp link works independently.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| 503 or site unavailable | Confirm all four variables, SQL setup, the Data API and the project's active status. Redeploy after a Vercel variable change. |
| Blank landing page or contact placeholders | Remove an old static index from public, check the root folder and redeploy. |
| Admin login keeps appearing | Use the current deployment's credentials. Try a fresh private window to clear saved browser authentication. |
| Upload fails | Check the private bucket, current storage quota and 4 MB file limit. |
| Email alert fails | Check the sender, Google App Password and outbound SMTP access. Review the request in Quotations before retrying. |

Before public launch, set rate limits for admin requests and public form posts in your hosting firewall. Keep database and media backups and save the encryption key separately.

## Developer checks

```sh
npm ci --ignore-scripts
npm test
```

The tests use temporary SQLite, in-process PostgreSQL, a simulated Supabase HTTP transport, a loopback SMTP server and mock WhatsApp responses. They need no cloud credentials. Run the live checks above with your own accounts after deployment.

Vercel serves the original photos from `public/` and routes dynamic requests to `api/site.js`. The build compiles the shared pages into `dist/server/cloud.js`. The local Node server uses `dist/server/index.js` and the SQLite migrations in `drizzle/`. Only [supabase/setup.sql](supabase/setup.sql) goes into Supabase SQL Editor.
