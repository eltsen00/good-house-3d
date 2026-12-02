/** Original project-owned cube fixtures for parser acceptance, never a house substitute. */
const vertices = '-0.5,0,0.5,0.5,0,0.5,0.5,1,0.5,-0.5,1,0.5,-0.5,0,-0.5,0.5,0,-0.5,0.5,1,-0.5,-0.5,1,-0.5';

export function createFixtureObj(): string {
  return '# Project-owned 1 metre parser fixture; no MTL or external files\no Debug_OBJ_Cube\n'
    + vertices.split(',').reduce<string[]>((rows, _value, index, values) => {
      if (index % 3 === 0) rows.push(`v ${values[index]} ${values[index + 1]} ${values[index + 2]}`);
      return rows;
    }, []).join('\n')
    + '\nf 1 2 3 4\nf 6 5 8 7\nf 5 1 4 8\nf 2 6 7 3\nf 4 3 7 8\nf 5 6 2 1\n';
}

export function createFixtureFbx(): ArrayBuffer {
  const normals = [[0, 0, 1], [0, 0, -1], [-1, 0, 0], [1, 0, 0], [0, 1, 0], [0, -1, 0]]
    .flatMap((normal) => Array.from({ length: 4 }, () => normal).flat()).join(',');
  const text = `; FBX 7.4.0 project-owned 1 metre parser cube, no external resources
FBXHeaderExtension:  {
\tFBXHeaderVersion: 1003
\tFBXVersion: 7400
}
Objects:  {
\tGeometry: 1, "Geometry::Debug_FBX_Cube", "Mesh" {
\t\tVertices: *24 {
\t\t\ta: ${vertices}
\t\t}
\t\tPolygonVertexIndex: *24 {
\t\t\ta: 0,1,2,-4,5,4,7,-7,4,0,3,-8,1,5,6,-3,3,2,6,-8,4,5,1,-1
\t\t}
\t\tLayerElementNormal: 0 {
\t\t\tVersion: 101
\t\t\tName: ""
\t\t\tMappingInformationType: "ByPolygonVertex"
\t\t\tReferenceInformationType: "Direct"
\t\t\tNormals: *72 {
\t\t\t\ta: ${normals}
\t\t\t}
\t\t}
\t}
\tModel: 2, "Model::Debug_FBX_Cube", "Mesh" {
\t\tVersion: 232
\t\tProperties70:  {
\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0
\t\t\tP: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1
\t\t}
\t}
}
Connections:  {
\tC: "OO",1,2
\tC: "OO",2,0
}
`;
  return new TextEncoder().encode(text).buffer;
}
