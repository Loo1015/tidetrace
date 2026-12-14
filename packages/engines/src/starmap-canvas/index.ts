export {
  buildCoOccurrenceGraph,
  computeStarMapLayout,
  constrainStarPoint,
} from './layout.ts';
export type {
  PlacedStarNode,
  StarEdge,
  StarFieldBounds,
  StarGraphResult,
  StarMapLayoutInput,
  StarMapLayoutResult,
  StarNodeInput,
  StarObstacleRect,
} from './layout.ts';
export {
  computePeekPosition,
  computeSelfMeshArcs,
  findDirectionalNeighbor,
  resolveNeighborPush,
} from './interactions.ts';
export type { MeshArc, PeekPosition, StarDirection } from './interactions.ts';
export { mountGalaxyTrail } from './trail.ts';
export type { GalaxyTrailController, GalaxyTrailOptions } from './trail.ts';
