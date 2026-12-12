import test from 'node:test';
import assert from 'node:assert/strict';
import { Experiment, SHAPES, binomialTail, randomIndex, summarize, validateConfig, wilsonInterval, trialsToCsv } from '../dist/experiment.js';

test('all supported configurations and fixed parameters', () => {
  for (let shapes = 3; shapes <= 10; shapes++) validateConfig(shapes, 10000);
  for (const [shapes,total] of [[2,50],[11,50],[3.5,50],[5,0],[5,10001],[5,2.5],[5,NaN]]) assert.throws(()=>validateConfig(shapes,total),RangeError);
  const exp=new Experiment(3,10);assert.ok(Object.isFrozen(exp.config));assert.equal(SHAPES.length,10);
});

test('no draw until a valid prediction is committed; each prediction gets one draw', () => {
  let calls=0;
  const exp=new Experiment(3,2,()=>{calls++;return 1;});
  assert.equal(calls,0);assert.throws(()=>exp.predict(3));assert.equal(calls,0);
  assert.equal(exp.predict(1).hit,true);assert.equal(calls,1);
  assert.equal(exp.predict(0).hit,false);assert.equal(calls,2);assert.equal(exp.hits,1);
  assert.equal(exp.complete,true);assert.throws(()=>exp.predict(1));assert.equal(calls,2);
});

test('partial sessions never expose a p-value; stopped sessions cannot continue', () => {
  const exp=new Experiment(5,2,()=>0);exp.predict(0);
  assert.equal(summarize(exp).pValue,null);exp.stop();assert.throws(()=>exp.predict(0));
  const done=new Experiment(5,1,()=>0);done.predict(0);assert.equal(summarize(done).pValue,.2);
});

test('random rejection removes modulo bias for every configured shape count', () => {
  for(let size=3;size<=10;size++) {
    let calls=0;const limit=2**32-((2**32)%size);
    const fake={getRandomValues(buffer){buffer[0]=calls++===0&&limit<2**32?limit:19;return buffer;}};
    assert.equal(randomIndex(size,fake),19%size);
    assert.equal(calls,limit<2**32?2:1);
  }
  assert.throws(()=>randomIndex(5,{}));
});

test('binomial tail agrees with known exact values and large-series boundaries', () => {
  const close=(actual,expected,tolerance=1e-12)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} != ${expected}`);
  close(binomialTail(10,8,.5),56/1024);close(binomialTail(10,1,.2),1-.8**10);
  close(binomialTail(50,20,.2),0.0009324364894211344);
  assert.equal(binomialTail(10000,0,.1),1);
  assert.ok(binomialTail(10000,1000,.1)>.49&&binomialTail(10000,1000,.1)<.52);
  assert.ok(binomialTail(10000,1500,.1)<1e-40);
  assert.ok(binomialTail(10000,1,.1)>.999999);
  close(binomialTail(10,10,.1),1e-10);
});

test('exact tails remain bounded and monotonic across difficulties', () => {
  for(let count=3;count<=10;count++) {
    let previous=1;
    for(let k=0;k<=100;k++) {const p=binomialTail(100,k,1/count);assert.ok(p>=0&&p<=1);assert.ok(p<=previous+1e-12);previous=p;}
  }
});

test('Wilson uncertainty narrows with larger sample sizes', () => {
  const small=wilsonInterval(10,50),large=wilsonInterval(1000,5000);
  assert.ok(small[0]<.2&&small[1]>.2);assert.ok(large[1]-large[0]<small[1]-small[0]);
  assert.ok(wilsonInterval(0,50)[0]>=0);assert.ok(wilsonInterval(50,50)[1]<=1);
});

test('CSV preserves all trials, configuration and UTF-8 accents', () => {
  const exp=new Experiment(5,2,()=>2);exp.predict(2);exp.predict(0);
  const csv=trialsToCsv(exp);assert.ok(csv.startsWith('\uFEFF'));assert.equal(csv.split('\r\n').length,3);
  assert.match(csv,/1;Carré;Carré;1;/);assert.match(csv,/2;Rond;Carré;0;/);assert.match(csv,/;5;2/);
});
