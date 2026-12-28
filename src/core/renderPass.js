// src/core/renderPass.js

/**
 * State of one renderToString() call: the clickable regions met on the way and
 * the render statistics. It is handed down from node to node, so that several
 * apps (or nested renders) never write into each other's results.
 *
 * X of the regions comes from the layout metrics, Y from the lines actually
 * rendered above (they may differ from the metrics).
 */
export class RenderPass {
  constructor() {
    this.clickRegions = [];
    this.stats = { totalNodes: 0, skippedNodes: 0, renderTime: 0 };
  }

  /**
   * Register a clickable region, in absolute coordinates
   * @param {Object} region
   * @param {string} region.componentId - Unique component identifier
   * @param {number} region.x
   * @param {number} region.y
   * @param {number} region.width
   * @param {number} region.height
   * @param {number} region.depth - Render depth (for z-order)
   * @param {string} region.nodeType - Node type for debugging
   * @param {number} [index] - Where to insert it: the last regions are on top
   */
  registerClickRegion(region, index = this.clickRegions.length) {
    if (region.width > 0 && region.height > 0) {
      this.clickRegions.splice(index, 0, region);
    }
  }

  /**
   * Snapshot the regions registered since there were `start` of them, relative
   * to an origin
   * @returns {{ x: number, y: number, regions: Array }|null} null if there is none
   */
  captureClickRegions(start, x, y) {
    if (this.clickRegions.length === start) return null;
    return { x, y, regions: this.clickRegions.slice(start) };
  }

  /**
   * Register again a snapshot taken by captureClickRegions(), at a new origin
   */
  replayClickRegions(snapshot, x, y) {
    const dx = Math.round(x - snapshot.x);
    const dy = Math.round(y - snapshot.y);
    for (const region of snapshot.regions) {
      this.clickRegions.push(dx === 0 && dy === 0
        ? region
        : { ...region, x: region.x + dx, y: region.y + dy });
    }
  }
}
