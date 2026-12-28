import type { Buffer } from "node:buffer";
import type { Component, DefineComponent, ComputedRef } from "vue";

// ============================================================================
// Core Options and Classes
// ============================================================================

export interface CacheOptions {
  layout?: {
    textMeasurement?: number;
    /** @deprecated Has no effect: layout metrics are stored on the nodes */
    metricsPerNode?: number;
  };
  line?: {
    /** @deprecated Has no effect: widths are cached by layout.textMeasurement */
    width?: number;
    truncateBuckets?: number;
    truncatePerBucket?: number;
  };
  effects?: {
    results?: number;
    parsedColors?: number;
    colorArrays?: number;
  };
  components?: {
    markdown?: {
      tokens?: number;
      maxTokens?: number;
      styles?: number;
    };
    bigText?: {
      figlet?: number;
      final?: number;
    };
    image?: {
      rendered?: number;
    };
    codeDiff?: {
      highlight?: number;
    };
    box?: {
      bufferPool?: number;
    };
  };
}

export interface VuettyOptions {
  theme?: Partial<Theme>;
  debugServer?: boolean | Record<string, any>;
  viewport?: Record<string, any>;
  forceColors?: boolean;
  scrollIndicatorMode?: string;
  cache?: CacheOptions;
  maxClickHandlers?: number;
  maxClickRegions?: number;
  /** Called when a render throws; the app keeps running. Logged to the console by default. */
  onError?: (error: unknown) => void;
  [key: string]: any;
}

export interface RunExternalAppOptions {
  preserveAlternateBuffer?: boolean;
  cwd?: string;
  env?: Record<string, string>;
  [key: string]: any;
}

export interface MemoryStats {
  timestamp: number;
  caches: Record<string, any>;
  nodeTree: Record<string, any>;
  viewport: Record<string, any>;
  process: Record<string, any>;
}

export class Vuetty {
  constructor(options?: VuettyOptions);

  use(plugin: any, ...options: any[]): this;
  createApp(rootComponent: Component, rootProps?: Record<string, any> | null): any;
  mount(): this;
  unmount(): this;
  render(): void;

  enableMouseTracking(): void;
  disableMouseTracking(): void;
  toggleMouseTracking(): void;

  scrollUp(lines?: number): void;
  scrollDown(lines?: number): void;
  scrollToTop(): void;
  scrollToBottom(): void;
  pageUp(): void;
  pageDown(): void;

  provideRouter(router: any): void;
  runExternalApp(command: string, args?: string[], options?: RunExternalAppOptions): any;

  registerClickHandler(componentId: string, handler: (event: any) => void): void;
  unregisterClickHandler(componentId: string): void;

  clear(): void;
  getOutput(): string;
  getMemoryStats(): MemoryStats;
  clearAllCaches(): MemoryStats;

  [key: string]: any;
}

export function createVuetty(options?: VuettyOptions): Vuetty;
export function vuetty(component: Component, options?: VuettyOptions): Vuetty;

export class TUINode {
  constructor(type: string);
  [key: string]: any;
}
export class TextNode extends TUINode {}
export class CommentNode extends TUINode {}

export function createTUIRenderer(options?: Record<string, any>): any;
export function renderToString(root: any): string;

// ============================================================================
// Color Utilities
// ============================================================================

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface HSL {
  h: number;
  s: number;
  l: number;
}

export function parseColor(color: string): RGB | null;
export function interpolateColor(colors: string[], ratio: number, interpolation?: 'rgb' | 'hsv'): string;
export function adjustBrightness(color: RGB, factor: number): RGB;
export function hslToRgb(h: number, s: number, l: number): RGB;
export function rgbToHex(r: number, g: number, b: number): string;
export function rgbToHsl(r: number, g: number, b: number): HSL;

// ============================================================================
// Effect Registry
// ============================================================================

export interface EffectFunction {
  (text: string, effectProps: Record<string, any>, frame: number): string;
}

export interface EffectDefinition {
  fn: EffectFunction;
  animated: boolean;
  defaultInterval: number;
}

export const effectRegistry: {
  register(name: string, effectFn: EffectFunction, options?: { animated?: boolean; defaultInterval?: number }): void;
  get(name: string): EffectDefinition | null;
  has(name: string): boolean;
  unregister(name: string): void;
  getAll(): string[];
};

// ============================================================================
// Theme System
// ============================================================================

export interface ButtonVariantConfig {
  bg: string;
  color: string;
  bold: boolean;
  focusBg?: string;
}

export interface Theme {
  background?: string;
  foreground?: string;
  primary?: string;
  secondary?: string;
  success?: string;
  warning?: string;
  danger?: string;
  info?: string;
  components?: {
    box?: {
      color?: string;
      bg?: string | null;
    };
    textBox?: {
      color?: string;
      bg?: string | null;
    };
    textInput?: {
      color?: string;
      borderColor?: string;
      bg?: string | null;
      focusColor?: string;
      errorColor?: string;
    };
    button?: {
      variants?: {
        primary?: ButtonVariantConfig;
        secondary?: ButtonVariantConfig;
        danger?: ButtonVariantConfig;
        warning?: ButtonVariantConfig;
        info?: ButtonVariantConfig;
        success?: ButtonVariantConfig;
      };
    };
    checkbox?: {
      color?: string;
      borderColor?: string;
      focusColor?: string;
      selectedColor?: string;
      highlightColor?: string;
    };
    radiobox?: {
      color?: string;
      borderColor?: string;
      focusColor?: string;
      selectedColor?: string;
      highlightColor?: string;
    };
    list?: {
      color?: string;
      bg?: string | null;
      highlightColor?: string;
    };
    selectInput?: {
      color?: string;
      bg?: string | null;
      focusColor?: string;
      selectedColor?: string;
      highlightColor?: string;
    };
    table?: {
      color?: string;
      bg?: string | null;
      focusColor?: string;
      selectedColor?: string;
      highlightColor?: string;
      headerColor?: string;
      stripedColor?: string;
    };
    progressBar?: {
      color?: string;
      emptyColor?: string;
      percentageColor?: string;
    };
    spinner?: {
      color?: string;
    };
    tabs?: {
      color?: string;
      focusColor?: string;
      activeColor?: string;
      highlightColor?: string;
    };
    markdown?: {
      color?: string;
      bg?: string | null;
      h1Color?: string;
      h2Color?: string;
      h3Color?: string;
      h4Color?: string;
      h5Color?: string;
      h6Color?: string;
      codeColor?: string;
      codeBg?: string;
      linkColor?: string;
      emphasisColor?: string;
      strongColor?: string;
      blockquoteColor?: string;
      blockquoteBorderColor?: string;
      listBulletColor?: string;
      listNumberColor?: string;
      hrColor?: string;
      tableHeaderColor?: string;
      tableBorderColor?: string;
    };
    tree?: {
      focusColor?: string;
      selectedColor?: string;
      highlightColor?: string;
      branchColor?: string;
      folderColor?: string;
      fileColor?: string;
      treeStyle?: string;
    };
    virtualList?: {
      color?: string;
      bg?: string | null;
      focusColor?: string;
    };
    codeDiff?: {
      addedColor?: string;
      removedColor?: string;
      unchangedColor?: string;
      addedBg?: string;
      removedBg?: string;
      lineNumberColor?: string;
      codeBg?: string;
      borderColor?: string;
    };
  };
  [key: string]: any; // Allow custom theme properties
}

export function createTheme(userTheme?: Partial<Theme>): Theme;
export const DEFAULT_THEME: Theme;
export function resolveThemeColor(theme: Theme, path: string): string | null;

// ============================================================================
// Layout Prop Interfaces
// ============================================================================

export interface FlexContainerProps {
  justifyContent?: 'flex-start' | 'flex-end' | 'center' | 'space-between' | 'space-around' | 'space-evenly' | null;
  alignItems?: 'flex-start' | 'flex-end' | 'center' | 'stretch' | 'baseline' | null;
  alignContent?: 'flex-start' | 'flex-end' | 'center' | 'stretch' | 'space-between' | 'space-around' | null;
  flexWrap?: 'nowrap' | 'wrap' | 'wrap-reverse' | null;
  flexDirection?: 'row' | 'column' | 'row-reverse' | 'column-reverse' | null;
  gap?: number | null;
}

export interface FlexItemProps {
  flex?: number | string | null;
  flexGrow?: number | null;
  flexShrink?: number | null;
  flexBasis?: number | string | null;
  alignSelf?: 'auto' | 'flex-start' | 'flex-end' | 'center' | 'stretch' | 'baseline' | null;
}

export interface DimensionProps {
  width?: number | string | null;
  height?: number | string | null;
  minWidth?: number | null;
  maxWidth?: number | null;
  minHeight?: number | null;
  maxHeight?: number | null;
}

export interface PaddingProps {
  padding?: number | null;
  paddingLeft?: number | null;
  paddingRight?: number | null;
  paddingTop?: number | null;
  paddingBottom?: number | null;
}

export interface MarginProps {
  margin?: number | null;
  marginLeft?: number | null;
  marginRight?: number | null;
  marginTop?: number | null;
  marginBottom?: number | null;
}

export type BoxProps = FlexItemProps & DimensionProps & PaddingProps & MarginProps;
export type LayoutProps = FlexContainerProps & FlexItemProps & DimensionProps & PaddingProps & MarginProps;

export interface StyleProps {
  color?: string;
  bg?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  dim?: boolean;
}

// ============================================================================
// Component Prop Interfaces
// ============================================================================

// Layout Components
export interface RowProps extends LayoutProps {
  justifyContent?: 'flex-start' | 'flex-end' | 'center' | 'space-between' | 'space-around' | 'space-evenly';
  alignItems?: 'flex-start' | 'flex-end' | 'center' | 'stretch' | 'baseline';
  flexWrap?: 'nowrap' | 'wrap' | 'wrap-reverse';
  gap?: number;
  responsive?: boolean;
}

export interface ColProps extends LayoutProps {
  flex?: number | string;
  gap?: number;
  justifyContent?: 'flex-start' | 'flex-end' | 'center' | 'space-between' | 'space-around' | 'space-evenly';
  alignItems?: 'flex-start' | 'flex-end' | 'center' | 'stretch' | 'baseline';
  flexWrap?: 'nowrap' | 'wrap' | 'wrap-reverse';
  responsive?: boolean;
}

// Visual Container Components
export type BorderStyle =
  | 'rounded'
  | 'square'
  | 'double'
  | 'classic'
  | 'bold'
  | 'dashed'
  | 'sparse'
  | 'light'
  | 'button'
  | {
  topLeft: string;
  topRight: string;
  bottomLeft: string;
  bottomRight: string;
  horizontal: string;
  vertical: string;
};

export interface BoxComponentProps extends BoxProps, StyleProps {
  border?: boolean;
  borderStyle?: BorderStyle;
  title?: string | null;
  titleAlign?: 'left' | 'center' | 'right';
  titlePadding?: number;
  align?: 'left' | 'center' | 'right';
}

export interface TextBoxProps extends BoxProps, StyleProps {
  effect?: string | null;
  effectProps?: Record<string, any> | null;
  animated?: boolean;
  animationInterval?: number | null;
}

// Simple Display Components
export interface DividerProps extends BoxProps, Pick<StyleProps, 'color'> {
  char?: string;
  length?: number;
}

export interface SpacerProps {
  count?: number;
}

export interface NewlineProps {
  count?: number;
}

// Interactive Input Components
export interface TextInputProps extends BoxProps, Pick<StyleProps, 'color' | 'bg' | 'bold' | 'italic' | 'dim'> {
  modelValue?: string;
  multiline?: boolean;
  rows?: number;
  minRows?: number;
  maxRows?: number;
  autoResize?: boolean;
  wrapLines?: boolean;
  label?: string;
  placeholder?: string;
  hint?: string | boolean;
  borderColor?: string;
  focusColor?: string;
  errorColor?: string;
  pattern?: RegExp;
  required?: boolean;
  maxLength?: number;
  pasteLongThreshold?: number;
  disabled?: boolean;
  readonly?: boolean;
}

export interface ListItem {
  value?: any;
  label?: string;
  disabled?: boolean;
}

export interface SelectInputProps extends BoxProps, Pick<StyleProps, 'color' | 'bg' | 'bold' | 'dim'> {
  modelValue?: any | any[];
  options?: Array<ListItem | string | number>;
  label?: string;
  height?: number;
  width?: number | string;
  marker?: string;
  highlightMarker?: string;
  disabled?: boolean;
  multiple?: boolean;
  focusColor?: string;
  selectedColor?: string;
  highlightColor?: string;
  hint?: string | boolean;
}

export interface ListComponentProps extends BoxProps, Pick<StyleProps, 'color' | 'bg' | 'bold' | 'dim'> {
  items?: Array<ListItem | string | number>;
  label?: string;
  height?: number;
  width?: number;
  marker?: string;
  highlightedValue?: string | number | object | null;
  highlightColor?: string;
}

export interface VirtualListSlotProps<T = any> {
  item: T | null;
  index: number;
  loading: boolean;
  error: any | null;
}

export interface VirtualListProps<T = any> extends BoxProps, Pick<StyleProps, 'color' | 'bg'> {
  count: number;
  itemHeight?: number;
  height: number;
  getItem: (index: number) => T | Promise<T>;
  keyExtractor?: (item: T, index: number) => string | number;
  overscan?: number;
  cacheBuffer?: number | null;
  disabled?: boolean;
  focusColor?: string;
  emptyText?: string;
  loadingText?: string;
  autoScrollToBottom?: boolean;
  maxItems?: number | null;
}

export interface CheckboxProps extends BoxProps, Pick<StyleProps, 'color' | 'bg' | 'bold' | 'dim'> {
  modelValue?: any[];
  options?: Array<ListItem | string | number>;
  label?: string;
  direction?: 'vertical' | 'horizontal';
  height?: number | string | null;
  width?: number | string | null;
  itemSpacing?: number;
  disabled?: boolean;
  borderColor?: string;
  focusColor?: string;
  selectedColor?: string;
  highlightColor?: string;
  hint?: string | boolean;
}

export interface RadioboxProps extends BoxProps, Pick<StyleProps, 'color' | 'bg' | 'bold' | 'dim'> {
  modelValue?: string | number | object | null;
  options?: Array<ListItem | string | number>;
  label?: string;
  direction?: 'vertical' | 'horizontal';
  height?: number | string | null;
  width?: number | string | null;
  itemSpacing?: number;
  disabled?: boolean;
  borderColor?: string;
  focusColor?: string;
  selectedColor?: string;
  highlightColor?: string;
  hint?: string | boolean;
}

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'warning' | 'info' | 'success';

export interface ButtonComponentProps extends BoxProps, Pick<StyleProps, 'bold' | 'italic' | 'dim'> {
  label: string;
  variant?: ButtonVariant;
  color?: string;
  bg?: string;
  disabled?: boolean;
  focusColor?: string;
  focusBg?: string | null;
  fullWidth?: boolean;
}

export interface TabItem {
  value?: any;
  label?: string;
  disabled?: boolean;
}

export interface TabsProps extends BoxProps, Pick<StyleProps, 'color' | 'bg'> {
  modelValue?: string | number | null;
  tabs: Array<TabItem | string | number>;
  width?: number | string;
  disabled?: boolean;
  focusColor?: string;
  activeColor?: string;
  highlightColor?: string;
  panelBorder?: boolean;
  panelBorderStyle?: string;
  panelPadding?: number;
  hint?: string | boolean;
}

export interface TableProps extends BoxProps, Pick<StyleProps, 'color' | 'bg' | 'bold' | 'dim'> {
  modelValue?: number | null;
  headers?: any[];
  rows?: any[][];
  label?: string;
  height?: number | string | null;
  columnWidths?: number[] | null;
  striped?: boolean;
  showHeader?: boolean;
  disabled?: boolean;
  focusColor?: string;
  selectedColor?: string;
  highlightColor?: string;
  headerColor?: string;
  stripedColor?: string;
  hint?: string | boolean;
}

// Display Components
export type SpinnerType = 'dots' | 'line' | 'arc' | 'arrow' | 'bounce' | 'clock' | 'box';

export interface SpinnerProps extends BoxProps, Pick<StyleProps, 'color' | 'bold' | 'italic' | 'underline' | 'dim'> {
  type?: SpinnerType;
  modelValue?: boolean;
  interval?: number;
  label?: string;
  labelPosition?: 'left' | 'right';
}

export interface ProgressBarProps extends BoxProps, Pick<StyleProps, 'color' | 'bold' | 'italic' | 'underline' | 'dim'> {
  value?: number;
  max?: number;
  width?: number | string | null;
  char?: string;
  emptyChar?: string;
  showPercentage?: boolean;
  label?: string;
  labelPosition?: 'left' | 'right' | 'above' | 'below';
  brackets?: boolean;
  emptyColor?: string;
  percentageColor?: string;
}

export interface GradientProps extends BoxProps {
  name?: string | null;
  colors?: string[] | null;
  interpolation?: 'rgb' | 'hsv';
}

export interface BigTextProps extends BoxProps, StyleProps {
  font?: string;
  horizontalLayout?: string;
  align?: 'left' | 'center' | 'right';
}

export interface TreeNode {
  name: string;
  children?: TreeNode[];
  [key: string]: any;
}

export interface TreeProps extends BoxProps, Pick<StyleProps, 'color' | 'bg'> {
  data?: TreeNode[];
  branchColor?: string;
  folderColor?: string;
  fileColor?: string | null;
  showIcons?: boolean;
  treeStyle?: string | Record<string, string>;
}

export interface MarkdownProps extends BoxProps, Pick<StyleProps, 'color' | 'bg' | 'bold' | 'italic' | 'dim'> {
  content?: string;
  h1Color?: string;
  h2Color?: string;
  h3Color?: string;
  h4Color?: string;
  h5Color?: string;
  h6Color?: string;
  codeColor?: string;
  codeBg?: string;
  linkColor?: string;
  emphasisColor?: string;
  strongColor?: string;
  blockquoteColor?: string;
  blockquoteBorderColor?: string;
  listBulletColor?: string;
  listNumberColor?: string;
  hrColor?: string;
  hrChar?: string;
  hrLength?: number;
  tableHeaderColor?: string;
  tableBorderColor?: string;
}

export interface ImageProps extends BoxProps {
  src: string | Buffer;
  width?: number | string | null;
  height?: number | string | null;
  preserveAspectRatio?: boolean;
  alt?: string;
  errorColor?: string;
  errorBorderStyle?: string;
}

export interface CodeDiffProps extends BoxProps {
  oldCode?: string;
  newCode?: string;
  mode?: 'inline' | 'side-by-side';
  language?: string;
  showLineNumbers?: boolean;
  context?: number;
  showAll?: boolean;
  addedColor?: string | null;
  removedColor?: string | null;
  unchangedColor?: string | null;
  addedBg?: string | null;
  removedBg?: string | null;
  lineNumberColor?: string | null;
  codeBg?: string | null;
  border?: boolean;
  padding?: number;
}

// ============================================================================
// Component Exports
// ============================================================================

export const Box: DefineComponent<BoxComponentProps>;
export const TextBox: DefineComponent<TextBoxProps>;
export const Row: DefineComponent<RowProps>;
export const Col: DefineComponent<ColProps>;
export const Divider: DefineComponent<DividerProps>;
export const Spacer: DefineComponent<SpacerProps>;
export const Newline: DefineComponent<NewlineProps>;
export const Spinner: DefineComponent<SpinnerProps>;
export const ProgressBar: DefineComponent<ProgressBarProps>;
export const TextInput: DefineComponent<TextInputProps>;
export const SelectInput: DefineComponent<SelectInputProps>;
export const Checkbox: DefineComponent<CheckboxProps>;
export const Radiobox: DefineComponent<RadioboxProps>;
export const Table: DefineComponent<TableProps>;
export const Markdown: DefineComponent<MarkdownProps>;
export const Image: DefineComponent<ImageProps>;
export const BigText: DefineComponent<BigTextProps>;
export const Gradient: DefineComponent<GradientProps>;
export const Button: DefineComponent<ButtonComponentProps>;
export const Tree: DefineComponent<TreeProps>;
export const List: DefineComponent<ListComponentProps>;
export const VirtualList: DefineComponent<VirtualListProps>;
export const Tabs: DefineComponent<TabsProps>;
export const CodeDiff: DefineComponent<CodeDiffProps>;

// ============================================================================
// BigText Utilities
// ============================================================================

export function clearBigTextCache(): void;
export function getBigTextCacheStats(): {
  figlet: { size: number; maxSize: number };
  final: { size: number; maxSize: number };
};

// ============================================================================
// Injection Keys
// ============================================================================

export const VUETTY_INPUT_MANAGER_KEY: string;
export const VUETTY_THEME_KEY: string;
export const VUETTY_RENDERER_KEY: string;
export const VUETTY_ROUTER_KEY: string;
export const VUETTY_VIEWPORT_STATE_KEY: string;
export const VUETTY_INSTANCE_KEY: string;

// ============================================================================
// Render Handler System
// ============================================================================

export interface RenderContextOptions {
  node: any;
  depth: number;
  absX: number;
  absY: number;
  inRow: boolean;
  width?: number;
  height?: number;
  pass?: any;
  renderNodeFn: (node: any, depth: number, options: any) => string;
}

export interface RenderChildOptions {
  parentAbsX?: number;
  yOffset?: number;
  inRow?: boolean;
  /** Width imposed to the child */
  width?: number;
  /** Height imposed to the child */
  height?: number;
}

export class RenderContext {
  node: any;
  depth: number;
  absX: number;
  absY: number;
  inRow: boolean;
  /** Size imposed by the parent (Row/Col), undefined when it does not impose any */
  imposedWidth: number | undefined;
  imposedHeight: number | undefined;

  constructor(options: RenderContextOptions);

  /** Props as set by the component: see getSizedProps() for the width to draw */
  get props(): Record<string, any>;
  get text(): string;
  get children(): any[];
  get metrics(): any;

  /** Width to draw the node with, null when unknown */
  getEffectiveWidth(): number | null;
  /** Copy of the props with the width to draw instead of the width prop */
  getSizedProps(width?: number | null): Record<string, any>;
  renderChild(child: any, options?: RenderChildOptions): string;
}

export class RenderHandler {
  render(ctx: RenderContext): string;
}

export const renderHandlerRegistry: {
  register(type: string, handler: RenderHandler): void;
  get(type: string): RenderHandler | null;
  has(type: string): boolean;
  unregister(type: string): void;
};

// ============================================================================
// Theme Composable
// ============================================================================

export interface UseThemeReturn {
  theme: ComputedRef<Theme | null>;
  themeName: ComputedRef<string | null>;
  isThemeSet: ComputedRef<boolean>;
  setTheme: (themeName: string) => void;
  getTheme: (themeName: string) => Theme | null;
  listThemes: () => string[];
  getAllThemes: () => Record<string, Theme>;
  findThemes: (pattern: string) => Array<{ name: string; theme: Theme }>;
}

export function useTheme(): UseThemeReturn;
