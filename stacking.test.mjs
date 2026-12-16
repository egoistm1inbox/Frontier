import assert from 'node:assert/strict';
import {fitStorey} from './stacking.js';
for(const roll of [0,.06,-.06,.135,-.135]){
 for(let w=4.7;w<=(roll?5.45:6.15);w+=.01){
 for(const angle of [-.19,-.07,.07,.19]){
 const {x,z,yaw}=fitStorey(w,roll,angle,.95,-.4);
 const half=w/2+(!roll&&w<5.3?.86:.39);
 for(const u of [-half,half])for(const y of [0,5.6])for(const v of [-3,4.36]){
 const local=u*Math.cos(roll)-y*Math.sin(roll);
 assert.ok(Math.abs(x+local*Math.cos(yaw)+v*Math.sin(yaw))<=3.566);
 assert.ok(Math.abs(z-local*Math.sin(yaw)+v*Math.cos(yaw)-.68)<=3.921);
 }
 }
 }
}
