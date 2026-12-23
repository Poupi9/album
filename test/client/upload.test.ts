import { describe, expect, test } from 'vitest';
import { dhash, distance } from '../../src/upload/dhash.ts';
import { readExif } from '../../src/upload/exif.ts';
import { resolveDate } from '../../src/upload/fileDate.ts';
import { fitWithin, isPhoto } from '../../src/upload/image.ts';
import { heicWithExif, jpegWithExif } from './exifFixture.ts';

const july15 = (hour: number, minute = 0, second = 0, ms = 0) =>
  Date.UTC(2026, 6, 15, hour, minute, second, ms);

describe('resolveDate', () => {
  // Minuit UTC le 16 = 9 h du matin à Tokyo, fuseau des tests.
  const lastModified = Date.UTC(2026, 6, 16, 0, 0);
  const read = (fileName: string, exif?: number) => resolveDate({ fileName, exif, lastModified });

  test("la date de l'appareil l'emporte sur tout", () => {
    expect(read('PXL_20200101_000000.jpg', july15(9))).toEqual({ takenAt: july15(9), source: 'exif' });
  });

  test("lit la date dans un nom de fichier d'appareil photo", () => {
    for (const name of [
      'PXL_20260715_143022123.jpg',
      'IMG_20260715_143022.jpg',
      '20260715_143022.jpg',
      'IMG_20260715_143022_1.HEIC',
      'Screenshot_20260715-143022.png',
    ]) {
      expect(read(name)).toEqual({ takenAt: july15(14, 30, 22), source: 'filename' });
    }
  });

  test('lit les noms WhatsApp', () => {
    expect(read('IMG-20260715-WA0012.jpg')).toEqual({ takenAt: july15(12), source: 'filename' });
    expect(read('WhatsApp Image 2026-07-15 at 14.30.22.jpeg')).toEqual({
      takenAt: july15(14, 30, 22),
      source: 'filename',
    });
    expect(read('WhatsApp Image 2026-07-15 at 2.30.22 PM (1).jpeg').takenAt).toBe(july15(14, 30, 22));
  });

  test("se rabat sur la date du fichier, à l'heure de la machine", () => {
    for (const name of ['IMG_4821.HEIC', 'IMG_20261345_000000.jpg', 'IMG_20260230_120000.jpg', 'scan 12345678.jpg']) {
      expect(read(name)).toEqual({ takenAt: Date.UTC(2026, 6, 16, 9, 0), source: 'file' });
    }
  });
});

describe('readExif', () => {
  test('garde l’heure lue sur place, quel que soit le fuseau de la machine', async () => {
    const bytes = jpegWithExif({ dateTimeOriginal: '2026:07:15 14:30:22', subSec: '450' });
    expect(await readExif(bytes)).toEqual({ takenAt: july15(14, 30, 22, 450) });
  });

  test('lit une position au sud et à l’ouest', async () => {
    const bytes = jpegWithExif({
      dateTimeOriginal: '2026:07:15 14:30:22',
      gps: { lat: [22, 57, 6], latRef: 'S', lng: [43, 12, 36], lngRef: 'W' },
    });
    const { takenAt, lat, lng } = await readExif(bytes);
    expect(takenAt).toBe(july15(14, 30, 22));
    expect(lat).toBeCloseTo(-22.9517, 3);
    expect(lng).toBeCloseTo(-43.21, 3);
  });

  test('ignore la position 0,0 et une date vide', async () => {
    const bytes = jpegWithExif({
      dateTimeOriginal: '0000:00:00 00:00:00',
      gps: { lat: [0, 0, 0], latRef: 'N', lng: [0, 0, 0], lngRef: 'E' },
    });
    expect(await readExif(bytes)).toEqual({});
  });

  test.each([
    ['iPhone jusqu’à iOS 18', ['mif1', 'MiHB', 'MiHE', 'MiPr', 'miaf', 'heic', 'tmap']],
    ['iPhone récent, en-tête de 52 octets', ['mif1', 'MiHB', 'MiHA', 'heix', 'MiHE', 'MiPr', 'miaf', 'heic', 'tmap']],
  ])('lit date et position d’un HEIC : %s', async (_, brands) => {
    const bytes = heicWithExif(
      {
        dateTimeOriginal: '2026:07:15 14:30:22',
        gps: { lat: [46, 24, 36], latRef: 'N', lng: [11, 50, 24], lngRef: 'E' },
      },
      brands,
    );
    const before = new Uint8Array(bytes.slice(0));
    const { takenAt, lat, lng } = await readExif(bytes);
    expect(takenAt).toBe(july15(14, 30, 22));
    expect(lat).toBeCloseTo(46.41);
    expect(lng).toBeCloseTo(11.84);
    // Le fichier est relu ensuite pour l'image : il ne doit pas avoir changé.
    expect(new Uint8Array(bytes)).toEqual(before);
  });

  test('ne plante ni sans EXIF ni sur un fichier illisible', async () => {
    expect(await readExif(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer)).toEqual({});
    expect(await readExif(new TextEncoder().encode('pas une image').buffer as ArrayBuffer)).toEqual({});
    expect(await readExif(new ArrayBuffer(0))).toEqual({});
  });
});

describe('dhash', () => {
  const image = (pixel: (x: number) => number) => Uint8Array.from({ length: 72 }, (_, i) => pixel(i % 9));

  test('la même image donne la même empreinte de 16 caractères', () => {
    const a = dhash(image((x) => (x * 37) % 200));
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(dhash(image((x) => (x * 37) % 200))).toBe(a);
    expect(distance(a, a)).toBe(0);
  });

  test('deux dégradés opposés sont à la distance maximale', () => {
    expect(distance(dhash(image((x) => x * 20)), dhash(image((x) => 200 - x * 20)))).toBe(64);
  });
});

describe('images', () => {
  test('fitWithin réduit au grand côté sans jamais agrandir', () => {
    expect(fitWithin(4000, 3000, 2500)).toEqual({ width: 2500, height: 1875 });
    expect(fitWithin(3000, 4000, 2500)).toEqual({ width: 1875, height: 2500 });
    expect(fitWithin(800, 600, 2500)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10_000, 3, 512)).toEqual({ width: 512, height: 1 });
  });

  test('isPhoto accepte les photos, même sans type, et refuse le reste', () => {
    const file = (name: string, type = '') => new File([], name, { type });
    expect(isPhoto(file('IMG_4821.HEIC'))).toBe(true);
    expect(isPhoto(file('lac.jpeg', 'image/jpeg'))).toBe(true);
    expect(isPhoto(file('capture.PNG'))).toBe(true);
    expect(isPhoto(file('IMG_4821.MOV', 'video/quicktime'))).toBe(false);
    expect(isPhoto(file('billet.pdf', 'application/pdf'))).toBe(false);
    expect(isPhoto(file('dessin.svg', 'image/svg+xml'))).toBe(false);
    expect(isPhoto(file('.DS_Store'))).toBe(false);
    expect(isPhoto(file('._IMG_4821.HEIC'))).toBe(false);
  });
});
