import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTimingAudioMappings } from '../../src/domain/timing-audio-mapping.js';
const fixture = () => ({sourceVideoIds:['source'],sourceRange:{startSec:0,endSec:67},timingAudioMappings:[
 {segmentId:'U01',sourceVideoId:'source',sourceRange:{startSec:0,endSec:24.86},targetRange:{startSec:0,endSec:30},sampleRate:44100},
 {segmentId:'U02',sourceVideoId:'source',sourceRange:{startSec:24.86,endSec:51.98},targetRange:{startSec:30,endSec:60},sampleRate:44100},
 {segmentId:'U03',sourceVideoId:'source',sourceRange:{startSec:51.98,endSec:67},targetRange:{startSec:60,endSec:84},sampleRate:44100}
]});
test('67-second source maps to 84-second story without frame quantizing PCM boundaries',()=>{
 const c=fixture();const segments=c.timingAudioMappings.map(m=>({segmentId:m.segmentId,...m.targetRange}));assert.equal(assertTimingAudioMappings(c,segments).length,3);
 c.timingAudioMappings[2].sourceRange.endSec=84;assert.throws(()=>assertTimingAudioMappings(c,segments),/source range/);
});
test('rejects wrong target, duplicate unit, foreign source and fractional PCM sample',()=>{
 for(const mutate of [c=>c.timingAudioMappings[0].targetRange.endSec=31,c=>c.timingAudioMappings[1].segmentId='U01',c=>c.timingAudioMappings[0].sourceVideoId='other',c=>c.timingAudioMappings[0].sourceRange.endSec=24.860001]) {
 const c=fixture();const segments=c.timingAudioMappings.map(m=>({segmentId:m.segmentId,...m.targetRange}));mutate(c);assert.throws(()=>assertTimingAudioMappings(c,segments));
 }
});
