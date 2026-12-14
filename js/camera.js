// Camera access: start/stop, front/back switching and torch.

export class Camera {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.track = null;
    this.facing = 'environment';
    this.torchOn = false;
  }

  static supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  async start(facing = this.facing) {
    this.stop();
    this.facing = facing;
    const constraints = {
      audio: false,
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1920 },
        height: { ideal: 1440 },
      },
    };
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (e) {
      if (e && (e.name === 'OverconstrainedError' || e.name === 'NotReadableError')) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      } else {
        throw e;
      }
    }
    this.stream = stream;
    this.track = stream.getVideoTracks()[0];
    const settings = this.track.getSettings ? this.track.getSettings() : {};
    if (settings.facingMode) this.facing = settings.facingMode === 'user' ? 'user' : 'environment';
    this.video.srcObject = stream;
    this.video.setAttribute('playsinline', '');
    this.video.muted = true;
    await this.video.play().catch(() => {});
    await new Promise((res) => {
      if (this.video.videoWidth) return res();
      this.video.addEventListener('loadedmetadata', () => res(), { once: true });
      setTimeout(res, 2500);
    });
    return this;
  }

  stop() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.track = null;
    this.torchOn = false;
  }

  get active() {
    return !!(this.track && this.track.readyState === 'live');
  }

  get hasTorch() {
    try {
      const caps = this.track && this.track.getCapabilities ? this.track.getCapabilities() : {};
      return !!caps.torch;
    } catch { return false; }
  }

  async setTorch(on) {
    if (!this.hasTorch) return false;
    try {
      await this.track.applyConstraints({ advanced: [{ torch: !!on }] });
      this.torchOn = !!on;
      return true;
    } catch { return false; }
  }

  async hasMultipleCameras() {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      return devs.filter((d) => d.kind === 'videoinput').length > 1;
    } catch { return true; }
  }
}
