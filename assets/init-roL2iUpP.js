import{$ as e,At as t,B as n,Bt as r,Ft as i,G as a,It as o,Lt as s,N as c,Pt as l,R as u,Rt as d,T as f,U as p,V as m,Vt as h,W as g,Xt as _,Z as v,Zt as y,_ as b,_t as x,at as S,d as C,dt as w,ht as T,i as E,k as ee,kt as D,l as te,lt as ne,mt as re,nt as ie,pt as O,q as ae,r as oe,rt as se,st as k,ut as ce,zt as le}from"./toneMappingBits-CYkyIOOe.js";import{H as A,J as ue,K as j,U as de,a as et,gt as tt,ht as M,l as nt,o as N,st as rt,u as it}from"./Geometry-BKSgtL0Q.js";import{r as at}from"./RenderTarget-Dp1-ZGMZ.js";import{$ as ot,A as st,B as ct,C as lt,D as P,F as ut,G as dt,I as en,J as tn,K as nn,L as rn,M as an,N as on,O as sn,P as cn,Q as ln,R as F,U as un,V as dn,W as er,Y as tr,_ as nr,a as rr,b as ir,c as ar,d as or,et as sr,f as cr,g as lr,h as ur,i as dr,j as ei,k as ti,m as ni,n as ri,o as ii,p as ai,q as oi,r as si,s as ci,t as li,tt as ui,u as di,v as ea,y as ta,z as na}from"./View3DGlobalData-zex-8j33.js";var ra=1,ia=0xffffffff,aa=class{data;_source;_texture;_capacity=0;constructor(e=256){this.ensureCapacity(e)}get texture(){return this._texture}get capacity(){return this._capacity}ensureCapacity(e){if(e<=this._capacity)return;let t=Math.max(256,this._capacity);for(;t<e;)t*=2;this._capacity=t;let n=Math.min(t,ae),r=Math.ceil(t/n);this.data=new Uint32Array(n*r*ra).fill(ia),this._source?(this._source.resource=this.data,(this._source.width!==n||this._source.height!==r)&&this._source.resize(n,r)):(this._source=new ue({resource:this.data,width:n,height:r,format:`r32uint`,scaleMode:`nearest`,alphaMode:`no-premultiply-alpha`,label:`InstanceIndex`}),this._texture=new j({source:this._source}))}upload(t,n){t<n&&e(this._source,t,n)}unload(){this._source?.unload()}destroy(){this._texture&&(this._texture.destroy(!0),this._texture=null,this._source=null,this.data=null)}},oa=6,sa=[`x`,`y`,`z`,`w`],I=e=>({texel:e>>2,component:sa[e&3]}),ca=I(16),la=I(18),ua=I(20),da=I(17);function eo(e){return{name:e?`instanceFetchMaterial`:`instanceFetch`,bindings:{global:{uMeshStoreTexture:`texture_2d<u32>`,uRenderInstanceTexture:`texture_2d<u32>`,batchTransform:{uBatchWorldMatrix:`mat4x4<f32>`}}},gl:{vertex:{header:`
      uniform int uInstanceBase;

      uvec4 fetchStoreTexel(int texel) {
        return texelFetch(uMeshStoreTexture, ${v(`texel`)}, 0);
      }
      `,input:`
      int instanceSlot = uInstanceBase + gl_InstanceID;
      uvec4 renderInstance = texelFetch(uRenderInstanceTexture, ${v(`instanceSlot`)}, 0);

      int storeTexel = int(renderInstance.x) * ${oa};

      modelMatrix = uBatchWorldMatrix * mat4(
        uintBitsToFloat(fetchStoreTexel(storeTexel)),
        uintBitsToFloat(fetchStoreTexel(storeTexel + 1)),
        uintBitsToFloat(fetchStoreTexel(storeTexel + 2)),
        uintBitsToFloat(fetchStoreTexel(storeTexel + 3)));

      uvec4 indexLanes = fetchStoreTexel(storeTexel + ${ca.texel});
      float bonePitIndex = float(indexLanes.${ca.component});
      vec2 morphData = vec2(
        float(fetchStoreTexel(storeTexel + ${ua.texel}).${ua.component}),
        float(int(indexLanes.${la.component})));
      ${e?`vMaterialIndex = indexLanes.${da.component};`:``}
      `}}}}var to=eo(!1),no=eo(!0);function ro(e,t){let n=Object.create(null),r=h(t);for(let{name:e}of r)n[e]={resources:Object.create(null),storages:Object.create(null),uniformBuffers:Object.create(null),uniformGroups:Object.create(null)};for(let t of e)if(t.bindings)for(let[e,r]of Object.entries(t.bindings)){let t=n[e];if(t)for(let{name:n,spec:i,uniformGroup:a}of ce(r,e)){let e=w(i);ne.has(e)?t.resources[n]=!0:re(e)?t.storages[n]=!0:T(e)?t.uniformBuffers[n]=!0:t.uniformGroups[a]=!0}}let i={};return r.forEach(({name:e},t)=>{let r=n[e],a={},o=0;r.uniformGroups[e]&&(a[o++]=e);for(let e in r.resources)a[o++]=e;for(let e in r.storages)a[o++]=e;for(let e in r.uniformBuffers)a[o++]=e;for(let t in r.uniformGroups)t!==e&&(a[o++]=t);i[t]=a}),i}var L={name:`globalGl`,structs:{Light:lt,ShadowData:P},bindings:{global:{uGlobalLightParams:`vec4<f32>`,uTime:`f32`,uFogColor:`vec3<f32>`,uDisplayExposure:`f32`,uFogParams:`vec3<f32>`,uExposure:`f32`,uHemisphereSky:`vec3<f32>`,uHemisphereGround:`vec3<f32>`,uHemisphereUp:`vec3<f32>`,uEnvironmentMaxMipLevel:`f32`,uLightData:`array<vec4<f32>, 128>`,uShadowData:`array<vec4<f32>, 96>`,uEnvironmentTexture:`texture_cube<f32>`,uBrdfLutTexture:`texture_2d<f32>`,uMaterialStorage:`texture_2d<u32>`,uShadowMap:`texture_depth_2d_array`,uBonePitTexture:`texture_2d<f32>`,uOpaqueDepthTexture:`texture_2d<f32>`,uOpaqueColorTexture:`texture_2d<f32>`,uMorphTexture:`texture_2d<f32>`,uGeometryTexture:`texture_2d<u32>`}},gl:{header:`
const float LIGHT_DIRECTIONAL = 0.0;
const float LIGHT_POINT = 1.0;
const float LIGHT_SPOT = 2.0;
`}};function R(e,t){let n=e._gpuData[t.uid];if(!n){let r=oi(e._lightDataList.data,e._shadowDataList.data,{uEnvironmentMaxMipLevel:{value:0,type:`f32`}}),i=new nt({global:r,uEnvironmentTexture:ie.source,uBrdfLutTexture:j.EMPTY.source,uMaterialStorage:k.source,uShadowMap:se.source,uBonePitTexture:j.EMPTY.source,uOpaqueDepthTexture:j.EMPTY.source,uOpaqueColorTexture:j.EMPTY.source,uMorphTexture:j.EMPTY.source,uGeometryTexture:k.source,uMeshStoreTexture:k.source,uRenderInstanceTexture:k.source,batchTransform:t.material3d.batcher.batchTransform,uInstanceStoreTexture:k.source});n=new li(r,i,{opaqueColor:{group:i,slot:`uOpaqueColorTexture`},opaqueDepth:{group:i,slot:`uOpaqueDepthTexture`},shadowMap:{group:i,slot:`uShadowMap`}}),e._gpuData[t.uid]=n}return n}var io=class{static extension={type:[M.WebGLSystem],name:`lighting3d`};_renderer;constructor(e){this._renderer=e}update(e,t){let n=e.passByBit[D.SHADOW];n?.beginFrame(e);let r=R(e,this._renderer).globalUniformGroup.uniforms,i=r.uGlobalLightParams;i[0]=0,i[1]=0,i[2]=0;let a=e.environment;a!==null&&!(a instanceof y)&&E(a,r.uHemisphereSky,r.uHemisphereGround,r.uHemisphereUp);let o=e._lightDataList;o.reset();for(let r=0;r<t.length;r++){let a=t[r];a._worldVisible&&(a.type===`ambient`?u(i,0,a.color,a.intensity):o.count>=32||(n?.prepareShadow(a,e),o.add(a)))}i[3]=o.count}};function ao(e){let t=e?` * 2`:``;return{name:e?`morphTargetNormalGl`:`morphTargetGl`,bindings:{global:{uMorphTexture:`texture_2d<f32>`,uGeometryTexture:`texture_2d<u32>`}},gl:{vertex:{header:`
        vec4 fetchMorphTexel(int texel) {
          return texelFetch(uMorphTexture, ${v(`texel`)}, 0);
        }

        float fetchMorphWeight(int index) {
          return fetchMorphTexel(index >> 2)[index & 3];
        }

        uvec4 fetchGeometryMorphFacts(int geometryIndex) {
          int texel = geometryIndex * 2 + 1;
          return texelFetch(uGeometryTexture, ${v(`texel`)}, 0);
        }
      `,input:`
        if (morphData.x != 0.0) {
          uvec4 morphFacts = fetchGeometryMorphFacts(int(morphData.y));
          int morphTargetCount = int(morphFacts.y);
          int vidLocal = gl_VertexID - int(morphFacts.z);
          int morphDeltaTexel = int(morphFacts.x) / 4 + vidLocal * morphTargetCount${t};
          int morphWeightIndex = int(morphData.x);
          vec3 morphedPosition = position.xyz;${e?`
          vec3 morphedNormal = normal;`:``}
          for (int morphIndex = 0; morphIndex < morphTargetCount; morphIndex++) {
            float morphWeight = fetchMorphWeight(morphWeightIndex + morphIndex);
            if (morphWeight != 0.0) {
              morphedPosition += fetchMorphTexel(morphDeltaTexel + morphIndex${t}).xyz * morphWeight;${e?`
              morphedNormal += fetchMorphTexel(morphDeltaTexel + morphIndex * 2 + 1).xyz * morphWeight;`:``}
            }
          }
          position = vec4(morphedPosition, position.w);${e?`
          normal = normalize(morphedNormal);`:``}
        }
      `}}}}var oo=ao(!1),so=ao(!0);function z(e){return Number.isInteger(e)?`${e}.0`:`${e}`}function co(e){let t=e.some(([e,t])=>e!==0||t!==0),n=([e,t])=>e===0&&t===0?`uv`:`uv + vec2(${z(e)}, ${z(t)}) * texelSize`,r=[`      float currentDepth = depth - params.x;`];if(t&&r.push(`      float texelSize = 1.0 / params.z;`),r.push(`      float fl = float(layer);`,``),e.length===1)r.push(`      return texture(uShadowMap, vec4(${n(e[0])}, fl, currentDepth));`);else{let t=e.map(e=>`        texture(uShadowMap, vec4(${n(e)}, fl, currentDepth))`).join(` +
`);r.push(`      float shadow =
${t};`,``,`      return shadow / ${z(e.length)};`)}return r.join(`
`)}function B(e){return{name:`shadowGl:${e}`,structs:{ShadowData:P},bindings:{global:{uShadowMap:`texture_depth_2d_array`,uShadowData:`array<vec4<f32>, 96>`}},gl:{header:`

    ShadowData getShadowData(int index) {
      int offset = index * 6;
      ShadowData sd;
      sd.lightSpaceMatrix = mat4(
        uShadowData[offset + 0],
        uShadowData[offset + 1],
        uShadowData[offset + 2],
        uShadowData[offset + 3]
      );
      sd.shadowParams = uShadowData[offset + 4];
      sd.cascadeSplits = uShadowData[offset + 5];
      return sd;
    }

    float sampleShadowLayer(int layer, mat4 lightSpaceMatrix, vec3 worldPos, vec3 normal, vec3 params, float NdotL) {
      vec3 biasedPos = worldPos + normal * (params.y * (1.0 - NdotL));
      vec4 lightSpacePos = lightSpaceMatrix * vec4(biasedPos, 1.0);
      vec3 projPos = lightSpacePos.xyz / lightSpacePos.w;

      vec2 uv = projPos.xy * 0.5 + 0.5;
      float depth = projPos.z * 0.5 + 0.5;

      vec3 uvd = vec3(uv, depth);
      if (any(notEqual(clamp(uvd, 0.0, 1.0), uvd))) {
        return 1.0;
      }

${co(ir[e])}
    }

    float calculateShadow(
      Light light,
      vec3 worldPos,
      vec3 normal,
      float NdotL
    ) {
      int baseIndex = int(light.shadowDataIndex);

      if (baseIndex == -1) {
        return 1.0;
      }

      ShadowData base = getShadowData(baseIndex);
      int last = int(base.shadowParams.w) - 1;

      if (last < 1) {
        return sampleShadowLayer(baseIndex, base.lightSpaceMatrix, worldPos, normal, base.shadowParams.xyz, NdotL);
      }

      float viewDepth = -(uViewMatrix * vec4(worldPos, 1.0)).z;
      vec3 splits = base.cascadeSplits.xyz;

      vec3 crossed = step(splits, vec3(viewDepth));
      int cascadeIndex = int(min(dot(crossed, vec3(1.0)), float(last)));

      int idx = baseIndex + cascadeIndex;
      ShadowData sd = getShadowData(idx);
      float shadow = sampleShadowLayer(idx, sd.lightSpaceMatrix, worldPos, normal, sd.shadowParams.xyz, NdotL);

      if (cascadeIndex == last) {
        return shadow;
      }

      vec3 hot = vec3(float(cascadeIndex == 0), float(cascadeIndex == 1), float(cascadeIndex == 2));
      float splitFar = dot(splits, hot);
      float splitNear = dot(splits, vec3(hot.y, hot.z, 0.0));

      float band = max((splitFar - splitNear) * ${z(tn)}, 1e-4);
      float blend = clamp((viewDepth - splitFar + band) / band, 0.0, 1.0);

      if (blend <= 0.0) {
        return shadow;
      }

      ShadowData nd = getShadowData(idx + 1);
      float next = sampleShadowLayer(idx + 1, nd.lightSpaceMatrix, worldPos, normal, nd.shadowParams.xyz, NdotL);

      return mix(shadow, next, blend);
    }
  `}}}var lo={hard:B(`hard`),pcf:B(`pcf`),"pcf-high":B(`pcf-high`)},V={name:`skinningGl`,attributes:{aJoints:`uint8x4`,aWeights:`float32x4`},bindings:{global:{uBonePitTexture:`texture_2d<f32>`}},gl:{vertex:{header:`
        void getBoneRows(uint jointIndex, uint bonePitIndex, out vec4 r0, out vec4 r1, out vec4 r2) {
          int baseTexel = int(bonePitIndex + jointIndex) * 3;

          r0 = texelFetch(uBonePitTexture, ${v(`baseTexel`)}, 0);
          r1 = texelFetch(uBonePitTexture, ${v(`baseTexel + 1`)}, 0);
          r2 = texelFetch(uBonePitTexture, ${v(`baseTexel + 2`)}, 0);
        }
      `,input:`
        vec4 skinRow0, skinRow1, skinRow2;
        vec4 b0, b1, b2;

        getBoneRows(uint(aJoints.x), uint(bonePitIndex), b0, b1, b2);
        skinRow0 = b0 * aWeights.x;
        skinRow1 = b1 * aWeights.x;
        skinRow2 = b2 * aWeights.x;

        getBoneRows(uint(aJoints.y), uint(bonePitIndex), b0, b1, b2);
        skinRow0 += b0 * aWeights.y;
        skinRow1 += b1 * aWeights.y;
        skinRow2 += b2 * aWeights.y;

        getBoneRows(uint(aJoints.z), uint(bonePitIndex), b0, b1, b2);
        skinRow0 += b0 * aWeights.z;
        skinRow1 += b1 * aWeights.z;
        skinRow2 += b2 * aWeights.z;

        getBoneRows(uint(aJoints.w), uint(bonePitIndex), b0, b1, b2);
        skinRow0 += b0 * aWeights.w;
        skinRow1 += b1 * aWeights.w;
        skinRow2 += b2 * aWeights.w;

        position = vec4(dot(skinRow0, position), dot(skinRow1, position), dot(skinRow2, position), position.w);
        normal = vec3(dot(skinRow0.xyz, normal), dot(skinRow1.xyz, normal), dot(skinRow2.xyz, normal));
        tangent = vec3(dot(skinRow0.xyz, tangent), dot(skinRow1.xyz, tangent), dot(skinRow2.xyz, tangent));
      `}}},uo={float32:`float`,float32x2:`vec2`,float32x3:`vec3`,float32x4:`vec4`,sint32:`int`,sint32x2:`ivec2`,sint32x3:`ivec3`,sint32x4:`ivec4`,uint32:`uint`,uint32x2:`uvec2`,uint32x3:`uvec3`,uint32x4:`uvec4`,float16x2:`vec2`,float16x4:`vec4`,unorm8x2:`vec2`,unorm8x4:`vec4`,snorm8x2:`vec2`,snorm8x4:`vec4`,uint8x2:`uvec2`,uint8x4:`uvec4`,sint8x2:`ivec2`,sint8x4:`ivec4`,unorm16x2:`vec2`,unorm16x4:`vec4`,snorm16x2:`vec2`,snorm16x4:`vec4`,uint16x2:`uvec2`,uint16x4:`uvec4`,sint16x2:`ivec2`,sint16x4:`ivec4`};function es(e){return uo[e]||(A(`[compileAttributesGlsl] Unknown vertex format: "${e}"`),`vec4`)}function ts(e,t,n){A(`[compileAttributesGlsl] Attribute "${e}" redefined with different format: "${n}" → "${t}". Keeping original.`)}function ns(e,t={}){let{useLocations:n=!0}=t,r=new Map;for(let t of e)if(t.attributes)for(let[e,n]of Object.entries(t.attributes))r.has(e)?r.get(e)!==n&&ts(e,n,r.get(e)):r.set(e,n);let i=[],a=0;for(let[e,t]of r){let r=es(t);n?i.push(`layout(location = ${a++}) in ${r} ${e};`):i.push(`in ${r} ${e};`)}return i.join(`
`)}var rs={collectData(e){if(e.stage===`vertex`){let t=e.data.glsl??={};t.attributes??=ns(e.bits,{useLocations:e.glslOptions?.useLocations})}},injectCode(e){return e.stage===`vertex`?{header:e.data.glsl.attributes}:{}}},H={f32:`float`,i32:`int`,u32:`uint`,"vec2<f32>":`vec2`,"vec3<f32>":`vec3`,"vec4<f32>":`vec4`,"vec2<i32>":`ivec2`,"vec3<i32>":`ivec3`,"vec4<i32>":`ivec4`,"vec2<u32>":`uvec2`,"vec3<u32>":`uvec3`,"vec4<u32>":`uvec4`},U={...H,bool:`bool`,"mat2x2<f32>":`mat2`,"mat3x3<f32>":`mat3`,"mat4x4<f32>":`mat4`,"mat2x3<f32>":`mat2x3`,"mat2x4<f32>":`mat2x4`,"mat3x2<f32>":`mat3x2`,"mat3x4<f32>":`mat3x4`,"mat4x2<f32>":`mat4x2`,"mat4x3<f32>":`mat4x3`,"texture_2d<f32>":`sampler2D`,"texture_2d<u32>":`usampler2D`,"texture_2d<i32>":`isampler2D`,"texture_2d_array<f32>":`sampler2DArray`,"texture_3d<f32>":`sampler3D`,"texture_cube<f32>":`samplerCube`,texture_depth_2d:`sampler2DShadow`,texture_depth_2d_array:`sampler2DArrayShadow`,texture_depth_cube:`samplerCubeShadow`,texture_depth_cube_array:`samplerCubeArrayShadow`,sampler:``,sampler_comparison:``};function is(e){let t=e.match(/^array<(.+),\s*(\d+)>$/);return t?{baseType:t[1],size:t[2]}:null}function as(e){let t=is(e);if(t){let e=U[t.baseType]??t.baseType;return e?{glslType:e,arraySize:t.size}:null}let n=U[e];return n===void 0?e:n||null}var os=new Set([`sampler2D`,`usampler2D`,`isampler2D`,`sampler2DArray`,`sampler3D`,`samplerCube`,`sampler2DShadow`,`sampler2DArrayShadow`,`samplerCubeShadow`,`samplerCubeArrayShadow`]);function W(e){return`u${O(e)}`}function G(e,t){return`${e}_${t}`}function ss(e){let t=U[e];return t===void 0?e:t||e}function K(e,t,n){A(`[collectBindingsGlsl] Binding "${e}" redefined with different type: "${n}" → "${t}". Keeping original.`)}function cs(e,t){let n=h(t),r=Object.create(null);for(let{name:e}of n)r[e]={uniformGroups:Object.create(null),resources:Object.create(null),uniformBuffers:Object.create(null)};let i=Object.create(null);for(let t of e)if(t.structs)for(let[e,n]of Object.entries(t.structs))e in i||(i[e]=n);for(let t of e)if(t.bindings)for(let[e,n]of Object.entries(t.bindings)){if(!n)continue;let a=O(e),o=e in r;for(let{name:s,spec:c,uniformGroup:l}of ce(n,e)){let n=w(c);if(re(n))continue;if(T(n)){if(!o)continue;let a=x(n);if(!a){A(`[collectBindingsGlsl] Bit "${t.name}" binding "${s}" has invalid uniform buffer type: "${n}". Expected format: uniform<StructName>`);continue}let c=r[e].uniformBuffers;s in c?c[s]!==a&&K(s,a,c[s]):(c[s]=a,i[a]??={});continue}let u=as(n);if(!u)continue;let d=typeof u==`object`,f=d?u.glslType:u,p=d?u.arraySize:void 0;if(os.has(f)){if(o){let t=r[e].resources;s in t?t[s]!==f&&K(s,f,t[s]):t[s]=f}}else{let t=o?l:e;if(o){let n=r[e].uniformGroups[t]??=Object.create(null);s in n||(n[s]={glslType:f,arraySize:p})}if(t!==e)continue;a in i||(i[a]={});let c=i[a];c[s]&&c[s]!==n?K(s,n,c[s]):c[s]=n}}}return{groups:n,bindGroups:r,structs:i}}function ls(e,t,n){if(!function(e){let t=is(e),n=t?t.baseType:e;return/^mat[234]x2</.test(n)?!t&&n===`mat2x2<f32>`:!t||n.startsWith(`vec4`)||n.startsWith(`mat`)}(n))throw Error(`[emitBindingsGlsl] Field "${t}" of uniform block "${e}" is "${n}", which std140 lays out differently from WGSL. A buffer-backed block takes scalars, vectors, mat2x2<f32>, matrices of vec3 or vec4 columns, and arrays of 16-byte elements.`);if(n===`mat2x2<f32>`)return[`  vec2 ${G(t,0)};`,`  vec2 ${G(t,1)};`];let r=as(n);return[`  ${q(t,typeof r==`object`?r:{glslType:r})};`]}function q(e,t){return t.arraySize?`${t.glslType} ${e}[${t.arraySize}]`:`${t.glslType} ${e}`}function us(e,t){let{groups:n,bindGroups:r}=e;for(let e in r){let{uniformBuffers:n}=r[e];for(let e in n){let r=n[e];if(Object.keys(t[r]??{}).length===0)throw Error(`[emitBindingsGlsl] Binding "${e}" is "uniform<${r}>", but no bit declares fields for a "${r}" struct.`)}}let i=[];for(let e in t){let n=e.charAt(0).toLowerCase()+e.slice(1);if(r[n]?.uniformGroups[n])continue;let a=t[e];i.push(`struct ${e} {`);for(let[e,t]of Object.entries(a))i.push(`  ${ss(t)} ${e};`);i.push(`};`)}for(let{name:e,ubo:a}of n){let n=r[e],o=n.uniformGroups[e];if(o&&a){i.push(`layout(std140) uniform ${e} {`);for(let e in o)i.push(`  ${q(e,o[e])};`);i.push(`};`)}else if(o)for(let e in o)i.push(`uniform ${q(e,o[e])};`);for(let e in n.resources)i.push(`uniform ${n.resources[e]} ${e};`);for(let e in n.uniformBuffers){let r=t[n.uniformBuffers[e]];i.push(`layout(std140) uniform ${e} {`);for(let t in r)i.push(...ls(e,t,r[t]));i.push(`} ${W(e)};`)}for(let t in n.uniformGroups){if(t===e)continue;let r=n.uniformGroups[t];for(let e in r)i.push(`uniform ${q(e,r[e])};`)}}return i.join(`
`)}var ds={collectData(e){let t=e.data.glsl??={};t.bindingGroups===void 0&&(t.bindingGroups=cs(e.bits,e.template),e.data.structs=t.bindingGroups.structs)},injectCode(e){let t=e.data.glsl;return t.bindings??=us(t.bindingGroups,e.data.structs),{header:t.bindings}}},ec=`{{writeOutputs}}`;function tc(e){return`frag${e[0].toUpperCase()}${e.slice(1)}`}function nc(e,t){let n=[`struct Outputs {`];for(let t in e)n.push(`  ${H[e[t]]} ${t};`);n.push(`};`,``);for(let r=0;r<t.length;r++)e[t[r]]&&n.push(`layout(location = ${r}) out ${H[e[t[r]]]} ${tc(t[r])};`);return n.join(`
`)}var rc={collectData(e){e.templateString.includes(ec)&&(e.data.outputs=d(e.bits))},injectCode(e){let t=e.data.outputs;if(!t)return{};let n=e.outputLocations,r=[],i=[];for(let e in t)r.push(`${H[t[e]]}(0)`);for(let e=0;e<n.length;e++)t[n[e]]&&i.push(`${tc(n[e])} = outputs.${n[e]};`);return{header:nc(t,n),declareOutputs:`Outputs outputs = Outputs(${r.join(`, `)});`,writeOutputs:i.join(`
`)}}},ic={collectData(e){e.data.groupMap||(e.data.groupMap=ro(e.bits,e.template))}},ac={collectData(e){e.data.headers||(e.data.headers=e.bits.map(e=>e.gl?.header).filter(e=>!!(e&&/\S/.test(e))))},injectCode(e){return{header:e.data.headers.join(`
`)}}},oc=new Set([`position`,`frontFacing`,`sampleIndex`,`sampleMask`]);function sc(e){return e===`i32`||e===`u32`||e.includes(`<i32>`)||e.includes(`<u32>`)}function cc(e){return H[e]||(A(`[compileInterStageGlsl] Unknown inter-stage type: "${e}"`),`vec4`)}function lc(e,t,n){A(`[compileInterStageGlsl] Inter-stage variable "${e}" redefined with different type: "${n}" → "${t}". Keeping original.`)}function uc(e,t={}){let{useLocations:n=!0}=t,r=new Map;for(let t of e)if(t.interStage)for(let[e,n]of Object.entries(t.interStage))oc.has(e)||(r.has(e)?r.get(e)!==n&&lc(e,n,r.get(e)):r.set(e,n));let i=[],a=0;for(let[e,t]of r){let r=cc(t),o=sc(t)?`flat `:``;n?i.push(`layout(location = ${a++}) ${o}out ${r} ${e};`):i.push(`${o}out ${r} ${e};`)}let o=[];a=0;for(let[e,t]of r){let r=cc(t),i=sc(t)?`flat `:``;n?o.push(`layout(location = ${a++}) ${i}in ${r} ${e};`):o.push(`${i}in ${r} ${e};`)}return{vertex:i.join(`
`),fragment:o.join(`
`)}}var dc={collectData(e){let t=e.data.glsl??={};t.interStage??=uc(e.bits,{useLocations:e.glslOptions?.useLocations})},injectCode(e){let t=e.data.glsl.interStage;return{header:e.stage===`vertex`?t.vertex:t.fragment}}},el={collectData(e){e.data.overrides=ci(e.bits)},injectCode(e){let t=e.glslOptions?.overrides??{};return{header:ar(e.data.overrides,t)}}},J=`#version 300 es`,tl=`precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;
precision highp isampler2D;
precision highp sampler3D;
precision highp samplerCube;
precision highp sampler2DArray;
precision highp sampler2DShadow;
precision highp samplerCubeShadow;
precision highp sampler2DArrayShadow;`,nl={preCompile(e){let{templateString:t}=e;t.includes(J)?e.templateString=t.replace(J,`${J}
${tl}`):A(`[compileShader] ${e.stage===`vertex`?`Vertex`:`Fragment`} template has no '${J}' line - highp precision will not be declared.`)}},rl=/\{\{(.*?)\}\}/g;function il(e){let t=new Set;for(let n of Object.values(e))for(let e of n)if(e)for(let n of e.matchAll(rl))t.add(n[1]);return t}function al(e,t,n){let r=ur(e),i=il(t);for(let[e,a]of Object.entries(t))a.some(e=>e&&/\S/.test(e))&&!r.has(e)&&!i.has(e)&&A(`[compileShader] ${n===`vertex`?`Vertex`:`Fragment`} generated code for slot {{${e}}} but template doesn't have it.`)}var ol={injectCode(e){if(!e.stage)return{};let t=lr(e.bits,`gl`,e.stage),n={};for(let[e,r]of Object.entries(t))n[e]=r.join(`
`);let r={};for(let[e,t]of Object.entries(n))r[e]=[t];return al(e.templateString,r,e.stage),n}};function sl(e,t){if(e.type===`mat2x2<f32>`)return`mat2(uintBitsToFloat(${t}.xy), uintBitsToFloat(${t}.zw))`;let n=`${t}${e.swizzle}`;return e.scalar===`u32`?n:e.scalar===`i32`?`${e.type===`vec4<i32>`?`ivec4`:`int`}(${n})`:`uintBitsToFloat(${n})`}function Y(e){let t=[];t.push(`${e.struct} ${e.name}(uint index) {`),t.push(`  int base = ${e.base};`),t.push(`  ${e.struct} m;`);for(let[n,r]of di(e.fields,e.read)){t.push(`  uvec4 t${n} = ${e.load(`base + ${n}`)};`);for(let e of r)t.push(`  m.${e.name} = ${sl(e,`t${n}`)};`)}return t.push(`  return m;`),t.push(`}`),t.join(`
`)}function cl(e){let{layout:t,loaded:n,varyings:r}=e,i={},a=[`Instance instance = getInstance(renderInstance.x);`],o=[`Instance instance;`];for(let e of r){let n=t.struct[e],r=cr(e),s=n===`vec4<f32>`?`floatBitsToUint(instance.${e})`:n===`vec4<i32>`?`uvec4(instance.${e})`:`instance.${e}`,c=n===`vec4<f32>`?`uintBitsToFloat(${r})`:n===`vec4<i32>`?`ivec4(${r})`:r;i[r]=`vec4<u32>`,a.push(`${r} = ${s};`),o.push(`instance.${e} = ${c};`)}return{name:`instanceAccess:${t.key}`,interStage:i,bindings:{global:{uInstanceStoreTexture:`texture_2d<u32>`}},gl:{vertex:{header:Y({name:`getInstance`,struct:`Instance`,fields:t.struct,read:n,base:`int(index) * ${t.stride/4}`,load:e=>`texelFetch(uInstanceStoreTexture, ${v(e)}, 0)`}),storeAccess:a.join(`
  `)},fragment:r.length?{storeAccess:o.join(`
  `)}:void 0}}}var ll={collectData(e){if(!ai(e.bits))return;let t=ni(e.bits,`gl`,e.instanceLayout,e.template);e.bits=[...e.bits,cl(t)]}};function ul(e,t,n){t&&/\S/.test(t)&&!e.includes(`{{header}}`)&&A(`[compileShader] ${n===`vertex`?`Vertex`:`Fragment`} template missing {{header}} slot - bindings, attributes, and inter-stage variables will not be injected.`)}function X(e){let{bits:t,template:n,extraPlugins:r,instanceLayout:i,outputLocations:a=s,...o}=e,c=rr(t),l=[ll,nl,ic,el,ds,dc,rc,rs,ac,ol],u=r?[...r,...l]:l,d={bits:c,template:n,templateString:n.gl.vertex,data:{},stage:`vertex`,glslOptions:o,instanceLayout:i,outputLocations:a},f=ii(d,u);ul(n.gl.vertex,d.data.headers.join(``),`vertex`);let p={bits:c,template:n,templateString:n.gl.fragment,data:d.data,stage:`fragment`,glslOptions:o,instanceLayout:i,outputLocations:a},m=ii(p,u);return ul(n.gl.fragment,p.data.headers.join(``),`fragment`),{vertex:f,fragment:m,structs:p.data.structs??{},groupMap:p.data.groupMap,bits:p.bits}}var dl={injectCode(e){let t=e.data.structs?.Material;return t?{textureGetters:function(e){return Y({name:`getMaterial`,struct:`Material`,fields:e,base:`int(index)`,load:e=>`texelFetch(uMaterialStorage, ${v(e)}, 0)`})}(t),storeAccess:`Material material = getMaterial(vMaterialIndex);`}:{}}},Z=W(`material`);function eu(e){let t=[`Material getMaterial() {`,`  Material m;`];for(let n in e){let r=e[n]===`mat2x2<f32>`?`mat2(${Z}.${G(n,0)}, ${Z}.${G(n,1)})`:`${Z}.${n}`;t.push(`  m.${n} = ${r};`)}return t.push(`  return m;`,`}`),t.join(`
`)}var tu={injectCode(e){let t=e.data.structs?.Material;return t?{textureGetters:eu(t),storeAccess:`Material material = getMaterial();`}:{}}},nu={atlas:null,indexCount:void 0,firstIndex:void 0},ru=new Float32Array(24),iu=class{batchTransform=new it({uBatchWorldMatrix:{value:new _,type:`mat4x4<f32>`}},{isStatic:!0,ubo:!1});build(e){let{renderables:t,list:n,globalBindGroup:r,passBit:i,bindsMaterial:a}=e,o=t.count,s=n.commandList;if(o===0)return 0;s.clear(),this._ensureCapacity(n,o);let c=t.indices,u=t.items,d=n.glData,f=d.indexStaging,p=u[c[0]],m=p._passCache[i],h=m.shader,g=m.batchKey,_=p.geometry,v=l(g,m.state),y=m.topology,b=p.material,x=_._geometryAtlasAllocation||nu,S=x.atlas?x.atlas.geometry:_,C=x.firstIndex,w=x.indexCount,T=0,E=b;a&&s.captureMaterialTextures(b),f[0]=p._storeIndex;for(let e=1;e<o;e++){p=u[c[e]],m=p._passCache[i],f[e]=p._storeIndex;let t=p.material,o=m.batchKey!==g;if(!o&&(!a||t===b))continue;if(!o&&b._textureSetId===t._textureSetId){b=t;continue}this._recordCommand(s,n.drawData,r,a?E._getMergedBindGroup():void 0,h,v,S,C,w,T,e-T,y,g,a?E._textureSetId:0,a),T=e;let d=t!==b;b=t,o&&(g=m.batchKey,_=p.geometry,h=m.shader,v=l(g,m.state),y=m.topology,x=_._geometryAtlasAllocation||nu,S=x.atlas?x.atlas.geometry:_,C=x.firstIndex,w=x.indexCount),E=t,a&&d&&s.captureMaterialTextures(t)}return this._recordCommand(s,n.drawData,r,a?E._getMergedBindGroup():void 0,h,v,S,C,w,T,o-T,y,g,a?E._textureSetId:0,a),s.endBuild(),d.lastVisibilityDirtyId=-1,o}draw(e,t,n,r,i){let a=t.glData.indexTexture;if(!a)return;let o=r!==null&&n.cull!==`off`;(o||t.glData.lastVisibilityDirtyId!==n._visibilityDirtyId)&&this._compact(t,n,o?r:null,a),this.batchTransform.uniforms.uBatchWorldMatrix=n.renderData.worldTransform,this.batchTransform.update();let s=e.gl,c=e.shader,l=e.geometry,u=e.state,d=t.commandList,f=d.count,p=t.drawData.drawCalls;for(let e=0;e<f;e++){let t=e*5;if(p[t+1]===0||p[t]===0)continue;let n=d.commands[e];n.shader.groups[0]=n.globalBindGroup,n.shader.groups[1]=i.bindGroup,n.batchBindGroup&&(n.shader.groups[2]=n.batchBindGroup),c.bind(n.shader),l.bind(n.geometry,c._activeProgram),n.state&&u.set(n.state);let r=c._getProgramData(c._activeProgram).uniformData.uInstanceBase?.location;r!==void 0&&s.uniform1i(r,p[t+4]),l.draw(n.topology,p[t],p[t+2],p[t+1])}}_compact(e,t,n,r){let i=e.glData,a=e.commandList.count,o=e.drawData.drawCalls,s=e.view.count,c=t.storeBuffer.visible;n!==null&&t._ensureSpheres();let l=t.storeBuffer.boundingSpheres,u=i.indexStaging,d=r.data,f=n===null?null:ln(n.planesData,t.storeBuffer.data),p=f??ru,m=s,h=0;for(let e=0;e<a;e++){let t=o[e*5+4],n=e+1<a?o[(e+1)*5+4]:s,r=t;for(let e=t;e<n;e++){let t=u[e];if(c[t]!==0){if(f!==null){let e=t*4,n=l[e+3];if(n>=0){let t=l[e],r=l[e+1],i=l[e+2];if(p[0]*t+p[1]*r+p[2]*i+p[3]<-n||p[4]*t+p[5]*r+p[6]*i+p[7]<-n||p[8]*t+p[9]*r+p[10]*i+p[11]<-n||p[12]*t+p[13]*r+p[14]*i+p[15]<-n||p[16]*t+p[17]*r+p[18]*i+p[19]<-n||p[20]*t+p[21]*r+p[22]*i+p[23]<-n)continue}}d[r]!==t&&(d[r]=t,r<m&&(m=r),h=r+1),r++}}o[e*5+1]=r-t}r.upload(m,h),e.glData.lastVisibilityDirtyId=t._visibilityDirtyId}_ensureCapacity(e,t){let n=e.glData,r=n.indexTexture??=new aa(Math.max(256,t));r.ensureCapacity(t),(!n.indexStaging||n.indexStaging.length<r.data.length)&&(n.indexStaging=new Uint32Array(r.data.length))}_recordCommand(e,t,n,r,i,a,o,s,c,l,u,d,f,p,m){let h=e.next();h.geometry=o,h.shader=i,h.globalBindGroup=n,h.batchBindGroup=r,h.state=a,h.topology=d,h.batchKey=f,h.textureSetId=p,h.merged=m,e.captureGeometry(o);let g=(e.count-1)*5,_=t.ensureCapacity(e.count);_[g]=c??(o.indexCount||o.indexBuffer.data.length),_[g+1]=u,_[g+2]=s??0,_[g+3]=0,_[g+4]=l}},au=256,ou=8,su=32,cu=256*su*ou*au,lu={"point-list":0,"line-list":1,"line-strip":2,"triangle-list":3,"triangle-strip":4},Q=new Map,uu=0;function du(e,t,n){var r,i;let a=((t.data*su+t._blendModeId)*ou+lu[n])*au+(r=t.polygonOffset,(i=Q.get(r))===void 0&&(i=uu++,Q.set(r,i)),i);return e*cu+a}function ed(e,t,n){let r=[`vec4 ${e}Direct(vec2 uv) {`,`  return textureLod(uMaterialTexture${t}, uv, 0.0);`,`}`];return n&&r.push(`vec4 ${e}(vec2 uv) {`,`  return texture(uMaterialTexture${t}, uv);`,`}`),r}function $(e){return{collectData(t){t.bits.some(e=>e.name.startsWith(`materialBindings:`))||t.bits.unshift(on(t.bits,e))},injectCode(e){let t=0,n=[],r=e.stage===`fragment`;for(let i of e.bits)if(i.textures)for(let e of i.textures){let i=`sample${e[0].toUpperCase()}${e.slice(1)}`;n.push(...ed(i,t,r)),t++}return{textureGetters:n.join(`
`)}}}}var td=new o({}),nd={direct:[or,tu,$(`direct`)],merged:[or,dl,$(`merged`)]},rd={name:`layout`,overrideDefs:{HAS_UVS:{type:`u32`,required:!0}},outputs:{color:`vec4<f32>`},interStage:{vNormal:`vec3<f32>`,vUV:`vec2<f32>`,vPosition:`vec3<f32>`,vMaterialIndex:`u32`}},id={bindGroups:[{name:`global`,ubo:!0},`camera`,`batch`],gl:{vertex:`#version 300 es

{{header}}
{{textureGetters}}

void main() {
  mat4 modelMatrix;

  vec4 position;
  vec3 normal = vec3(0.0, 0.0, 1.0);
  vec3 tangent = vec3(0.0);
  vec2 uv = vec2(0.0);

  {{input}}

  {{storeAccess}}

  {{beforeTransform}}

  vec4 worldPosition = modelMatrix * position;
  mat3 modelMatrix3 = mat3(modelMatrix);

  vec3 normalScale = 1.0 / vec3(
    dot(modelMatrix3[0], modelMatrix3[0]),
    dot(modelMatrix3[1], modelMatrix3[1]),
    dot(modelMatrix3[2], modelMatrix3[2])
  );
  vec3 worldNormal = modelMatrix3 * (normal * normalScale);
  gl_Position = uViewProjectionMatrix * worldPosition;

  {{afterTransform}}

  {{end}}

  vPosition = worldPosition.xyz;
  vNormal   = worldNormal;
  vUV       = uv;
}`,fragment:`#version 300 es

{{header}}

{{textureGetters}}

void main() {
  {{declareOutputs}}
  vec3 normal = normalize(vNormal);
  vec3 albedo = vec3(1.0);
  vec3 finalColor;
  float alpha = 1.0;

  {{storeAccess}}

  {{material}}

  finalColor = albedo;

  {{lighting}}

  finalColor *= inputExposure(uExposure, uDisplayExposure);

  {{end}}

  outputs.color = vec4(finalColor * alpha, alpha);

  {{writeOutputs}}
}`}},ad=class{static extension={type:[M.WebGLSystem],name:`material3d`};batcher=new iu;_destroyed=!1;_renderer;_shaderCache=new Map;constructor(e){this._renderer=e}computeBatchKey(e,t){let n=e._passCache[t];return du(n.shader.uid,n.state,n.topology)}compilePassShader(e,t){let n=X({bits:[L,F,...e],template:t,useLocations:!1});return le(n.bits,t),N.from({gl:n,groups:{},groupMap:n.groupMap})}compileIsolatedShader(e,t,n){let r=X({bits:e,template:t,useLocations:!1});return N.from({gl:r,groups:n,groupMap:r.groupMap})}compileShader(e,t,n,i,o=!1,s={useLocations:!1},c=`direct`){let l=[],u=``;(e.includeGlobal??!0)&&(l.push(L),u+=`${L.name}|`),(e.includeCamera??!0)&&(l.push(F),u+=`${F.name}|`),l.push(...e.bitsGl),u+=e.keyGl;let d=sn(t.geometry.attributes.aPosition.format);r(d),l.push(d),u+=`|${d.name}`,t._morph&&(t.geometry.hasMorphNormals?(l.push(so),u+=`|morphN`):(l.push(oo),u+=`|morph`)),t.skeleton&&(r(V),l.push(V),u+=`|${V.name}`),n.instanceStoreBuffer&&ai(l)&&(u+=`|inst:${n.instanceStoreBuffer.layout.key}`),u+=`|${c}`;let f=this._shaderCache.get(u);if(!f){let t=X({bits:l,template:e.template,extraPlugins:i,instanceLayout:n.instanceStoreBuffer?.layout,...s,overrides:e.overrides,outputLocations:e.outputLocations});le(t.bits,e.template),f={shader:N.from({gl:t,groups:{},overrides:e.overrides,groupMap:t.groupMap}),layout:p(t.bits)},this._shaderCache.set(u,f)}return o&&(a(f.layout,t.material),g(f.layout,t.material)),f.shader}ensureMaterial(e,t,n){let r=e.material;this._renderer.renderPipes.view3d.materialStoreBuffer.register(r);let a=this.compileShader(this._materialDescriptor(e,n),e,t,nd.merged,!0,{useLocations:!1},`merged`),o=r._passBit&D.MATERIAL_PASS_MASK,s=r._passes[o],c=s&&s.state||r.state,l=s&&s.topology||r.topology||e.geometry.topology,u=e._passCache[o];return u?(u.shader=a,u.state=c,u.topology=l,u.lastGeometryUid=-1):e._passCache[o]=new i(a,c,l),a}_materialDescriptor(e,n){let r=e.geometry,i=e.material,a=i.fog?n._fogBit:null,o=n._toneMappingBit,s=!!r.attributes.aColor&&i.vertexColors,l=rn(i,o,!!a||s),u=i.getPrimaryDescriptor(n),d=[L,rd,no,l];r.attributes.aNormal&&d.push(ei),r.attributes.aUV&&d.push(ea(r.attributes.aUV.format)),i.doubleSided&&d.push(ut),i.flatShading&&d.push(cn);let f=i.textures.normal;f&&f!==S&&r.attributes.aUV&&d.push(r.attributes.aTangent?ta:st),s&&d.push(nr);let p=e.material.lit;e.billboardMode!==`none`&&d.push(an(e.billboardMode,p));let m=!!r.attributes.aTangent;for(let e=0;e<u.bitsGl.length;e++){let t=u.bitsGl[e];d.push(m?c(t):t)}i.alphaMode===`opaque`&&d.push(na),a&&d.push(a),l!==en&&o&&d.push(i._skipsToneCurve?oe:o),p&&d.push(e.receiveShadow&&n._hasShadows?lo[n.shadowFilter]:ti,ee(o!==null));let h=n.passByBit[i._passBit&D.MATERIAL_PASS_MASK],g=t(d,h,!!u.template);return td.update({bitsGl:d,template:u.template??id,overrides:{HAS_UVS:+!!r.attributes.aUV,...u.overrides},outputLocations:g,includeGlobal:!1})}destroy(){if(!this._destroyed){this._destroyed=!0;for(let{shader:e}of this._shaderCache.values())e.destroy();this._shaderCache=null}}};function od(e){let{pipe:t,bit:n,bindsMaterial:r,session:i,alwaysRebuild:a,sortBatch:o}=e,{view3d:s}=i,c=t.renderer.material3d.batcher,l=e.camera??s.camera,u=b(l),d=l.cullFrustum;u.setViewport(i.activeViewport);for(let e of s._meshBatches){if(!e.renderData._worldVisible)continue;let l=e.drawLists[n];if(!l)continue;let f=l.view,p;f.count!==0&&(o?(o(f,e,u.position),p=l.isDrawStale()||l.isOrderStale()):p=l.nextBuild(s._updateTick,a),p&&(l.claimDrawBuilt(),c.build({renderables:f,list:l,globalBindGroup:i.globalBindGroup,passBit:n,bindsMaterial:r})),i.globalBindGroup.setResource(e.storeBuffer.texture.source,`uMeshStoreTexture`),l.glData.indexTexture&&i.globalBindGroup.setResource(l.glData.indexTexture.texture.source,`uRenderInstanceTexture`),i.globalBindGroup.setResource(e.instanceStoreBuffer?.texture.source??k.source,`uInstanceStoreTexture`),c.draw(t.renderer,l,e,d,u))}}var sd={name:`shadowGlobalGl`,bindings:{global:{uBonePitTexture:`texture_2d<f32>`,uMorphTexture:`texture_2d<f32>`,uGeometryTexture:`texture_2d<u32>`}}},cd={bindGroups:[{name:`global`,ubo:!0},`camera`],gl:{vertex:`#version 300 es

{{header}}

void main() {
  mat4 modelMatrix;

  vec4 position;
  vec3 normal = vec3(0.0);
  vec3 tangent = vec3(0.0);

  {{input}}

  vec4 worldPosition = modelMatrix * position;
  gl_Position = uViewProjectionMatrix * worldPosition;

  {{end}}
}`,fragment:`#version 300 es
out vec4 fragColor;

{{header}}

void main() {
    fragColor = vec4(0.);
}`}},ld=class extends un{constructor(e){let t=n();t.depthTest=!0,t.culling=!0,t.clockwiseFrontFace=!0,t.blend=!1,super({renderer:e.renderer,name:`shadow`,description:`Renders shadow-casting scene geometry into each light shadow map.`,bit:D.SHADOW,shadowMapHandle:e.shadowMapHandle,descriptor:{shaderDescriptor:{bitsGl:[sd,to],template:cd,includeGlobal:!1},state:t}})}_applyZRangeFix=!1;render(e){let{view3d:t,lights:n}=e;if(!n.find(e=>e.canCastShadow))return;this._bindShadowSource(t,this.renderTarget.depthStencilTexture),this.pipe.renderer.colorMask.setMask(0);let r=this.pipe.renderer.material3d.batcher,i=e.globalBindGroup,a=n.some(e=>e.castShadow&&e._gpuShadowData&&e._shadowDataIndex>=0);for(let e of t._meshBatches){if(!e.renderData._worldVisible)continue;let n=e.drawLists[this.bit];if(!n)continue;let o=n.view;o.count!==0&&a&&n.nextBuild(t._updateTick)&&(n.claimDrawBuilt(),r.build({renderables:o,list:n,globalBindGroup:i,passBit:this.bit,bindsMaterial:!1}))}for(let e of n){if(!C(e))continue;let n=te(e);for(let a=0;a<n;a++){let n=this._cascadeSlot(e,a);if(!n.needsRender)continue;let o=n.cameraData.frustum;this.pipe.renderer.renderTarget.bind({target:this.renderTarget,clear:!0,layer:e._shadowDataIndex+a});for(let e of t._meshBatches){if(!e.renderData._worldVisible)continue;let t=e.drawLists[this.bit];t&&t.view.count!==0&&(i.setResource(e.storeBuffer.texture.source,`uMeshStoreTexture`),t.glData.indexTexture&&i.setResource(t.glData.indexTexture.texture.source,`uRenderInstanceTexture`),r.draw(this.pipe.renderer,t,e,o,n.cameraData))}}this._completeShadowUpdate(e)}this.pipe.renderer.colorMask.setMask(15),e.activeTarget=null}},ud=0xcccccc,dd=new de,ef=class{static extension={type:[M.WebGLPipes],name:`view3d`};renderer;_brdfLutTexture;_destroyed=!1;_colorOutputDraw=null;_iblEnvironmentMap=new Map;_onEnvironmentDestroy=e=>{this._iblEnvironmentMap.get(e)?.source.unload(),this._iblEnvironmentMap.delete(e)};_viewport=new rt;_sortForwardByDistance=(e,t,n)=>{t.isUserBatch?ct(e,n,t.storeBuffer.data,t.renderData.worldTransform):dn(e,n)};_forwardOptions={pipe:this,bit:0,bindsMaterial:!1,camera:null,session:null,alwaysRebuild:!0,sortBatch:void 0};materialStoreBuffer;_morphStoreBuffer=new ot;geometryDataStoreBuffer=new ui;atlasPool=si.from({rebaseIndices:!0});_managedViews;constructor(e){this.renderer=e,this._managedViews=new dr(e),e.runners.contextChange.add(this)}contextChange(){this.materialStoreBuffer??=new sr({alignment:this.renderer.limits.minUniformBufferOffsetAlignment,rendererType:this.renderer.type})}createShadowPass(e){return new ld({renderer:this.renderer,shadowMapHandle:e.shadowMapHandle})}prepareForward(e,t){}renderForward(e,t){let n=this._forwardOptions;n.bit=e.bit,n.bindsMaterial=e.bindsMaterial,n.camera=e.camera,n.session=t,n.alwaysRebuild=!er(e),n.sortBatch=e.sort===`distance`?this._sortForwardByDistance:void 0,od(n),n.camera=null,n.session=null}renderGeometry(e,t,n){this.renderer.encoder.draw({geometry:e,shader:t,state:n})}setViewport(e){this.renderer.gl.viewport(e.x,e.y,e.width,e.height)}_depthClearState=null;clearDepth(e){if(!this._depthClearState){let e=new et;e.depthMask=!0,e.depthTest=!1,e.culling=!1,e.blend=!1,this._depthClearState=e}let t=this.renderer.gl,n=e.activeViewport;this.renderer.state.set(this._depthClearState),t.enable(t.SCISSOR_TEST),t.scissor(n.x,n.y,n.width,n.height),this.renderer.renderTarget.clear(this.renderer.renderTarget.renderTarget,at.DEPTH),t.disable(t.SCISSOR_TEST)}copyColor(e,t,n){let{target:r,viewport:i}=e;if(!r.colorTexture)return;let a=t.frame,o=t.source.resolution;this.renderer.renderTarget.copyToTexture(r,t,{x:i.x,y:i.y},{width:i.width,height:i.height},{x:Math.round(a.x*o),y:Math.round(a.y*o)}),n.activeTarget=null}outputColor(e,t,n,r){let{target:i}=e;if(!i.colorTexture)return;let a=this.renderer.renderTarget;(this._colorOutputDraw??=new dt(this.renderer)).draw(this,e,t,r),a.finishRenderPass(),n.activeTarget=null}generateMips(e,t){let n=t.view3d._graph.getTexture(e,t).source;this.renderer.renderTarget.bind({target:t.defaultTarget,clear:at.NONE}),t.activeTarget=null,n.updateMipmaps()}resolveColor(){this.renderer.renderTarget.finishRenderPass()}copyDepth(e,t,n){let{target:r,viewport:i}=e;r.depthStencilTexture&&(this.renderer.renderTarget.copyDepthTexture(r,t,{x:i.x,y:i.y},{width:i.width,height:i.height},{x:0,y:0}),n.activeTarget=null)}validateRenderable(){return!1}addRenderable(e,t){this.renderer.renderPipes.batch.break(t),t.add(e)}updateRenderable(){}execute(e){if(!e.isRenderable)return;let t=R(e,this.renderer),n=this.renderer.renderTarget.renderTarget;e._ensureInitialized(this.renderer,t,n.colorTexture.source.resolution),this._managedViews.track(e);let r=e.environment;r&&(this._brdfLutTexture||=nn({renderer:this.renderer}),t.globalBindGroup.setResource(this._brdfLutTexture.source,`uBrdfLutTexture`));let i=this._prefilteredEnvironment(r);t.globalBindGroup.setResource(i,`uEnvironmentTexture`),t.globalUniformGroup.uniforms.uEnvironmentMaxMipLevel=i.mipLevelCount-1;let a=e.lights;if(e._meshSlots.count===0&&e._meshBatches.length===1)return;let o={view3d:e,lights:a,defaultTarget:n,defaultFrontFaceInverted:!1,activeTarget:null,needsDepthClear:!0,viewport:this._viewport,activeViewport:this._viewport,globalBindGroup:t.globalBindGroup,globalUniformGroup:t.globalUniformGroup,renderer:this.renderer};ri(e,this,o)&&(t.globalBindGroup.setResource(e._bonePit.texture.source,`uBonePitTexture`),t.globalBindGroup.setResource(this._morphStoreBuffer.texture.source,`uMorphTexture`),t.globalBindGroup.setResource(this.geometryDataStoreBuffer.texture.source,`uGeometryTexture`),this.atlasPool.update(),this.materialStoreBuffer.update(),this.geometryDataStoreBuffer.update(),tr(this.atlasPool,this.materialStoreBuffer,t,this._morphStoreBuffer)&&e._invalidateDrawCaches(),t.globalBindGroup.setResource(this.materialStoreBuffer.texture.source,`uMaterialStorage`),this.prepareView(o),e._graph.run(o))}destroy(){if(!this._destroyed){this._destroyed=!0,this._managedViews.destroy(),this._colorOutputDraw?.destroy(),this._colorOutputDraw=null,this._brdfLutTexture?.destroy(!0),this._brdfLutTexture=void 0;for(let[e,t]of this._iblEnvironmentMap)e.off(`destroy`,this._onEnvironmentDestroy),t.destroy(!0);this._iblEnvironmentMap=null,this.renderer.runners.contextChange.remove(this),this.materialStoreBuffer.destroy(),this.materialStoreBuffer=null,this._morphStoreBuffer.destroy(),this.geometryDataStoreBuffer.destroy(),this._depthClearState=null}}_prefilteredEnvironment(e){if(!(e instanceof y)||e.source.destroyed)return ie.source;let t=this._iblEnvironmentMap.get(e.source);return t||(t=f({renderer:this.renderer,sourceTexture:e}),this._iblEnvironmentMap.set(e.source,t),e.source.once(`destroy`,this._onEnvironmentDestroy)),t.source}prepareView(e){let{view3d:t,lights:n}=e;this.renderer.lighting3d.update(t,n),this._updateGlobalUniforms(t)}_updateGlobalUniforms(e){let{fog:t}=e,n=R(e,this.renderer),r=n.globalUniformGroup.uniforms;if(r.uTime=performance.now()/1e3,r.uExposure=e.exposure,r.uDisplayExposure=e.exposure**(1/2.2),t){dd.setValue(t.color??ud),m(r.uFogColor,0,dd,e.exposure);let n=r.uFogParams;n[0]=t.near||0,n[1]=t.far||99999999,n[2]=t.density||0}n.globalUniformGroup.update()}};tt.add(io,ad,ef);export{cu as GL_STATE_KEY_RANGE,io as LightingSystemGl,ad as MaterialSystemGl,iu as Mesh3DBatcherGl,ld as ShadowRenderPassGl,ef as View3DPipeGl,U as WGSL_TO_GLSL_BINDING_TYPE,H as WGSL_TO_GLSL_TYPE,X as compileGlslSource,$ as createTexturesPluginGl,Y as generateGlslStructAccessor,R as getGlobalGlData,L as globalBitGl,rs as glslAttributesPlugin,ds as glslBindingsPlugin,rc as glslFragmentOutputsPlugin,ic as glslGroupMapPlugin,ac as glslHeadersPlugin,dc as glslInterStagePlugin,el as glslOverridesPlugin,nl as glslPrecisionPlugin,ol as glslStageSlotsPlugin,ll as instanceAccessPluginGl,G as mat2ColumnMember,dl as materialTextureAccessPluginGl,tu as materialUniformAccessPluginGl,oo as morphTargetBitGl,so as morphTargetNormalBitGl,du as packGlBatchKey,od as renderForwardBatchesGl,lo as shadowBitsGl,sd as shadowGlobalBitGl,V as skinningBitGl,W as uniformBlockInstanceName};