import { File } from 'expo-file-system';

/** The recording as base64. Deletes it from the phone once it's been read. */
export async function readRecording(uri: string): Promise<{ data: string; mimeType: string }> {
  const file = new File(uri);
  const data = await file.base64();
  try {
    file.delete();
  } catch {
    // best effort; the OS clears the cache directory anyway
  }
  return { data, mimeType: 'audio/m4a' };
}
