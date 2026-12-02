import Link from "next/link";

export default function NotFound() {
  return (
    <section className="mx-auto flex min-h-[70vh] max-w-[1440px] flex-col justify-center px-6 py-24">
      <p className="font-mono text-meta uppercase tracking-mono-wide text-orange">Error 404 · Stop press</p>
      <h1 className="mt-4 max-w-[18ch] font-display text-5xl font-black leading-tight md:text-7xl">
        This page never made the edition.
      </h1>
      <p className="mt-6 max-w-reading font-body text-body-lg leading-reading text-grey">
        The story may have been moved, retitled or spiked. The front page has everything that did run.
      </p>
      <div className="mt-10 flex flex-wrap gap-6 font-mono text-meta uppercase tracking-mono">
        <Link href="/" className="text-orange underline underline-offset-4 hover:no-underline">
          Front page
        </Link>
        <Link href="/news" className="hover:text-orange">News</Link>
        <Link href="/tech" className="hover:text-orange">Tech</Link>
        <Link href="/sport" className="hover:text-orange">Sport</Link>
        <Link href="/features" className="hover:text-orange">Features</Link>
      </div>
    </section>
  );
}
