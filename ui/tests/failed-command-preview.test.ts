import { expect, test } from "bun:test";
import { failedCommandPreview } from "../src/renderer-react/components/chat/failed-command-preview";
import { stripAnsi } from "../src/renderer-react/components/chat/tool-utils";

const setup = Array.from({ length: 44 }, () => "preparing " + ".".repeat(90));
function select(text: string[]) {
  return failedCommandPreview(text.map(line => ({ text: stripAnsi(line) })))?.map(i => text[i]);
}
test("selects the first diagnostic, context and tail once", () => {
  const failure = "\x1b[31mFAIL test_choice\x1b[0m";
  expect(select([...setup, "PASS error: example", "FAILED - RETRYING example", failure, "  expected 2", "more", "1 failed"]))
    .toEqual([failure, "  expected 2", "1 failed"]);
  expect(select([...setup, "error TS1001: invalid", "1 failed"])).toEqual(["error TS1001: invalid", "1 failed"]);
});
test("preserves normal previews and only anchors the last 30 lines", () => {
  expect(select(["FAIL test", "1 failed"])).toBeUndefined();
  expect(select([...setup, "PASS error: sample", "SKIP error: optional"])).toBeUndefined();
  expect(select([...setup, "1 failed"])).toEqual(["1 failed"]);
  expect(select(["FAIL test", "details", ...setup])).toEqual(["FAIL test", "details"]);
});
