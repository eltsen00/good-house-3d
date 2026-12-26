// The villa's four fixed shadow lights precede the three private-room
// lights. Three unrolls this loop after the interior material hook. Sample
// the actual diffuser span, keeping a single shadow lookup per fitting.
export const sampleFitting = /* glsl */ `
  void fixtureSample(PointLight lamp, vec3 delta, float back, inout vec3 vector, inout float total) {
    float d = max(.001,length(delta));
    vec3 dir = delta/d;
    float facing = dot(dir,viewMatrix[1].xyz);
    float transmission = mix(back,1.,smoothstep(-.15,.26,facing));
    float weight = transmission * getDistanceAttenuation(max(d,.39),lamp.distance,lamp.decay);
    vector += dir*weight;
    total += weight;
  }
  void fixtureInfo(PointLight lamp, vec3 surface, vec3 halfSpan, int samples, float back,
                   out IncidentLight incident) {
    incident.color = vec3(0.);
    incident.direction = viewMatrix[1].xyz;
    incident.visible = false;
    vec3 v = lamp.position - surface;
    if (max(max(lamp.color.r,lamp.color.g),lamp.color.b)<=0. ||
        length(v)>lamp.distance+length(halfSpan)) return;
    vec3 axis = mat3(viewMatrix)*halfSpan;
    vec3 sum = vec3(0.);
    float weight = 0.;
    fixtureSample(lamp,v,back,sum,weight);
    if (samples >= 3) {
      fixtureSample(lamp,v-axis,back,sum,weight);
      fixtureSample(lamp,v+axis,back,sum,weight);
    }
    if (samples == 5) {
      fixtureSample(lamp,v-.5*axis,back,sum,weight);
      fixtureSample(lamp,v+.5*axis,back,sum,weight);
    }
    float magnitude = length(sum);
    if (magnitude < .00001) return;
    incident.direction = sum/magnitude;
    incident.color = lamp.color * (weight/float(samples));
    incident.visible = true;
  }
`;

export const fixtureDispatch = /* glsl */ `
  #if UNROLLED_LOOP_INDEX == 0
    fixtureInfo(pointLight,geometryPosition,vec3(0.),1,.012,directLight);
  #elif UNROLLED_LOOP_INDEX == 1
    fixtureInfo(pointLight,geometryPosition,vec3(0.,0.,1.615),3,.016,directLight);
  #elif UNROLLED_LOOP_INDEX == 2
    fixtureInfo(pointLight,geometryPosition,vec3(.701,0.,0.),3,.25,directLight);
  #elif UNROLLED_LOOP_INDEX == 3
    fixtureInfo(pointLight,geometryPosition,vec3(1.02,0.,0.),5,.012,directLight);
  #elif UNROLLED_LOOP_INDEX == 4
    fixtureInfo(pointLight,geometryPosition,vec3(0.),1,.014,directLight);
  #elif UNROLLED_LOOP_INDEX == 5
    // The second bathroom downlight reuses the short-range bedside slot.
    if (pointLight.distance > 4.) {
      fixtureInfo(pointLight,geometryPosition,vec3(0.),1,.014,directLight);
    } else {
      getPointLightInfo( pointLight, geometryPosition, directLight );
    }
  #else
    getPointLightInfo( pointLight, geometryPosition, directLight );
  #endif
`;
