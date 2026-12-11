import { expect, test } from "bun:test";
import { findSessionSuggestion, suggestionSessionId } from "../src/session-suggestion.mjs";
import { SuggestSessionTool } from "../../src/tools/MossTool/SuggestSessionTool";
const use = { type: "assistant", message: { content: [{ type: "tool_use", name: "suggestSession", id: "one", input: {title:"Next",prompt:" Read docs "} }] } };
const result = {type:"user",message:{content:[{type:"tool_result",tool_use_id:"one"}]}};
test("requires a matching completed main conversation suggestion", () => {
  expect(findSessionSuggestion([use,result],"one")).toEqual({title:"Next",prompt:"Read docs"});
  expect(findSessionSuggestion([use],"one")).toBeUndefined();
  expect(findSessionSuggestion([{...use,isSidechain:true},result],"one")).toBeUndefined();
  expect(findSessionSuggestion([use,{type:"user",message:{content:[{...result.message.content[0],is_error:true}]}}],"one")).toBeUndefined();
  expect(suggestionSessionId("A","one")).not.toEqual(suggestionSessionId("B","one"));
});
test("limits the suggested prompt and excludes workers", async () => {
  for(const prompt of ["   ","中".repeat(1501)]) expect(SuggestSessionTool.inputSchema.safeParse({title:"next",prompt}).success).toBe(false);
  expect(SuggestSessionTool.inputSchema.safeParse({title:"next",prompt:"中".repeat(1500)}).success).toBe(true);
  await expect(SuggestSessionTool.call({title:"next",prompt:"task"},{agentId:"worker"} as never)).rejects.toThrow("main conversation");
});
