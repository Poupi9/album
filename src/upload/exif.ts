import exifr from 'exifr';
import { wallClock } from './fileDate.ts';

export interface ExifInfo {
  takenAt?: number;
  lat?: number;
  lng?: number;
}

function parseExifDate(value: unknown, subSec: unknown): number | null {
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(String(value ?? ''));
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number) as number[];
  const time = wallClock(year!, month!, day!, hour, minute, second);
  if (time === null) return null;
  // Les rafales ont la même seconde : la fraction garde leur ordre.
  const fraction = /^\d+/.exec(String(subSec ?? ''))?.[0];
  return time + (fraction ? Math.floor(Number(`0.${fraction}`) * 1000) : 0);
}

/** Ne lève jamais d'erreur : une photo sans informations reste une photo. */
export async function readExif(bytes: ArrayBuffer): Promise<ExifInfo> {
  try {
    // reviveValues: false garde la date en texte. Convertie en Date, elle
    // serait décalée selon le fuseau de l'ordinateur qui envoie la photo.
    const tags = await exifr.parse(bytes, { reviveValues: false, gps: true });
    if (!tags) return {};
    const info: ExifInfo = {};
    const takenAt =
      parseExifDate(tags.DateTimeOriginal, tags.SubSecTimeOriginal) ??
      parseExifDate(tags.CreateDate, tags.SubSecTimeDigitized);
    if (takenAt !== null) info.takenAt = takenAt;
    const { latitude: lat, longitude: lng } = tags;
    const usable =
      Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    // 0,0 est la valeur que certains appareils écrivent sans signal GPS.
    if (usable && !(lat === 0 && lng === 0)) Object.assign(info, { lat, lng });
    return info;
  } catch {
    return {};
  }
}
