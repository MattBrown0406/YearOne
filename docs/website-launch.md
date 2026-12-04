# Putting yearoneapp.com online

The website is built and on GitHub (`website/`, settings in `vercel.json`). It needs three steps in your own
accounts to go live. Do them in order. Total time is about 10 minutes, plus waiting for DNS.

## Step 1: Create the site on Vercel (2 minutes)
1. Open https://vercel.com/new/import?s=https://github.com/MattBrown0406/yearone
2. If it asks, choose the team **matt-5389's projects**.
3. Leave every setting as it is. The build command and output folder come from `vercel.json` in the repo.
4. Click **Deploy** and wait for "Congratulations" (about 3 to 5 minutes; it builds the web app too).
5. Click the preview link (`yearone-….vercel.app`) and check that the home page loads.

If the build fails, tell Claude "the Vercel build failed". Claude can read the build log and fix it.

## Step 2: Add the domain on Vercel (1 minute)
1. Open https://vercel.com/mattbrown0406/yearone/settings/domains
2. Type `yearoneapp.com` and click **Add**. If it offers to add `www.yearoneapp.com` too, accept, and keep
   `yearoneapp.com` as the main one.
3. Vercel shows "Invalid Configuration" with the DNS records it needs. That's expected until step 3.
   Keep this page open.

Or tell Claude "the Vercel project is created". Claude will add the domains and read back the exact records.

## Step 3: Add the DNS records at GoDaddy (5 minutes)
1. Open https://dcc.godaddy.com/control/portfolio/yearoneapp.com/settings?tab=dns
   (or GoDaddy → My Products → yearoneapp.com → **DNS**).
2. **Delete** the existing **A** record named **@** that points to GoDaddy's "Parked" page, if there is one.
3. Add the two records Vercel shows. They are usually these, but use Vercel's exact values if they differ:

| Type  | Name | Value                  | TTL     |
|-------|------|------------------------|---------|
| A     | @    | `76.76.21.21`          | 1 hour  |
| CNAME | www  | `cname.vercel-dns.com` | 1 hour  |

4. If GoDaddy already has a CNAME named `www`, edit it to the value above instead of adding a second one.
5. Save. Back on the Vercel domains page, the warnings turn into green checks, usually within an hour and
   at most 48. Vercel then turns on HTTPS automatically.

## Step 4: Check it
Once the domain shows green checks in Vercel, these should all load:
- https://yearoneapp.com: home page
- https://yearoneapp.com/privacy/: privacy policy (needed for the App Store)
- https://yearoneapp.com/support/: support page (needed for the App Store)
- https://yearoneapp.com/r/: the page family members use to send messages
- https://yearoneapp.com/app/: the app in a browser

Or tell Claude "check the website". Claude will test every page.

From then on, every push to the `main` branch on GitHub updates the site automatically.

## Two more settings while you're there
- **Supabase:** go to Authentication → URL Configuration and set **Site URL** to `https://yearoneapp.com/app/`.
  Without this, sign-up confirmation emails link to the wrong place.
  https://supabase.com/dashboard/project/akrfdndkswugtncxvbfp/auth/url-configuration
- **Email:** in GoDaddy, set up **support@yearoneapp.com** (a mailbox, or forwarding to your inbox). The
  website, privacy policy and App Store listing all point people there.
