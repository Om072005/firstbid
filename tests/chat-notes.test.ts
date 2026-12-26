import { expect, test } from "vitest";
import { encodeNote, splitReply, toolNote } from "@/lib/chat-notes";

test("describes each tool call from the call itself", () => {
  expect(toolNote("search_tender", { query: "bid\nsecurity" }, [{ page: 2 }, { page: 3 }])).toBe("Searched for “bid security”: pages 2, 3");
  expect(toolNote("search_tender", { query: "x" }, [])).toBe("Searched for “x”: no match");
  expect(toolNote("read_pages", {}, [{ page: 3, text: "…" }])).toBe("Read page 3");
  expect(toolNote("something_else", {}, [])).toBeUndefined();
});

test("keeps the agent's steps apart from its answer, even half way through", () => {
  const stream = encodeNote("Read page 2") + encodeNote("Read page 3") + "₹3.5 lakh [p. 2].\nMicro firms are exempt.";
  expect(splitReply(stream)).toEqual({ notes: ["Read page 2", "Read page 3"], content: "₹3.5 lakh [p. 2].\nMicro firms are exempt." });
  expect(splitReply(encodeNote("Read page 2").slice(0, 6))).toEqual({ notes: [], content: "" });
});

test("drops tool names a model cites as if they were pages", () => {
  expect(splitReply("It is ₹3.5 lakh [get_result]. You are exempt [p. 2, get_result].").content).toBe("It is ₹3.5 lakh. You are exempt [p. 2].");
});
