-- CreateTable
CREATE TABLE "GroupFile" (
    "id" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "uploaderId" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storagePath" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readyAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "GroupFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GroupFile_storagePath_key" ON "GroupFile"("storagePath");

-- CreateIndex
CREATE INDEX "GroupFile_groupId_deletedAt_createdAt_idx" ON "GroupFile"("groupId", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "GroupFile_uploaderId_idx" ON "GroupFile"("uploaderId");

-- AddForeignKey
ALTER TABLE "GroupFile" ADD CONSTRAINT "GroupFile_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupFile" ADD CONSTRAINT "GroupFile_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- File access is enforced by server-side route handlers; public API roles cannot query this table directly.
ALTER TABLE "GroupFile" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "GroupFile" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "GroupFile" FROM authenticated;
  END IF;
END $$;
