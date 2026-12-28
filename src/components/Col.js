// src/components/Col.js
import { defineFlexContainer } from './flexContainer.js';

/**
 * Col component - Vertical flex layout and flex item
 */
export default defineFlexContainer('Col', {
  // Columns share the space of their container
  flex: { type: [Number, String], default: '1' }
});
