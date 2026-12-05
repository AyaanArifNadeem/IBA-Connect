-- Optional, self-declared gender used for directory filtering (FR1.11, FR2.4).
-- Existing profiles intentionally remain NULL; no demographic data is inferred.
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'NA');
ALTER TABLE "User" ADD COLUMN "gender" "Gender";
