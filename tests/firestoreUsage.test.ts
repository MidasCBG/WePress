import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sumMetricPoints,pacificQuotaDayStart,FIRESTORE_SPARK_LIMITS} from '../src/lib/firestoreUsage';

test('missing Cloud Monitoring series is unknown, never fabricated as zero',()=>{
  assert.equal(sumMetricPoints({},'storage'),null);
  assert.equal(sumMetricPoints({timeSeries:[]},'reads'),null);
  assert.equal(sumMetricPoints({timeSeries:[{points:[]}]},'writes'),null);
});
test('document operation series are summed across labels and time points',()=>{
  const data={timeSeries:[
    {points:[{value:{int64Value:'12'}},{value:{int64Value:'3'}}]},
    {points:[{value:{int64Value:'5'}}]}
  ]};
  assert.equal(sumMetricPoints(data,'reads'),20);
  assert.equal(sumMetricPoints(data,'writes'),20);
});
test('storage metric uses the newest gauge point per series',()=>{
  const data={timeSeries:[{points:[
    {value:{int64Value:'25165824'}},{value:{int64Value:'12582912'}}
  ]}]};
  assert.equal(sumMetricPoints(data,'storage'),25165824);
});
test('Standard Firestore Spark limits remain explicit and finite',()=>{
  assert.equal(FIRESTORE_SPARK_LIMITS.storage,1024*1024*1024);
  assert.equal(FIRESTORE_SPARK_LIMITS.reads,50000);
  assert.equal(FIRESTORE_SPARK_LIMITS.writes,20000);
  assert.equal(FIRESTORE_SPARK_LIMITS.deletes,20000);
});
test('quota day starts at midnight Pacific (PST winter)',()=>{
  assert.equal(pacificQuotaDayStart(new Date('2026-11-29T15:00:00Z')).toISOString(),'2026-11-29T08:00:00.000Z');
});
test('quota day starts at midnight Pacific (PDT summer)',()=>{
  assert.equal(pacificQuotaDayStart(new Date('2026-07-29T15:00:00Z')).toISOString(),'2026-07-29T07:00:00.000Z');
});
test('fall daylight-saving transition uses previous-day midnight offset',()=>{
  assert.equal(pacificQuotaDayStart(new Date('2026-11-01T20:00:00Z')).toISOString(),'2026-11-01T07:00:00.000Z');
});
