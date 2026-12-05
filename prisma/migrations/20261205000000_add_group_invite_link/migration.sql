-- AlterTable
ALTER TABLE "Group" ADD COLUMN     "inviteExpiresAt" TIMESTAMP(3),
ADD COLUMN     "inviteTokenHash" VARCHAR(64);

-- CreateIndex
CREATE UNIQUE INDEX "Group_inviteTokenHash_key" ON "Group"("inviteTokenHash");
