/**
 * Downsample 16kHz S16LE PCM to 8kHz S16LE PCM.
 * Uses simple averaging of adjacent sample pairs.
 */
export function downsample16kTo8k(input: Buffer): Buffer {
  const inputSamples = input.length / 2; // 16-bit = 2 bytes per sample
  const outputSamples = Math.floor(inputSamples / 2);
  const output = Buffer.alloc(outputSamples * 2);

  for (let i = 0; i < outputSamples; i++) {
    const s1 = input.readInt16LE(i * 2 * 2);
    const s2 = input.readInt16LE(i * 2 * 2 + 2);
    const avg = Math.round((s1 + s2) / 2);
    output.writeInt16LE(Math.max(-32768, Math.min(32767, avg)), i * 2);
  }

  return output;
}

/**
 * Split a buffer into fixed-size chunks.
 * Last chunk is zero-padded if undersized.
 */
export function chunkBuffer(buffer: Buffer, chunkSize: number): Buffer[] {
  const chunks: Buffer[] = [];

  for (let offset = 0; offset < buffer.length; offset += chunkSize) {
    const remaining = buffer.length - offset;
    if (remaining >= chunkSize) {
      chunks.push(buffer.subarray(offset, offset + chunkSize));
    } else {
      const padded = Buffer.alloc(chunkSize);
      buffer.copy(padded, 0, offset, offset + remaining);
      chunks.push(padded);
    }
  }

  return chunks;
}

/**
 * Calculate Root Mean Square energy of a 16-bit PCM buffer.
 */
export function calculateRMS(pcm16Buffer: Buffer): number {
  const samples = pcm16Buffer.length / 2;
  if (samples === 0) return 0;

  let sumSquares = 0;
  for (let i = 0; i < samples; i++) {
    const sample = pcm16Buffer.readInt16LE(i * 2);
    sumSquares += sample * sample;
  }

  return Math.sqrt(sumSquares / samples);
}
