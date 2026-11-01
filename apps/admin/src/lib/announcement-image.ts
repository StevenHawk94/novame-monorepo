/** Admin-only display derivative, preserving aspect ratio and small sources. */
export async function prepareAnnouncementImage(file: File): Promise<File> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw Error('invalid_announcement_image');
  const uri = URL.createObjectURL(file), image = new Image();
  try {
    image.src = uri;
    await image.decode();
    const {naturalWidth: width, naturalHeight: height} = image;
    if (!width || !height || width * height > 40_000_000) throw Error('announcement_image_dimensions');
    const ratio = Math.min(1, 1200 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw Error('announcement_image_canvas');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encode = (type: string, quality?: number) => new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('announcement_image_encode')), type, quality));
    let result = await encode('image/webp', .86);
    if (result.type === 'image/webp' && result.size > 512 * 1024) {
      const smaller = await encode('image/webp', .78);
      if (smaller.size < result.size) result = smaller;
    }
    // WebP-less browsers return PNG. White JPEG matting matches the existing
    // white announcement image frame; do not change the source's appearance.
    if (result.type !== 'image/webp' && result.size > 512 * 1024) {
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
      result = await encode('image/jpeg', .86);
    }
    if (ratio === 1 && file.size <= result.size) return file;
    const ext = result.type === 'image/webp' ? 'webp' : result.type === 'image/jpeg' ? 'jpg' : 'png';
    return new File([result], `announcement.${ext}`, {type: result.type});
  } finally { URL.revokeObjectURL(uri); }
}
