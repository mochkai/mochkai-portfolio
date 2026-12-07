/**
 * Geometry for the floating chat dock (#53): the fixed bottom-right corner that holds the chat
 * bubble and, when open, the chat panel. Pure, so it can be tested without a browser; the
 * `useChatDockLayout` hook measures the page and applies the result.
 */

/** A box in CSS px, relative to the layout viewport (as `getBoundingClientRect` reports it). */
export interface DockRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** What the page looks like right now. */
export interface ChatDockLayoutInput {
  /** Height of the layout viewport (`window.innerHeight`), which `position: fixed` uses. */
  viewportHeight: number;
  /** Top of the visible area (`visualViewport.offsetTop`; 0 without the API). */
  visualTop: number;
  /**
   * Height of the visible area (`visualViewport.height`). Shorter than the layout viewport while
   * an on-screen keyboard is up, so the dock rises above the keyboard.
   */
  visualHeight: number;
  /** Bottom edge of the site header (the HUD); negative once it has scrolled away. */
  headerBottom: number;
  /** Margin from the screen edges (16 px on phones, 24 px from `sm` up). */
  edge: number;
  /** Space kept between the dock and the header or a toast. */
  gap: number;
  /** The dock's horizontal extent, to tell which toasts share its column. */
  dock: Pick<DockRect, "left" | "right">;
  /** Other floating UI to keep clear of (the achievement and Easter egg toasts). */
  obstacles: readonly DockRect[];
}

/** Where the dock goes. */
export interface ChatDockLayout {
  /** Distance from the bottom of the layout viewport to the dock's bottom edge (CSS `bottom`). */
  bottom: number;
  /** The tallest the dock may be (bubble, gap and panel together) without covering anything. */
  maxHeight: number;
}

/**
 * Places the dock in the visible bottom-right corner, between the header (or the top of the
 * screen once the header has scrolled away) and the bottom edge (or the top of an on-screen
 * keyboard). A toast in the dock's column pushes it: one in the lower half of the screen lifts
 * the dock above it, one in the upper half keeps the dock's top below it.
 *
 * @param input - The measured page.
 * @returns The dock's `bottom` offset and its maximum height, in CSS px.
 */
export function computeChatDockLayout(input: ChatDockLayoutInput): ChatDockLayout {
  const { viewportHeight, visualTop, visualHeight, headerBottom, edge, gap, dock } = input;
  const visibleBottom = Math.min(viewportHeight, visualTop + visualHeight);
  const middle = (visualTop + visibleBottom) / 2;
  // The y coordinates the dock must stay between.
  let lowest = visibleBottom - edge;
  let highest = Math.max(visualTop + edge, headerBottom + gap);

  for (const obstacle of input.obstacles) {
    const hasArea = obstacle.bottom > obstacle.top && obstacle.right > obstacle.left;
    const sharesColumn = obstacle.left < dock.right && obstacle.right > dock.left;
    if (!hasArea || !sharesColumn) continue;
    if ((obstacle.top + obstacle.bottom) / 2 >= middle) {
      lowest = Math.min(lowest, obstacle.top - gap);
    } else {
      highest = Math.max(highest, obstacle.bottom + gap);
    }
  }

  return { bottom: viewportHeight - lowest, maxHeight: Math.max(0, lowest - highest) };
}

/** Marks floating UI the chat dock keeps clear of (the achievement and Easter egg toasts). */
export const CHAT_DOCK_AVOID_ATTRIBUTE = "data-chat-dock-avoid";

/** Marks the site header (the HUD), which the docked chat never covers. */
export const SITE_HEADER_ATTRIBUTE = "data-site-header";

/** Tailwind's `sm` breakpoint: below it the open chat is always a full sheet. */
export const CHAT_WIDE_QUERY = "(min-width: 40rem)";

/** The bubble's size plus the gap above it, which the docked panel shares the dock with (px). */
const BUBBLE_ROOM_PX = 56 + 12;

/**
 * The least height (px) the docked panel needs: the compact header, a 4 rem conversation and a
 * composer with a tall draft and the length counter. With less, the chat becomes a sheet.
 */
export const DOCK_MIN_PANEL_PX = 352;

/** Below this height (px) for the panel, it uses its compact spacing (`ChatPanel`'s `compact`). */
export const COMPACT_BELOW_PX = 544;

/** The visual viewport's useful fields (`window.visualViewport`). */
export interface VisualViewportLike {
  offsetTop: number;
  height: number;
  scale: number;
}

/**
 * The visible part of the layout viewport: the visual viewport, which shrinks while an on-screen
 * keyboard is up. While the page is pinch-zoomed (`scale` above 1), or without the API, the
 * layout viewport is used instead, so zooming in never shrinks or moves the chat.
 *
 * @param input - The layout viewport's height and the visual viewport, if any.
 * @returns The visible area's top and height, in layout-viewport px.
 */
export function visibleArea(input: { viewportHeight: number; visual: VisualViewportLike | null }): {
  top: number;
  height: number;
} {
  const { viewportHeight, visual } = input;
  if (!visual || visual.scale > 1.01) return { top: 0, height: viewportHeight };
  return { top: visual.offsetTop, height: visual.height };
}

/** How the open chat is shown. */
export interface ChatLayoutChoice {
  /** `dock`: a card above the bubble. `sheet`: a full sheet filling the visible area. */
  mode: "dock" | "sheet";
  /** Whether the panel uses its compact spacing. */
  compact: boolean;
}

/**
 * Picks how the open chat is shown. Below `sm`, and whenever the docked panel would get less
 * than {@link DOCK_MIN_PANEL_PX} (a short screen, the keyboard, a toast in the corner), it is a
 * full sheet; otherwise a card docked above the bubble. Either way it is compact when its height
 * is under {@link COMPACT_BELOW_PX}.
 *
 * @param input - Whether the screen is `sm` or wider, the dock's maximum height and the sheet's
 * height (the visible area), in px.
 * @returns The mode and whether to be compact.
 */
export function chooseChatLayout(input: {
  wide: boolean;
  dockMaxHeight: number;
  sheetHeight: number;
}): ChatLayoutChoice {
  const panelRoom = input.dockMaxHeight - BUBBLE_ROOM_PX;
  const mode = input.wide && panelRoom >= DOCK_MIN_PANEL_PX ? "dock" : "sheet";
  const room = mode === "dock" ? panelRoom : input.sheetHeight;
  return { mode, compact: room < COMPACT_BELOW_PX };
}
