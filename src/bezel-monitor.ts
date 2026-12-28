namespace RetroCrt {
  // Pro Monitor. Only the case outside the bezel, in the same 540-unit space.
  // No access to the picture or optical controls. Holes and hardware keep
  // their pitch as the rack ears change width.
  export const monitorFaceGLSL = `
float insideEdge(float d, float px) {
  return 1.0 - smoothstep(-0.65*px, 0.65*px, d);
}

float rackBolt(vec2 q, float px) {
  float d = length(q);
  float bevel = insideEdge(d-3.6,px);
  float slot = min(abs(q.x+q.y),abs(q.x-q.y))*0.707;
  float head = 0.65 - 0.08*q.y + 0.35*smoothstep(2.2,3.6,d);
  head *= 1.0 - 0.82*insideEdge(max(slot-0.49,d-2.35),px);
  float hole = mix(0.24+0.04*q.y,head,bevel);
  return mix(1.0,hole,insideEdge(d-4.8,px));
}

// Round-ended vents on a punched steel face. Use only whole slots.
float vents(vec2 q, float extent, float depth, float px) {
  float i = floor(q.x/4.5+0.5);
  if (abs(i)*4.5 > extent-1.5) return 1.0;
  vec2 h = vec2(q.x-4.5*i,max(abs(q.y)-depth,0.0));
  float d = length(h);
  return 1.0 + 0.27*insideEdge(d-1.63,px) - 1.06*insideEdge(d-1.15,px);
}

vec3 monitorFace(vec2 p, vec2 rim, vec2 edge, vec2 margin, float y,
                 float light, float tooth, float px) {
  vec3 paint = uHousing * light * (1.0+tooth*0.52);
  // Fine sheared mill marks under the satin paint, and a return flange.
  float brushed = textureGrad(uGrain,p*vec2(.001,.013),vec2(.001*px,0.),vec2(0.,.013*px)).r;
  paint *= (.935 + .13*brushed) * (.76 + .24*smoothstep(0.0,9.0,min(edge.x,edge.y)));
  float sy = y-270.0;
  float end = 270.0-abs(sy);
  if (edge.x < margin.x && margin.x > 13.0) {
    // Folded side flange, a shallow recess, and four exposed fasteners.
    float rail = min(23.0,margin.x*0.37);
    float x = edge.x - rail;
    paint *= 1.0 - 0.22*insideEdge(x,px)
                 - 0.54*insideEdge(abs(x)-0.59,px)
                 + 0.35*insideEdge(abs(x-1.35)-0.48,px);
    if (margin.x>21.0 && x<0.0) {
      paint *= rackBolt(vec2(edge.x-rail*0.5,end-21.0),px);
      paint *= rackBolt(vec2(edge.x-rail*0.5,end-137.0),px);
    }
    float width = margin.x-rail;
    float mid = width*0.5;
    vec2 q = vec2((mid-x)*sign(p.x),sy);
    if (x>0.0 && width>19.0) {
      paint *= .78 + .22*smoothstep(0.0,6.0,min(x,width-x));
      if (width>42.0 && abs(sy)<122.0) {
        float railPos = abs(q.x) - mid*.71;
        paint *= 1.0 - .48*insideEdge(abs(railPos)-.5,px)+.21*insideEdge(abs(railPos-.94)-.51,px);
      }
      float limit = min(mid*0.64,42.0);
      if (p.x>0. && width>57. && sy>177. && sy<233.) {
        // Two recessed adjustment knobs on the lower rack ear.
        float spacing=min(17.,mid*.49);
        vec2 v=vec2(abs(q.x)-spacing,sy-205.);
        float r=length(v);
        float size=spacing*.58;
        float relief=insideEdge(r-size,px);
        vec2 n=v/max(r,.01);
        paint*=1.-.72*insideEdge(length(v-vec2(1.,2.))-size-1.,px);
        paint*=1.-.38*insideEdge(abs(r-size-1.4)-.8,px);
        float tone=.20-.07*n.y+.08*n.x;
        tone=mix(.235-.056*v.y/size,tone,smoothstep(size-2.,size-.9,r));
        paint=mix(paint,tone*vec3(.97,.99,1.03),relief);
        vec2 mark=q.x>0.?vec2(.33,-.944):vec2(-.51,-.86);
        float indexMark=length(v-mark*clamp(dot(v,mark),size*.52,size-.6));
        paint+=vec3(.59,.54,.44)*insideEdge(indexMark-.68,px);
        float tick=abs(fract(atan(n.x,-n.y+.0001)*2.228+.5)-.5);
        paint+=vec3(.38)*insideEdge(abs(r-size-4.3)-1.28,px)*insideEdge(tick-.086,.13)*step(n.y,.6);
      } else if (abs(sy)>178.0) paint *= vents(vec2(q.x,abs(sy)-205.0),limit,12.5,px);
      if (p.x>0.0 && sy>0.0 && end<32.0 && width>31.0) {
        float d = roundedBox(vec2(q.x,end-20.0),vec2(5.2,1.9),0.85).x;
        paint *= 1.0-0.78*insideEdge(d-0.85,px);
        paint = mix(paint,vec3(0.95,0.57,0.20),insideEdge(d+0.65,px));
      }
    }
    if (x>0.0 && width>27.0 && abs(sy)<174.0) {
      // Projecting rubber grip, two mounting feet and a cast shadow.
      float w = min(9.4,mid*0.40);
      float foot = roundedBox(vec2(q.x,abs(sy)-144.0),vec2(w+4.0,15.0),3.0).x;
      float shade = roundedBox(q-vec2(4.5,8.0), vec2(w+1.0,153.0),w).x;
      paint *= 0.48 + 0.52*smoothstep(-2.0,8.0,shade);
      paint *= 1.0-0.72*insideEdge(foot-0.8,px)+0.39*insideEdge(foot+0.8,px);
      vec3 grip = roundedBox(q,vec2(w,154.0),w*0.8);
      float z = clamp(q.x/w,-1.0,1.0);
      float top = 1.0-smoothstep(0.0,4.5,abs(abs(sy)-137.0));
      float spec = max(0.0,1.0-abs(z+0.52)*2.0);
      float rubber = 0.124 - 0.054*z + 0.081*spec*spec + 0.04*tooth;
      float knurl = 1.0-smoothstep(.45,1.25,px);
      rubber *= 1.0 + .14*knurl*cos(q.y*2.86)*(1.0-smoothstep(116.0,122.0,abs(q.y)));
      if (uWear) {
        // Polish the handle's central ridges where a hand grips the rail.
        float gripZone = 1.0-smoothstep(12.0,83.0,abs(q.y-19.0*sign(p.x)));
        rubber += .047*gripZone*(1.0-smoothstep(.0,.79,abs(z+.25)));
      }
      rubber += 0.048*smoothstep(129.0,145.0,abs(sy)) - 0.049*top;
      rubber += 0.13*dot(grip.yz,vec2(-0.42,-0.85))*smoothstep(-1.8,0.0,grip.x);
      paint = mix(paint,vec3(0.93,0.97,1.0)*max(0.055,rubber),insideEdge(grip.x,px));
    }
  }
  // Short gaps take a folded seam only. Taller decks get grouped vents.
  if (edge.y < margin.y && margin.y > 6.0 && abs(p.x)<rim.x) {
    float joint = edge.y - min(10.0,margin.y*0.35);
    paint *= 1.0-0.57*insideEdge(abs(joint)-0.52,px)
                +0.30*insideEdge(abs(joint+sign(p.y)*1.2)-0.42,px);
    if (margin.y>23.0) {
      float center = (10.0+margin.y)*0.5;
      float X = abs(p.x);
      float bank = floor(X/90.0)*90.0+45.0;
      if (bank+40.0<rim.x-20.0)
        paint *= vents(vec2(X-bank,edge.y-center),36.0,min(11.0,(margin.y-10.0)*0.23),px);
      if (rim.x>50.0) paint *= rackBolt(vec2(X-rim.x+20.0,edge.y-center),px);
    }
  }
  return paint;
}
`;
}
