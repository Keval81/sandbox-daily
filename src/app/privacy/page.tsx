import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InfoPage } from "@/components/info-page";
import { CONTACT_EMAIL, INFO_PAGES_ENABLED, PUBLISHER_NAME, SUBSCRIBE_ENABLED } from "@/lib/site/publisher";

export const metadata: Metadata = {
  title: "Privacy — Sandbox Daily",
  description: "What Sandbox Daily stores about its readers, why, and how to have it removed.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  if (!INFO_PAGES_ENABLED) notFound();
  return (
    <InfoPage kicker="Privacy" title="What we keep, and what we don't.">
      <p>
        This notice covers this website. It is published by {PUBLISHER_NAME}, which is responsible for the data
        described here. Last updated 8 December 2026.
      </p>

      <h2>The short version</h2>
      <ul>
        <li>No advertising, no ad trackers, no cookies.</li>
        <li>No accounts. You can read everything without telling us who you are.</li>
        {SUBSCRIBE_ENABLED && <li>If you subscribe, we keep your email address until you ask us to remove it.</li>}
      </ul>

      {SUBSCRIBE_ENABLED ? (
        <>
          <h2>If you subscribe</h2>
          <p>
            We store the email address you give us and which sign-up form you used. We use it only to send you Sandbox
            Daily by email. We do not sell it or share it with anyone else. We rely on your consent, which you can
            withdraw at any time: email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> from that address and we
            will delete it.
          </p>
        </>
      ) : (
        <>
          <h2>Email sign-ups</h2>
          <p>
            If you gave us your email address while the sign-up form was open, we still hold it and nothing has been
            sent to it. Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and we will delete it.
          </p>
        </>
      )}

      <h2>Likes and view counts</h2>
      <p>
        To count a like or a view once rather than many times, your browser creates a random identifier and keeps it
        in its own storage. It is sent to us with the article concerned. It is not linked to your name, email
        address or any other identifier, and clearing your browser&apos;s site data removes it.
      </p>

      <h2>Things stored only in your browser</h2>
      <p>
        Your choice of day or night edition, and a note that you have already seen the opening animation this visit.
        Neither is sent to us.
      </p>

      <h2>Who handles data for us</h2>
      <ul>
        <li>
          <strong>Vercel</strong> hosts the site. Like any web host it processes technical request data, including
          your IP address, to deliver pages and keep the service secure.
        </li>
        <li>
          <strong>Supabase</strong> stores the like and view counts, and any email addresses given to us.
        </li>
      </ul>
      <p>
        Weather, market prices and the Planet Pulse feeds are fetched by our servers. Your browser does not contact
        those providers.
      </p>

      <h2>Your rights</h2>
      <p>
        Under UK data protection law you can ask for a copy of the personal data we hold about you, ask us to correct
        or delete it, and object to how we use it. Email{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. If you are unhappy with our answer you can complain
        to the Information Commissioner&apos;s Office at ico.org.uk.
      </p>

      <h2>Changes</h2>
      <p>If what we collect changes, this page will change first, and the date above with it.</p>
    </InfoPage>
  );
}
