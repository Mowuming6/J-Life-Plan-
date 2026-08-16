export interface DecodedGifFrame {
  url: string;
  delay: number;
}

interface GifColorTable {
  colors: number[][];
}

interface GifGraphicControl {
  delay: number;
  transparentIndex: number | null;
  disposal: number;
}

interface GifImageFrame {
  left: number;
  top: number;
  width: number;
  height: number;
  interlaced: boolean;
  colorTable: number[][];
  pixels: number[];
  control: GifGraphicControl;
}

const gifFrameCache = new Map<string, DecodedGifFrame[]>();

export const isGifDataUrl = (value: string | null | undefined): value is string => {
  return !!value && /^data:image\/gif(?:;|,)/i.test(value);
};

export const decodeGifFrames = (dataUrl: string): DecodedGifFrame[] => {
  const cached = gifFrameCache.get(dataUrl);
  if (cached) return cached;

  const bytes = dataUrlToBytes(dataUrl);
  const reader = new GifReader(bytes);
  const header = reader.readString(6);
  if (header !== 'GIF87a' && header !== 'GIF89a') {
    throw new Error('Unsupported GIF header');
  }

  const width = reader.readUnsignedShort();
  const height = reader.readUnsignedShort();
  const packed = reader.readByte();
  const hasGlobalColorTable = (packed & 0x80) !== 0;
  const globalColorTableSize = 1 << ((packed & 0x07) + 1);
  reader.readByte(); // background color index
  reader.readByte(); // pixel aspect ratio

  const globalColorTable: GifColorTable | null = hasGlobalColorTable
    ? { colors: reader.readColorTable(globalColorTableSize) }
    : null;

  const parsedFrames: GifImageFrame[] = [];
  let graphicControl: GifGraphicControl = defaultGraphicControl();

  while (!reader.eof()) {
    const blockId = reader.readByte();
    if (blockId === 0x3b) break;

    if (blockId === 0x21) {
      const label = reader.readByte();
      if (label === 0xf9) {
        reader.readByte(); // block size, always 4
        const gcePacked = reader.readByte();
        const delay = reader.readUnsignedShort() * 10;
        const transparentIndex = reader.readByte();
        reader.readByte(); // terminator
        graphicControl = {
          delay: delay > 0 ? delay : 80,
          transparentIndex: (gcePacked & 0x01) !== 0 ? transparentIndex : null,
          disposal: (gcePacked >> 2) & 0x07,
        };
      } else {
        reader.skipSubBlocks();
      }
      continue;
    }

    if (blockId === 0x2c) {
      const left = reader.readUnsignedShort();
      const top = reader.readUnsignedShort();
      const frameWidth = reader.readUnsignedShort();
      const frameHeight = reader.readUnsignedShort();
      const imagePacked = reader.readByte();
      const hasLocalColorTable = (imagePacked & 0x80) !== 0;
      const interlaced = (imagePacked & 0x40) !== 0;
      const localColorTableSize = 1 << ((imagePacked & 0x07) + 1);
      const colorTable = hasLocalColorTable
        ? reader.readColorTable(localColorTableSize)
        : globalColorTable?.colors;
      if (!colorTable) throw new Error('GIF frame has no color table');

      const lzwMinCodeSize = reader.readByte();
      const imageData = reader.readSubBlocks();
      const pixels = decodeLzw(imageData, lzwMinCodeSize, frameWidth * frameHeight);

      parsedFrames.push({
        left,
        top,
        width: frameWidth,
        height: frameHeight,
        interlaced,
        colorTable,
        pixels,
        control: graphicControl,
      });
      graphicControl = defaultGraphicControl();
      continue;
    }

    throw new Error(`Unknown GIF block: ${blockId}`);
  }

  const frames = renderGifFrames(width, height, parsedFrames);
  gifFrameCache.set(dataUrl, frames);
  return frames;
};

class GifReader {
  private offset = 0;

  constructor(private readonly bytes: Uint8Array) {}

  eof(): boolean {
    return this.offset >= this.bytes.length;
  }

  readByte(): number {
    if (this.offset >= this.bytes.length) throw new Error('Unexpected end of GIF data');
    return this.bytes[this.offset++];
  }

  readUnsignedShort(): number {
    const a = this.readByte();
    const b = this.readByte();
    return a | (b << 8);
  }

  readString(length: number): string {
    let value = '';
    for (let i = 0; i < length; i++) value += String.fromCharCode(this.readByte());
    return value;
  }

  readColorTable(size: number): number[][] {
    const table: number[][] = [];
    for (let i = 0; i < size; i++) {
      table.push([this.readByte(), this.readByte(), this.readByte()]);
    }
    return table;
  }

  readSubBlocks(): Uint8Array {
    const chunks: number[] = [];
    while (true) {
      const size = this.readByte();
      if (size === 0) break;
      for (let i = 0; i < size; i++) chunks.push(this.readByte());
    }
    return new Uint8Array(chunks);
  }

  skipSubBlocks(): void {
    while (true) {
      const size = this.readByte();
      if (size === 0) break;
      this.offset += size;
      if (this.offset > this.bytes.length) throw new Error('Unexpected end of GIF data');
    }
  }
}

const defaultGraphicControl = (): GifGraphicControl => ({
  delay: 80,
  transparentIndex: null,
  disposal: 0,
});

const dataUrlToBytes = (dataUrl: string): Uint8Array => {
  const [, metadata = '', payload = ''] = dataUrl.match(/^data:([^,]*),(.*)$/s) ?? [];
  if (!payload) throw new Error('Invalid data URL');

  if (metadata.includes(';base64')) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  const decoded = decodeURIComponent(payload);
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return bytes;
};

const decodeLzw = (data: Uint8Array, minCodeSize: number, expectedSize: number): number[] => {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let dictionary: number[][] = [];
  let previous: number[] | null = null;
  let bitOffset = 0;
  const output: number[] = [];

  const resetDictionary = () => {
    dictionary = [];
    for (let i = 0; i < clearCode; i++) dictionary[i] = [i];
    dictionary[clearCode] = [];
    dictionary[endCode] = [];
    codeSize = minCodeSize + 1;
    previous = null;
  };

  const readCode = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      const byteIndex = bitOffset >> 3;
      if (byteIndex >= data.length) return null;
      const bitIndex = bitOffset & 7;
      if ((data[byteIndex] & (1 << bitIndex)) !== 0) code |= 1 << i;
      bitOffset++;
    }
    return code;
  };

  resetDictionary();

  while (output.length < expectedSize) {
    const code = readCode();
    if (code === null) break;

    if (code === clearCode) {
      resetDictionary();
      continue;
    }
    if (code === endCode) break;

    let entry: number[];
    if (code < dictionary.length && dictionary[code]) {
      entry = dictionary[code].slice();
    } else if (code === dictionary.length && previous) {
      entry = previous.concat(previous[0]);
    } else {
      break;
    }

    output.push(...entry);

    if (previous) {
      dictionary.push(previous.concat(entry[0]));
      if (dictionary.length === (1 << codeSize) && codeSize < 12) codeSize++;
    }
    previous = entry;
  }

  return output.slice(0, expectedSize);
};

const renderGifFrames = (width: number, height: number, parsedFrames: GifImageFrame[]): DecodedGifFrame[] => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Cannot create GIF canvas context');

  const output: DecodedGifFrame[] = [];

  for (const frame of parsedFrames) {
    const previousImageData = frame.control.disposal === 3
      ? ctx.getImageData(0, 0, width, height)
      : null;

    const imageData = ctx.getImageData(frame.left, frame.top, frame.width, frame.height);
    const data = imageData.data;
    const rowMap = getGifRowMap(frame.height, frame.interlaced);

    for (let sourceY = 0; sourceY < frame.height; sourceY++) {
      const targetY = rowMap[sourceY];
      for (let x = 0; x < frame.width; x++) {
        const pixelIndex = sourceY * frame.width + x;
        const colorIndex = frame.pixels[pixelIndex];
        if (colorIndex === frame.control.transparentIndex) continue;

        const color = frame.colorTable[colorIndex];
        if (!color) continue;

        const offset = (targetY * frame.width + x) * 4;
        data[offset] = color[0];
        data[offset + 1] = color[1];
        data[offset + 2] = color[2];
        data[offset + 3] = 255;
      }
    }

    ctx.putImageData(imageData, frame.left, frame.top);
    output.push({ url: canvas.toDataURL('image/png'), delay: clampFrameDelay(frame.control.delay) });

    if (frame.control.disposal === 2) {
      ctx.clearRect(frame.left, frame.top, frame.width, frame.height);
    } else if (frame.control.disposal === 3 && previousImageData) {
      ctx.putImageData(previousImageData, 0, 0);
    }
  }

  return output;
};

const getGifRowMap = (height: number, interlaced: boolean): number[] => {
  if (!interlaced) return Array.from({ length: height }, (_, i) => i);

  const rows: number[] = [];
  for (let i = 0; i < height; i += 8) rows.push(i);
  for (let i = 4; i < height; i += 8) rows.push(i);
  for (let i = 2; i < height; i += 4) rows.push(i);
  for (let i = 1; i < height; i += 2) rows.push(i);
  return rows;
};

const clampFrameDelay = (delay: number): number => {
  if (!Number.isFinite(delay) || delay <= 0) return 80;
  return Math.max(20, Math.min(delay, 1000));
};
