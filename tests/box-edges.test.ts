import { expect, test } from "vitest";
import { boxEdges } from "@/lib/pdf/box-edges";

const line = (top: number) => ({ top, bottom: top + 10 });

test("keeps its margin where the page is empty", () => {
  expect(boxEdges([line(100)], [line(100)], 6)).toEqual({ top: 94, bottom: 116 });
});

test("stops halfway to the next line when print is tight", () => {
  expect(boxEdges([line(100), line(112)], [line(88), line(100), line(112), line(124)], 6)).toEqual({ top: 99, bottom: 123 });
});

test("splits the overlap when the text boxes of two lines overlap", () => {
  expect(boxEdges([line(100)], [line(92), line(100), line(108)], 6)).toEqual({ top: 101, bottom: 109 });
});
