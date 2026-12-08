"use client";

import Link from "next/link";

export default function ErrorPage({ unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  return (
    <section className="mx-auto flex min-h-[70vh] max-w-[1440px] flex-col justify-center px-6 py-24">
      <p className="font-mono text-meta uppercase tracking-mono-wide text-orange">Press jam</p>
      <h1 className="mt-4 max-w-[18ch] font-display text-5xl font-black leading-tight md:text-7xl">
        Something went wrong on our side.
      </h1>
      <p className="mt-6 max-w-reading font-body text-body-lg leading-reading text-grey">
        This page failed to load. Trying again usually clears it.
      </p>
      <div className="mt-10 flex flex-wrap gap-6 font-mono text-meta uppercase tracking-mono">
        <button
          type="button"
          onClick={() => unstable_retry()}
          className="cursor-pointer uppercase tracking-mono text-orange underline underline-offset-4 hover:no-underline"
        >
          Try again
        </button>
        <Link href="/" className="hover:text-orange">Front page</Link>
      </div>
    </section>
  );
}
