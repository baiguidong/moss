import { expect, test } from "bun:test";
import { formatPlanFeedback } from "../src/renderer-react/components/chat/plan-review-card";
test("keeps distinct comments and a general reason in submission order", () => {
  const reason = formatPlanFeedback("先做小范围", [{start:2,text:"核对",note:"编码"},{start:12,text:"核对",note:"回归"}]);
  expect(reason).toContain("先做小范围");
  expect(reason).toContain('[Re: "核对"] 编码\n\n[Re: "核对"] 回归');
  expect(formatPlanFeedback("再规划",[])).not.toContain("计划批注");
});
