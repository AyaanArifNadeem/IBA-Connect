import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = { title: "Community rules · IBA Connect" };

const RULES = [
  { title: "Be respectful.", text: "No harassment, bullying, hate speech or threats." },
  { title: "Be yourself.", text: "Use your real name and don't pretend to be someone else." },
  { title: "No spam.", text: "Don't send repeated requests, adverts or chain messages." },
  {
    title: "Keep it honest.",
    text: "Don't share exam papers or answers to graded work, or anything else that breaks IBA's academic integrity rules.",
  },
  { title: "Respect privacy.", text: "Don't share other people's contact details, chats or photos without their permission." },
  { title: "Be careful with files.", text: "Share only files you are allowed to share, and nothing harmful." },
  { title: "If something is wrong, use Report.", text: "Don't reply with abuse." },
];

/** Community rules (FR1.2). Public: members agree to them at sign-up, and can read them at any time. */
export default function RulesPage() {
  return (
    <div
      className="relative flex min-h-screen w-full items-center justify-center bg-cover bg-center px-4 py-10"
      style={{ backgroundImage: "url('/bg.png')" }}
    >
      <div className="absolute top-6 left-6">
        <Link href="/">
          <Image src="/logo.png" alt="IBA Connect" width={40} height={40} priority />
        </Link>
      </div>
      <main className="w-full max-w-xl rounded-3xl bg-white/95 p-7 text-gray-900 shadow-xl">
        <h1 className="text-2xl font-extrabold tracking-tight">Community rules</h1>
        <p className="mt-2 text-sm text-gray-600">IBA Connect is for IBA students and alumni. Everyone who joins agrees to these rules.</p>

        <ol className="mt-5 list-decimal space-y-2 pl-5 text-sm">
          {RULES.map((rule) => (
            <li key={rule.title}>
              <span className="font-semibold">{rule.title}</span> {rule.text}
            </li>
          ))}
        </ol>

        <h2 className="mt-6 text-base font-bold">What happens if rules are broken</h2>
        <p className="mt-1 text-sm">
          Admins review every report. They can hide content, send a warning or suspend the account. A suspended member can&apos;t sign in
          until an admin reinstates them.
        </p>

        <Link href="/" className="mt-6 inline-block text-xs font-semibold text-gray-500 hover:text-[#8b0000]">
          Back to IBA Connect
        </Link>
      </main>
    </div>
  );
}
