import type { PhotoMeta } from '../../shared/types.ts';

// AAAAMMJJ_HHMMSS : Pixel, Samsung et la plupart des Android, captures d'écran.
const CAMERA = /(?:^|[^0-9])(\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})(\d{2})/;
// IMG-20260715-WA0012 : date d'envoi, sans l'heure.
const WHATSAPP_PHONE = /^IMG-(\d{4})(\d{2})(\d{2})-WA\d+/i;
// « WhatsApp Image 2026-07-15 at 14.30.22 », avec ou sans AM/PM.
const WHATSAPP_DESKTOP = /^WhatsApp Image (\d{4})-(\d{2})-(\d{2}) at (\d{1,2})\.(\d{2})\.(\d{2})(?: ([AP])M)?/i;

/** null si la date n'existe pas (mois 13, 30 février…). */
export function wallClock(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): number | null {
  const time = Date.UTC(year, month - 1, day, hour, minute, second);
  const date = new Date(time);
  const exists =
    year >= 1900 &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute;
  return exists ? time : null;
}

function dateInName(fileName: string): number | null {
  const phone = WHATSAPP_PHONE.exec(fileName);
  if (phone) return wallClock(Number(phone[1]), Number(phone[2]), Number(phone[3]), 12);

  const desktop = WHATSAPP_DESKTOP.exec(fileName);
  if (desktop) {
    const [year, month, day, hour, minute, second] = desktop.slice(1, 7).map(Number) as number[];
    const half = desktop[7]?.toUpperCase();
    const hour24 = half ? (hour! % 12) + (half === 'P' ? 12 : 0) : hour!;
    return wallClock(year!, month!, day!, hour24, minute, second);
  }

  const camera = CAMERA.exec(fileName);
  if (camera) {
    const [year, month, day, hour, minute, second] = camera.slice(1).map(Number) as number[];
    return wallClock(year!, month!, day!, hour, minute, second);
  }
  return null;
}

/** Date de l'appareil, sinon celle du nom de fichier, sinon celle du fichier. */
export function resolveDate(file: {
  exif?: number;
  fileName: string;
  lastModified: number;
}): Pick<PhotoMeta, 'takenAt'> & { source: PhotoMeta['takenAtSource'] } {
  if (file.exif !== undefined) return { takenAt: file.exif, source: 'exif' };
  const named = dateInName(file.fileName);
  if (named !== null) return { takenAt: named, source: 'filename' };
  const local = new Date(file.lastModified);
  return {
    takenAt: Date.UTC(
      local.getFullYear(),
      local.getMonth(),
      local.getDate(),
      local.getHours(),
      local.getMinutes(),
      local.getSeconds(),
    ),
    source: 'file',
  };
}
