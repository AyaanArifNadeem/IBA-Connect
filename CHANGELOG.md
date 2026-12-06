# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.1] - 2026-12-06

Fixes for five bugs the team found in manual testing.

### Added
- **Community rules page** at `/rules`. It is public, so it opens without signing in. On Register, "community rules" is now a link that opens it in a new tab and keeps the form. The warning page links to it too.
- **Edit profile** button next to your name on your own profile, and an Edit profile item in the account menu.
- **Password rules** are listed under the password field on Register, Reset password, Settings (change password) and the alumni sign-up. Each rule gets a tick when it is met.

### Fixed
- The Messages badge now goes down after you read a chat, without a reload.
- An expired or wrong password reset link now opens Forgot password with a clear message, so you can ask for a new link. Before, it opened the sign-up verification page.
- Register no longer refuses some special characters (for example `#` and `+`) that the server accepts.

### Database
- No database change. No new environment variables.

## [0.3.0] - 2026-12-06

Group chat, a bug sweep, and walkthrough tests.

### Added
- **Group chat (US5.5).** Each group has a Chat tab (the tabs are now Files, Chat and Members & settings).
  - Same rules as the private chat: text only, 2,000 characters at most, new messages by polling, each with the sender's name and time.
  - Only current members can read or write. A member who leaves or is removed loses access at once, and a deleted group's messages are hidden.
  - My groups shows how many messages from others you have not read.
  - Members can report a group message. An admin can hide it, and everyone then sees "Message hidden by an admin". The action is in the audit log.
- Walkthrough tests that use the app only through buttons and links, at desktop and phone size (`npm run test:walk`).

### Changed
- On the Need Board, a post by someone you are already connected to shows a **Message** button that opens your chat, instead of a Respond button that was refused.

### Fixed
- Replying to a Need Board post by a connected member no longer loses the reply.
- On Register, the "I agree to the community rules" box now has its words as its label: clicking the words ticks it, and a screen reader can read it.

### Database
- One new migration, `20261207000000_create_group_chat`: a new table `GroupMessage` (with row-level security), a new `lastReadAt` column on `GroupMember`, and a new report target value `GROUP_MESSAGE`. Nothing is removed or changed.
- No new environment variables.

## [0.2.1] - 2026-12-05

Hotfix: a broken link on My groups, and a much faster site.

### Fixed
- On My groups, the group card link covered the whole page, so "Create a group" opened a group instead. The link now stays inside its card.

### Changed
- The server functions now run in Tokyo, next to the database, so pages no longer cross the Pacific on every database call.
- Main pages show a loading placeholder at once when you click, while the page loads.

## [0.2.0] - 2026-12-05

Sprint 2 release: groups, files, reporting and admin tools (F5, F6, F8), the gender filter, and speed fixes.

### Added
- **Groups (F5)**
  - Create a study or project group, and see your groups on My groups (US5.1).
  - Groups are private. They never show in the directory or in search, and only members can open them (US5.4).
  - The group admin makes an invite link, can see and copy it any time, make a new one, or turn it off. A new link stops the old one at once. The admin can also add a member by name (US5.2).
  - Join with an invite link, or paste the link on My groups (US5.3).
  - The admin removes members and hands the admin role to another member. Members can leave. The admin can delete the group (FR5.4, FR5.5).
- **Files (F6)**
  - A Files tab in each group: upload PDF, DOCX, PPTX and image files up to 25 MB (US6.1).
  - IBA Connect checks what is really inside a file, so a program or an archive with a new name is refused (US6.2).
  - Download with a link that works for one minute (US6.3).
  - The uploader or the group admin can delete a file (US6.4).
- **Reporting and admin tools (F8)**
  - Report a profile, a message, a Need Board post, a group file or a group, with a reason (US8.1).
  - The admin Reports tab: hide or remove the item, warn the member, suspend the member, or dismiss the report (US8.2, US8.3).
  - A warned member sees the warning at their next sign-in. A suspended member cannot sign in.
  - A Suspended members tab with a Reinstate button (US8.2).
  - An audit log of every admin action (FR8.4).
- **Directory**
  - Members can choose a gender on their profile (optional) and the directory can be filtered by it (US2.7).
- **Sign-in**
  - The Microsoft sign-in button opens a page that explains why it is not available yet. It can be switched on with `NEXT_PUBLIC_MICROSOFT_SIGNIN_ENABLED` once IBA IT approves the app (US1.1).

### Changed
- F7 is now the alumni features that were already built. Practice quizzes were dropped.
- Faster chat polling, a safer rate limiter, cached course and skill lists, and better database pool settings.
- A Groups entry in the main menu.

### Fixed
- `/api/v1/health` now shows the right version on Vercel.

### Database
- Eight new migrations, from `20261125000000_rate_limit_function` to `20261206010000_create_reports_and_warnings`.
- A new private storage bucket, `group-files`. Run `npm run supabase:setup -- --buckets-only` to create it.
- Set `CRON_SECRET` in production so the email retry job can run.

## [0.1.0] - 2026-11-21

Sprint 1 release: features F1 to F4 of the SRS (FR1.1 to FR4.5, US1.1 to US4.5).

### Added
- **Identity and verified profile (F1)**
  - Email and password registration with email verification, sign-in and resend-verification (US1.2).
  - Forgot, reset and change password (US1.3).
  - Sign-in with Microsoft for `@khi.iba.edu.pk` accounts (US1.1).
  - Alumni verification with an administration code or a personal email on the alumni list (US1.4).
  - Sign-out, idle session expiry, and suspended members signed out (FR1.6).
  - Profile setup on first sign-in, edit profile and profile photo (US1.5, US1.6).
  - Field and company for alumni (US1.7) and "available to advise" per course (US1.8).
  - Dashboard with pending requests, unread messages and open posts (FR1.7).
  - Deactivate or delete your account (FR1.8).
  - Admin pages for alumni codes, the alumni list and the course list (FR1.9, FR1.10).
- **Directory and search (F2)**
  - Member directory and member profile pages (US2.1, US2.6).
  - Free-text search over name, skills and courses (US2.2).
  - Filters for course, skill, available to advise, batch, department, programme, and alumni field and company (US2.3 to US2.5).
- **Connections and messaging (F3)**
  - Connection requests with a note, a daily limit and a cooldown after a decline (US3.1, US3.2).
  - Accept or decline, and the requests inbox with incoming, outgoing and accepted tabs (US3.3, US3.4).
  - Private chat between connected members (US3.5) and unread indicators (US3.6).
  - Email address visible only to accepted connections (US3.7).
  - Email to the recipient when a request arrives (FR3.6).
  - Block a member (FR3.7).
- **Need Board (F4)**
  - Post a need with a type and an optional course or department tag (US4.1).
  - Browse and filter open posts (US4.2) and respond to a post (US4.3).
  - Close posts early, expiry after 14 days, and My posts with the responses (US4.4, US4.5).
  - Edit your own open post (FR4.5).
- **Foundation**
  - Database schema with row-level security, migrations and a demo seed.
  - API with standard JSON errors, request validation, access guards, rate limiting and Brevo email.
  - Signed-in app shell with top menu, phone bottom bar and account menu.
  - Continuous integration: lint, type-check, unit, integration and end-to-end tests, build, and LaTeX documents.
- **Documentation**
  - SRS v1.1, use cases and user stories, product and Sprint 1 backlogs, architecture and ERD, OpenAPI spec.
  - Test plan, 93 Sprint 1 test cases and test results (91 passed, 0 failed, 2 not yet run), and the user manual.

### Changed
- The Next.js app moved from `iba-connect-frontend/` to the repository root; auth pages are grouped under `app/(auth)/`.
- Email provider is Brevo instead of Resend (SRS v1.1).

### Fixed
- Account menu crash, sideways scrolling of the directory on phones, the empty search message, and a server error on invalid alumni emails (found by the real-backend test run).

[Unreleased]: https://github.com/AyaanArifNadeem/IBA-Connect/compare/v0.3.0...develop
[0.3.0]: https://github.com/AyaanArifNadeem/IBA-Connect/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/AyaanArifNadeem/IBA-Connect/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/AyaanArifNadeem/IBA-Connect/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/AyaanArifNadeem/IBA-Connect/releases/tag/v0.1.0
