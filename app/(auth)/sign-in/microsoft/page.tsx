import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { microsoftSigninEnabled } from "@/lib/env";

export const metadata: Metadata = { title: "Microsoft sign-in · IBA Connect" };

export default function MicrosoftSignInInfoPage() {
  // Once IBA IT approves the app and the flag is on, the button starts the real flow.
  if (microsoftSigninEnabled()) redirect("/sign-in");

  return (
    <div
      className="relative flex min-h-screen w-full items-center justify-center bg-cover bg-center px-4 py-10"
      style={{ backgroundImage: "url('/bg.png')" }}
    >
      <div className="absolute top-6 left-6">
        <Link href="/sign-in">
          <Image src="/logo.png" alt="IBA Connect" width={40} height={40} priority />
        </Link>
      </div>
      <main className="w-full max-w-md rounded-3xl bg-white/95 p-7 text-center shadow-xl">
        <h1 className="text-2xl font-extrabold tracking-tight text-gray-900">
          Microsoft sign-in is not available yet.
        </h1>
        <p className="mt-3 text-sm text-gray-600">
          IBA controls Microsoft accounts for students, and student accounts are not allowed to register new apps
          with Microsoft. We tried on 21 Nov 2026 and got &quot;insufficient privileges&quot;. IBA IT has to approve
          IBA Connect first. Until then, please sign in with your IBA email and password.
        </p>
        <Link
          href="/sign-in"
          className="mt-6 inline-block w-full rounded-xl bg-[#8b0000] py-2 text-sm font-semibold text-white transition-all hover:bg-[#6b0000]"
        >
          Back to sign in
        </Link>
      </main>
    </div>
  );
}
