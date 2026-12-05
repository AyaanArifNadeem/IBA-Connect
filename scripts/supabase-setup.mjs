#!/usr/bin/env node
/**
 * One-time Supabase setup (docs/setup/supabase.md), safe to run again:
 *  - private "avatars" storage bucket (images only, 2 MB)
 *  - private "group-files" storage bucket (PDF, DOCX, PPTX and images, 25 MB)
 *  - Auth settings: site URL, redirect URLs, minimum password length, and the email templates
 *    that send links to /auth/confirm (needs SUPABASE_ACCESS_TOKEN, a personal access token)
 *
 *   node scripts/supabase-setup.mjs [--site-url https://your-app.vercel.app] [--buckets-only]
 *
 * --buckets-only makes only the storage buckets and never touches the Auth settings.
 */
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!url || !serviceKey) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");

const siteArg = process.argv.indexOf("--site-url");
const siteUrl = siteArg > -1 ? process.argv[siteArg + 1] : process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const projectRef = new URL(url).hostname.split(".")[0];

// 1. Storage buckets: profile photos (US1.6) and group files (FR6.1). Both are private; the app uploads
// with the service role key and shows files through signed links.
const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
const buckets = {
  avatars: {
    options: { public: false, fileSizeLimit: 2 * 1024 * 1024, allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"] },
    note: "private, images, 2 MB",
  },
  "group-files": {
    options: {
      public: false,
      fileSizeLimit: 25 * 1024 * 1024,
      allowedMimeTypes: [
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
      ],
    },
    note: "private, PDF, DOCX, PPTX and images, 25 MB",
  },
};
for (const [name, { options, note }] of Object.entries(buckets)) {
  const { data: existing } = await supabase.storage.getBucket(name);
  const { error: bucketError } = existing
    ? await supabase.storage.updateBucket(name, options)
    : await supabase.storage.createBucket(name, options);
  if (bucketError) throw bucketError;
  console.log(`Storage: "${name}" bucket ${existing ? "updated" : "created"} (${note})`);
}

// 2. Auth settings through the Management API
if (process.argv.includes("--buckets-only")) process.exit(0);
if (!token) {
  console.log("Auth: SUPABASE_ACCESS_TOKEN not set, so set the URLs and templates in the dashboard (docs/setup/supabase.md).");
  process.exit(0);
}

const confirmTemplate = `<h2>Confirm your IBA Connect account</h2>
<p>Welcome to IBA Connect! Confirm your email to finish creating your account.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/profile/setup">Confirm my email</a></p>
<p>If you did not sign up, you can ignore this email.</p>`;
const recoveryTemplate = `<h2>Reset your IBA Connect password</h2>
<p>Someone asked to reset the password for this account.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a></p>
<p>If this was not you, you can ignore this email; your password will not change.</p>`;

const authConfigUrl = `https://api.supabase.com/v1/projects/${projectRef}/config/auth`;
const current = await fetch(authConfigUrl, { headers: { Authorization: `Bearer ${token}` } });
if (!current.ok) {
  console.error(`Auth: could not read the current settings (HTTP ${current.status}). Check SUPABASE_ACCESS_TOKEN.`);
  process.exit(1);
}
// Keep the redirect URLs already added in the dashboard (Vercel previews); never allow every *.vercel.app site
const existingUrls = ((await current.json()).uri_allow_list ?? "").split(",").map((v) => v.trim()).filter((v) => v && v !== "https://*.vercel.app/**");

const settings = {
  site_url: siteUrl,
  uri_allow_list: [...existingUrls, "http://localhost:3000/**", `${siteUrl}/**`].filter((v, i, a) => a.indexOf(v) === i).join(","),
  password_min_length: 8,
  mailer_autoconfirm: false,
  mailer_subjects_confirmation: "Confirm your IBA Connect account",
  mailer_templates_confirmation_content: confirmTemplate,
  mailer_subjects_recovery: "Reset your IBA Connect password",
  mailer_templates_recovery_content: recoveryTemplate,
};

const patch = (body) =>
  fetch(authConfigUrl, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

let res = await patch(settings);
let templates = true;
if (res.status === 400 && (await res.clone().text()).includes("auth.email_templates")) {
  // Free projects can only change templates once custom SMTP (Brevo) is configured
  templates = false;
  const withoutTemplates = Object.fromEntries(Object.entries(settings).filter(([key]) => !key.startsWith("mailer_subjects_") && !key.startsWith("mailer_templates_")));
  res = await patch(withoutTemplates);
}
if (!res.ok) {
  console.error(`Auth: the Management API refused the update (HTTP ${res.status}). ${(await res.text()).slice(0, 300)}`);
  process.exit(1);
}
const applied = await res.json();
console.log(`Auth: site URL ${applied.site_url}; redirect URLs ${applied.uri_allow_list}; min password ${applied.password_min_length}`);
console.log(
  templates
    ? "Auth: email templates set (links go to /auth/confirm)"
    : "Auth: email templates NOT set yet: Supabase allows it only after custom SMTP (Brevo) is configured. Run this script again after that.",
);
