import { expect, test } from "bun:test";
import { sessionFilterStatus } from "../src/renderer-react/lib/session-status-filter";
test("waiting takes precedence over busy and empty sessions have no outcome", () => {
  expect(sessionFilterStatus({ busy:true, waitingForInput:true })).toBe("waiting");
  expect(sessionFilterStatus({ projectSessionStatus:"waiting_for_user" })).toBe("waiting");
  expect(sessionFilterStatus({ projectSessionStatus:"working" })).toBe("working");
  expect(sessionFilterStatus({ messageCount:2 })).toBe("finished");
  expect(sessionFilterStatus({ projectSessionStatus:"stopped" })).toBe("finished");
  expect(sessionFilterStatus({ messageCount:0 })).toBeUndefined();
});
