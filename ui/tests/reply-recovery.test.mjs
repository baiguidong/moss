import test from 'node:test';
import assert from 'node:assert/strict';
import { latestReplyRecovery } from '../src/shared/reply-recovery.mjs';

test('offers recovery only on the last eligible reply from this session', () => {
  const failed = {type:'assistant',uuid:'a',error:'server_error',message:{model:'<synthetic>'}};
  assert.deepEqual(latestReplyRecovery([failed, {type:'result',subtype:'success',is_error:true}]), {id:'a',action:'retry'});
  assert.deepEqual(latestReplyRecovery([failed, {...failed, parent_tool_use_id:'child', uuid:'b'}]), {id:'a',action:'retry'});
  for (const event of [{type:'user'}, {type:'assistant'}, {type:'error'}, {type:'result',subtype:'error_during_execution'},
    {type:'system',recoveredReplyId:'a'}, {type:'system',subtype:'compact_boundary'}]) {
    assert.equal(latestReplyRecovery([failed,event]),null);
  }
});

test('recognizes an old synthetic error without interpreting model prose as a failure', () => {
  const historic = (error, text, model = '<synthetic>') =>
    latestReplyRecovery([{type:'assistant',uuid:'a',error,message:{model,content:[{type:'text',text}]}}])?.action;
  assert.equal(historic('unknown','API Error: 503 temporarily unavailable'),'retry');
  assert.equal(historic('invalid_request','API Error: 404 model: old-name\nRun --model.'),'model');
  assert.equal(historic('invalid_request','API Error: 404 model test-model not found (fixture)'),'model');
  assert.equal(historic('invalid_request','API Error: 404 model endpoint not found'),undefined);
  assert.equal(historic('invalid_request','API Error: 404 invalid endpoint\nCheck the model name.'),undefined);
  assert.equal(historic(undefined,'API Error: 503 temporarily unavailable','local-model'),undefined);
  assert.equal(historic('server_error','API Error: 503 temporarily unavailable','local-model'),undefined);
});
