import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { BrandLogo } from "@/app/components/brand-logo";
import { CurrentYear } from "@/app/components/current-year";
import { PublicPrayerForm } from "@/app/components/public-prayer-form";
import { PublicPrayerWall } from "@/app/components/public-prayer-wall";
import {
  churchDetails,
  getPublicPrayerRequests,
  getUpcomingPublicEvents,
} from "@/lib/server/public-site";

export const metadata: Metadata = {
  title: `${churchDetails.name} | Welcome`,
  description: churchDetails.about,
};

export default function Home() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between border-b border-[#d8e1ef] py-5">
          <Link
            href="/"
            className="flex items-center gap-3"
            aria-label={`${churchDetails.name} home`}
          >
            <BrandLogo />
            <span>
              <span className="block text-sm font-semibold tracking-tight">
                {churchDetails.name}
              </span>
              <span className="block text-xs text-stone-500">MBC community</span>
            </span>
          </Link>
          <Link
            href="/login"
            className="rounded-xl border border-[#cbd5e5] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--brand)] hover:bg-[#eef3fa]"
          >
            Staff sign in
          </Link>
        </header>

        <section className="grid gap-8 py-10 sm:py-14 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-14 lg:py-16">
          <div className="py-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--brand)]">
              Welcome to {churchDetails.name}
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.6rem]">
              A place to worship, grow, and find community.
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-stone-600 sm:text-lg">
              {churchDetails.about}
            </p>
            <div className="mt-7 flex flex-col gap-3 min-[420px]:flex-row">
              <a
                href="#upcoming-events"
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--brand-button)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--brand-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
              >
                See upcoming events
              </a>
              <a
                href="#prayer-support"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#cbd5e5] bg-white px-5 py-3 text-sm font-semibold text-[var(--brand)] transition-colors hover:bg-[#eef3fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
              >
                Request prayer
              </a>
            </div>
          </div>

          <aside className="rounded-3xl border border-[#d8e1ef] bg-white p-6 shadow-sm sm:p-7">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand)]">
              You are welcome here
            </p>
            <h2 className="mt-3 text-2xl font-semibold">Come as you are.</h2>
            <p className="mt-3 text-sm leading-6 text-stone-600">
              Join us for a gathering, connect with the church, or send a private prayer request to
              our care team.
            </p>
            <div className="mt-6 border-t border-stone-100 pt-5">
              <p className="text-sm font-medium">Church information</p>
              <ChurchContactDetails />
            </div>
          </aside>
        </section>

        <section aria-labelledby="service-times-heading" className="pb-6 pt-2 sm:pb-10">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="service-times-heading" className="mt-1 text-xl font-semibold tracking-tight">
                Service times
              </h2>
            </div>
            <p className="text-xs text-stone-500">Everyone is welcome.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {["Sunday", "Wednesday"].map((day) => (
              <div
                key={day}
                className="rounded-2xl border border-[#d8e1ef] bg-white p-4 shadow-sm sm:p-5"
              >
                <h3 className="text-sm font-semibold">{day}</h3>
                <ul className="mt-3 grid gap-2 min-[420px]:grid-cols-2">
                  {churchDetails.services
                    .filter((service) => service.day === day)
                    .map((service) => (
                      <li
                        key={service.name}
                        className="flex min-h-14 items-center justify-between gap-3 rounded-xl bg-[#f5f7fb] px-3 py-2"
                      >
                        <span className="text-sm font-medium">{service.name}</span>
                        <time className="shrink-0 text-xs font-semibold text-[var(--brand)]">
                          {service.time}
                        </time>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section id="upcoming-events" className="scroll-mt-8 py-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand)]">
                Gather with us
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                Upcoming events
              </h2>
            </div>
            <p className="text-sm text-stone-500">
              Only events shared publicly by the church appear here.
            </p>
          </div>
          <Suspense
            fallback={
              <div className="mt-6 rounded-2xl border border-[#d8e1ef] bg-white p-6 text-sm text-stone-500">
                Loading upcoming events...
              </div>
            }
          >
            <UpcomingEvents />
          </Suspense>
        </section>

        <div className="py-10">
          <PublicPrayerForm prayerTeam={churchDetails.prayerTeam} />
        </div>

        <Suspense
          fallback={
            <div className="py-8 text-sm text-stone-500">Loading shared prayer requests...</div>
          }
        >
          <PublicPrayerWallContent />
        </Suspense>

        <footer className="grid gap-8 border-t border-[#d8e1ef] py-9 text-sm sm:grid-cols-2">
          <div>
            <p className="font-semibold">About {churchDetails.name}</p>
            <p className="mt-2 max-w-xl leading-6 text-stone-600">{churchDetails.about}</p>
          </div>
          <div className="sm:text-right">
            <p className="font-semibold">Contact</p>
            <ChurchContactDetails alignRight />
          </div>
          <p className="border-t border-[#d8e1ef] pt-5 text-xs text-stone-500 sm:col-span-2">
            © <CurrentYear /> {churchDetails.name}
          </p>
        </footer>
      </div>
    </main>
  );
}

async function UpcomingEvents() {
  const events = await getUpcomingPublicEvents();

  if (events === null) {
    return (
      <p className="mt-6 rounded-2xl border border-[#d8e1ef] bg-white p-6 text-sm text-stone-600">
        Upcoming events are temporarily unavailable. Please check back later.
      </p>
    );
  }

  if (!events.length) {
    return (
      <p className="mt-6 rounded-2xl border border-[#d8e1ef] bg-white p-6 text-sm text-stone-600">
        There are no upcoming public events right now. Please check back soon.
      </p>
    );
  }

  return (
    <div
      className="mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4"
      aria-label="Upcoming public events"
      tabIndex={0}
    >
      {events.map((event) => (
        <article
          key={event.id}
          className="w-[min(86vw,22rem)] shrink-0 snap-start overflow-hidden rounded-2xl border border-[#d8e1ef] bg-white shadow-sm sm:w-80"
        >
          {event.imageUrl && (
            <div className="bg-[#f5f7fb] p-3">
              <Image
                src={event.imageUrl}
                alt={`${event.title} event poster`}
                width={1280}
                height={900}
                sizes="(max-width: 640px) 86vw, 20rem"
                className="mx-auto h-auto max-h-72 w-auto max-w-full object-contain"
              />
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-[var(--brand)]">
                <a
                  href={event.imageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline"
                >
                  View full poster
                </a>
                <a href={event.imageUrl} download className="hover:underline">
                  Download poster
                </a>
              </div>
            </div>
          )}
          <div className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand)]">
              {new Date(event.startsAt).toLocaleString("en-PH", {
                timeZone: "Asia/Manila",
                dateStyle: "long",
                timeStyle: "short",
              })}
            </p>
            <h3 className="mt-3 text-lg font-semibold">{event.title}</h3>
            {event.location && <p className="mt-2 text-sm text-stone-500">{event.location}</p>}
            {event.registrationUrl && (
              <a
                href={event.registrationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--brand-button)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--brand-hover)]"
              >
                Register for this event
              </a>
            )}
            {event.description && (
              <p className="mt-3 line-clamp-4 text-sm leading-6 text-stone-600">
                {event.description}
              </p>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

async function PublicPrayerWallContent() {
  const requests = await getPublicPrayerRequests();

  if (requests === null || requests.length === 0) return null;
  return <PublicPrayerWall requests={requests} />;
}

function ChurchContactDetails({ alignRight = false }: { alignRight?: boolean }) {
  const className = alignRight ? "mt-2 space-y-1 text-stone-600" : "mt-3 space-y-1 text-stone-600";
  const phoneLink = churchDetails.phone?.replace(/[^+\d]/g, "");
  const hasContact =
    churchDetails.location ||
    churchDetails.contactPerson ||
    churchDetails.phone ||
    churchDetails.website ||
    churchDetails.facebook;

  return (
    <div className={className}>
      {churchDetails.location && (
        <p>
          <span className="font-medium text-stone-700">Address: </span>
          {churchDetails.location}
        </p>
      )}
      {churchDetails.location && (
        <p>
          <a
            className="inline-flex min-h-10 items-center rounded-lg border border-[#cbd5e5] px-3 text-xs font-semibold text-[var(--brand)] transition-colors hover:bg-[#eef3fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
            href={churchDetails.directions}
            target="_blank"
            rel="noreferrer"
          >
            Get directions{" "}
            <span className="ml-1" aria-hidden="true">
              ↗
            </span>
          </a>
        </p>
      )}
      {churchDetails.contactPerson && <p>Contact: {churchDetails.contactPerson}</p>}
      {churchDetails.phone && phoneLink && (
        <p>
          Phone:{" "}
          <a className="text-[var(--brand)] hover:underline" href={`tel:${phoneLink}`}>
            {churchDetails.phone}
          </a>
        </p>
      )}
      {churchDetails.website && (
        <p>
          Website:{" "}
          <a
            className="text-[var(--brand)] hover:underline"
            href={churchDetails.website}
            target="_blank"
            rel="noreferrer"
          >
            Visit website
          </a>
        </p>
      )}
      {churchDetails.facebook && (
        <p>
          Facebook:{" "}
          <a
            className="text-[var(--brand)] hover:underline"
            href={churchDetails.facebook}
            target="_blank"
            rel="noreferrer"
            aria-label={`${churchDetails.name} on Facebook (opens in a new tab)`}
          >
            Visit page <span aria-hidden="true">↗</span>
          </a>
        </p>
      )}
      {!hasContact && <p>Church contact details will be added soon.</p>}
    </div>
  );
}
