import { describe, expect, it } from 'vitest';
import {
  buildCoOccurrenceGraph,
  computePeekPosition,
  computeSelfMeshArcs,
  computeStarMapLayout,
  constrainStarPoint,
  findDirectionalNeighbor,
  resolveNeighborPush,
} from '../src/index.ts';

describe('@tidetrace/engines force-directed starmap layout', () => {
  const sampleNodes = [
    { id: 'p-minor', count: 1, featured: 0, beatIds: ['b1'] },
    { id: 'p-hero', count: 6, featured: 4, beatIds: ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'] },
    { id: 'p-friend', count: 4, featured: 2, beatIds: ['b2', 'b3', 'b7', 'b8'] },
    { id: 'p-mentor', count: 2, featured: 1, beatIds: ['b4', 'b9'] },
    { id: 'p-cat', count: 3, featured: 2, beatIds: ['b5', 'b6', 'b10'] },
  ];

  it('ranks nodes by importance and computes co-occurrence edges cleanly', () => {
    const graph = buildCoOccurrenceGraph(sampleNodes);
    // p-hero has highest featured/count/degree -> rank 0
    expect(sampleNodes[graph.orderedIndices[0]!]?.id).toBe('p-hero');
    expect(graph.edges.length).toBeGreaterThanOrEqual(4);
    for (const edge of graph.edges) {
      expect(edge.i).toBeLessThan(edge.j);
      expect(edge.count).toBeGreaterThanOrEqual(1);
    }
  });

  it('lays out stars concentrically, avoids obstacles, pushes neighbors on drag, and builds self-mesh arcs', () => {
    const obstacles = [
      { left: -1e5, right: 1e5, top: -1e5, bottom: 80 }, // masthead
      { left: 0, right: 140, top: 80, bottom: 520 }, // sidebar
    ];
    const layout = computeStarMapLayout({
      nodes: sampleNodes,
      viewportWidth: 1440,
      viewportHeight: 900,
      headingRight: 320,
      headingBottom: 180,
      obstacles,
    });

    expect(layout.wide).toBe(true);
    expect(layout.stars).toHaveLength(5);
    expect(layout.stars[0]?.id).toBe('p-hero');
    expect(layout.stars[0]?.major).toBe(true);

    // Every star stays inside field and clear of masthead obstacle
    for (const star of layout.stars) {
      expect(star.x).toBeGreaterThanOrEqual(layout.field.left + star.radius);
      expect(star.x).toBeLessThanOrEqual(layout.field.right - star.radius);
      expect(star.y).toBeGreaterThanOrEqual(80 + star.radius + 6);
    }

    // Constraint pushes a point inside masthead cleanly below it
    const [, cy] = constrainStarPoint(24, 600, 40, layout.field, obstacles, 0);
    expect(cy).toBeGreaterThanOrEqual(80 + 24 + 6);

    // Dragging star 0 directly onto star 1 pushes star 1 away
    const targetStar = layout.stars[1]!;
    layout.stars[0]!.x = targetStar.x + 2;
    layout.stars[0]!.y = targetStar.y + 2;
    const touched = resolveNeighborPush(0, layout.stars, layout.field, obstacles, 0);
    expect(touched.has(1)).toBe(true);
    const sep = Math.hypot(
      layout.stars[1]!.x - layout.stars[0]!.x,
      layout.stars[1]!.y - layout.stars[0]!.y,
    );
    expect(sep).toBeGreaterThanOrEqual(layout.stars[0]!.radius + layout.stars[1]!.radius + 13);

    // Self-mesh quadratic Bezier curves
    const arcs = computeSelfMeshArcs(layout.selfStar, layout.stars, layout.edges);
    expect(arcs.some((a) => a.kind === 'root')).toBe(true);
    expect(arcs.some((a) => a.kind === 'co')).toBe(true);
    expect(arcs.every((a) => /^M .+ Q .+/.test(a.pathD))).toBe(true);
  });

  it('finds directional keyboard neighbors within +-45 deg cone and flips peek near viewport edge', () => {
    const stars = [
      { x: 500, y: 500 },
      { x: 650, y: 510 }, // East
      { x: 350, y: 495 }, // West
      { x: 505, y: 320 }, // North
      { x: 490, y: 690 }, // South
    ];
    expect(findDirectionalNeighbor(stars, 0, 'ArrowRight')).toBe(1);
    expect(findDirectionalNeighbor(stars, 0, 'ArrowLeft')).toBe(2);
    expect(findDirectionalNeighbor(stars, 0, 'ArrowUp')).toBe(3);
    expect(findDirectionalNeighbor(stars, 0, 'ArrowDown')).toBe(4);

    const nearRight = computePeekPosition(1360, 400, 0, 48, 320, 220, 1440, 900);
    expect(nearRight.fromLeft).toBe(true);
    expect(nearRight.x + 320).toBeLessThanOrEqual(1440 - 18);
  });
});
