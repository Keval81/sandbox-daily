# Posting the X queue by browser

How queued Sandbox Daily posts reach X (@SandboxDaily) through Claude in Chrome.
Followed by hand in a Claude session, or by a scheduled task. Run from the
live checkout, `~/Projects/sandbox-daily`.

1. **Gate.** `npm run -s social:x -- due`. An empty list: stop, do not open the
   browser. Each entry has `slug`, `url` and `text` (caption, blank line, link).
2. **Right account.** Open `https://x.com/home`. Read the handle on the account
   button, bottom left. It must be `@SandboxDaily`. This Chrome also holds
   `@Hashtag_Predict`: if that or anything else is active, switch with the
   account menu, then read the handle again. Not signed in, or the account is
   missing: do not sign in. Tell SanSan and stop.
3. **Post.** `https://x.com/compose/post`. Type `text` exactly. Wait for the
   link's preview card to appear, so a broken card is caught before it is
   public. Press Escape if a suggestion popup opens. Click Post.
4. **Confirm.** Open `https://x.com/SandboxDaily`, find the post, take the
   number at the end of its address (`/status/<number>`).
5. **Record.** `npm run -s social:x -- posted <slug> <number>`. If X refused the
   post or it cannot be found: `npm run -s social:x -- failed <slug> <what
   happened>`. A failed post is never retried on its own.
6. **After.** Switch the account back to whichever was active before step 2.

Never type a password, change a setting or accept new terms. One post per
story: if the profile already shows this story's link, record it as posted
instead of posting again.
