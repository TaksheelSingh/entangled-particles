# ✦ Entangled Particles

> Synchronized 3D quantum-entangled particle orbs flowing between multiple browser windows across your desktop monitor. Built with **Three.js**, custom **WebGL GLSL Shaders**, and the **BroadcastChannel API**. Zero server or WebSockets required.

---

## 🌟 Features

* **Zero-Server Multi-Window Mesh**: Synchronizes window positions and viewport geometry in real-time across multiple displays using the browser's native `BroadcastChannel` API.
* **100% Stateless GPU Particles**: 66,000+ hardware-accelerated particles rendered entirely in vertex shaders. Every particle derives its instantaneous 3D position deterministically from a synchronized wall clock (`performance.timeOrigin + performance.now()`).
* **Volumetric Ambient Glow Pass**: Full-screen additive fragment shader pass that projects soft exponential Gaussian halos and plasma bridges behind the particles.
* **Orthonormal 3D Magnetic Frame**: True 3D coordinate basis (`a = axis`, `b = cross(a, z)`, `c = cross(a, b)`) with 30 discrete dipole loops ($r = L \sin^2\theta$), Fresnel rim lighting, and a fast central swirling core.
* **3D Conduit Streams & Comets**: 40 discrete magnetic field lines bridging neighboring windows via cubic Bézier curves, with dynamic color gradients and 5% high-velocity comets.
* **Atmospheric Audio Pulse**: Integrated Web Audio API analysis with automatic synthesizer pulse fallback.

---

## 🚀 Getting Started

### Prerequisites
* [Node.js](https://nodejs.org/) (v18 or higher)
* Modern desktop browser (Google Chrome, Microsoft Edge, Safari, or Brave)

### Installation & Local Run
```bash
# 1. Install dependencies
npm install

# 2. Start the local Vite development server
npm run dev
```

Open `http://localhost:5173` in your browser. Click **`OPEN A SECOND WINDOW`** and drag the windows side-by-side on your monitor to watch the orbs entangle and stream particles across the physical bezel gap.

> [!NOTE]
> **Using Brave Browser?** Brave Shields masks screen coordinates by default to prevent fingerprinting. Click the Brave shield icon in the address bar and set Shields to **OFF** for `localhost` to allow windows to calculate their physical desktop coordinates.

---

## 🏗️ Production Build

```bash
# Build the production bundle into dist/
npm run build

# Preview the production build locally
npm run preview
```

---

## 🌐 Hosting & Deployment

Because the application is 100% client-side, it can be deployed directly to any static web hosting platform in seconds.

### Deploy to Vercel (Recommended)
```bash
npx vercel
```

### Deploy to Cloudflare Pages
```bash
npx wrangler pages deploy dist
```

### Deploy to GitHub Pages
Add a standard `.github/workflows/deploy.yml` with the Vite GitHub Pages action pointing to the `dist/` directory.

---

## 📄 License
MIT License.
