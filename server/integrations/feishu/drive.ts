import type { FeishuClient } from "./client";

/** Download a Drive/Docx media object by file_token. Keep bytes server-side for caching. */
export async function downloadDriveMedia(
  client: FeishuClient,
  fileToken: string
): Promise<ArrayBuffer> {
  return client.download(`/drive/v1/medias/${encodeURIComponent(fileToken)}/download`);
}
