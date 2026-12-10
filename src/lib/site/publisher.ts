/** The one place the site states who publishes it and how to reach them. */
export const PUBLISHER_NAME = "Sandbox Daily";
export const CONTACT_EMAIL = "info@sandboxdaily.online";
/** The public address, for links that leave the site (social posts). Stated
 *  here because the operator server does not carry NEXT_PUBLIC_SITE_URL. */
export const PUBLIC_SITE_URL = "https://sandboxdaily.online";

/** About and Privacy, their footer links and sitemap entries. Both pages tell
 *  readers to write to CONTACT_EMAIL, so this goes off if that inbox ever does. */
export const INFO_PAGES_ENABLED = true;

/** Off until the newsletter can actually send: the form used to collect
 *  addresses and promise an unsubscribe that did not exist. */
export const SUBSCRIBE_ENABLED = false;
