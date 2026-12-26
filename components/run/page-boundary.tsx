"use client";

import { Component, type ReactNode } from "react";

type Props = { children: ReactNode; fallback: ReactNode };

/** A PDF that won't draw must not take the verdict down with it. */
export class PageBoundary extends Component<Props, { hasFailed: boolean }> {
  state = { hasFailed: false };
  static getDerivedStateFromError() { return { hasFailed: true }; }
  componentDidCatch(error: Error) { console.warn("tender page not shown", error.message); }
  render() { return this.state.hasFailed ? this.props.fallback : this.props.children; }
}
