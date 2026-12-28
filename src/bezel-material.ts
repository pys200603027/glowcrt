namespace RetroCrt {
  // Shared by the TV surface and the unframed display. A nonzero tick is
  // independent of the video frame count. Coordinates use display pixels.
  export const snowGLSL = `
// Zero = media, positive = classic, negative = rolling interference.
uniform highp int uSnowTick;
float snowRandom(vec2 p) {
  highp uvec2 v = uvec2(ivec2(p));
  highp uint n = v.x * 1973u + v.y * 9277u + uint(uSnowTick) * 26699u;
  n = (n ^ (n >> 16u)) * 0x7feb352du;
  n = (n ^ (n >> 15u)) * 0x846ca68bu;
  return float((n ^ (n >> 16u)) & 65535u) / 65535.0;
}
vec3 snowSignal(vec2 uv, vec2 size) {
  // Limit spatial frequency on dense screens. Keep the mean stable and
  // the amplitude below white, with a little line-correlated interference.
  vec2 p = floor(uv * size * min(1.0, 540.0 / size.y));
  if (uSnowTick < 0) {
    // A detuned receiver. Two broad interference bands travel through
    // coherent horizontal bursts. Phase wraps smoothly every 160 ticks.
    float phase = fract(uv.y + float((-uSnowTick) % 160) / 160.0);
    float band = 1.0 - smoothstep(0.012, 0.115, abs(phase - 0.32));
    float dip = 1.0 - smoothstep(0.03, 0.18, abs(phase - 0.47));
    float row = snowRandom(vec2(-7.0, p.y));
    float fine = snowRandom(p);
    float burst = snowRandom(vec2(floor((p.x + row * 17.0) / 6.0), p.y));
    float level = 0.057 + fine * 0.22 + row * 0.092 + burst * 0.18;
    level += band * (0.077 + 0.20 * burst) - dip * 0.086;
    level *= 0.81 + 0.19 * mod(p.y, 2.0);
    return vec3(0.91, 0.97, 1.0) * max(level, 0.024);
  }
  float grain = snowRandom(p);
  float streak = snowRandom(vec2(floor(p.x * 0.25), p.y));
  float line = snowRandom(vec2(-1.0, p.y));
  float band = fract(uv.y - float(uSnowTick) * 0.017);
  float roll = 1.0 - smoothstep(0.0, 0.083, abs(band - 0.5));
  float light = (0.075 + grain * 0.45 + streak * 0.17 + line * 0.08)
    * (0.84 + 0.13 * mod(p.y, 2.0)) + roll * 0.046;
  return vec3(light);
}
`;

  /* Coordinates are top-left-oriented and use a 540-unit-high design stage. */
  export const bezelShaders = {
    vertex: `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`,
    fragment: `#version 300 es
precision highp float;
${snowGLSL}
uniform sampler2D uMedia;
// The last preset pass writes display-oriented RGBA8. The native
// drawing buffer ignores alpha and has a bottom-left origin.
uniform bool uFiltered;
vec2 sourceUV(vec2 uv) { return uFiltered ? vec2(uv.x,1.0-uv.y) : uv; }
uniform sampler2D uGrain;
uniform vec2 uResolution;
uniform vec4 uScreen;
uniform vec3 uHousing;
uniform int uCabinet;
uniform bool uWear;
uniform vec3 uBevel;
uniform vec3 uLight;
uniform vec4 uGeometry;
uniform vec2 uRadii;
uniform vec4 uMaterial;
uniform float uLightStrength;
uniform bool uFrame;
uniform bool uRefined;
uniform vec2 uRefinement;
uniform int uView;
uniform bool uGlassEnabled;
// Width in reference units, crown profile, contact strength, highlight strength.
uniform vec4 uGlass;
// Enabled strengths (specular, diffuse), mirror depth, clarity.
uniform vec4 uReflection;
uniform vec2 uReflectionShape; // Distance decay, diffuse blur.
// 0 disables the optional environment layer, 1 is window, 2 is soft.
uniform int uEnvironmentStyle;
uniform vec4 uEnvironment; // Strength, horizontal position, vertical position, softness.
out vec4 outColor;

// The exact distance to a uniformly rounded rectangle. The gradient is
// radial on each corner and reduces continuously to the adjacent wall normal.
vec3 roundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - (halfSize - vec2(radius));
  vec2 positive = max(q, vec2(0.0));
  float span = length(positive);
  vec2 axis = q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec2 gradient = (span > 0.00001 ? positive / span : axis) * sign(p);
  return vec3(span + min(max(q.x, q.y), 0.0) - radius, gradient);
}

// Derivative of the height: planar across the main face, with smooth
// tangents into the contact land and the molded shoulder. The integral of
// the two cubic ramps and the flat section is 1 - (inner + outer) / 2.
float planarBevelSlope(float t, float transition) {
  float inner = transition;
  float outer = transition * 0.62;
  float face = smoothstep(0.0, inner, t) * (1.0 - smoothstep(1.0 - outer, 1.0, t));
  return face / (1.0 - 0.5 * (inner + outer));
}

vec3 linearize(vec3 c) { return pow(c, vec3(2.2)); }
vec3 encode(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

vec3 reflectedSample(vec2 uv) {

  vec4 sampleColor = textureLod(uMedia, sourceUV(uv), 0.0);
  if (uFiltered) sampleColor.a = 1.0;
  return linearize(sampleColor.rgb) * sampleColor.a;
}

// Keep a sharp near-field tap. A rotated footprint softens small type
// on the rough shoulder without reproducing five aligned copies of a glyph.
vec3 specularSample(vec2 uv, vec2 radius, vec3 centerTap, float blurWeight) {
  vec2 a=radius*vec2(.71,.24), b=radius*vec2(-.26,.63);
  vec3 halo=(reflectedSample(uv+a)+reflectedSample(uv-a)
            +reflectedSample(uv+b)+reflectedSample(uv-b))*.25;
  return mix(centerTap,halo,blurWeight);
}

vec3 diffuseSample(vec2 uv, vec2 radius, vec3 centerTap) {
  // Offset the broad taps on a disk. No repeated rows of the cross
  // kernel under a high-contrast HUD. Opposing taps keep the centroid.
  vec2 a = vec2(0.34, 0.14) * radius;
  vec2 b = vec2(-0.20, 0.48) * radius;
  vec2 c = vec2(0.65, -0.29) * radius;

  return centerTap * 0.10
    + (reflectedSample(uv + a) + reflectedSample(uv - a)) * 0.185
    + (reflectedSample(uv + b) + reflectedSample(uv - b)) * 0.145
    + (reflectedSample(uv + c) + reflectedSample(uv - c)) * 0.12;
}

float environmentOpacity(vec2 uv) {
  vec2 edge = min(uv, 1.0 - uv);
  float boundary = smoothstep(0.0, 0.032, min(edge.x, edge.y));
  // Distance units follow the screen height so the same window retains
  // its proportions on both 4:3 and 16:9.
  vec2 q = (uv - uEnvironment.yz) * vec2(uScreen.z / uScreen.w, 1.0);
  float softness = uEnvironment.w;
  // Compress the upper end of the slider. Limit glare in display values:
  // a small linear-light addition can otherwise turn black into mid-grey.
  float strength = uEnvironment.x * (1.30 - 0.30 * uEnvironment.x);
  if (uEnvironmentStyle == 1) {
    // A tilted projection with mild perspective taper and a four-pane sash.
    vec2 p = mat2(0.989, -0.148, 0.148, 0.989) * q;
    p.x = (p.x + 0.11 * p.y) / clamp(1.0 + p.y * 0.64, 0.72, 1.24);
    float feather = 0.0035 + softness * softness * 0.038;
    float frame = 1.0 - smoothstep(-feather, feather,
      roundedBox(p, vec2(0.134, 0.165), 0.013).x);
    float vertical = smoothstep(0.004 - feather * 0.37, 0.006 + feather * 0.72, abs(p.x + 0.013));
    float horizontal = smoothstep(0.004 - feather * 0.37, 0.006 + feather * 0.72, abs(p.y + 0.006));
    float panes = vertical * horizontal;
    float intensity = (0.90 + 0.08 * smoothstep(-0.02, 0.11, p.x)) *
      mix(1.0, 0.64, smoothstep(-0.06, 0.18, p.y));
    return strength * 0.070 * boundary * frame * mix(0.16, 1.0, panes) * intensity;
  }
  vec2 p = mat2(0.927, 0.375, -0.375, 0.927) * q;
  float diffusion = mix(0.78, 1.16, softness);
  float primary = length(p / (vec2(0.405, 0.315) * diffusion));
  float tail = length((p + vec2(0.115, -0.040)) / (vec2(0.410, 0.235) * diffusion));
  float lobe = 1.0 - smoothstep(0.05, 1.0, primary);
  float spill = 1.0 - smoothstep(0.0, 1.0, tail);
  return strength * 0.050 * boundary * (lobe * 0.78 + spill * 0.22);
}

${monitorFaceGLSL}
// Coherent moulded highlights and contact seams in cabinet space.
float seam(float d, float px) {
  return 1.0 - 0.65*insideEdge(abs(d)-0.48, px)
             + 0.32*insideEdge(abs(d-1.1)-0.40, px);
}
// Contact polish lives on the moulded shoulder, never on the screen,
// speaker cloth or vent openings. Coordinates are in the 540-unit stage.
float rimPolish(vec2 p, vec2 rim, float inwards, float trim, float px) {
  vec2 corner = rim - abs(p);
  // A longer, slightly offset hold near the lower corners, a shorter
  // one at the top. No tiled scratches, dark speckles or colour wash.
  float side = p.x > 0.0 ? 1.0 : 0.0;
  float lower = p.y > 0.0 ? 1.0 : 0.0;
  float run = max(corner.x,corner.y);
  float reach = mix(29.0,48.0,lower) + (side-.5)*17.0;
  float contact = 1.0-smoothstep(5.0,reach+28.0,abs(run-reach));
  contact *= mix(.41+.22*(1.0-side),.77+.23*side,lower);
  // Broad burnishing on the land, a narrower glint on the high point.
  float crown = 1.0-smoothstep(.5,4.6,abs(inwards-2.8));
  float glint = 1.0-smoothstep(.1,1.2+px*.55,abs(inwards-1.43));
  float lip = 1.0-smoothstep(.0,1.7+px*.5,abs(trim-1.2));
  // Short, tangential rubs on the grip-side ridge of painted cabinets.
  // Avoid chips on white ABS and hard lines on black glass.
  float rub = 0.0;
  if (uCabinet==0 || uCabinet==1) {
    float along = run - reach + 13.0*side;
    float sweep = 1.0-smoothstep(1.0,16.0,abs(along));
    float crest = abs(inwards - (1.85+along*.045));
    rub = .32*sweep*(1.0-smoothstep(.0,.38+px*.55,crest));
  }
  return contact*(.38*crown+.47*glint+.24*lip+rub);
}

float arcLine(float x, float r, float px){return insideEdge(abs(x)-r,px);}
float peakM(float x, float w){float q=x/w;return 1.0/(1.0+q*q);}
vec3 badgeM(vec3 c,vec2 q,float px){
  // Enamel television in six period colours. Not a manufacturer logo.
  vec3 cut=roundedBox(q,vec2(9.7,8.5),2.85);
  c *= 1.0+.42*arcLine(cut.x-.72,.36,px)*cut.z-.77*insideEdge(cut.x-.23,px);
  vec3 field=roundedBox(q,vec2(8.65,7.40),2.05);
  if(field.x>px)return c;
  vec2 u=q+vec2(0.,.36);
  float inset=roundedBox(u,vec2(6.05,4.89),1.52).x;
  float dash=roundedBox(q-vec2(2.55,5.74),vec2(2.18,.44),.38).x;
  float h=(q.y+7.42)*6./14.84;
  vec3 hue=h<1.?vec3(.44,.71,.28):h<2.?vec3(.99,.69,.13):h<3.?vec3(.98,.36,.10):
           h<4.?vec3(.89,.16,.29):h<5.?vec3(.57,.24,.64):vec3(.10,.56,.82);
  vec3 enamel=hue*(.94-.014*q.y)+.06*peakM(q.y+5.8,1.25);
  enamel=mix(enamel,vec3(.026,.03,.044),insideEdge(min(inset,dash),px));
  enamel+=.1*peakM(dot(q,vec2(.35,1.))+4.,2.2);
  return mix(c,enamel,insideEdge(field.x,px));
}

vec3 graphitePanel(vec2 p, vec2 rim, vec2 margin, float tooth, float px){
  float avail=max(margin.x,0.);
  float sx=abs(p.x)-rim.x;
  float scale=min(1.,avail/74.);
  float bend=smoothstep(0.,max(10.,avail*.89),max(0.,sx));
  float y=p.y;
  // Follow the same corner centres as the CRT recess.
  float d=roundedBox(p,rim,uRadii.x+uGeometry.x+uGeometry.y+uGeometry.w).x+7.6;
  float lum=1.-.19*y/270.;
  float shade=1.-.23*smoothstep(0.,280.,abs(y));
  // Moulded matte graphite surrounded by one continuous smoked glass plane.
  float sheen=peakM(sx+y*.045-19.,27.);
  vec3 graphite=vec3(.145,.150,.158)*lum*(1.+.21*tooth);
  vec3 col=graphite*(1.-.68*bend+.15*sheen)*shade;
  col+=.018*peakM(y+185.,112.);
  // Hairline where the dark graphite spine meets the glass.
  col+=vec3(.057,.061,.071)*peakM(sx-4.,.48)*shade;
  col *= 1.-.24*peakM(sx-5.1,.66);
  col*=.7+.30*smoothstep(-3.,2.,d);
  col+=vec3(.09,.095,.1)*peakM(d-1.1,.56)*(.66-.35*y/230.);
  if(sx>0. && avail>30.){
    vec2 q=vec2(sx/scale-32.,y);
    float w=20.;
    // Two tiers of deeply cut sound slots. Their mouths share the case colour.
    float slotIndex=clamp(floor((y-77.)/4.7+.5),0.,21.);
    float h=y-77.-slotIndex*4.7;
    if(abs(h)<4.){
      float dist=roundedBox(vec2(q.x,h),vec2(w,1.15),1.05).x;
      col+=vec3(.087)*arcLine(dist-.34,.38,px)*smoothstep(.3,1.3,h);
      col*=1.-.88*insideEdge(dist,px);
      col+=vec3(.026)*insideEdge(dist+.32,px)*smoothstep(0.,.95,h);
    }
    if(abs(y+174.)<19.){
      float offset=y+174.;
      float hh=offset-clamp(floor(offset/4.7+.5),-2.,2.)*4.7;
      float slit=roundedBox(vec2(q.x,hh),vec2(w,.77),.72).x;
      col*=1.-.75*insideEdge(slit,px);
      col+=vec3(.072)*arcLine(slit-.34,.33,px)*smoothstep(.3,1.,hh);
    }
    if(p.x<0.) col=badgeM(col,vec2(-q.x,(y-208.)/scale),px/scale);
    else {
      vec2 socket=vec2(q.x,(y-208.)/scale);
      vec3 slot=roundedBox(socket,vec2(9.7,3.4),3.35);
      col+=.1*arcLine(slot.x-.46,.44,px)*max(slot.z,0.);
      col=mix(col,vec3(.015,.019,.019),insideEdge(slot.x,px));
      float led=roundedBox(socket,vec2(5.25,1.03),1.).x;
      col+=vec3(.52,.85,.46)*(.8*insideEdge(led,px)+.16*peakM(led,1.9))*(1.-smoothstep(5.,9.,led));
    }
  }
  return col;
}

// A short ledge has no room for another hard trim line. Roll the shoulder
// into the unlit surround along the contour of the tube, including corners.
vec3 notebookLedge(vec2 p, vec2 rim, vec2 room, float reach, float px, float grain) {
  vec2 border = rim + room - abs(p);
  float available = max(0.,min(border.x,border.y));
  // Reserve a quiet edge, then use the remaining length for the roll-off.
  // Limit its extent in the corners so the stage rectangle never prints through.
  float spread = clamp(available + reach - 4.2, 5., 18.);
  float fall = 1.-smoothstep(-1.4,spread,reach);
  float top = clamp(.5-p.y/540.,0.,1.);
  vec3 shell = vec3(.097,.099,.104) * (.87+.22*top + .10*grain);
  if(uWear) shell += .022*rimPolish(p,rim,uGeometry.x-reach,reach-3.,px);
  vec3 c = (shell+vec3(.025,.028,.033)*peakM(reach-.94,.48)) * fall * fall;
  // Keep the badge in the land, clear of both the slope and the dark edge.
  // Use the existing gap only. Wide sources on a short display may have none.
  float land = room.y + uGeometry.x;
  if(land>12. && p.y>rim.y-uGeometry.x) {
    float scale = min(.58,(land-6.)/20.);
    float t = p.y-rim.y+uGeometry.x-min(10.5,(land-3.)*.5);
    if(abs(t)<10.){
      if(abs(p.x)<11.) c = mix(c,badgeM(c,vec2(p.x,t)/scale,px/scale),.60);
      vec2 q=vec2(abs(p.x)-rim.x*.77,t);
      float pitch = min(2.65,land*.155);
      float h=q.y-clamp(floor(q.y/pitch+.5),-1.,1.)*pitch;
      float slit=roundedBox(vec2(q.x,h),vec2(33.,.58),.58).x;
      c*=1.-.88*insideEdge(slit,px);
      c+=vec3(.032)*arcLine(slit-.28,.24,px)*smoothstep(.3,1.,h);
    }
  }
  return c;
}

vec3 finishCase(vec3 surface, float px) {
  // Preserve the fade into the physical black display surround.
  if (uCabinet==3) {
    vec2 border = (0.5*uResolution - abs(gl_FragCoord.xy - 0.5*uResolution))*px;
    float radiusPad = uRadii.x*(1.-inversesqrt(2.));
    float side = .5*(uResolution.x*px-uScreen.z) - radiusPad - dot(uGeometry.xyw,vec3(1.));
    surface *= smoothstep(1.,13.,border.y)*smoothstep(2.,clamp(side*.40,12.,30.),border.x);
  }
  return surface;
}

// A warm graphite case with acoustically transparent speaker cloth
// recessed behind a two-level injection-moulded surround.
vec3 classicSpeaker(vec3 shell, vec2 p, float x, float width, float y, float px, float grain) {
  float halfW = min(width*0.362,56.0);
  vec2 q = vec2(x - width*.5, y - 258.0);
  vec3 surround = roundedBox(q,vec2(halfW,217.0),min(10.0,halfW*.34));
  float d = surround.x;
  // A cloth insert sits just below a chamfered injection-moulded surround.
  float land=insideEdge(abs(d-2.45)-1.8,px);
  shell *= 1.0 + land*(.18*surround.z-.17) + .18*insideEdge(abs(d-4.5)-.38,px);
  shell *= 1.0-.14*(1.-smoothstep(.0,8.,abs(d-1.)));
  if(halfW>21. && y>480. && y<489.){
    float j=abs(y-484.);
    shell *= 1.-.57*insideEdge(j-.59,px)+.21*insideEdge(abs(y-485.2)-.46,px);
  }
  float facing = dot(surround.yz,vec2(-sign(p.x)*0.43,0.88));
  shell *= 1.0 - 0.72*insideEdge(abs(d)-0.64,px)
               + 0.32*facing*insideEdge(abs(d-1.0)-0.6,px);
  if (d < 0.0) {
    float inset = -d;
    shell *= 0.66 + 0.22*facing;
    // Staggered weave resolves on HiDPI. Blend to the coverage average
    // on small screens to prevent a second moire grid over the speakers.
    vec2 tile = q/vec2(2.55,2.2);
    tile.x += 0.5*mod(floor(tile.y+.5),2.0);
    vec2 v = (fract(tile+.5)-.5)*vec2(2.55,2.2);
    float thread = 1.0 - .64*insideEdge(length(v)-.78,px)
                  + .29*v.y*insideEdge(abs(length(v)-1.02)-.19,px);
    float weave = mix(.76,thread,1.0-smoothstep(.55,1.3,px));
    vec2 driver = vec2(q.x,abs(q.y)-104.0);
    float cone = length(driver)/halfW;
    float driverR = q.y>0.? .84 : .57;
    cone *= .76/driverR;
    float strand = sin(q.y*2.04+q.x*1.08)*sin(q.x*2.19-q.y*.36);
    float cloth = .166 + .060*grain + .022*strand*(1.0-smoothstep(.88,1.4,px)) -.036*smoothstep(.0,.65,y/540.0);
    cloth *= (1.0-.29*(1.0-smoothstep(.54,.98,cone)) +.12*insideEdge(abs(cone-.65)-.075,.16));
    cloth *= 1. - .25*insideEdge(abs(cone-.79)-.067,.12)
                 + .11*insideEdge(abs(cone-.32)-.05,.12);
    cloth *= weave * (.45+.55*smoothstep(1.5,7.0,inset));
    shell = mix(shell,cloth*vec3(1.02,1.0,.96),smoothstep(1.6-px,1.6+px,inset));
  }
  if (halfW > 16.0 && y>490.0) {
    vec2 b=vec2(q.x,y-506.0);
    float line=roundedBox(b,vec2(halfW*.77,6.8),2.3).x;
    shell *= 1.0-.65*insideEdge(line,px)+.24*insideEdge(abs(line-0.9)-.44,px);
    if (line<0.0) {
      shell = mix(shell,vec3(.12,.119,.114)*(.92+.042*b.y),smoothstep(.1,1.6,-line));
    }
    if (p.x>0.0) {
      float lens=length(b-vec2(halfW*.48,0.0));
      shell = mix(shell,vec3(.23,.67,.46)*(.82-.12*b.y),insideEdge(lens-1.58,px));
      vec3 key = roundedBox(b+vec2(halfW*.15,0.0),vec2(halfW*.33,3.5),1.4);
      shell *= 1.0-.87*insideEdge(key.x-1.15,px);
      vec3 rocker=vec3(.19,.187,.18)*(.94-.045*b.y-.37*key.z*smoothstep(-1.4,-.1,key.x));
      if (uWear) {
        vec2 thumb = vec2((b.x+halfW*.04)/(halfW*.27), (b.y+.8)/3.4);
        rocker += vec3(.056*(1.0-smoothstep(.0,1.0,dot(thumb,thumb))));
      }
      shell=mix(shell,rocker,insideEdge(key.x,px));
    } else {
      float port = roundedBox(b,vec2(halfW*.52,1.75),1.4).x;
      shell *= (1.0-.78*insideEdge(port,px)) * seam(port-.6,px);
    }
  }
  return shell;
}


// Exterior only. Work in the same physical design units as the molded lip.
// Vary the width of the baffles, never the screen or the pitch of the mesh.
vec3 cabinetFace(vec2 p, vec2 rim, float gap, float px) {
  vec2 size = vec2(540.0 * uResolution.x / uResolution.y, 540.0);
  vec2 farSide = step(vec2(0.0), p);
  vec2 margin = mix(uScreen.xy, size - uScreen.xy - uScreen.zw, farSide) - (rim - 0.5*uScreen.zw);
  vec2 edge = margin + rim - abs(p);
  float y = p.y < 0.0 ? edge.y : size.y-edge.y;
  float pitch = 1.0 / (128.0 * uMaterial.w);
  vec2 dx = vec2(px*pitch, 0.0);
  vec4 texel = textureGrad(uGrain, p*pitch, dx, dx.yx);
  float tooth = (texel.r-0.5) * uMaterial.z;
  vec2 roll = 1.0 - smoothstep(vec2(0.0), vec2(5.0, 3.0), edge);
  float light = 1.08 - 0.20 * y/size.y
              + dot(roll * sign(p), uLight.xy) * 0.58 - dot(roll,roll)*0.12;
  // Recess at the trim joint and a short, rounded shoulder.
  float occlusion = smoothstep(-px, 1.8+px, gap);
  light = max(light, 0.54);
  light *= (0.48 + 0.52 * occlusion) * (0.84 + 0.16*smoothstep(0.0,10.0,gap));
  if (uCabinet == 3) {
    return graphitePanel(p, rim, margin, tooth, px);
  }
  if (uCabinet == 1) return monitorFace(p, rim, edge, margin, y, light, tooth, px);
  float crown = 1.0 - smoothstep(0.0,17.0,min(edge.x,edge.y));
  vec3 shell = uHousing * (light * (1.0 + tooth*0.53) * (1.0-.11*crown));
  if (margin.x>28.0 && edge.x<margin.x) {
    shell *= seam(edge.x - min(6.0,margin.x*.1),px);
    shell *= 0.91 + 0.09*smoothstep(0.0,11.0,margin.x-edge.x);
  }
  if (uCabinet == 2 && margin.x > 28.0 && edge.x < margin.x) {
    // Warm molded ABS with inset horizontal louvers. In narrow margins
    // the slot length tracks the speaker width, never the screen opening.
    float halfW = min(53.0, margin.x * 0.33);
    shell *= vec3(1.,.996,.985)*(.90+.10*smoothstep(0.,10.,margin.x-edge.x));
    vec2 q = vec2(edge.x - margin.x*0.5, y - 263.0);
    vec3 baffle = roundedBox(q, vec2(halfW + 3.0, 212.0), min(7.0, halfW * 0.5));
    float recess = 1.0 - smoothstep(-1.0, 1.0, baffle.x);
    shell *= 1.0 - 0.075 * recess - 0.27 * (1.0-smoothstep(0.0, 1.1+px, abs(baffle.x)));
    vec2 slot = vec2(q.x, mod(q.y+3.0,6.0)-3.0);
    vec3 groove = roundedBox(slot, vec2(halfW - 3.0, 1.23), 1.21);
    // Sections separated by solid cross braces. Round the last slots.
    float rails = 1.0-smoothstep(203.0,205.0,abs(q.y));
    rails *= smoothstep(1.6,2.55,abs(abs(q.y)-90.));
    float hole = 1.0-smoothstep(-px*0.55,px*0.55,groove.x);
    float glint = smoothstep(0.0,1.0,groove.z) * (1.0-smoothstep(0.0,px+0.55,abs(groove.x-0.85)));
    float resolved = 1.0-smoothstep(1.5,3.4,px);
    float depth = smoothstep(1.1,5.4,-baffle.x);
    shell *= 1.0-.22*recess*(1.0-depth);
    float shade = .77 + .11 * clamp(slot.y,-1.0,1.0);
    shell *= 1.0 - rails * mix(0.31, shade*hole-0.14*glint, resolved);
    if (y>481.0 && halfW>18.0) {
      vec2 key = vec2(q.x,y-498.0);
      float gapKey = roundedBox(key, vec2(halfW*.54,4.8),1.6).x;
      shell *= seam(gapKey,px) * (1.0-.15*insideEdge(gapKey,px));
      if (gapKey<0.0) {
        shell *= seam(key.x,px)*(.99-.042*key.y);
        vec2 stamp=vec2(abs(key.x)-halfW*.27,key.y);
        float dash=roundedBox(stamp,vec2(2.3,.47),.41).x;
        if (key.x<0.) dash=min(dash,roundedBox(stamp.yx,vec2(2.3,.47),.41).x);
        shell*=1.-.41*insideEdge(dash,px);
      }
      if (uWear && gapKey < -1.0) {
        // Polished ABS keys retain the ivory base. Only the touch area
        // gains a soft satin highlight, leaving the split and gaps intact.
        vec2 thumb = vec2((abs(key.x)-halfW*.27)/(halfW*.23), (key.y+.4)/3.5);
        float rub = 1.0-smoothstep(.0,1.0,dot(thumb,thumb));
        shell += vec3(rub*(key.x<0.0 ? .041 : .071)*smoothstep(1.0,2.0,-gapKey));
      }
    }
    if (p.x > 0.0 && halfW >= 16.0) {
      float lens = length(q-vec2(halfW*.81,235.0));
      shell *= 0.36 + 0.64*smoothstep(2.6,4.1,lens);
      shell = mix(shell, vec3(0.99,0.52,0.15), 1.0-smoothstep(1.9-px*0.45,1.9+px*0.45,lens));
    }
    return shell;
  }

  if (margin.x > 28.0 && edge.x < margin.x) {
    return classicSpeaker(shell,p,edge.x,margin.x,y,px,tooth);
  }
  if (margin.y > 5.0 && edge.y < margin.y && abs(p.x)<rim.x) {
    // Horizontal cabinet rails. The small joint also fits shallow gaps.
    float reach = smoothstep(0.0,8.0,rim.x-abs(p.x));
    float joint = edge.y - margin.y*0.42;
    shell *= 1.0 + reach*(0.45*(1.0-smoothstep(0.0,0.7+px,abs(joint+sign(p.y)*1.15)))
                        -0.58*(1.0-smoothstep(0.0,0.65+px,abs(joint))));
    if (margin.y > 22.0) {
      float band = abs(edge.y-margin.y*0.70) - min(0.15*margin.y,14.0);
      float rib = mod(edge.y-margin.y*0.70+1.75,3.5)-1.75;
      float recess = 1.0-smoothstep(0.65-px*0.5,0.65+px*0.5,abs(rib));
      shell *= 1.0 - (1.0-smoothstep(-px,px,band))*reach*0.62*recess;
    }
  }
  return shell;
}

void main() {
  float px = 540.0 / uResolution.y;
  vec2 stage = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) * px;
  vec2 center = uScreen.xy + uScreen.zw * 0.5;
  vec2 p = stage - center;
  vec2 halfScreen = uScreen.zw * 0.5;
  bool content = all(lessThanEqual(abs(p), halfScreen));
  vec3 backdrop = vec3(0.018, 0.021, 0.024);
  vec3 result = backdrop;
  bool optical = uFrame && uGlassEnabled && uEnvironmentStyle != 0 && uEnvironment.x > 0.0;
  if (uView == 12) {
    float alpha = optical && content ? environmentOpacity((stage - uScreen.xy) / uScreen.zw) : 0.0;
    outColor = vec4(encode(vec3(alpha)), 1.0);
    return;
  }
  if (content && uView == 0) {
    vec2 uv = (stage - uScreen.xy) / uScreen.zw;
    vec3 picture;
    if (uSnowTick != 0) {
      picture = snowSignal(uv, uScreen.zw / px);
    } else {
      vec4 media = textureGrad(uMedia, sourceUV(uv), vec2(px / uScreen.z, 0.0), vec2(0.0, -px / uScreen.w));
      picture = media.rgb * (uFiltered ? 1.0 : media.a);
    }
    if (optical) {
      float alpha = environmentOpacity(uv);
      if (alpha > 0.0) {
        float luma = dot(picture, vec3(0.2126, 0.7152, 0.0722));
        float visibility = mix(0.30, 1.0, smoothstep(0.0, 0.42, luma));
        vec3 tint = uEnvironmentStyle == 1 ? vec3(0.90, 0.95, 1.0) : vec3(0.97, 0.97, 1.0);
        picture += (1.0 - picture) * tint * (visibility * alpha);
      }
    }
    outColor = vec4(picture, 1.0);
    return;
  }

  // Outside a disabled frame and inside diagnostic mattes there
  // is no material or SDF work. Keep the region and normal keys.
  if (!uFrame || content) {
    if (uView == 1 && content) result = vec3(0.13, 0.18, 0.30);
    else if (uView >= 4) result = vec3(0.0);
    outColor = vec4(result, 1.0);
    return;
  }
  float housing = uGeometry.x;
  float bevel = uGeometry.y;
  float depth = uGeometry.z;
  float contactWidth = uGeometry.w;
  // Match the reveal to each tool while keeping the footprint fixed.
  float tooling = clamp(uCabinet==0 ? 2.8 : uCabinet==1 ? -5.2 : uCabinet==2 ? 5.0 : 0., -.5*uRadii.x,.5*uRadii.x);
  float innerRadius = uRadii.x + tooling;
  housing -= tooling*(1.0-inversesqrt(2.0));
  depth *= uCabinet==1 ? 1.18 : uCabinet==2 ? .81 : uCabinet==3 ? .84 : 1.;
  float outerRadius = uRadii.y + tooling * 1.52;
  // Expand the opening so the round corner is tangent to the rectangular
  // media corner. Media coverage itself always uses the exact screen bounds.
  vec2 apertureHalf = halfScreen + vec2(innerRadius * (1.0 - inversesqrt(2.0)));

  float wallEnd = contactWidth + bevel;
  float thickness = wallEnd + housing;
  vec2 rimExtent = apertureHalf + vec2(thickness);
  vec3 outer = roundedBox(p, rimExtent, outerRadius);
  vec2 room = .5*uResolution*px-rimExtent;
  // A tight immersive fit (including 16:9 on 16:10 and 16:9 stages).
  // Do not apply to clipped side-only or top-only Adaptive rails.
  bool narrow = uCabinet==3 && uView==0 && min(room.x,room.y)>=0. && max(room.x,room.y)<42.;
  vec3 aperture;
  if (narrow) {
    aperture = roundedBox(p, apertureHalf, innerRadius);
    if (aperture.x>=wallEnd) {
      outColor=vec4(notebookLedge(p,rimExtent,room,aperture.x-wallEnd,px,0.),1.);
      return;
    }
  }
  if (outer.x > -px && uView == 0) {
    backdrop = finishCase(cabinetFace(p, rimExtent, outer.x, px), px);
    result = backdrop;
  }
  if (outer.x >= px) {
    outColor = vec4(uView >= 4 ? vec3(0.0) : backdrop, 1.0);
    return;
  }
  if (!narrow) aperture = roundedBox(p, apertureHalf, innerRadius);
  float coverage = smoothstep(-px, px, aperture.x) * (1.0 - smoothstep(-px, px, outer.x));
  // The glass lip is swept around the same continuously rounded aperture.
  // Reserve the outer part of the plastic bevel even when the lip is widened.
  float lipStart = -min(1.7, innerRadius * 0.2);
  float lipWidth = min(uGlass.x*(uCabinet==1 ? .57 : uCabinet==3 ? .65 : .73), contactWidth + bevel * 0.62);
  float lipEnd = lipStart + lipWidth;
  float lip = clamp((aperture.x - lipStart) / lipWidth, 0.0, 1.0);
  float glassMask = 0.0;
  if (uGlassEnabled) {
    glassMask = smoothstep(lipStart - px, lipStart + px, aperture.x) *
      (1.0 - smoothstep(lipEnd - px, lipEnd + px, aperture.x));
  }
  bool bezel = coverage > 0.0 || glassMask > 0.0;
  if (bezel) {
    float d = max(aperture.x, 0.0);
    float t = clamp((d - contactWidth) / bevel, 0.0, 1.0);
    float wallMix = (1.0 - smoothstep(wallEnd - 1.3, wallEnd + 1.3, d));
    // Derivative of a cubic height profile from -depth to zero. Rounded
    // entry/exit transitions meet flat ledges without a normal discontinuity.
    float slope = depth / bevel * (uRefined ? planarBevelSlope(t, uRefinement.x) : 6.0 * t * (1.0 - t));
    float rimSpan = min(uRefined ? 2.45 : 2.9, housing * 0.55);
    float rim = clamp(1.0 + outer.x / rimSpan, 0.0, 1.0);
    float rimSlope = (uRefined ? 1.05 : 1.35) / rimSpan * 6.0 * rim * (1.0 - rim);
    // A shallow molded shoulder turns the plastic face into the recess.
    // Its height and slope are zero at either edge of the shoulder.
    float shoulderSpan = uRefined ? min(1.65, housing * 0.48) : 2.3;
    float shoulder = (d - wallEnd) / shoulderSpan;
    float shoulderHeight = max(1.0 - shoulder * shoulder, 0.0);
    float shoulderSlope = -4.0 * (uRefined ? 0.54 : 0.58) / shoulderSpan * shoulder * shoulderHeight;
    vec2 gradient = (slope + shoulderSlope) * aperture.yz - rimSlope * outer.yz;
    if (uRefined && aperture.y != 0.0 && aperture.z != 0.0) {
      // A shallow press forming the corner deepens the wall near the
      // bisector. Its weight and derivative vanish at either wall edge.
      vec2 n = aperture.yz;
      float diagonal = 4.0 * n.x * n.x * n.y * n.y;
      vec2 angleDerivative = 8.0 * n * n.yx * n.yx;
      vec2 angleGradient = (angleDerivative - n * dot(angleDerivative, n)) / max(d + innerRadius, 1.0);
      // A narrower molded fold concentrates the transition on the
      // corner bisector. Apply the same chain rule to its gradient.
      angleGradient *= 3.0 * diagonal * diagonal;
      diagonal = diagonal * diagonal * diagonal;
      float arch = t * (1.0 - t);
      float relief = depth * mix(0.06, 0.15, 1.0 - smoothstep(0.08, 0.42, uRefinement.x));
      gradient -= 16.0 * arch * relief *
        (arch * angleGradient + ((1.0 - 2.0 * t) / bevel) * diagonal * n);
    }

    // The grain tile stores centered micro-height derivatives in G/B. Two
    // differently rotated and scaled samples break up the repetition period.
    mat2 rotation = mat2(0.80, 0.60, -0.60, 0.80);
    float grainScale = 1.0 / (128.0 * uMaterial.w);
    vec2 grainUV = p * grainScale;
    vec2 dx = vec2(px * grainScale, 0.0);
    vec2 dy = vec2(0.0, -px * grainScale);
    vec4 fine = textureGrad(uGrain, grainUV, dx, dy);
    vec4 other = textureGrad(uGrain, rotation * grainUV * 0.61 + vec2(0.29, 0.71),
      rotation * dx * 0.61, rotation * dy * 0.61);
    float grain = (fine.r - 0.5) * 0.72 + (other.r - 0.5) * 0.28;
    vec2 micro = (fine.gb - 0.5) * 0.68 + transpose(rotation) * (other.gb - 0.5) * 0.32;
    float microNormal = uRefined ? mix(0.59, 0.28, wallMix) : mix(0.24, 0.12, wallMix);
    vec3 normal = normalize(vec3(-gradient - micro * uMaterial.z * microNormal, 1.0));
    float roughness = clamp(mix(uMaterial.x, uMaterial.y, wallMix) + (other.a - 0.5) * uMaterial.z * 0.16, 0.12, 1.0);
    roughness=clamp(roughness+wallMix*(uCabinet==1?.115:uCabinet==2?.075:uCabinet==3?-.085:.045),.12,.94);
    float contact = (1.0 - smoothstep(contactWidth * 0.36, contactWidth + px, d)) *
      smoothstep(0.0, px, aperture.x);
    if (uGlassEnabled) {
      // The glass foot occludes the adjacent plastic. Its tapered falloff
      // extends out onto the bevel, away from the screen.
      float fromSeat = aperture.x - lipEnd;
      float spread = max(1.3, min(contactWidth + lipWidth * 0.26, bevel * 0.52));
      contact = uGlass.z * smoothstep(-1.6, 0.25, fromSeat) *
        (1.0 - smoothstep(0.25, spread, fromSeat));
    }
    bool needReflection = uView == 5 || uView == 8 ||
      ((uView == 0 || uView >= 9) && (uReflection.x > 0.0 || uReflection.y > 0.0));
    float reflectedRegion = needReflection ? smoothstep(0.03, 0.24, t) * (1.0 - smoothstep(0.72, 0.98, t)) : 0.0;
    float grainContrast = uRefined ? mix(uCabinet==3 ? 0.24 : 0.68, 0.49, wallMix) : mix(0.66, 0.38, wallMix);
    vec3 albedo = mix(uHousing, uBevel, wallMix) *
      (1.0 + grain * uMaterial.z * grainContrast) * (1.0 - 0.72 * contact);

    if (uView == 0) {
      float incidence = max(dot(normal, uLight), 0.0);
      vec3 halfLight = normalize(uLight + vec3(0.0, 0.0, 1.0));
      float edge = max(rim * (1.0 - rim) * 4.0, shoulderHeight * 0.48);
      float sheen = pow(max(dot(normal, halfLight), 0.0), mix(56.0, 9.0, roughness))
        * mix(0.0048, 0.039, edge) * (1.0 - roughness) * (1.0 - contact);
      float occlusion = mix(1.0, 0.67 + 0.33 * t, wallMix);
      float fill = 0.42;
      if (uRefined) {
        float facing = max(dot(normal, halfLight), 0.0);
        // Darken the recessed foot in proportion to actual depth. Light
        // direction at the inner wall follows its normal, including turns.
        float recess = depth / (depth + bevel);
        float access = mix(0.58, 1.0, smoothstep(0.02, 0.76, t));
        occlusion = 1.0 - (1.0 - access) * wallMix * recess;
        fill = mix(0.34, 0.16, wallMix);
        float broad = pow(facing, mix(59.0, 12.0, roughness))
          * mix(0.006, 0.013, wallMix) * (1.0 - roughness) * incidence;
        float narrow = pow(facing, 18.0) * uRefinement.y
          * (rim * (1.0 - rim) * 0.79 + shoulderHeight * 0.059)
          * (1.0 - 0.65 * roughness) * incidence;
        sheen = (broad + narrow) * (1.0 - contact);
      }
      vec3 lit = linearize(albedo) * (fill + 0.88 * incidence * uLightStrength) * occlusion;
      // A separate raised reveal around the recess catches raking light.
      float reveal = d-wallEnd;
      vec3 face = encode(lit + vec3(sheen * uLightStrength));
      if (narrow && reveal > -2.5) {
        vec3 roll=notebookLedge(p,rimExtent,room,reveal,px,grain*uMaterial.z);
        face=mix(face,roll,smoothstep(-2.5,0.,reveal));
      } else if (reveal > 0.0) {
        float trim = uCabinet==1 ? 4.8 : uCabinet==2 ? 2.0 : 3.0;
        if(uCabinet==1) {
          float rabbet = insideEdge(abs(reveal-2.8)-1.75,px);
          face *= 1.-.44*rabbet+.14*insideEdge(abs(reveal-5.6)-.4,px);
        } else if(uCabinet==0) {
          face *= 1.+.10*insideEdge(abs(reveal-6.2)-.63,px);
        }
        float facing = dot(aperture.yz,uLight.xy);
        float amount = uCabinet==3 ? .17 : .68;
        face *= mix(1.0,seam(reveal-trim,px),amount);
        face += vec3(.026 + .034*facing)*insideEdge(abs(reveal-trim-1.0)-.39,px);
        // Keep the inside slope and its optical response. The outside is
        // continuous black cover glass, without a second raised outline.
        if (uCabinet==3) {
          vec2 margin = mix(uScreen.xy,uResolution*px-uScreen.xy-uScreen.zw,step(vec2(0.),p))-(rimExtent-halfScreen);
          face = mix(face,graphitePanel(p,rimExtent,margin,grain*uMaterial.z,px),smoothstep(.4,4.5,reveal));
        }
        if (uWear) {
          float polish = rimPolish(p,rimExtent,-outer.x,reveal-trim,px);
          // Slightly smoother peaks and a colour-neutral grazing highlight.
          float gloss = uCabinet==3 ? .043 : uCabinet==2 ? .100 : uCabinet==1 ? .145 : .116;
          float grazing = .83+.17*facing;
          face += vec3(gloss*polish*grazing) * (1.0 - .5*max(face.r,face.g));
        }
        face = finishCase(face,px);
      }
      result = mix(backdrop,face,coverage);
    } else if (uView == 1) {
      vec3 housingRegion = vec3(0.32, 0.38, 0.44);
      vec3 region = mix(housingRegion, vec3(0.19, 0.56, 0.67), wallMix);
      region = mix(region, vec3(0.39, 0.62, 0.53), rim);
      result = mix(result, mix(region, vec3(0.87, 0.62, 0.29), contact), coverage);
    } else if (uView == 2) result = mix(result, normal * 0.5 + 0.5, coverage);
    else if (uView == 3) result = mix(result, albedo, coverage);
    else if (uView == 4) result = vec3(roughness * coverage);
    else if (uView == 6) result = vec3(contact * coverage * (1.0 - glassMask));
    else if (uView == 7) result = vec3(glassMask);

    // Smooth reflection hand-off across the seat. Keep a small amount
    // of the same edge signal on the glass instead of breaking the strip.
    float reflectionMask = reflectedRegion * coverage *
      mix(1.0 - 0.46 * contact, 0.32 * smoothstep(0.20, 0.94, lip), glassMask);
    if (glassMask > 0.0 && uView <= 5) {
      // Asymmetric roll: one shallow face, then a steep turn into the
      // recessed seat. No second, outward-facing ridge at the glass foot.
      float crown = smoothstep(0.0, 0.52, lip) * (1.0 - smoothstep(0.52, 1.0, lip));
      float slope = -mix(0.28, 1.10, uGlass.y) * smoothstep(0.04, 0.84, lip);
      vec3 glassNormal = normalize(vec3(-slope * aperture.yz, 1.0));
      float blackSeat = smoothstep(0.0, 0.20, lip) * (1.0 - smoothstep(0.64, 1.0, lip));
      vec3 glassBase = mix(vec3(0.019, 0.022, 0.025), vec3(0.059, 0.067, 0.079), blackSeat);
      if (uView == 0) {
        vec3 viewDirection = normalize(vec3(-p * (0.71 / 540.0), 1.0));
        vec3 halfLight = normalize(uLight + viewDirection);
        float incidence = max(dot(glassNormal, uLight), 0.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(glassNormal, viewDirection), 0.0), 5.0);
        float facing = max(dot(glassNormal, halfLight), 0.0);
        float glint = pow(facing, 144.0) * 0.105 + pow(facing, 28.0) * 0.007;
        // Spatial falloff from an off-axis, finite studio key. This softens
        // the long lower rim and leaves a localized glint near the key.
        vec2 keyOffset = p / 540.0 - uLight.xy * 0.66;
        float falloff = 1.0 / (1.0 + 4.2 * dot(keyOffset, keyOffset));
        float highlight = glint * (fresnel / 0.04) * blackSeat * incidence * falloff
          * uGlass.w * uLightStrength;
        // A fine polished facet tapers into the tinted glass foot.
        float edgeTint = smoothstep(.25,.82,lip) * (1.0-smoothstep(.82,1.0,lip));
        glassBase += vec3(.024,.036,.037)*edgeTint*(.55+.6*incidence);
        vec3 glassLit = linearize(glassBase) * (0.38 + 0.30 * crown + 0.70 * incidence * uLightStrength);
        result = mix(result, encode(glassLit + vec3(highlight)), glassMask);
      } else if (uView == 1) result = mix(result, vec3(0.38, 0.47, 0.75), glassMask);
      else if (uView == 2) result = mix(result, glassNormal * 0.5 + 0.5, glassMask);
      else if (uView == 3) result = mix(result, glassBase, glassMask);
      else if (uView == 4) result = mix(result, vec3(0.15), glassMask);

    }
    if (uView == 5) result = vec3(reflectionMask);
    bool debugReflection = uView >= 8;
    if (debugReflection) result = vec3(0.0);
    if (reflectionMask > 0.0 && uView != 5) {
      // The signed-distance gradient aims the sample into the nearest edge.
      // Every straight side retains its along-edge coordinate. The rounded
      // corner rotates one ray continuously, so adjacent sides don't double.
      vec2 outward = aperture.yz;
      vec2 apertureFoot = p - outward * aperture.x;
      vec2 edge = clamp(apertureFoot / uScreen.zw + 0.5, 0.0, 1.0);
      float inner = max(contactWidth + bevel * 0.03, uGlassEnabled ? lipEnd - lipWidth * 0.32 : 0.0);
      float distance = clamp((d - inner) / max(wallEnd - inner, 1.0), 0.0, 1.0);
      // Retain more structure by the foot. Increase the footprint
      // gradually toward the outer shoulder.
      float travel = distance * (0.62 + 0.38 * distance);
      float reach = (0.002 + travel * uReflection.z) * min(uScreen.z, uScreen.w);
      // Taper depth toward the adjacent edge. This keeps a corner ray from
      // crossing over into the other side's strip before the normal turns.
      vec2 edgeRoom = min(edge, 1.0 - edge);
      vec2 room = edgeRoom.yx * uScreen.wz;
      vec2 inward = (reach / uScreen.zw) * room / sqrt(room * room + reach * reach);
      vec2 uv = clamp(edge - outward * inward, 0.0, 1.0);

      if (uView == 8) result = vec3(uv, reflectionMask);
      else {
        float attenuation = pow(1.0 - distance, uReflectionShape.x);
        float tiltResponse = mix(0.72, 1.0, clamp(length(normal.xy), 0.0, 1.0));
        float frost = smoothstep(.02,.72,distance);
        float scatter = mix(.23,.84,roughness);
        scatter += .74*frost*(1.-scatter);
        vec2 weights = uReflection.xy * vec2(1.0 - scatter, scatter);
        float budget = reflectionMask * attenuation * tiltResponse * (.32-.103*frost);
        weights *= budget / max(1.0, weights.x + weights.y);
        vec2 radius = vec2(1.0) / uScreen.zw;
        // Noise is uncorrelated at the footprint scale. Share its local mean
        // across the two lobes, without evaluating snow at every media tap.
        bool snowy = uSnowTick != 0;
        vec3 centerTap = snowy ? linearize(snowSignal(uv,uScreen.zw*(uResolution.y/540.))) : reflectedSample(uv);
        vec3 specular = vec3(0.0);
        vec3 diffuse = vec3(0.0);
        if (weights.x > 0.0 && uView != 10) {
          float blur = mix(4.5, 0.55, uReflection.w) * (0.64 + roughness + distance * 1.35);
          specular = (snowy ? centerTap : specularSample(uv, (blur+frost*4.6)*radius, centerTap, mix(.59,.89,frost))) * weights.x;
        }
        if (weights.y > 0.0 && uView != 9) {
          float blur = mix(3.0, 14.0, uReflectionShape.y) * (0.62 + roughness * 0.85 + distance * 0.57);
          diffuse = (snowy ? centerTap : diffuseSample(uv, blur * radius, centerTap)) * weights.y;
        }
        // Compress the reflected lobe only. Black stays black. One
        // scalar gain preserves chromatic ratios even on saturated HUDs.
        vec3 energy = specular + diffuse;
        float peak = max(energy.r, max(energy.g, energy.b));
        energy *= 1.0 + 1.16 / (1.0 + 78.0 * peak) - 0.40 * smoothstep(0.015, 0.14, peak);
        if (debugReflection) result = encode(energy);
        else if (any(greaterThan(energy, vec3(0.0)))) {
          vec3 base = linearize(result);
          result = encode(base + (1.0 - base) * energy);
        }
      }
    }

  } else if (uView >= 4) {
    result = vec3(0.0);
  }
  outColor = vec4(result, 1.0);
}`,
  };
}
namespace RetroCrt {
  // Generated by scripts/grain.py. RGBA data, 128 x 128.
  export const bezelGrainR2 = {
    size: 128,
    bytes:
      "fLSKYo9gw5FKakaDbYx7nV1dXYY2nIlFicpcZaqSwpWlaX+QhixcliK4rYvep4p2X1qBdqLIimjQc5bDjV0cYZp4ZmGAlHhpul9/fU2KyJXKg1Z0UoSaTdF2zIZCgAF70ba6r5dY3YOSc0Sxg2d2ZGt2po90qbZXq5aDbpZrt3aKj7ZbrTMNphK0hVX/lp3TNDB8iYKWU51Xk7hpn2yNiDiEik2l3UxiyjiClDVMOlF4eMJeKYtjUYmwRG10bKeHaZxefaCYcrKOf2SMnoazd5hxoV6HRoWRPq9cTtDPtJe5R529dy11YjiKY4qG0WOGt5NhtqREjH5ZNi5wMLprgrPRqJ+uP3ibTlzAhnXYf3bXcVGBXTiTgmeRhmt3mIiajUBsrROymIDbj3bDKltngaHEdbKUcodei3fNYIZzKWp3W8VnTIaAcYC2lZKhcmiCaoFfZqK/rqbNQVhyQFxpeJSsYZqFUW2mSqjBe8Oso7yPU2CEfWB3bV2mqku5zDm60x66nSB23EfD3guDs1Z8ZoIuzJwzpjuOvY5oiklfRk6Ksa9hloHQdIuDWISamFh5sIRqhqFYeGtxX3mSbqE6nKSu5Z+2Qhx6Q23FQ5jDZpOrf6CPl1wfa3M284IjvElF0J1+qVCNvnPlsZHEnX9zdORRTntUQ7eEhXIllz5622SGjbao6GE7iVY3wm12qXdflr6zmdcuY5IWha9k34+Uqi5SZkOXyH+ennPUeoNcU3xmiV2DkYivfXNVJppOdmVKY4x9gmBdjIos3Kc+74xUej9hT5K+w5CRqCJWdytrr12H3kBfvmxRemdITI1mw4Ce0K2dkK06WKpjejhapJOkmIAznZosraeGx5qqf1R8Nl3AeLGFSHhbbbSspGeMY4pfhmSEeGFqhmpjdlpZUsHYZsjSVoDSJ6C1PVC8fYerioCAhXBzj1SIlzt0XUd90JtnuHE/jGZFc4RcjdaRe8w7WtNwJXpiX6Ggn3S4sVBUrJdbwCaPtFGBfBKYwm3ZwJOBdjF+g16fe46mw4iXxhaWiAGRVnbgpY2OO4S0hOeTQqVYj3+a/lbZmBZNVkCutcSiaXxZiqiZU4iQKoqHIrhtbui9obKCU5hlolZqfEBDnmFD1qdJx4gjnE9qaIekf3+aTmuGgIO4hV+miH+3jzxJcjtqnkNsqKGNeYKxaW+TdZmW1iR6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PCVFX3GRo5xWgHt51lS6kkdslFS2bT9rKoWUZL6WNr5NWb9rgbp+cKiMbbSTPpCZQYaZhpzlWH7fnYmZyjXDvWpIP1lzndBpmL5bZdRziJ+EVKGej6hdmcI2k3Mbm1M57It4zCwqjEhmv5hwjs0pkd5auKlSUJODk8xWhsg4kW0jaURRpJ3QgVCsdn7obcyNMjeNSXavfWB8n3Nwp5qEpKWKcne3PEG1O6O0be1/k6A6Fw1QSc/Ub7VoQogkc7yKocs4YJkzwmkpfFZOk83DnqF0Z2iASDRVSa6/lsh4mXU8PHyDXqG8hXCkTYGWpESlqVu2t1xM1HlXg11/YbijT65d3aQrRT5UUq2lc3HvgVn/QXzKDnaEOfCihplDPGpIhqZDqX+IK46TU62GOXPwbX7mLFzYeHVxcWLEo6mYRHiXSYx/U6Gfd8qztpqjYVOomlZVX2Fhf6FprnKNqWeveEJksEl+1Cybxm+vnmNAdF1iyF1M1IDYhWIyWZ9auWlIu2W6djBxdY2jkkioTD9tVT6msXmHu5WDmpuxlbFaNnhePOBkR8HMUMOUNnZmh4aZzoKViGmMMXDgYWGsODzmTXWtYl5+nG18oWrIiFxfhnRtmZZQg7RWj7+WWYalU1emeFGNXly4c5/PbJibPG82kbXp7ZzgSiV5YETmdIKHE4NrjuR4mJXKXoyobJ3MuHiOjyRmgz2DjIiUm5+uZ21wjHezuVa3Q6N5GJRZctfjUZKyFMS1Lktfg1+4UGWFXnBoKs6JSv+PTZJBIHl/aaM4hnertWGsXUh/QV+bfniYhpxmqmRouafPrqMeta4gbZ9Aht8yd7VGuHosUYiCbKZUfGfUnWfvhl21cFZaUq6xf4q8X3hsezjJZUt0iHJojXxaYHhollykSnmZfZakWE18kUrfpH7tbJ+qK4OQiPFsn4gMZqw/yNtXqppxjomwU12BVGRhcYScpWV/ooRwuZMhn5xzjLSlXL9gY25yaYmTZXuByFBp+l9YqE5Y45K8w0hxt109f4Wf/1foZ2R5Xg7DcjbILZHOg/S6OkRva3CfwVVraHRlS62Wc7HuXnj3MZGMNiaTQ2u6Y3iQfHFeZVh2klGsYJipr6OfmiN9rhdvqmN/rVGjXpO4cp2Tep98mDiOwkzUrStXlXaCrnOec3iPk3a+XlfUR3WRHWO4fKfemGiwdzSvmTHEdzShVWzNsIaqf3bHZ76Pf6CWEHynD7hUf+3/fsnwD3N5PBozb1GX4oNghjZfW327V1vgJF/xbb+wPkaViJe/j6ehj1OVrmWsbHdffG96bX+LWoFNj3uUL355b8d6Ya5vWcFvQZtHiYFLz1NcoQCVZmnwtl22VHGDY9jdbILlGT7MN3BgQ8paFXUff5lAyabdhVppO1ulsY2YpoyXdrdae4NrOseSSqpjcayTPWdocdaZlK9zk7Fup5t4JaiYI41PcI2prp9jr5OZ12SIdTiNaH3sdGqsJWTGPMDUdrGofEpvuY4od75K4aBkc29rqaZTnJ9otmaETqeAUXGKjG1ZS3QUztNI54w5uyaBWELov1GQiVOiXKF6pa6AWIqVYmqdWl7VbVXnjZp6cjqjf3m7FJTOaKG8VI8PeOWD5LJZFkJlP4KrgFyfPIBwvKpeumt6uk8qrVE0f217TtqMkcCIT7BaSqNabINed15OkVke3jN58XPErgkTeoNG/4N28WwvxCdxOIjZuHy/fnKKecO4QXzVb6aEqEJpeHR8d4eicr+VXk2JgFOoAGmcuL9oq1W/uFl1dJuaiGmnZXWvT4m+lXvGuja35DSpylBkfHC4iqh6YC58hTjBfV/GwoSZn3OHfLFoS6J6LJNVLa+recPaOXG6Vb2egDV9k0WRWYWakZtdYFTQTlaxHlStn7yjhm8no5Nvao5sXPyEW1sjczJ1WHFK/816/4pMpFpbwZrFemJ5UGR/V5qtK6iWfbqslVpjY1qIdE+hiIyRZ2y7gIKGeVhwRqRzJ8yzQeeRd3lCMb9UbH1uUj6KtYF8zkZmuEvgiylgVouGlpxbTEpPXjGJVpJa4s5iJYNUWrbtsXbPJTR0KEutTHzKbHKboVhgr3NIZ4d8cXapWZ+bSohMR7WAuGhKiGNtwpRNnGl2nIqylL99iWRlk4Z9nXmEgEJ0hj+jjB69akflpMq5Vi4oa2VaVWUatH9qt7RUtGtRiIxujS2kgKZ2i6l6imZ3eNSbnM5eY/FEuLc/NjlmfXjTZDKCMomAyItqonU3kW9w0WmJiFqbe3qOp4CDQYiAWrJlRWuwkl99KGlAr89lqZkIjWehq37daoaoRVOqTpair6B6nmdUxZZ4i5xxjJWuVaGQWXNWhZp9jZpUgb5UnJ2llIKSsp+4nzaisoLQbrsSoJUGVG92d7TcjVhhcE5GjG5Ua55/ZnVsRFpMcTWQXb60mK2/L62/L2GoLmjKRJnmj4nNbiq/fSaFXEGTnYab2HiuyjaHeic2RH5XtFiBeaxsoZyTR5uXabiWeJ+qmMhWGJM2HplmL7qKVZHYjnC5ZMijZVkkoHyndIiiejywc5XuXcOoOL6xJHttNJykVt1/Z8kzPHhbc+WaeNFxjJhcbKBZsbnVc7UPgawAi19yxpy0nCw6jGhZqdNQbKlKXpl+WYhpeZxYjrhtk8CsT4TTTGLDb1d/ipO7eFzLZqG9a3wlpMSlv5WlZXqvmmHfhnR9RmmWpVyjrnHAfH9qYZ+Ml5ydo5jqs7EvfnCGjaGoa19Lj1Kig16goaZthVy9o2hoSJVgc7CfU5FSaHqEcZtarK9Qv4hLjWdEgFZhpmNuo5eSj4VXNnhjh59OkIxxXnZrd5pvtsGLypp/oJghO5Q2X8mTZdPTWLiNnqh5UmZ2cEyzoieUzE2QxYFqk6wzr9RGs444PXaFbKkfbXimr3ioeo+HbnfEnppYr3IvwU9C/3uMmicnpGd0vJtxhbFjW8Cos23EMW+yRYfkmM9uiqkpX2xPnJSWXUiBZIGeyZZxunl3q5M0VpxDT2NWR6iTi4KkUX5/c69bbrKcfs2bVHOYQo6xbG+gUH2RLZiGfUtZeLScYdeokJ63cXN0wEqae2KBwoTBjVGhdyW+XzOyu3DFdqOPJB+CQy7ojELG1prBtBhMiSRLgYxh6YtnyHuXoVlfYH2Uil2WaYzOgaZclH8xU7JYX9Z4ireRk6x5IqF0JLFVXcbkhXXBXYmfkGpiXJ5EJXIzhtCPp22odBWvhn3xjW+tKR54TljBaUqPnaOKhnNCqHqjiGO8g1qLf2JDa42ksme3VjO1S41Bk8u+/3+siCWl15iIwtIjtq9GM4BRWc5+gMBtfqw8PHlwVX1xYjicP1OBnH+QY2erhlp6bHFZr2ZRpIZWb2OdSIXSVluwIkyVPoDEj1yNZWZvVnKfdnfTRnTXbG2HV0ykZ1kqeFRjzoBs04FvwWSFiU3bbFV5RJSCRPp9bHw/PdZlkrZsqpNhwodiUXKZSqCEl5Smo26FSZqhPqJJRrqfnYpvVHlkdtCdhuxGRK0cNoJhee5oasjGnXLmL2R9SUh0d47IYq66uHp05Vy8sYIMWqkwrFxdx7syuIw6f6tZfbp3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e4yEdadi1JpMuDd//5BtuWUzjWCGqFZjpF+sj1KBMWmlrpeTmi66oCWMY0+spbRuX2+KT5J2UYtPeaZHh3tYikeij5a8eKJsO3HETaWM2pxNnmxK1IxXxl93ipbGZyhxOHTaQrO/dZ2bZJJriIpalKqMXnmaNmpoNrp7aPWtddF8AZiWL6uPg798cpAoerGBtsVXkZSHn5nBlW+ytV2+bIqkxJntLF+hB2YsecT27aC/eHOHuEwhp248paNNhJ5vdOpTdvOUo3uUEDxhRIhRg6CxsaCQg7OFpVFspEeIk1OxlmGSaXmmoqaGs3pyaoGYhKM/q6lahaZIZmuZgMZtfbV/sX5/LWOZNNJzbf+WX4FXSF1Mp4+atm5OdU9ZiDd5e8WYZMVkpJBQZpB2nalvXpA9tnw1q2Ny043XqElhqHCjX4BuFbpNav2P1n4tTTpvrZZKkE+Ej1m0oUy5g2y6gZRsam5jU4BbTpNslIDDpKAnWKxsgJZkXUm3eFvWZq2TICp1ZU/2UYPYdcl/PnUYlMfcgZvNLIeKQ3hUQ8F9lo4+PZRoWbxsT5u1hoasVWOFWHSrapp0WHdGXXFYY5ZUXGmUh1aCw8Rw0oY5oIxF0Jh2Sk18OHSjQWSHN3ZDitRhdKybhIiYNY2aQ32MKHVfRYmxxZd0jE+Rm5F3q45RVoRSpoORyYRedVkkoIc6ki9rdYPDgT6pdmO1eVqoM1+0goK6eZCOmphgq2Gqp16zR3/7UZrGFIObM/+ze4RkS1tVrIbKf22UgpnMxaZz2TgekVwX5Xs1gXl/XoGdnTa+anO/qdiEdldkgX92Z1xnal2VXXtzkl+Tt256XJONJ6ZhW7bQhIOkVpF2dYB8oqSCxGh4djF+lVJbXTCacWK+0iyQsCWHjDBZSYdz7K9z2GFQtkIiUoVFsGiUjcyyrrxfdWhaK4phN5F3XnSpMXt3seClwHofsG5csXGIhmh8eHrFYX+JaI6Gl1Vbo2RqnltQtpRYn5Jgi6h5X5aIn42Xc2aYgXt6eI9jdYtUXq+VWn9Pa1KrnEudmlNwe16PjWiGyWiFukysw2RYn1lGy59oyk+gzItEdXl+tXbJqTR9uUOEd2ltmombo9WIn1QXhlZmlGV3fJl+T4B/d3ezdn+fjJZmimRBdHSZZKGxr8ukvihMiPqNlqNESpGMprmYoJ2JIWa0NeSlKI/UV8uTK3hFVL2EhnM4ZTBbijxMvMR7jbE2rpmgvJG/UpWMUWOmf5K5Y36qU3CoTHqdiaCSoaRobJ2dgKaTbqM9oasXs0s184RNih6Dyl/4vKLQe2iNX9OFpn+DMYeHWKhbYMKVVo15W9+piIhUfIVsll1oX5+gUo99gX+Uh4lyfz+lfoqxa4Gzp5vNeqORd0CmXGmcfXmjn9NimpJ1qb9fZIBmO3xlU5WBR4fDNYq8V6aTRzklYU3Kll26yUR8v1VUfncNgYoMyklD6/lXzMlD422MaHyko6OytMJuF4GHTsB/dF1PeFGWf1GW5q+M8FZYilRkuIXFnbRygjE2Ykqjuk+4rkaXkjBEnjtct4Rax4FwqmavazJzQUuVwWh2l1Szn1Btmo15mXGld5CvZZKsnKO8SXyIPFxMP4Tsv3DlO3THGHnDTtp2gsAJgW063MyOgoBmWY6zh2OpiyZ9iiZ7uECD51amx5N0f6BmjGeeZkyEeFNZn1ehn3Orj1GdbmNsk36ssXyyg7CGg0yRqmCBT2WFxKpjy0WEeilUinSG5EKCxV6jbFEjgVozo2yGiJu3YV1cJXJPxleLy7CxwJo3OG1ZTmt7TM+RT9SBeJxNYdOFpLltZKY2WZgxOoo/ON2aj8N6YZAvo1qOSpA6jZuYjLJvR3F/QrJKj73chIbSPJF7U186jJ6C0XdWqHF03bilq60kmqZNdXV+nJ2dhXqlT3rWg2ywfx+KcT+uSIzHpnqHel2aZJGIapeHl3V6tXtXuH8zwY08xFqD6Z/SrW04AJF4i76nfoQPoH9hjZ1OaMaAWcdWdr1zbKhEaK1Gl9Y9qct4ioCKOtVuXWddbGOvsX2mjUqVd4TMeqyBALh5g9ONsKZgobRYTY1xTKCWY6EllqV9p4pfbI+PhnZkcE9zem5xo5Ruhmq4lU9EaFMp0V87zbqKooMPwZ8csVpi0KYqvldPc2CEWk6QG7eMdtqPYaMzNbtUZcq+d6ZUcXQhnENJ0rh9pHkkY5ND1m1P/2aHkxoKpWRG83iQzrOKfpZKp2V6W16RXIrMkIqXcaKAjGNqnKmAgsB1aqOLTXGicH1qWYZ9TV5ro5aRvFORjSWVKnjdtqibels2nqOGoGyESE1WS1t1iEqenGt630Sj3nDDvGEhildJhmF3a3ZvmTp0rJRZ2lRwx2qZqDdIgHdvw3N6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iHR/e3FNjJc4yD1y4a2VyX8opXRX0iBr/0/Dwgs/OGaZ0WNhinK8d4OWIpmtfIqafIhKirpdiWpGUqN5cr2mUqWugoq6N3lxM12fSoPKg4OnpFabvHeMbZlKkmpoa5xueH2hf2SEKKJ+uoGSv6OReLU0T4dJLcpWM7EoYZWLtXREnn95xJivdWkkn4E0xIRv09BIc7E9ubFrSI1PWZyEjpavm16ibbdneH+jlKFzVG5kcUeZiX2Mhl90epR2ls+QgmSDWEqhVpq1pje1hi6piDWWcEuoeWiZKqBIe9rU3XOtGl2cO5y0Tdm9lKSairaX6D+mpDQqhn9hipqPRM9SZNyGsZ5ODaFwKNBeZ8u5sXWBRoGCcaFVf7VIem4ZcaNJnpqsYEGbmGnIuVG7mj1GgGBPeJNOuoNZu3hRbUKYdHDhpnmsfWx0hMGiJrWySf91a31Rda5dsW40nTNz23vctnCf4VLWyI+g4Bt+kzhZyHqj2Vaww1dkgmMszIc/qEiPoqaopnqTcYm/b4ykX4SHlMbDcnPILS23RZNzheWDfXhKW2R2q6ZobIVzhWmXcYadbWKGWmhrSJhM16pa8HNQoDd/qnfvjey+Szgdj39wbI8yqupSwbstrI46gWJTh4JOmXOGqj58tn2SyW1psEoAkz50uk2dfaeiOoVrcaWjg6xwhGSerIR9lXY/zGJHyXRH6HE4kjAvnFtpuFpgh5Gsq4SEe5eOZJVkWWFWUl2Ybkx/kXWPeIl4c42Hga2DcbqYdak8UsOaap6dRG+KZWG/g21/X2tkfWFyaZxukI+kvnKiN0+wHY/YRLqpkHldUCacb7Fxi6mEs4N1iOZmtmNbh0eJvVzE1B+Aymh5mZ8dhYIwanSEfMtSVKVsi69cjqF7u5ycfoh1LHyqQXx9Jkieg1PMnlqdjJubZaZ6m9m0cXG2RW+HfTmnhUd3ZFpvubGIoIacqnhjZZRzo89br10TZjyjWnrmmK6yYmZUk76RP5x9Wi9ig7jZm9VYX7pFUdKCjME1iqqkt47Ff2qrqV59uJAqY4QihLE6luhqY8Rr38B1f0Naw2O9b0csgXI/rlBxj8G6bqViW2ZgW5hca5SPlYB3LYNdVJaIO8xyW9R6PYsycZ5VvYh5nT5xqmumoCSAw5JmfGglY5g1uVaFwaKpvWo8kWdXw02S0pafw3lmjYqpeSOMbmzBlIp0NJ1bcahwcmoqmTmWo4aUhICGQJRoW7SwtoqLQyaTVWmTaGexaHmibKV4R5+HZtJ+g3dEdip0w+CGsdodEXUoXql6pfyFnuouoJAlJFhSWtOonqeYpnd/hFZdrqKClLQXX7YKgKE+tNiYrZRhgn6DeY1ciWemelxto5xstDNhrr9msc4a1sEPUGo7g/O8aMNff3tQYIZekbpTiKtNlnNCb6aVkZphgWuTxnuuakGKSJSrj813Vn86Xp1RmGtKnxmyilHmul2UdEaqnYyGeo19p5GYyUyGjiyYcG7uxMKQlwgvhTKEyo2dwW93mKNqZ9NZfHBbYVNJo2Ohiy1UgG5eilFbPL+DisCdgXxpVH5jfJaJqIyslnvBOhSGH03GUHHxalfQls2mk226aLNYI3tVSrplX4wNcWeafoKHlmSSibDsfNJmXIphSkRlfqy3iqVOc4kwX6NCcrW8gIOWFWOUTqhhNWVLiWrYiGK/WZSXLYNYQcSlq65nbJSUpEFFYwWWd2PHs4WbVHpWWb2otmuSdo5mrktYfT93VmKg2Y9hykx3b0922nq6Wl+uFJiTfeCscMZZLYiFX61ebp+xyJmrSZi4SXURUJq66JqjaUGSdkipX0yxeVhHiC9ZqLh2hp5hwXl4lBtmvn21iXNkbI2TbFawVCyTSRDZt2LfpE54SFabXp16xn8/v4FU/4R9zEVYY1DAubSdnhlBgh+DrVWitYBocoOnUaeBZqhzSbZ1UXpdlWp2k19BZndLQa9hUoutkGyHZ4utZH0noYLD8WjNiFytjzRjrFdOoXBBhaeQX+hDT+SDnZNjVGGOoHN5aU+piHfguFWWphJamDRI3mVO4y9fzswRgMVW1IqNRI5yaIMxnJFlnmk+lHNtsLiNcpUsnJYtuJVQ7XFTzhZtmjzQnJpxQWNgfKOdraNuhmJ+rVjBmy+BNm6vnHyKW2SYTIOno46YhEqwiXO4WYROLqA7sV2Q0JGYeVVRpW2HkVyBb3Eaf3CIvYt7tkCZxIPxfIBsYGCkTdJ9MWRiVHnTfG6zhKqlfxpqaBPMfXH2y3q+iEjFgp6YP6CuIm9tC4yQaMCRjZ4leNqLs5yNcVGmXnHvb3azNhFBWULh5Y7Ok1aMX49BUeWl1YCZFnqyP4Vcc6GcqqJrcYB/iaOAn6KIT3SWb8ZgiI5NqKxbX69Oh1lwt7/QcbE9RqtPW5tzd7xGZqyJam+FMzegNLazWNqDfpY5dyyAzJafvVt6QVnDc8+/R1BXXHiDtKZLtr1vzY5NnmEVYIkmyvFq1aJWnltIRFJ+qZRam13LkUU9uU5Ytldtml5RZCOWumm9jV2ROGRsRpG9rZaXxpOe/zSShyBQM2u07GizyVaHfnMhulc0eDiHZry0oJJzemBSqWSa0oKcw1VjdXGkmJFyenp2c5uWfpOcW5B0YZC0Y7WuoWypNpOGQYihbbaTVrlflI2B1lmDxSJFbn963HaUsshmoOtEmpVVDayXOJ5YkYS0sqKJh1p1j1WPikY5T3Ag9ns7/4rNqTAAvWwgv5hak80pq5lQi6xIb6dtf6FsfXyq1mbAdiqRbXd3oLJRxG8klz1c1rGTfnFaM1ubitKegGBnaGl/s2R/hmpwc3TNm22okJmxrXGXs1lka3RiQ3yEfJh/bmmxfGBye5xYzIBz14V8r2AYeoo0usNeu4dccD+WfJPddFl4LGuUbrzBPIORRv1rYpx/mb2FRptqf21evErMhRWVKmDdt3F9a0B4WXm+T5zMdq2FapRPfOuMjIN8HnaiUn+LkHqTIoRv1dSV/1+WfjwIKm1DzbSCtZgfsGk8nHlLxa1T1XI4vDU8qIhqqGGcc5+NZ5uBnX50PUSaM3i1eWezoXuChD1bbX1Zn356nVxjd3phcGdvdDyTr32Ovq9gnVMhr0dt52h/ij+lV4uBhZCvNXigkdSfqpN1bL5GY5BQVHRsee2lmPprwLFYDSmHRqjmb5bPXHfBTIxvoFSTkGhPnYVUxGuZ06F/fYgvjWpUtLh22ZNYd3ERfXYseUxoZnrFYyKqsFmozCyYmW9fX45/3GCXmqant2lfiHM7oWdLkzlQkaqnroyESIOYbr9rcGNIhWqxeGO8hoZ7dESHXF+wg1q/b5KhRVNsY3mqdXSGpEplsXzBpIAtjocvcmeAaspBnqOmn2WliYymsVZTgmRQxm1mn1pMlKSIg56Qx2ytik6mrq2IpvM4isw9SqaJnsNZmKVkanhylMR5xVJNlCpYalGHxqihmH8meoVA2qY0Y1RaWNp9kMGXb6R8foxsvomKropyX22oqIl4yECRskQ4J0dYeaZ+Obd+TK7hgq3RMad6M3+PYtCSgr9PTECKfteYkNdTc603QaZbdLPiaYecH4agTupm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RNZPQdWpeJmEL5eXV5ORU6GCVpZamZ1cyHt9jFJRoXx/cZRpO5EtQprG3KmpSatvRDNDcjG4iJGbxNqSm0pcgkZ47WqOr3qEj0+bcEGUY2autnSAljrspkGtcWnc7GB06QSCgBssSz9m84Zgznh6qFlD05NugKhkWbk6TceUrXZ4JB92OIbhcYGTlGZVpEheuax1eppcp5+BfIZtlFs/f0dv8W96vwWgqVaXdzhUdl5lnZyFZrxWeMOmZZ2iamyHoZuNbMxTb59bR+BYc71KYbuSoayPOXZgTGZdf2aJdptaaISGQYqVamrGKGOvdah4WWCMVH3BNZm/O0SDEYHgO8DidnqqOo2tUo5qm8B2nKpDTbSOcKN6hHqvzH+5dGaEaJm0c+CGfJtyKAeJV7PAjMKFXrdfZX9tmKy9h6N3YLRsgZhxJ6qGV63IqXOYU1RiZ3aed4iYbnCNT4SOO7BqU9iBioA8aoN0tb2PlZtnppyOrV6k4nzHg4dEKpOEPIF3HItxQ5Wsxn5hTF2YQ5TLiICjfKl6T9KhNLQhc8uLqrFFTYOAfKQWhn5foqRIqrBgwGxibyhTT156pk1vY4SMfICTf6GBYXWMT2OTflSyZZSdcWh9PahzfdumgYh5RH2Gfm9/q16IPm6Kb2dgRJhHQbCiOo55aIOnitaFa/9hXKlZALuZLLddUa/VoK+xTEiGXnSoTZ+FZ35mjFahsp6obpVPVHFmnapPwpBImH9ajWSGoJ+DsZ2dsrNWOaJwpIFi63aZuWAus4drpk2jnKHWlJ+tOJjiTVivTySuhlN4MYBDuVyGrI3huFdmWoaEvHpgtbd2sNo0aps/StdKhoZpiUm9Z2nmrpyukTOtpW5Q3o9GejeMZMycjb2Ed3FqiGiKyVycwTJzbYK0sHi5fYmKX8JhrWxMNYNbTaBrbH6RmGpob2Z0Y8ZMUtV2YZdUZqOOrWZjpix1jVGcs4+XfI2jk7CddLKpM76QOIqvYbiRhpRTP718U3R0bEHWZ0ra0My9vkoPgIY/oZlZgWtLiNeimuF2an95bJGBwX9seXh2NGmxZLipTCweSC3VtnTRgVp5Lj2VW2namp26VW1uJk6Rd7CHoX/JR3aeV1y0WZHTSlzZOn6pI2WJRK+sb45oPJxTRbNkTrigiKF3XVt1gn1Vm3KCioKFbTGAVF9oVVHYlo7d0Lqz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QIu7UnXDSKKobGRmVp+ekNmEfYNdTaWJil2GmCeJrm2Yn3aDV4qkTai+lJq4aUxwhGyljZmbr7GuRjR8PmdATYfAwHuik01kpTx6nDhadGppzIx2r4SFpW99zZaqdkmKYGQoeX6ezICPqhOuv1/MkVt0lY+ssEiopj6IgUVDdl1HuLWGnYWKsE93OpSPo91rhYxgZqFvXoRrfYmMnK2oorFUc69XdFGYn5BakHBbK4ZloWuMo6GzmJk4PHwylVxpuqOjhWhFe05epG14oXvmaVZoTVN8pC9bj5q/f6Vxc6B4dH9bk2h3clKClUaWzBiOyI/glK1zepO0SiZ/WI7MXcqBo65Zb1+Nr3dKkEtcWmh2ZWJUIZSPUZXXdm2pXnR5YEJ4dki0iY2yjLaSW49eT8m9d6u6KbaRQUpGcmbPlWq8cHa5TUqBXWfEKWa4ssaOtVMkqnFUln1wmSuamEnSfRq/T136l3SoPnC4U+FqjbUcbfRNxKFBnU9am4WInVh8faObgb9fX7dKKtt+OPRRjP+PUrlPbM9532xEifOumZB/NKmJfEg5ayd6k2ty0X9ppYeUjn1WWn1knVyWqoCFkmQ+TKBDjIVYd6SkdXxNQV4nmo56pLKImXV/qpWjg4FgeW1DhIWTwJGWeX2eem2PdXiBbmJ7e8N1cH5+c3jNplToY5GTSjyjRX6RRptkh+GgiZ8NbZSKfmuYoYSlyHHBt4BjRo+bmJ1epVo1k19ahlBqslmbrWRdmT5kPUGBrPGEgmtpXWCSUXOejGRxc1+6VmqB4Jt0zE1v4H5gl3EmfGBUj2aViF+6eiCIf4CV6k94xl+TwWFWV3uFpGpumaiDicRmwXVxJXaiNtfefvl8MJMwPr9dkpB/XEmWVVW1f6iwSEo2gGGTrJJleGmdVZiKf4udvKWDYVFeW219gWXGqFLIhFOna1yVio+/fIjNgyq7kyThnj26a47tfyy2PDayi3m4jWOUkEh0kj/QeC+jTDzIj1awRiJbQzXNhEi+um2xkFY4on1RnKVHX5+PSqi4aIbSpZLKhOhtjSlBqEJokINoxb9lrqV9dqJxcJ2WYXSycmZWc26BNqBznrKhnX2Xc26WkXTAVVmAK1Lhf3h2OnscwISA3I6jlDJrlna7vHhpjzWsYkaaSn64naV5dK0Wmf9Rl5oqd4OC8Xd9wxxTlG6rdp+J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j1uMf06WiFqyf3SwTXOXjp2eV6J8k3qHuqN8d7NRZ5pxN4GCQZGEkYuGQYdLRMN7Lo91WGK2WV6DjIludaCvcLWhJH+pRrF6WlQ3XWVsho07u4qAwbHgv4dbeqSHTFONNpaXbanMxKOtby+qjn3Dk6lhQKJeYY90eIahg2jFM3nkb7DHToHFlubDXbG2SPiQjjSIjz96UICFoapZcoMPc4pzzKRdZnFpYq/ToKaqJGKjSrWtUV9xTW+yQ3ufaK2fSXRpRY2Uka1pkYBiqFFUciCl6IHi/0iJ6zGveWdaoIKwaH2sQUGYSk3KoU+0olh3go+9g8taMMNGOHSTWo91f12RsoJ1l1GbgWRYe0mcv1g9YVZDwGe3fhYzZW1H/6Fo8Zs/t3Ew05V0nKx8nViEoTZQaWpSr3hXgITmkFh7I3B4o8t1j5rdhaFxRWx4jVqZtXaKumhtTYaYmI59jlZYiVZTnXtHtnhGq7iOf54njWwggM1vnrh1nHinu6HbT3apKxisXTnjnHvGrFuKfVB4dntiV3pOk9qCmLRcoqCGvKaidhh9kYTOdql5YbSGfXxXpKt+g8lcRqtsWnyLjn6TYmmeipy9sUBttVV/iXprfJOUgWice0ePpDuAfFx7vd9Um5Adf5RhlYBrn71hxZMlrYlpRmOheI5+fW+RcoZzcIZpjnWMnHazllmQhH21enukUFWhU3KIlmddc2Z1Xn9HY1uxllOrjM+ibYVMjbO0upa/fKJrrDFtoUR8imalen2ROmpvjoKIPJhGd9ZZdM6gd8C0j73GJhZ4NHLNXbCxOIGAYeqJgHFzhmmGjHCJbTF1TIORS46TgKNpdMZZe3+EiGfBdGfgWG2kKHQvWM7NL3CgRlZqdHKfjIpNb34lpKxIwttzb7NyemmsLa9lMnePQ56mTXhtcJWGhZpsdZV3pqF3isZppY5ciY1LeZhSwYZT8ly4jRknRkhn0jWSmY63ln2fJ57JgpR+gCPRZTehd3u0f3FuNWVqPoqqooB2s3152WOYlklQpl+O63528Ex0xWrIsF6oxCyP1WzdjYgVlI4uk0NwpuN4p8lGXbFMboJ+rayupZCTz3bLalrDboyYfN22VKXDGYahPDFIQkehtEVwrVN2jXSWql5nbHlmnJaiiZidiIxwt3FwkzZUqbOMfcBtuXyLb2RjpkFhiiiqhEfn8na42jGcrGxRUYeQf0iBa66xn9hryHZKYE9WpnVEhzmQRl6/oY+5bFRreHt9WWVnc32UZ3xdgGCdiFSVeWVdVV6Lb2B9llBRdzNtUpqtX3mWVHd0qLlet62zqLsvf7c4XF9Ygs+4XrNIQ24rRqWAWaKTmWCsOH2dip15b2ybf36eiXKepUF4uEfDoUWQNHPRuaa8nlekc5FUX6xagX9kk7+0nL1HeXg6cbxlpZpdZWNDjG9Fn2pRk5yRenCEgFCaYMekPq2dSeC5mH+XJlKjUzGKlBvuS0b/fZulFmp9YtzRZHqVbXytvy2DahODmVnDsK+GXpZVdOWKapZudGab0liAhDA8VmRnhOiON29PPkykkUxvk7Ffaq2EmraI6Jp2QT2bVKOAS6zEXWa+R92BU088VnJ9gnlPw5t82sIsx7YrjntVSFJ9XrtrbbGQmJ13ZRJ2h3//dnajgY69TCyaJUSwTGDqa3XLrUx5pkOXa2uBeG6oitd5e0tcX1WFg3+DukxusH11rX4zr503cxdPiHaxjz2UTXunmlR1ZnKEapF/kYVlS4WCPqYxbaCpq7J+nWORzVs4l0RNg15+dV+UM5FiV5mOJaJJn8RMypjDrG5Xk5aKh3meeZiyhLCGjnyDdJR2nU9ElDeNm5Oxqjp8eViUXnJgbXxHx0h54WTGkBswf1ZkvjN5fFiWYCWwrYvH4p23vjEqd0sxumFDfqRISMHSmampV32IQ7iJSY90dJ+vqHKSaH2meWOpmmSBf5h6z7F/4FhdvTxssYrBjLFwT4yuY9SmQJCLRn5oemlxbmfJ2GDsRVKAC4x4Rf/jlKimAIZtMIPmPKrSQbOwX2WndzSfizqwfmbCgzGXP13tXIvEKoGqQoRqKk6IOVzUm3etrKGmoJMmastqhLZ9hESW0YhrkIo37YlfkUKIpa+FiqmGYHmvWXKkbCxzdSy/g0XPrc25czjzpV6kMpesepWgVV9sdnmPdHNto2xSsJq4tpY/TYBLTb9TR4Q8YFKU0VxnsTR/n7+NqMptbICCduaTuqhRe8BmvYCRhVZ/yFxoqllzXV2zkryddYsqYsRWcoEzSq15cM+DfK9DpJYRanSEjbFPZ11r05FskVhdeGiYV0bKk5XslmyDaABTZBa9lGfI3a91qB64fC9PiT1bzX6IqL9ctb1IQ3JRVZ+FeqOshohWYWo4s3N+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dmWhZWCbPmegqEZ4njajai1eal5pmmqAVcWDfdV/paFUNnKKYqCRcIZ5jKZXlGJmpZNSfnRMf5dTm6Zpnn2hnE+MV5iwmFZpdVSUWWyYRJiaddGDW1s5mmCPWIlzgsZyY4pcZYNxUWtLep6QeYKkcE6tU4i/goyFUUhIk2eMonNkk6tlhXq0mFvIq2X2YXKYKyKfa2OXhI9PZItOOMZ6Sr3fnIXNYaF3jSgoiEN6b5GDzJ+euUhTiCw/yn5UtouTgexcfPxliNJXgi1p/2yYpzclqFBxxl+SpZFqoItPdpVYaNB9ZnhPTkvRnUXlj8F9Y0dYUoy4W366XIueUzxhV5hwk5hwiJyMpaRrj6hEcXZIUIqXXda5eM5Qr4kSn9KD/4tJgiMSTX5Tpl+WXoGOd1SPylB1vJFVsa1wurtmqbqJWkOAgFjKiUqCk4uDs0dvmn3Ekn9mP4pyhZNzh7bEmsdXVLVHXIdWj7qVeaJcV5hWNaKNLb99f7nKTrmhcWZjoWIws3JtZYuDspGdwEqxfi5mhEaXoLmjYIOhWpusg6GksZCF52lvsYAtlGlloZJ1tIVNrm2weJr/TYGNHVNsdrnDvaSFiXFhx01RlzVj7JGZ1Dh7uF+PtmaUdqHXU8VwIF2aeKDUaK+kX1WTbGquoILBSKPRV3SGQk2PXIKknH17XnqbTV3OSkXATI+xo5aFfGO5eIONm6KRb8KOaVg/l1LKmUjduITGqiR6sE5Ib29TjblYYsyzh8rEdInNL3nATCydYUmfhI99j4NmYbJvesuUdn6AN5qgWYvJTpGwpoakP6R/LLR4fPasq8lwQGaZknnBjWVwNnh5mL+iiqN9Xa+hhJ29b127lTzAkFKfJoXGpcBvjIiLldNoppBnUpiTi409n3tCmX8qjII6jcyjWqFKlK45rEVa5bGYuYYry3FgUKmJO4kpaW5zkFwmz2x/6qF9zVkpv2NixF9Xw7Q6jLNouriddaqvomyXgH5jPoF1TKeJLIGYcne8co+JlZN1bK+kUbp9bYFoMIeWPcRDP9O/rX2fR21perBPbepQ24AvOy89fs3IoaeCXrGBk82VxZKamZ0ehGAsm6Rlx4lCczqGp0zRqFN/eDPTlVh3f39qlINheKqag6unP4u1MXdyL3Bxb5y6lK6JVU16WX2UaITKjI7MZ7yCXSFsSzhzjWdIeoNtL8+oTMTGfZOcXEFdjIPSmqGtYq3TUFycVkFalXBkf1UrpFFmqLd2jIFUm5BjdktpcVqNlyerdmy0sJixcn+JprM8iacIr2JW/ad0w0VDtHidnSiJcny6oZaWLbCVasp1dFFjg0yIeleBmrepdYR7nYd6ZlxsnZN3tYBWmGyYy6LabViLT2/3hsCjKr2GY1xqk6N1erxpfZdvVqlve3ylaWiBO599ZHWkPdPBX/7WU8TEBol5QGGSc5OmLad8lq5stn7Bf3lAYJhSi8x3iqBUaISuZYfSm3V6rl1kZ5tdZJl3eM+jjmcIf1CYmIyzfXSlTIGPiLSPbK5jUXBQa3N2oU+2U1+/kYejaWF3mY+HZnx0fUOBi3KZYl5diZNV4F6Q9KZVopAyvGt6jHxlo21Wkl1M2GBRxWt0ych4ssFKXLh0TNxacMW6mOBYn5wyeEyR06m0mXIMY3Edqlpus9hze6dUcXpvZnNbfp+sjKChSGeyg41rpFa7f3BcbWjRcbq+U2tCg7B6k3dJa6pSj3pEcT94iE+Cvm1+oH8hiIF46F6TQaZnHqxcPte9ncZ9Rl2ifMVGcelqnXhaaiFfxmvVgDmDOW3Lrp6ygWR2qZ+YkLWnIpupDGOnRXnpMWOwdOi1ZzhNWT+6umLCmqKZaF1YjYugaJ+anHWstoeMf6V91oCxaJGNf0pOY12eg5Wuh02TaCqNYSd7aIhgz+Vto6hkpp5fsKFwdjx2j3anXWF4ym6C21OV71icxUNmQlvHs5iGk2JXc5g46YUitTpl64i0rS5kW2PAmXGFVWS2W5STomZyhHKOm7OEhMJraLh6cGl9qW9jnWA9lo1A3Fxn8GFWzg+Kf4H/koKfKwhfeEOtrXZyr2+AjKMmWamAkJ2MXGmNcYi4nZmrbXe0JrirDFRBXHD/SIPmaI/GS0xcd5S/kaCuUWaBS5p1mdemksGHLV2BVliLmUiKhVZmn2iXeaqKhadYcKM6daRJlq2lZYBvTKt8aKxXWnlGlHGtpnagg51/doC0XqBgIaFEfsCEnXGBjyy8bEf6r0iXdRecl1ZZsHY4oGNKiLN4n4dmo4lfplBvw8F5fMRRkoh6HEOMJ7SBZMvnc5XINliTV2FrdJi2sWWrQTZuNWqteojDxoyef1qFhnZTaY6nXGPDOJqDHiyjUkD0RlTTnFOja39OgMajNZFZVoqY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XG+tbF+tPoeidY+ETktaXE/If0i/l/F3czoAn1Gjn2uqhrNkW29YXI99xmBWqWx+z4GMqFgvT55Rn9h+iI0sq2Z7xJmAbKFxRngrU3SWQ3lpkUaUjn++kWhZT1BRZ9RfQbe9cKd8SYY6iqB3tr8xrp19tm+ynA+SyE+0smZSjG2AjDmNeH46Vn2BlJx6opeKsl/an0eXIWPWnKq8chNUdCyVeEOTu91hiF10mV2OYYiefHmZVoFokqCxfIOjSltsTDiyljOekYJ75hh+0o6Mu5FKnGB9d4lwg2l4V1lmhnhbv2Zzu4KDgV5Vl5p4kZtZWbSvnPCRfoRzQFuJjIg/rICkxpXFglawgyB3jC+kg4283FGNv2i8iZcvTZRBQ8aDN4uEgVLSvXC3m4CGfFwten5vqpBiU3pVOLMPZ7K/63ubZnRzinZqdot7PmeCf6pfinRaa2+cf1q2ar6hTUwqemTjhJLoYcaQM1BRWJ2jdJhpf4hvnMgUX9pNlohMIFmJRORKfOmGp7dOEDRzOqidWIyomFt5sXNr2U7KgyszHm5gvMaciJSoWoCUSoWnj6mMmK+efPFCc6U3WHGTs6+IcYFZg1t2mXKeqGSjbkqOc3W+2l+91122tohqOZK1iKN5lEzNgmNHeFM7vExTwX1PiTZSOm15skWmhKqVo7p2hZR1P3RrVKZ9VLB1nbRDhqN4udGrmsItTX43U3eLfL+/YZl/Vl56ip+dqH2PcXZ3o6WaWhqoO63RdeGNg5BQUbRkmPBmXv9PaH1LD5uPT6bDd4amlIeLdGqRc7OUi9rOi4LtDZGoJ1xvZLWIsrQ0VH5ucHxojy2JlVh+xlmLmlpjpUNNp0FKnLyFbqaLmoWzdYa9WCuVR1qddIFzeoIyyY1F89GnhrBmZH/KLVeYLmK3PJuTY5NLVs2FWYGbnkzbkG/nuVadpQvbqDBNmIFV1YhZtbBRrKBTg3VvqI1e3lhupTBEuE2Bv455kpNab55cfG7BZJW5RkRMlWN9j31BrqiWq5hqgGY1LpQ2vchrxWS9lgpqjTSilld5LJiqjsj1rIPjgXKoyTqge3UpTFlBoLlEp6NDpHhA5I1DxZxO5IdAsU5EiJeHh1JYWY2KbZx2gm5KbpR4gMBfaq5qbXleUpZNZqm9W55mSrI9jNdCsJQ2nFwvukoygaZOXZ9oamOstISidZSnUmdMf3vG53vAk3pumTyBqlasf5bdihCEZm/dlMK0fZG3Hk+6KYq7RceWbKVMQz12Z5pia3V+eHpkepx5a3yHml3GfJDYfXGSWUajkn6Gf2ljP2FXGNOFNOTkNLe0HXGcSmuPRpOYtopwYmR9ZG/NhVW5hpK9nYeugjZwW0lmvIta1oxVz5xLqIVZl4WScmxkb2NWimWs1mizg26baWZBdouoyGGngTN6jTSKjzCvdUvXmKS1VYFKmdlxp6o9L3FaWqEPa3DUpIndj3SliDijrWx/ZouHep2tYmRUX1ucMXqNnc1giJiNkbN1ja93lKhs042ib4sddYg4oHNBveWkmdZidrSOOrFpaUJWcC2Hj3d05s2QzIxrl4ZBtKZpbCmLZ2t9XUixRIuzmsh7cJFbbM66spjKdGGTvAZysAuDj4DB30O+oJOxb99HbaZHRHtUgbRoq5hUnZI9kUN7s9+dnNEkYaMjQ8NSceVBe3q/UYueiqOtip1jm8tjyqddKkOVReDCfvOvhsmPah+E0XbweH+FRp3ZhLG+hQo2pSF/X0OErGudZbRoZNVToaYfm4N+/6xUkmMP2XNOrA+ZqHivqEJ3qm+aq7SehYo9nKlRo348daN+mKF8YnCcdH/ElqKtk3pPgLs9q6cqhmprxO90l9h2o4O1WniMnUyheWR9XHeY2Z577z1ftDBCT0yOrZGvd0CKdiqtV2K9oKh6XC05fDvSYFPcscGciBJ1lzClr0vCfKF7KpKcWN6/iLWMOoqBcIOxZpGKAIuAnJ6TvZmXvKdjUYWQPf+iP3QSgn2mXZZ7jIVYj5F7f5WUgnGvdJCGg2yceY+TQZKhq6Oo0ltioWc1rlNdgIlwZ6Y0fJmQmXCAl1dVvWyTdGAqSow32K2A6ntoly8/R4mFunmOiXTRg3ODUYaNkY5mjXhYioFYq1tOgahYg3W0pT2kGmu8mGyIY25sUKChrI+WYoOYcYaicp+5Y7HKSViYSW9Pda+QfH5iVnFSbZZGUIWJ5oV7UVOmO6lykLuGlJ9EkXJ+1c/vw781knpgWlV1g4dacWuaepmsgdO0bHh0Wp95Va5hfG6CmVyMsSlBU3M2/2SR/4qmskUsO2J8eHihOJ8pV62qu4R6dVZZnIOAr35YroleYzuAUOSQavtzmsw7LY56d3qGXn1WhoI1o5dVtI9IiEyQqlHNeFyiQBp2iS3NlEW5kTqcSFdjbXmIbZJUo3pOsLasoqhCj6JPX3phdbxakqxWgZgzlnxczoFcwzRd30yX32qlyI18c6shj7czZFtpgNRlo7eZln6nPGarTHhwbpuDWI9Rb1RagKZ6a41d1IFKaTN1aYR4mlGdVkaWkGNhanOWWIFqZnZId09Rc8WcXrR4Y7FmcahqnaijeKVRhKZTbHhjhabYg46fLIO2hJCZlW9xbJuHd2ugZX2rcWhhhXqkWHeqO52EDmqeNYjfjXaiOkOYGqqHPeSTRo44PvllfZF5jVKJlnGLlaCYc3dbon2IfJyAak1jWqS8cLhXQG0acjc4ov2upd0htoEOabQ0uZVeoy9dn0GDnlpXXpyQj6+E04plQhSfTpPhW4K9p6muiDWbjlW2YWuIRHOajWuGgH90fpiqwWDBRmG/PUjKT2mKS5RMv9OOzJEhd2dajFGQe3+KX1N7UUmFSnZnmcSIcLZfd7xYeXYxkpNK2K1MwndxdKXAo52WrjpNY1Ocq4LapxaRkEyLkolTcWZKZrKQYOVTauhkasU1M8mEcJRGn1TItF7hn0N7hE2ygJFYyatGWlRuVbLDipSBjHdXiuiao3FMqD95gkKYrW+thUyXckfBmFbqg3esTEEhZ4ecw2WDg56oqJxWY65ftHx0dj+Unj26fAytdmLk6Jirri6GcGRFb1hSuLx6vJpWkXtIe35llIVym3pdsVx/2JiaWoGgIbyiZPiGi5kqcjRB4ruDuYYViIU7nH1dsopFnktfuIh/jYiJX3Z/oW97PHRXju5nhXtGdk+cn3exvYqYrj9cdUyT0lrLmV1+c0XVb2+MOZOGgbOJcJNzk6NzyLRcVXVoYLk/hrWBtothiUBLw3RTvk+BppnEhrigWWpuWqFWLqEYjMRCtIldaiZ8XG6tmamSTXaabJ3KQ4jAeuqIlEE/lF2Tk16yZ8ptNq8rifymjbFyQ25fnbORs8FWm7NbcXGIqWeTgDSrkXXshmLOPSatSGDJrJ6vtE21sYYeprlP6r1kej2WsJOmZoFdrYV5pL1buVw2pEGJlHDH02S8wg15hhSDj0nHkoeYMEaxR2yojIRurYWgs25aflJ/N1Sxj+F9aaGcc+REmq4LWlxFqMGho3B1aV2XhIqcdpKso7ODWnV7RcCSV4pxVIpqmJQ0a4GJaaKpdGmBJZBrk7R4h1p0Zi+vKnjQkWyLSYGgctFonbgkU7yHivcym95Tz4xEZGJFs3qqdzpaZHd3xo1eqKs6dbqEuYOuZIRzj5xndtpfdIxbREJpfZjvqoGYWlyigXuig0PVXUJtXE1mvspTo5NSbaZ+dLM8bFaGh4yYg0+UYWumxnaMvVaPc2UqkF03pTZjn8bTYKU+nGw4R3x/TNKGRriYg4lxlHmS2IR7oXeGUqHhX5rCRCgklld481c4sXRApNpjocRKuHJPXC9pi6fOhoybkYG1TZl1PKudhfiDgI1ANKRcgrPfcI9jNHtVpn10ymq6qjOII2fWeFyyJ23KgLmtUnZtf9OTuHkvumI9v3FPuIhtunJ6vDlFyWRethyfjtG6bt1uG6RyFYxlNtqEW/+ejatlH096Z7HOl7Gmi5iiPqiMSoxlVbRmlIwiiF9NwMSad41CQ3VfV7dyTYE7UGGUgnxttjyOtXRwh1tvY3CaqXOJmzmprSvAXFb/oYyXXxKZcVNvc0pEvlKJtIhRklFRhYprzXNZyrSEnb0lQ5c8XGyAhG+pcyJ4hkN36VSjxpbUvJl2Y6+3jYOOrWKfsohNaqRdXJWST8yvcNStHrWVQ49ndX8pjZSY/5maZkhybGSee26WloWOVbCTK61AYdTNsZSkL46NVqM/dNq+33y3FH27Mq6aVv+JU8BAEpFNU5+4WnDDWm27hNKPd4JIg756k21ueGiGsWMyqEFumn+Vy2dotoK4jZgiYY4jhLhon6Q0k1tgWlVtcmdyRWRslULrsmbskY25XTl2gn3HW4rMol6ssnh6g8A2arw/b7tmcB5hfWbArJjUapqGRFOeWY5rmGUjx4h//Y9ylDtxqkfmqziofmGcmLWElKOFT5mUaYdKa5Bzi3pUWCpuUnnKbkmPSXpp35qG3sFmeM8qrYxYWWltkmligzShbX7FwcKkmVhDd4aDKZGdYteGV5UtYb7atp3jLGa9OlxhUKrGfKenOBtnOTvvUzvscZHigoCmPoqIWfFwlbclX0aCvq6NpW10maGswXxl0yqZoiZlv36pgGOeJliWimvTmomoWI18LFZRcGfKqW2guICWvnMsvYtQbZpzto114HRsmWFGhIiFdm9fUoRvfoyoxpiQcZ9cdUSbmzOhooiofGqtLXPmhZStQZR0lGGQtGiPfk9jXIGHsHOCmm3IrWlkdIdvgpmbbJ2YkZySxrOILBadGYuPN5nDqKeBpJBp0X55n35boWiXkVGKmUFxsDWDXXmdjlKoS6N1XtS0loOcCKidGG94R4GscqVcv5xk5HhLwVBUVn6fxIFtupaIrcE8SYRPhPNzyJMfem0XWGUku8E7yalkwmRcQVmRWM6RJYpTdaG+rnuGeK2flKtceMlvR4t6KqN3QnI9T2SWpJhkhUR0bJrmjIyYLp2RVJqNR8ZTmf99x8lDJjRFcpjmemiuW1a6qt+pqWZzhpFdPLFyZnGlaGlynk5hUVI4enp5RP9vjf+chNF2pYidgKWanrB/KJN+kpqSzLBhdMkwjHpPTDZleGzHiS+4VnLQmoVuV0QicHOIuXBkinqcgnSMcVHDz3Lrpaaliy+0m21Ej4MujGlxf7QtkoCOyZWVTlerMrzkgvJ8LIUsAqRNLeGLP8SvebF2YZydlG1LsVldOXReecicTmBzbyzdbXjg3sqnvwpmtieEk0jGwnqAjj05gV1xoIB3kGxUdqZek7NyfLRgiHpmwIGKeWGoYYr/pYKgmwyTakqRX4m1uqeDpU6knmczdJItk2xqhZ+IqF6KjY2UXhiEKYvHVKWvoZNzmphfzYdKbn5WeoOLl6pgooTIqJK4TZ76RoKkNySUWmqHpZFCvD9tx4WYpUp9s2HDcVmnMo9/SNushcZ3f5WG2UwokyV9tTzVtot3elyFWp1BjJwXiFNeqsGFpnxmbGeCg09/gW2wmGV6g3p3kZSLf49gfY6vn5DIdpp2f2eMWKFYmmJBUR1zWJzKnG2WdnF6XlmPOMBAV96DxI08M4eAZtFPnruv5nCvPnKlVH6TTqzBRI+5aeGUiGxIbppNg5M4XIGLYsxYXq54lHBVe8ZVpn+nZFSmiGHhWIF+FX6Pcd6mmLRRT319kmY+lynDw337hpi8M2uHX9p9H3kuR5lBgY9Wo0ZvynxnpqKggqrgiKmXkoGmQaqVRmEEkA==",
  };
}
namespace RetroCrt {
  export const studio = {
    parameters: {
      housingWidth: 12,
      outerRadius: 22,
      bevelWidth: 24,
      bevelDepth: 19,
      innerRadius: 11,
      contactWidth: 2.5,
      housingColor: "#303135",
      bevelColor: "#292a30",
      housingRoughness: 0.74,
      bevelRoughness: 0.43,
      grainAmount: 0.62,
      grainScale: 0.75,
      lightAngle: 334,
      lightElevation: 34,
      lightStrength: 1.18,
      wallTransition: 0.11,
      edgeSheen: 1.32,
    },
    glass: {
      enabled: true,
      highlight: true,
      parameters: {
        lipWidth: 6.5,
        edgeProfile: 0.52,
        contactStrength: 0.47,
        highlightStrength: 0.92,
      },
    },
    reflection: {
      specular: true,
      diffuse: true,
      parameters: {
        specularStrength: 0.56,
        diffuseStrength: 0.6,
        sampleDepth: 0.1,
        clarity: 0.56,
        distanceDecay: 0.96,
        diffuseBlur: 0.68,
      },
    },
    environment: {
      enabled: false,
      style: "window",
      parameters: {
        environmentStrength: 0.23,
        environmentX: 0.79,
        environmentY: 0.2,
        environmentSoftness: 0.53,
      },
    },
  } as const;
}
