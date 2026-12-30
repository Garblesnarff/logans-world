import * as T from "three";

export function surface(stone) {
  const pages = new T.DataTexture(
    stone.pages,
    256,
    16,
    T.RedIntegerFormat,
    T.UnsignedShortType,
  );
  const atlas = new T.DataTexture(
    stone.words,
    256,
    512,
    T.RGBAIntegerFormat,
    T.UnsignedIntType,
  );
  pages.needsUpdate = atlas.needsUpdate = true;
  const material = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    uniforms: { pages: { value: pages }, atlas: { value: atlas } },
    vertexShader: `
 out vec3 startPoint,dir,face;
 void main(){
 startPoint=position*1000.+256.;
 dir=position-(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
 face=normal;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `
 precision highp usampler2D;
 uniform usampler2D atlas,pages;
 uniform mat4 projectionMatrix,modelViewMatrix;
 in vec3 startPoint,dir,face;
 out vec4 result;
 bool solid(ivec3 p){
 int page=int(texelFetch(pages,ivec2((p.x>>5)+16*(p.y>>5),p.z>>5),0).r);
 if(page==0)return true;
 int word=(p.y&31)+32*(p.z&31);
 uint bits=texelFetch(atlas,ivec2(word>>2,page-1),0)[word&3];
 return (bits & (1u<<uint(p.x&31)))==0u;
 }
 void main(){
 vec3 v=normalize(dir),n=face;
 vec3 a=clamp(startPoint+v*.001,vec3(.0001),vec3(511.9999));
 ivec3 p=ivec3(a),s=ivec3(sign(v));
 vec3 delta=1./max(abs(v),vec3(1e-7));
 vec3 edge=mix(fract(a),1.-fract(a),step(vec3(0.),v))*delta;
 float travel=0.;
 for(int k=0;k<1536;k++){
 if(solid(p)){
 vec3 q=vec3(p)+.5;
 vec2 uv=abs(n.z)>.5?q.xy:(abs(n.x)>.5?q.zy:q.xz);
 float border=min(min(uv.x,uv.y),512.-max(uv.x,uv.y));
 vec2 d=abs(uv-256.);
 float diamond=d.x+d.y;
 bool rim=(border>18.&&border<30.)||(border>38.&&border<42.);
 bool rune=abs(diamond-147.)<9.||abs(diamond-117.)<3.||diamond<42.||(d.x<6.&&d.y<84.)||(d.y<6.&&d.x<84.);
 float grain=fract(sin(dot(floor(q/16.),vec3(11.7,42.2,19.1)))*431.3);
 bool opened=travel>.005;
 vec3 base=opened?vec3(.55,.95,.86):rim||rune?vec3(1.,.61,.16):mix(vec3(.035,.10,.16),vec3(.1,.24,.30),grain);
 if(opened)base*=(.6+.4*grain)*(.07+.93*exp(-travel*.055));
 vec3 normalWorld=normalize(mat3(inverse(viewMatrix))*mat3(modelViewMatrix)*n);
 float light=.42+.78*max(dot(normalWorld,normalize(vec3(.3,.8,.65))),0.);
 result=vec4(base*light,1.);
 vec4 clip=projectionMatrix*modelViewMatrix*vec4((a+travel*v-256.)*.001,1.);
 gl_FragDepth=.5*(clip.z/clip.w)+.5;
 result=linearToOutputTexel(result);
 return;
 }
 int i=edge.x<edge.y?(edge.x<edge.z?0:2):(edge.y<edge.z?1:2);
 travel=edge[i];edge[i]+=delta[i];p[i]+=s[i];n=vec3(0.);n[i]=-float(s[i]);
 if(p[i]<0||p[i]>=512)discard;
 }
 discard;
 }`,
  });
  const mesh = new T.Mesh(new T.BoxGeometry(0.512, 0.512, 0.512), material);
  return {
    mesh,
    upload(rows) {
      pages.needsUpdate = true;
      for (const row of rows) atlas.addUpdateRange(row * 1024, 1024);
      if (rows.size) atlas.needsUpdate = true;
    },
  };
}
