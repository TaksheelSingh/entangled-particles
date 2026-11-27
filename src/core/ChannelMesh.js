// ChannelMesh: Inter-window BroadcastChannel synchronization and leader election
export class ChannelMesh {
  constructor(onUpdate) {
    this.id = Math.random().toString(36).substring(2, 9);
    this.openTime = performance.timeOrigin + performance.now();
    this.channel = new BroadcastChannel('entangled-mesh');
    this.peers = new Map(); // id -> { openTime, rect, lastSeen, currentCenter, targetCenter, dpr }
    this.lastBroadcastRect = null;
    this.onUpdate = onUpdate;
    this.isMaster = false;
    this.audioUniforms = new Float32Array(8);

    this.initListeners();
    this.startWorker();
  }

  getCurrentRect() {
    // Windows titlebar and bezel offset calculation
    const borderX = Math.max(0, (window.outerWidth - window.innerWidth) / 2);
    const borderY = Math.max(0, window.outerHeight - window.innerHeight);

    return {
      x: window.screenX + borderX,
      y: window.screenY + borderY,
      w: window.innerWidth,
      h: window.innerHeight,
      dpr: window.devicePixelRatio || 1
    };
  }

  getLocalOrbCenter() {
    const r = this.getCurrentRect();
    return {
      x: r.x + r.w / 2,
      y: r.y + r.h / 2
    };
  }

  startWorker() {
    try {
      this.worker = new Worker(new URL('../worker/heartbeat.worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => {
        if (e.data.type === 'tick') {
          this.checkAndBroadcast(false);
        } else if (e.data.type === 'heartbeat') {
          this.checkAndBroadcast(true);
          this.pruneDeadPeers();
        }
      };
      this.worker.postMessage('start');
    } catch (err) {
      console.warn('Worker initialization fallback to rAF:', err);
      // Fallback if workers are blocked in certain environments
      setInterval(() => {
        this.checkAndBroadcast(false);
      }, 16);
      setInterval(() => {
        this.checkAndBroadcast(true);
        this.pruneDeadPeers();
      }, 200);
    }
  }

  isValidMessage(msg) {
    if (!msg || typeof msg !== 'object') return false;
    if (typeof msg.id !== 'string' || msg.id.length > 64 || msg.id === this.id) return false;
    if (typeof msg.type !== 'string') return false;

    // Strict numerical schema for geometry synchronization
    if (msg.type === 'hello' || msg.type === 'window-update' || msg.type === 'welcome') {
      const r = msg.rect;
      if (!r || typeof r !== 'object') return false;
      if (typeof r.x !== 'number' || !Number.isFinite(r.x)) return false;
      if (typeof r.y !== 'number' || !Number.isFinite(r.y)) return false;
      if (typeof r.w !== 'number' || !Number.isFinite(r.w) || r.w <= 0) return false;
      if (typeof r.h !== 'number' || !Number.isFinite(r.h) || r.h <= 0) return false;
    }

    // Strict 8-band audio array schema
    if (msg.type === 'audio-sync') {
      if (!Array.isArray(msg.audio) || msg.audio.length !== 8) return false;
      for (let i = 0; i < 8; i++) {
        if (typeof msg.audio[i] !== 'number' || !Number.isFinite(msg.audio[i])) return false;
      }
    }

    return true;
  }

  initListeners() {
    this.channel.onmessage = (event) => {
      const msg = event.data;
      if (!this.isValidMessage(msg)) return;

      if (msg.type === 'hello') {
        this.recordPeer(msg);
        this.sendPing('welcome');
      } else if (msg.type === 'window-update' || msg.type === 'welcome') {
        this.recordPeer(msg);
      } else if (msg.type === 'audio-sync') {
        if (!this.isMaster && msg.audio) {
          this.audioUniforms.set(msg.audio);
        }
      } else if (msg.type === 'bye') {
        this.peers.delete(msg.id);
        this.updateTopology();
      }
    };

    window.addEventListener('pagehide', () => {
      this.channel.postMessage({ type: 'bye', id: this.id });
    });

    // Greet existing windows
    this.sendPing('hello');
  }

  sendPing(type = 'window-update') {
    const rect = this.getCurrentRect();
    this.channel.postMessage({
      type,
      id: this.id,
      openTime: this.openTime,
      rect,
      audio: this.isMaster ? Array.from(this.audioUniforms) : null
    });
    this.lastBroadcastRect = rect;
  }

  checkAndBroadcast(force = false) {
    const r = this.getCurrentRect();
    const last = this.lastBroadcastRect;

    const changed = !last ||
      Math.abs(r.x - last.x) > 0.5 ||
      Math.abs(r.y - last.y) > 0.5 ||
      r.w !== last.w ||
      r.h !== last.h;

    if (changed || force) {
      this.sendPing('window-update');
    }
  }

  recordPeer(msg) {
    const now = performance.now();
    const center = {
      x: msg.rect.x + msg.rect.w / 2,
      y: msg.rect.y + msg.rect.h / 2
    };

    if (this.peers.has(msg.id)) {
      const peer = this.peers.get(msg.id);
      peer.lastSeen = now;
      peer.rect = msg.rect;
      peer.targetCenter = center;
    } else {
      this.peers.set(msg.id, {
        id: msg.id,
        openTime: msg.openTime,
        rect: msg.rect,
        lastSeen: now,
        currentCenter: { ...center },
        targetCenter: center
      });
    }

    this.updateTopology();
  }

  pruneDeadPeers() {
    const now = performance.now();
    let changed = false;
    for (const [id, peer] of this.peers.entries()) {
      if (now - peer.lastSeen > 2500) {
        this.peers.delete(id);
        changed = true;
      }
    }
    if (changed) {
      this.updateTopology();
    }
  }

  updateTopology() {
    // Collect all windows (self + peers)
    const allWindows = [
      { id: this.id, openTime: this.openTime, isSelf: true, rect: this.getCurrentRect() },
      ...Array.from(this.peers.values()).map(p => ({
        id: p.id,
        openTime: p.openTime,
        isSelf: false,
        rect: p.rect
      }))
    ];

    // Sort deterministically by openTime
    allWindows.sort((a, b) => a.openTime - b.openTime);

    // Leader election: Oldest window is master unless user interacted
    this.isMaster = allWindows[0].id === this.id;

    // Self index
    this.selfIndex = allWindows.findIndex(w => w.id === this.id);

    if (this.onUpdate) {
      this.onUpdate(allWindows, this.selfIndex);
    }
  }

  broadcastAudio(audioArray) {
    this.isMaster = true;
    this.audioUniforms.set(audioArray);
    this.channel.postMessage({
      type: 'audio-sync',
      id: this.id,
      audio: Array.from(audioArray)
    });
  }

  interpolatePeers(dt) {
    const lerpRate = Math.min(1.0, dt * 18);
    for (const peer of this.peers.values()) {
      peer.currentCenter.x += (peer.targetCenter.x - peer.currentCenter.x) * lerpRate;
      peer.currentCenter.y += (peer.targetCenter.y - peer.currentCenter.y) * lerpRate;
    }
  }
}
