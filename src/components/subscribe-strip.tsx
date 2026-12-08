"use client";

import { useId, useState } from "react";
import { type Vertical } from "@/lib/types";
import { verticals } from "@/lib/verticals";
import { SUBSCRIBE_ENABLED } from "@/lib/site/publisher";

interface SubscribeStripProps {
  vertical?: Vertical;
  headline?: string;
  subtext?: string;
}

type Status = "idle" | "submitting" | "done" | "error";

function SubscribeForm({
  vertical,
  headline = "The Edition, In Your Inbox",
  subtext = "The sharpest analysis across News, Tech and Sport. Join the list for the newsletter launch.",
}: SubscribeStripProps) {
  const config = verticals[vertical ?? "news"];
  const source = vertical ?? "home";
  const inputId = useId();
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim() || status === "submitting") return;
    setStatus("submitting");
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source, website }),
      });
      setStatus(res.ok ? "done" : "error");
    } catch {
      setStatus("error");
    }
  };

  return (
    <section className={`${config.bg} ${config.text} py-16 px-6`}>
      <div className="mx-auto max-w-[1440px] text-center">
        <h2 className="font-display text-4xl font-black leading-headline">
          {headline}
        </h2>
        <p className="font-body text-body leading-reading mt-4 max-w-reading mx-auto opacity-90">
          {subtext}
        </p>

        {status === "done" ? (
          <p
            role="status"
            className="mt-8 font-mono text-meta uppercase tracking-mono-wide"
          >
            You&apos;re on the list. We&apos;ll email you when the newsletter starts.
          </p>
        ) : (
          <form
            onSubmit={onSubmit}
            className="mt-8 flex flex-col sm:flex-row gap-3 max-w-md mx-auto"
            noValidate
          >
            <label htmlFor={inputId} className="sr-only">
              Email address
            </label>
            <input
              id={inputId}
              name="email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your@email.com"
              className="flex-1 min-h-[44px] font-mono text-base bg-cream text-ink placeholder-ink/50 px-4 py-3 rounded-sharp border border-ink/20"
            />
            <div className="sr-only" aria-hidden="true">
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={status === "submitting"}
              className="min-h-[44px] bg-ink text-cream font-mono text-meta uppercase tracking-mono-wide px-8 py-3 rounded-sharp cursor-pointer hover:opacity-90 transition-opacity disabled:cursor-wait disabled:opacity-70"
            >
              {status === "submitting" ? "Sending…" : "Subscribe"}
            </button>
          </form>
        )}

        {status === "error" && (
          <p
            role="alert"
            className="mt-4 font-mono text-meta uppercase tracking-mono-wide"
          >
            That didn&apos;t go through. Check the address and try again.
          </p>
        )}

        <p className="mt-6 font-mono text-meta uppercase tracking-mono-wide">
          One email list. No sharing. Unsubscribe any time.
        </p>
      </div>
    </section>
  );
}

export function SubscribeStrip(props: SubscribeStripProps) {
  if (!SUBSCRIBE_ENABLED) return null;
  return <SubscribeForm {...props} />;
}
