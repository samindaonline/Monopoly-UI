import jsQR from 'jsqr';
import QRCode from 'qrcode';

export interface ParsedPlayerQrPayload {
  roomCode: string;
  playerId: string;
}

export function encodePlayerPaymentQr(roomCode: string, playerId: string): string {
  const cleanRoom = roomCode.trim().toUpperCase();
  const cleanPlayer = playerId.trim();
  return `monivo://pay?v=1&room=${encodeURIComponent(cleanRoom)}&to=${encodeURIComponent(cleanPlayer)}`;
}

export function parsePlayerPaymentQr(raw: string): ParsedPlayerQrPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();

  // 1. Primary URI format: monivo://pay?v=1&room=ABC123&to=PLAYER_ID (backwards-compatible with legacy prefixes)
  if (
    lower.startsWith('monivo://') ||
    lower.startsWith('monowallet://') ||
    lower.startsWith('monovault://')
  ) {
    try {
      const url = new URL(trimmed);
      if (url.hostname.toLowerCase() !== 'pay') return null;
      const roomCode = (url.searchParams.get('room') || '').trim().toUpperCase();
      const playerId = (url.searchParams.get('to') || '').trim();
      if (!roomCode || !playerId) return null;
      return { roomCode, playerId };
    } catch {
      return null;
    }
  }

  // 2. Fallback JSON format: {"app":"monivo","room":"ABC123","to":"PLAYER_ID"}
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { app?: string; room?: string; to?: string };
      if (
        parsed.app !== 'monivo' &&
        parsed.app !== 'monowallet' &&
        parsed.app !== 'monovault'
      ) {
        return null;
      }
      const roomCode = String(parsed.room || '').trim().toUpperCase();
      const playerId = String(parsed.to || '').trim();
      if (!roomCode || !playerId) return null;
      return { roomCode, playerId };
    } catch {
      return null;
    }
  }

  return null;
}

export async function downloadPlayerQrPng(value: string, filename: string): Promise<void> {
  const dataUrl = await QRCode.toDataURL(value, {
    width: 640,
    margin: 3,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Unable to read image file.'));
      image.src = objectUrl;
    });

    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const result = jsQR(imageData.data, width, height, {
      inversionAttempts: 'attemptBoth',
    });
    return result?.data ?? null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
