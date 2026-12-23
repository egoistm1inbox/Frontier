#!/usr/bin/env node
// Bake the hand-painted bison vertex groups into bison.weights.
// Usage: node tools/bison_weights.mjs [mesh] [output]
import fs from 'node:fs';
import * as T from 'three';
import { makeRig, correctRestStance, skinWeights } from '../bisonRig.js';
import { encodeWeights } from '../bisonPaint.js';

const input = process.argv[2] || 'bison.bin';
const output = process.argv[3] || 'bison.weights';
const binary = fs.readFileSync(input);
const count = binary.readUInt32LE(0), indexCount = binary.readUInt32LE(4);
const positions = new Float32Array(binary.buffer, binary.byteOffset + 8, count * 3);
const indices = new Uint32Array(binary.buffer, binary.byteOffset + 8 + count * 32, indexCount);
correctRestStance(positions);
const rig = makeRig(T, new T.Group());
const skin = skinWeights(positions, rig, indices);
const encoded = encodeWeights(skin, count, rig.bones.length);
fs.writeFileSync(output, Buffer.from(encoded));
console.log(`${count.toLocaleString()} vertices, ${rig.bones.length} bones, ${encoded.byteLength.toLocaleString()} bytes; hand-painted masks baked to ${output}`);
