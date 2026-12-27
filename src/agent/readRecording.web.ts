/** The recording as base64. In a browser it's a blob: mp4 in Safari, webm in some others. */
export async function readRecording(uri: string): Promise<{ data: string; mimeType: string }> {
  const blob = await (await fetch(uri)).blob();
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  URL.revokeObjectURL(uri);
  // "audio/webm;codecs=opus" -> "audio/webm", the form the Worker accepts.
  return { data: url.slice(url.indexOf(',') + 1), mimeType: blob.type.split(';')[0] || 'audio/mp4' };
}
