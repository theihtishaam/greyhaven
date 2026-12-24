// Original switchboard sound, synthesized locally for Web Audio and Twilio.
(function(root, factory) {
  if (typeof module === 'object') module.exports = factory();
  else root.HarborTape = factory();
})(globalThis, () => {
  'use strict';
  const rate = 8000;

  function samples(bells) {
    if (bells !== 1 && bells !== 2) throw RangeError('The tape has one or two bells.');
    const data = new Float32Array(Math.round((0.92 + (bells - 1) * 0.52) * rate));
    let seed = 101;
    for (let frame = 0; frame < data.length; frame++) {
      const t = frame / rate,
        remaining = (data.length - frame) / rate;
      seed = (seed * 16807) % 2147483647;
      // A faint open-line hiss under inharmonic metal partials, all below 3.4 kHz.
      let signal = 0.016 * (seed / 1073741824 - 1) * Math.min(1, t * 45, remaining * 45);
      for (let j = 0; j < bells; j++) {
        const u = t - 0.105 - j * 0.52;
        if (u < 0) continue;
        const phase = 2 * Math.PI * u;
        signal += Math.min(1, u * 500, remaining * 32) * (
          0.43 * Math.sin(716 * phase) * Math.exp(-5 * u) +
          0.22 * Math.sin(1488 * phase) * Math.exp(-8 * u) +
          0.15 * Math.sin(2707 * phase) * Math.exp(-19 * u));
      }
      data[frame] = signal;
    }
    return data;
  }

  // Two lengths carried by one voice-band pitch, with a short woody attack.
  // The sounds are deliberately unlike the metallic opening bells.
  function knocks(code) {
    if (typeof code !== 'string' || !/^(?:2|11|[12]{3})$/.test(code)) throw RangeError('Invalid knock pattern.');
    const lengths = [...code].map(c => c === '1' ? 120 : 370);
    const buffer = new Float32Array((150 + lengths.reduce((ms, len) => ms + len + 160, 0)) * 8);
    let start = 80 * 8;
    for (const ms of lengths) {
      for (let k = 0; k < ms * 8; k++) {
        const t = k / rate, phase = t * 2 * Math.PI;
        const envelope = Math.min(1, t * 270, (ms / 1000 - t) * 65);
        buffer[start + k] = envelope * (0.39 * Math.sin(536 * phase) * Math.exp(-1.1 * t) +
          0.21 * Math.sin(1431 * phase) * Math.exp(-42 * t) +
          0.13 * Math.sin(2303 * phase) * Math.exp(-78 * t));
      }
      start += (ms + 160) * 8;
    }
    return buffer;
  }

  function encode(pcm) {
    const buffer = new ArrayBuffer(44 + pcm.length * 2),
      file = new DataView(buffer);
    const label = (at, str) => [...str].forEach((ch, i) => file.setUint8(at + i, ch.charCodeAt(0)));
    const u16 = (at, n) => file.setUint16(at, n, true),
      u32 = (at, n) => file.setUint32(at, n, true);
    label(0, 'RIFF');
    u32(4, buffer.byteLength - 8);
    label(8, 'WAVEfmt ');
    u32(16, 16);
    u16(20, 1);
    u16(22, 1);
    u32(24, rate);
    u32(28, rate * 2);
    u16(32, 2);
    u16(34, 16);
    label(36, 'data');
    u32(40, pcm.length * 2);
    pcm.forEach((v, i) => file.setInt16(44 + i * 2, Math.round(v * 32767), true));
    return new Uint8Array(buffer);
  }
  return { rate, samples, knocks, wav: n => encode(samples(n)), knockWav: code => encode(knocks(code)) };
});
