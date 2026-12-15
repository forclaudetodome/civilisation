import { Biome, Res, MINERALS } from '../types';
import { CylinderNoise } from '../noise';
import { hash2, hashFloat } from '../rng';
import { clamp } from '../grid';

/**
 * Mineral deposits are placed from geological suitability multiplied by clustered noise,
 * so ores appear in belts (convergent margins, old shields, sedimentary basins) rather than
 * uniformly. Each tile holds at most one deposit; amounts are finite and deplete when mined.
 */
export function generateResources(W: number, H: number, seed: number, elevation: Float32Array, biome: Uint8Array,
  temperature: Float32Array, rainfall: Float32Array, tectonic: Float32Array, abundance: number) {
  const N = W * H;
  const resource = new Uint8Array(N);
  const resourceAmt = new Float32Array(N);
  const noises = MINERALS.map((r) => new CylinderNoise(hash2(seed, 300 + r)));
  const base: Record<number, number> = {
    [Res.Stone]: 0.05, [Res.Iron]: 0.03, [Res.Copper]: 0.024, [Res.Tin]: 0.011, [Res.Coal]: 0.03, [Res.Oil]: 0.022,
    [Res.Gas]: 0.014, [Res.Uranium]: 0.006, [Res.RareMinerals]: 0.007, [Res.Precious]: 0.009,
  };
  const scores = new Float32Array(MINERALS.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const e = elevation[i];
      const b = biome[i];
      if (e < 0 || b === Biome.Lake || b === Biome.Ice) continue;
      const u = x / W, v = y / H;
      const hills = clamp((e - 0.2) / 0.4);
      const tec = tectonic[i];
      const lowland = 1 - clamp(e / 0.3);
      const dry = clamp((600 - rainfall[i]) / 500);
      for (let k = 0; k < MINERALS.length; k++) {
        const r = MINERALS[k];
        const cl = Math.max(0, noises[k].fbm(u, v, 7, 3) + 0.05);
        let suit = 0;
        switch (r) {
          case Res.Stone: suit = 0.3 + hills * 1.5; break;
          case Res.Iron: suit = 0.4 + hills + 0.4 * tec; break;
          case Res.Copper: suit = 0.2 + tec * 2 + hills * 0.6; break;
          case Res.Tin: suit = 0.1 + tec * 1.5 + hills * 0.6; break;
          case Res.Coal: suit = (0.4 + lowland * 0.8) * (temperature[i] > -5 ? 1 : 0.4) * (1 - tec); break;
          case Res.Oil: suit = (lowland * 1.1 + dry * 0.8) * (1 - tec * 0.8); break;
          case Res.Gas: suit = (lowland + dry * 0.6) * (1 - tec * 0.8); break;
          case Res.Uranium: suit = (1 - tec) * (0.4 + dry); break;
          case Res.RareMinerals: suit = tec * 1.3 + hills * 0.5; break;
          case Res.Precious: suit = tec * 1.6 + hills * 0.8; break;
        }
        scores[k] = suit * cl * cl * 6 * base[r] * abundance;
      }
      let bestK = -1, bestS = 0;
      for (let k = 0; k < MINERALS.length; k++) {
        const roll = hashFloat(seed, i, 400 + k);
        if (roll < scores[k] && scores[k] - roll > bestS) { bestS = scores[k] - roll; bestK = k; }
      }
      if (bestK >= 0) {
        resource[i] = MINERALS[bestK];
        resourceAmt[i] = 50 + 100 * hashFloat(seed, i, 499);
      }
    }
  }
  return { resource, resourceAmt };
}
