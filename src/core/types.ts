export type Point = readonly [x: number, y: number];

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Binding = { elementId: string } | null;

/** The part of an Excalidraw element that this tool reads. Everything else passes through. */
export interface Element extends Rect {
  id: string;
  type: string;
  opacity: number;
  points?: readonly Point[];
  text?: string;
  fontSize?: number;
  lineHeight?: number;
  textAlign?: string;
  containerId?: string | null;
  startBinding?: Binding;
  endBinding?: Binding;
  [key: string]: unknown;
}

/** One picture: plain Excalidraw elements, and the area the camera sees. */
export interface Frame {
  elements: Element[];
  camera: Rect;
}

/** The one interface everything compiles to. `frame` must be pure: same t, same picture. */
export interface Video {
  duration: number;
  frame(t: number): Frame;
}
