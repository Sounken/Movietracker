import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import FriendsHub from "../../friends/FriendsHub";

export default async function SeriesFriendsPage({ searchParams }: { searchParams: Promise<{ activite?: string }> }) {
  const [session, { activite }] = await Promise.all([getSession(), searchParams]);
  if (!session) redirect("/login");
  return <FriendsHub userId={session.userId} media="tv" activityId={activite} />;
}
