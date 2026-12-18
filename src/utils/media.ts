export function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${Math.max(1, bytes)} Б`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} КБ`;
  return `${(kb / 1024).toFixed(1)} МБ`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось загрузить изображение'));
    };
    img.src = url;
  });
}

export async function compressAvatarToDataUrl(file: File): Promise<string> {
  const img = await loadImageElement(file);
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas недоступен');

  const minSide = Math.min(img.width, img.height);
  const sx = (img.width - minSide) / 2;
  const sy = (img.height - minSide) / 2;

  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  let dataUrl = canvas.toDataURL('image/webp', 0.82);
  if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > 55000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  }
  if (dataUrl.length > 62000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.58);
  }
  return dataUrl;
}

export async function prepareImageForChat(file: File): Promise<{
  blob: Blob;
  mimeType: string;
  thumbDataUrl: string;
}> {
  const img = await loadImageElement(file);
  const maxDim = 1440;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const mainCanvas = document.createElement('canvas');
  mainCanvas.width = w;
  mainCanvas.height = h;
  const mainCtx = mainCanvas.getContext('2d');
  if (!mainCtx) throw new Error('Canvas недоступен');
  mainCtx.drawImage(img, 0, 0, w, h);

  const mainBlob = await new Promise<Blob>((resolve, reject) => {
    mainCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Ошибка сжатия изображения'))),
      'image/webp',
      0.84,
    );
  });

  // Tiny thumbnail for instant rendering inside message list
  const thumbMax = 220;
  const tScale = Math.min(1, thumbMax / Math.max(img.width, img.height));
  const tw = Math.max(1, Math.round(img.width * tScale));
  const th = Math.max(1, Math.round(img.height * tScale));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = tw;
  thumbCanvas.height = th;
  const thumbCtx = thumbCanvas.getContext('2d');
  let thumbDataUrl = '';
  if (thumbCtx) {
    thumbCtx.drawImage(img, 0, 0, tw, th);
    thumbDataUrl = thumbCanvas.toDataURL('image/webp', 0.65);
    if (thumbDataUrl.length > 28000) {
      thumbDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.55);
    }
    if (thumbDataUrl.length > 31000) {
      thumbDataUrl = '';
    }
  }

  return {
    blob: mainBlob,
    mimeType: mainBlob.type || 'image/webp',
    thumbDataUrl,
  };
}
