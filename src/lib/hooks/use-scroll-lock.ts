"use client";

import { useEffect } from "react";

/**
 * Stops the page from scrolling while `locked` is true, for a modal that covers the page (the
 * image viewer). It sets `overflow: hidden` on `<html>` and `<body>` (so wheel, touch and
 * keyboard scrolling of the page behind do nothing) and puts back the inline values they had when
 * it unlocks: on `locked` turning false, and when the component unmounts while locked.
 *
 * @param locked - Whether the page scroll is locked.
 */
export function useScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return;
    const { documentElement: html, body } = document;
    const previous = [html.style.overflow, body.style.overflow] as const;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = previous[0];
      body.style.overflow = previous[1];
    };
  }, [locked]);
}
