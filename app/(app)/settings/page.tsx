import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getUserWatchProviders } from "@/lib/user-settings";
import { prisma } from "@/lib/db";
import { vapidPublicKey } from "@/lib/push";
import { toRatingScale } from "@/lib/rating";
import SettingsClient from "./SettingsClient";

export const metadata: Metadata = {
  title: "Réglages",
  robots: { index: false },
};

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [watchProviders, user] = await Promise.all([
    getUserWatchProviders(session.userId),
    prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        name: true,
        email: true,
        bio: true,
        avatarUrl: true,
        createdAt: true,
        ratingScale: true,
        pushAvailable: true,
        pushReleases: true,
        pushSocial: true,
        pushFriends: true,
      },
    }),
  ]);
  if (!user) redirect("/login");

  return (
    <SettingsClient
      profile={{
        name: user.name ?? "",
        email: user.email,
        bio: user.bio ?? "",
        avatarUrl: user.avatarUrl ?? "",
        joined: new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(user.createdAt),
      }}
      ratingScale={toRatingScale(user.ratingScale)}
      watchProviders={watchProviders}
      pushPreferences={{
        pushAvailable: user.pushAvailable,
        pushReleases: user.pushReleases,
        pushSocial: user.pushSocial,
        pushFriends: user.pushFriends,
      }}
      pushConfigured={vapidPublicKey() !== null}
    />
  );
}
