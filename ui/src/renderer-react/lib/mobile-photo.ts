// APNG declares its animation before the first image-data chunk. If a long
// metadata block hides that decision, keep the original file.
async function isStaticPng(file: File) {
  const header = new DataView(await file.slice(0, 65536).arrayBuffer());
  for (let offset = 8; offset + 8 <= header.byteLength; offset += header.getUint32(offset) + 12) {
    const type = header.getUint32(offset + 4);
    if (type === 0x6163544c) return false; // acTL
    if (type === 0x49444154) return true; // IDAT
  }
  return false;
}

export async function compressMobilePhoto(file: File): Promise<File> {
  if (file.size <= 1024 * 1024 || !['image/jpeg', 'image/png'].includes(file.type)) return file;
  let url: string | undefined;
  try {
    if (file.type === 'image/png' && !await isStaticPng(file)) return file;
    const image = new Image();
    url = URL.createObjectURL(file);
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = reject;
      image.src = url!;
    });
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);
    const result = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, file.type, 0.82));
    if (!result || result.type !== file.type || result.size >= file.size) return file;
    return new File([result], file.name, { type: result.type, lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
