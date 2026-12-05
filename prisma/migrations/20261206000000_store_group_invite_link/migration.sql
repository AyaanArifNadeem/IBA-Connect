-- DropIndex
DROP INDEX "Group_inviteTokenHash_key";

-- AlterTable
ALTER TABLE "Group" DROP COLUMN "inviteTokenHash",
ADD COLUMN     "inviteToken" VARCHAR(64);

-- CreateIndex
CREATE UNIQUE INDEX "Group_inviteToken_key" ON "Group"("inviteToken");

