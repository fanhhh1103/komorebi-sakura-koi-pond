# Komorebi Sakura Koi Pond · 盛夏樱花锦鲤池

An interactive browser-playable **Three.js + WebGL2 GLSL** Japanese summer sakura koi pond featuring real-time 2D wave PDE physics, GPU refracted-ray caustics, planar reflections, sculpted 3D falling sakura petals, Kyoto bamboo *shishi-odoshi* water spout, fluttering dragonflies, blooming water lilies, procedural Web Audio garden acoustics, and interactive swimsuit AI characters (DeepSeek, Claude & Gemini).

- **Live Playable Demo**: https://fanhhh1103.github.io/komorebi-sakura-koi-pond/
- **Visual Inspiration**: [@buildwithsid](https://x.com/buildwithsid)'s [Komorebi](https://water-opus.vercel.app) & Evan Wallace's real-time water caustics optics
- **Built With**: Gemini 4 Neon, Nano Banana 3 (hand-painted 2K PBR & normal textures), Three.js, WebGL2 GLSL, Web Audio API

![Komorebi Sakura Koi Pond Preview](./preview.jpg)

## Interactive Controls

| Key / Tool | Action |
| --- | --- |
| `Q` / 拨水 | Drag across the water surface to create ripples, scatter koi & rock the paper boat |
| `W` / 扔石子 | Toss smooth river pebbles with splashes, sinking trajectories & rising bubbles |
| `E` / 撒米饭 | Scatter floating rice grains to summon koi & baby whales into a feeding frenzy |
| `R` / 落樱 | Release a flurry of sculpted 3D sakura petals drifting onto the ripples |
| `T` / 放纸船 | Launch extra colorful origami paper boats onto the pond |
| `Space` / 骤雨 | Toggle a summer rainstorm — all 3 characters pop open lotus-leaf umbrellas |
| `1` / `2` / `3` | Switch between Panorama, Paper Boat & North Shore cameras (Right-drag to orbit, scroll to zoom) |
| `M` / `H` | Toggle procedural garden & water soundscape / Hide HUD |

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## License

MIT License — see [LICENSE](./LICENSE).
