import { deflateSync } from 'node:zlib';

// Project-owned binary FBX fixture and a real, CRC-correct 1x1 PNG (no third-party assets).
function pngPixel() {
  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (name, data) => {
    const type = Buffer.from(name); const head = Buffer.alloc(4); head.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
    return Buffer.concat([head, type, data, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from([0,160,210,190,255]))), chunk('IEND', Buffer.alloc(0))]);
}

export function createBinaryFbxFixture({ embedded = false, external = false } = {}) {
  const property = (value) => {
    let tag, body;
    if (typeof value === 'string') { tag = 'S'; const data = Buffer.from(value); body = Buffer.alloc(4 + data.length); body.writeUInt32LE(data.length); data.copy(body, 4); }
    else if (typeof value === 'bigint') { tag = 'L'; body = Buffer.alloc(8); body.writeBigInt64LE(value); }
    else if (ArrayBuffer.isView(value) && !(value instanceof Uint8Array)) {
      tag = value instanceof Int32Array ? 'i' : 'd'; const data = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      body = Buffer.alloc(12 + data.length); body.writeUInt32LE(value.length); body.writeUInt32LE(data.length, 8); data.copy(body, 12);
    } else if (value instanceof Uint8Array) { tag = 'R'; body = Buffer.alloc(4 + value.length); body.writeUInt32LE(value.length); Buffer.from(value).copy(body, 4); }
    else { tag = 'I'; body = Buffer.alloc(4); body.writeInt32LE(value); }
    return Buffer.concat([Buffer.from(tag), body]);
  };
  const node = (name, props = [], children = []) => ({ name, props, children });
  const encodeNode = (entry, offset) => {
    const name = Buffer.from(entry.name), props = Buffer.concat(entry.props.map(property));
    let next = offset + 13 + name.length + props.length;
    const children = entry.children.map((child) => { const data = encodeNode(child, next); next += data.length; return data; });
    if (children.length) { children.push(Buffer.alloc(13)); next += 13; }
    const header = Buffer.alloc(13); header.writeUInt32LE(next); header.writeUInt32LE(entry.props.length, 4); header.writeUInt32LE(props.length, 8); header.writeUInt8(name.length, 12);
    return Buffer.concat([header, name, props, ...children]);
  };
  const objects = [
    node('Geometry', [1n, 'Geometry::Debug_Binary_FBX', 'Mesh'], [
      node('Vertices', [new Float64Array([-.5,0,0,.5,0,0,0,1,0])]), node('PolygonVertexIndex', [new Int32Array([0,1,-3])]),
    ]),
    node('Model', [2n, 'Model::Debug_Binary_FBX', 'Mesh']),
  ];
  const connections = [node('C', ['OO',1n,2n]), node('C', ['OO',2n,0n])];
  if (embedded || external) {
    const children = [node('Filename', ['fixture.png']), node('RelativeFilename', ['fixture.png'])];
    if (embedded) children.push(node('Content', [pngPixel()]));
    objects.push(node('Video', [3n, 'Video::Fixture', 'Clip'], children), node('Texture', [4n, 'Texture::Fixture', ''], [node('FileName', ['fixture.png'])]));
    connections.push(node('C', ['OO',3n,4n]), node('C', ['OO',4n,2n]));
  }
  const header = Buffer.alloc(27); header.write('Kaydara FBX Binary  \0\x1a\0', 'binary'); header.writeUInt32LE(7400,23);
  let offset = 27;
  const nodes = [node('Objects', [], objects), node('Connections', [], connections)].map((entry) => { const data = encodeNode(entry,offset); offset += data.length; return data; });
  return Buffer.concat([header,...nodes,Buffer.alloc(176)]);
}
