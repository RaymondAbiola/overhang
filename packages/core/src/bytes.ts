import bs58 from "bs58";

export function readU64(data: Uint8Array, offset: number): bigint {
  if (offset < 0 || offset + 8 > data.length) {
    throw new RangeError(`u64 at ${offset} is outside ${data.length} bytes`);
  }
  return new DataView(data.buffer, data.byteOffset + offset, 8).getBigUint64(0, true);
}

export function readU8(data: Uint8Array, offset: number): number {
  const v = data[offset];
  if (v === undefined) throw new RangeError(`u8 at ${offset} is outside ${data.length} bytes`);
  return v;
}

export function readPubkey(data: Uint8Array, offset: number): string {
  if (offset < 0 || offset + 32 > data.length) {
    throw new RangeError(`pubkey at ${offset} is outside ${data.length} bytes`);
  }
  return bs58.encode(data.subarray(offset, offset + 32));
}

export function base64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(Buffer.from(b64, "base64"));
}

export function bytesToBase58(bytes: Uint8Array): string {
  return bs58.encode(bytes);
}
