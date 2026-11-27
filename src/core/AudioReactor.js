// AudioReactor: Web Audio API frequency analysis and synthetic pulse fallback
export class AudioReactor {
  constructor(onAudioUpdate) {
    this.onAudioUpdate = onAudioUpdate;
    this.audioContext = null;
    this.stream = null;
    this.analyser = null;
    this.dataArray = null;
    this.bands = new Float32Array(8);
    this.isActive = false;
    this.isSynthetic = false;
  }

  async initMic() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const source = this.audioContext.createMediaStreamSource(this.stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.8;
      source.connect(this.analyser);

      const bufferLength = this.analyser.frequencyBinCount;
      this.dataArray = new Uint8Array(bufferLength);
      this.isActive = true;
      this.isSynthetic = false;
      return true;
    } catch (err) {
      console.warn('Microphone access denied or unavailable, activating atmospheric pulse synth:', err);
      return this.initSynthetic();
    }
  }

  initSynthetic() {
    this.isActive = true;
    this.isSynthetic = true;
    return true;
  }

  stop() {
    this.isActive = false;
    this.isSynthetic = false;
    this.bands.fill(0);

    // Stop and release microphone hardware tracks
    if (this.stream) {
      try {
        this.stream.getTracks().forEach((track) => track.stop());
      } catch (e) {
        // Ignore track stop errors
      }
      this.stream = null;
    }

    // Suspend and close AudioContext
    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.audioContext.close();
      } catch (e) {
        // Ignore context close errors
      }
      this.audioContext = null;
    }

    this.analyser = null;
    this.dataArray = null;

    if (this.onAudioUpdate) {
      this.onAudioUpdate(this.bands);
    }
  }

  toggle() {
    if (this.isActive) {
      this.stop();
      return false;
    } else {
      return this.initMic();
    }
  }

  update(time) {
    if (!this.isActive) {
      return this.bands;
    }

    if (this.isSynthetic) {
      // Atmospheric ambient pulse rhythm
      const t = time * 0.001;
      const bassPulse = Math.pow(Math.sin(t * 1.8) * 0.5 + 0.5, 4.0);
      const midPulse = Math.sin(t * 3.2) * 0.3 + 0.3;
      const treblePulse = (Math.sin(t * 7.5) * 0.2 + 0.2) * (Math.sin(t * 0.5) * 0.5 + 0.5);

      this.bands[0] = bassPulse;                          // Deep Bass
      this.bands[1] = bassPulse * 0.8;                    // Punch Bass
      this.bands[2] = midPulse;                           // Low Mid
      this.bands[3] = treblePulse;                        // Mid
      this.bands[4] = treblePulse * 0.7;                  // Upper Mid
      this.bands[5] = midPulse * 0.5;                     // Presence
      this.bands[6] = treblePulse * 0.5;                  // Treble
      this.bands[7] = (bassPulse + midPulse + treblePulse) / 3.0; // Total Energy
    } else if (this.analyser && this.dataArray) {
      this.analyser.getByteFrequencyData(this.dataArray);
      const len = this.dataArray.length; // 128 bins

      // Partition into 7 logarithmic bands
      const binRanges = [
        [1, 3],     // Sub bass (30-90Hz)
        [4, 8],     // Bass (100-250Hz)
        [9, 18],    // Low mid (280-550Hz)
        [19, 36],   // Mid (600-1100Hz)
        [37, 60],   // Upper mid (1.2-2.5kHz)
        [61, 90],   // Presence (2.6-5.5kHz)
        [91, 127]   // Treble (5.6-11kHz)
      ];

      let totalEnergy = 0;
      for (let b = 0; b < 7; b++) {
        const [start, end] = binRanges[b];
        let sum = 0;
        for (let i = start; i <= end; i++) {
          sum += this.dataArray[i];
        }
        const avg = sum / (end - start + 1) / 255.0;
        this.bands[b] = avg;
        totalEnergy += avg;
      }
      this.bands[7] = totalEnergy / 7.0;
    }

    if (this.onAudioUpdate) {
      this.onAudioUpdate(this.bands);
    }
    return this.bands;
  }
}
