/** Fabrique un JPEG minimal avec un bloc EXIF, pour tester la lecture des dates et du GPS. */

interface Tag {
  id: number;
  /** 2 = texte, 4 = entier 32 bits, 5 = fraction. */
  type: 2 | 4 | 5;
  value: string | number | [number, number][];
}

interface Fixture {
  dateTimeOriginal?: string;
  subSec?: string;
  gps?: { lat: [number, number, number]; latRef: 'N' | 'S'; lng: [number, number, number]; lngRef: 'E' | 'W' };
}

function ifdSize(tags: Tag[]): number {
  return 2 + tags.length * 12 + 4 + tags.reduce((sum, tag) => sum + extraSize(tag), 0);
}

function extraSize(tag: Tag): number {
  if (typeof tag.value === 'string') return tag.value.length + 1 > 4 ? tag.value.length + 1 : 0;
  return Array.isArray(tag.value) ? tag.value.length * 8 : 0;
}

function writeIfd(view: DataView, offset: number, tags: Tag[]): void {
  let extra = offset + 2 + tags.length * 12 + 4;
  view.setUint16(offset, tags.length, true);
  tags.forEach((tag, i) => {
    const entry = offset + 2 + i * 12;
    view.setUint16(entry, tag.id, true);
    view.setUint16(entry + 2, tag.type, true);
    if (typeof tag.value === 'number') {
      view.setUint32(entry + 4, 1, true);
      view.setUint32(entry + 8, tag.value, true);
      return;
    }
    const size = extraSize(tag);
    const target = size ? extra : entry + 8;
    if (size) view.setUint32(entry + 8, extra, true);
    if (typeof tag.value === 'string') {
      view.setUint32(entry + 4, tag.value.length + 1, true);
      [...tag.value].forEach((char, j) => view.setUint8(target + j, char.charCodeAt(0)));
    } else {
      view.setUint32(entry + 4, tag.value.length, true);
      tag.value.forEach(([top, bottom], j) => {
        view.setUint32(target + j * 8, top, true);
        view.setUint32(target + j * 8 + 4, bottom, true);
      });
    }
    extra += size;
  });
}

export function jpegWithExif({ dateTimeOriginal, subSec, gps }: Fixture = {}): ArrayBuffer {
  const exif: Tag[] = [];
  if (dateTimeOriginal) exif.push({ id: 0x9003, type: 2, value: dateTimeOriginal });
  if (subSec) exif.push({ id: 0x9291, type: 2, value: subSec });
  const dms = (parts: number[]) => parts.map((part) => [Math.round(part * 100), 100] as [number, number]);
  const position: Tag[] = gps
    ? [
        { id: 1, type: 2, value: gps.latRef },
        { id: 2, type: 5, value: dms(gps.lat) },
        { id: 3, type: 2, value: gps.lngRef },
        { id: 4, type: 5, value: dms(gps.lng) },
      ]
    : [];

  const rootTags = (exifAt: number, gpsAt: number): Tag[] => [
    { id: 0x8769, type: 4, value: exifAt },
    ...(gps ? [{ id: 0x8825, type: 4, value: gpsAt } satisfies Tag] : []),
  ];
  const exifAt = 8 + ifdSize(rootTags(0, 0));
  const gpsAt = exifAt + ifdSize(exif);
  const tiffSize = gpsAt + ifdSize(position);

  const bytes = new Uint8Array(2 + 4 + 6 + tiffSize + 2);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0xffd8);
  view.setUint16(2, 0xffe1);
  view.setUint16(4, 2 + 6 + tiffSize);
  bytes.set([0x45, 0x78, 0x69, 0x66, 0, 0], 6);
  const tiff = new DataView(bytes.buffer, 12, tiffSize);
  tiff.setUint16(0, 0x4949);
  tiff.setUint16(2, 42, true);
  tiff.setUint32(4, 8, true);
  writeIfd(tiff, 8, rootTags(exifAt, gpsAt));
  writeIfd(tiff, exifAt, exif);
  writeIfd(tiff, gpsAt, position);
  view.setUint16(bytes.length - 2, 0xffd9);
  return bytes.buffer;
}

/** Une boîte ISO : longueur, nom, contenu. */
function box(kind: string, ...content: Uint8Array[]): Uint8Array {
  const size = 8 + content.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(size);
  new DataView(bytes.buffer).setUint32(0, size);
  bytes.set(new TextEncoder().encode(kind), 4);
  let offset = 8;
  for (const part of content) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

/**
 * Le squelette d'une photo HEIC : pas d'image, mais les informations rangées
 * comme sur un iPhone. `brands` allonge la première boîte : 5 marques donnent
 * 36 octets, 9 marques les 52 octets des iPhone récents.
 */
export function heicWithExif(fixture: Fixture, brands: string[]): ArrayBuffer {
  const text = (value: string) => new TextEncoder().encode(value);
  const tiff = new Uint8Array(jpegWithExif(fixture)).slice(12, -2);
  const exif = new Uint8Array([0, 0, 0, 6, ...text('Exif'), 0, 0, ...tiff]);
  const ftyp = box('ftyp', text('heic'), new Uint8Array(4), text(brands.join('')));
  const build = (exifAt: number) => {
    const place = new DataView(new ArrayBuffer(8));
    place.setUint32(0, exifAt);
    place.setUint32(4, exif.length);
    const infe = box('infe', new Uint8Array([2, 0, 0, 0, 0, 1, 0, 0]), text('Exif'), new Uint8Array(1));
    return box(
      'meta',
      new Uint8Array(4),
      box('iinf', new Uint8Array([0, 0, 0, 0, 0, 1]), infe),
      box(
        'iloc',
        new Uint8Array([0, 0, 0, 0, 0x44, 0, 0, 1, 0, 1, 0, 0, 0, 1]),
        new Uint8Array(place.buffer),
      ),
    );
  };
  const exifAt = ftyp.length + build(0).length + 8;
  const parts = [ftyp, build(exifAt), box('mdat', exif)];
  return new Uint8Array(parts.flatMap((part) => [...part])).buffer;
}
