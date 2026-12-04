import { GuestRsvp } from "./guest-rsvp";

export default async function GuestRsvpPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestRsvp token={token} />;
}
