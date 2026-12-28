// src/components/flexContainer.js
// Definition shared by the flex containers, which only differ by their direction
import { h, inject, provide } from 'vue';
import { VUETTY_VIEWPORT_STATE_KEY, VUETTY_HEIGHT_CONTEXT_KEY } from '@core/vuettyKeys.js';
import { useParentWidth, useParentHeight } from '@composables/useParentSize.js';
import { resolveDimension } from '@utils/dimensions.js';
import { layoutProps } from '@core/layoutProps.js';

const oneOf = (...values) => (value) => values.includes(value);

/**
 * Define a flex container component
 *
 * @param {string} name - Component name; its lowercase form is the element type
 * @param {Object} [props] - Props specific to this container
 */
export function defineFlexContainer(name, props = {}) {
  const type = name.toLowerCase();

  return {
    name,
    props: {
      // Include all layout props (flex, padding, margin, dimensions, etc.)
      ...layoutProps,
      gap: { type: Number, default: 0 },
      justifyContent: {
        type: String,
        default: 'flex-start',
        validator: oneOf('flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly')
      },
      alignItems: {
        type: String,
        default: 'stretch',
        validator: oneOf('flex-start', 'flex-end', 'center', 'stretch', 'baseline')
      },
      flexWrap: {
        type: String,
        default: 'nowrap',
        validator: oneOf('nowrap', 'wrap', 'wrap-reverse')
      },
      responsive: { type: Boolean, default: false },
      ...props
    },
    setup(props, { slots }) {
      const getParentWidth = useParentWidth();
      const getParentHeight = useParentHeight();
      const viewportState = inject(VUETTY_VIEWPORT_STATE_KEY, null);

      provide(VUETTY_HEIGHT_CONTEXT_KEY, () => {
        const parentHeight = getParentHeight();
        return resolveDimension(props.height, parentHeight) ?? parentHeight ?? null;
      });

      return () => h(type, {
        ...props,
        _injectedWidth: getParentWidth(),
        _injectedHeight: getParentHeight(),
        _viewportVersion: viewportState ? viewportState.version : 0
      }, slots.default?.() ?? []);
    }
  };
}
