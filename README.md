# IsoMatch

A face-up speed-matching game of isomorphic 3D voxel clusters, faceted polyhedra, and parametric SVG figures.

## Features

- **Exact 3D Isomorphism Checking:** Voxel clusters are canonicalized across all 24 proper rotations of the cube (SO(3)), guaranteeing pairwise non-isomorphic pairs and supporting optional chiral (mirror-image) decoys on high difficulties.
- **Four Figure Modes:** 3D Blocks (`voxels`), Faceted Crystals (`polyhedra`), Geometric (`svg`), and `mixed`.
- **Three Play Modes:** Sprint (fastest clear), Blitz 60s (endless boards with +10s clear bonuses), and Zen (untimed).
- **Interactive 3D Inspection:** Auto-tumbling 60fps Canvas 2D software renderer with click-and-drag 3D inspection on any tile.
- **Cognotik Site Standards:** Integrated theme sync, audio sync, 11-level difficulty calibration, linkable URL settings, and zero external runtime dependencies.

## Running Locally

Serve the repository root (or `games/iso-match`) with any static HTTP server and open `index.html`.

## Tests

```bash
node --test tests/isomatch.test.js
```
