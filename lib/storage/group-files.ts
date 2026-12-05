import "server-only";
import { createAdminClient } from "@/lib/supabase/server";

/** Private Supabase Storage bucket for group files. Created by npm run supabase:setup. */
export const GROUP_FILE_BUCKET = "group-files";
/** Download links are short-lived: they work for one minute. */
export const DOWNLOAD_LINK_SECONDS = 60;

/** A one-time place to put a file: the browser uploads straight to storage with this token. */
export async function createUploadTarget(path: string): Promise<{ token: string }> {
  const { data, error } = await createAdminClient().storage.from(GROUP_FILE_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(`Could not prepare the upload: ${error?.message ?? "no answer"}`);
  return { token: data.token };
}

/** The bytes of an uploaded file, or null when nothing was uploaded at that path. */
export async function readObject(path: string): Promise<Uint8Array | null> {
  const { data, error } = await createAdminClient().storage.from(GROUP_FILE_BUCKET).download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

export async function removeObject(path: string): Promise<void> {
  const { error } = await createAdminClient().storage.from(GROUP_FILE_BUCKET).remove([path]);
  if (error) console.warn("[storage] could not remove file", { message: error.message });
}

/** A signed link that works for a minute and saves the file under its own name. */
export async function createDownloadLink(path: string, fileName: string): Promise<string> {
  const { data, error } = await createAdminClient()
    .storage.from(GROUP_FILE_BUCKET)
    .createSignedUrl(path, DOWNLOAD_LINK_SECONDS, { download: fileName });
  if (error || !data) throw new Error(`Could not make a download link: ${error?.message ?? "no answer"}`);
  return data.signedUrl;
}
