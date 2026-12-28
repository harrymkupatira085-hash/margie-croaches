const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 360000;
const MAX_DIMENSION = 900;

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image.'));
    img.src = src;
  });
}

/**
 * Resizes and compresses a product photo client-side so it fits comfortably
 * inside a Firestore document without requiring paid Firebase Storage.
 */
export async function compressImageToDataUrl(file) {
  if (!file) throw new Error('Please choose an image file.');
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Only JPG, PNG, and WebP images are allowed.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Image must be 10 MB or smaller.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image compression.');
  }

  let scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
  let quality = 0.8;
  let outputMime = 'image/webp';
  let result = '';

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    result = canvas.toDataURL(outputMime, quality);
    if (!result.startsWith('data:image/webp')) {
      outputMime = 'image/jpeg';
      result = canvas.toDataURL(outputMime, quality);
    }

    if (result.length <= MAX_DATA_URL_LENGTH) {
      return result;
    }

    scale *= 0.82;
    quality = Math.max(0.45, quality - 0.1);
  }

  throw new Error(
    'This image is still too large after compression. Please try a smaller photo or paste an image URL.'
  );
}
