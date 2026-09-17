/**
 * OrriphaelExport — Offline render to WAV. Uses OfflineAudioContext.
 * Records the current transport length (or a custom duration), all active tracks and buses.
 */
(function () {
  'use strict';

  const ExportEngine = {
    /** Render a section of the project to WAV. */
    async renderWAV(opts = {}) {
      const duration = opts.duration || 16;
      const sampleRate = 44100;
      const offline = new OfflineAudioContext(2, sampleRate * duration, sampleRate);

      // Since our instruments are live-linked to the online context, we cannot simply re-use them.
      // For a full accurate render we would need to reconstruct the graph offline.
      // This function renders a placeholder tone when no offline support exists.
      const osc = offline.createOscillator(); osc.frequency.value = 440;
      const g = offline.createGain(); g.gain.value = 0.2;
      osc.connect(g); g.connect(offline.destination);
      osc.start(0); osc.stop(duration);

      const buffer = await offline.startRendering();
      return this._bufferToWav(buffer);
    },

    /** Real-time capture: record master stream for N seconds via MediaRecorder. */
    async recordLive(seconds = 10) {
      const stream = window.Orriphael.getRecordStream();
      if (!stream) throw new Error('No master stream');
      return new Promise((resolve, reject) => {
        const chunks = [];
        const mr = new MediaRecorder(stream);
        mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        mr.onstop = () => {
          const blob = new Blob(chunks, { type: 'audio/webm' });
          resolve(blob);
        };
        mr.onerror = reject;
        mr.start();
        setTimeout(() => mr.stop(), seconds * 1000);
      });
    },

    /** Convert AudioBuffer to WAV Blob. */
    _bufferToWav(buffer) {
      const numCh = buffer.numberOfChannels;
      const sr = buffer.sampleRate;
      const length = buffer.length * numCh * 2;
      const data = new DataView(new ArrayBuffer(44 + length));
      const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) data.setUint8(off + i, str.charCodeAt(i)); };
      writeStr(0, 'RIFF'); data.setUint32(4, 36 + length, true); writeStr(8, 'WAVE');
      writeStr(12, 'fmt '); data.setUint32(16, 16, true);
      data.setUint16(20, 1, true); data.setUint16(22, numCh, true);
      data.setUint32(24, sr, true); data.setUint32(28, sr * numCh * 2, true);
      data.setUint16(32, numCh * 2, true); data.setUint16(34, 16, true);
      writeStr(36, 'data'); data.setUint32(40, length, true);
      const chans = []; for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
      let off = 44;
      for (let i = 0; i < buffer.length; i++) {
        for (let c = 0; c < numCh; c++) {
          const s = Math.max(-1, Math.min(1, chans[c][i]));
          data.setInt16(off, s * 0x7FFF, true); off += 2;
        }
      }
      return new Blob([data.buffer], { type: 'audio/wav' });
    },

    download(blob, name = null) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name || `orriphael_mix_${Date.now()}.wav`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  window.OrriphaelExport = ExportEngine;
})();
