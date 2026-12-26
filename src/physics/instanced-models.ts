import * as pc from 'playcanvas';
import {getModelBounds} from './model-assets';

type Placement={x:number;y:number;z:number;yaw:number;height:number;width?:number;depth?:number};
type MeshPart={mesh:pc.Mesh;material:pc.Material;node:pc.GraphNode};
type Template={bounds:pc.BoundingBox;parts:MeshPart[]};
type InstancePlacement={matrix:pc.Mat4;visibility:((visible:boolean)=>void)[]};

export function createInstancedModels(app:pc.Application,root:pc.Entity){
  const templates=new Map<pc.ContainerResource,Template>();
  const chunks=new Map<string,Map<Template,InstancePlacement[]>>();
  const buffers:pc.VertexBuffer[]=[];

  function place(tile:string,resource:pc.ContainerResource,placement:Placement){
    let template=templates.get(resource);
    if(!template){
      const model=resource.instantiateRenderEntity();
      const parts=model.findComponents('render').flatMap(r=>(r.meshInstances??[]).flatMap(part=>
        part.mesh&&part.material?[{mesh:part.mesh,material:part.material,node:part.node}]:[]));
      if(!parts.length)throw new Error('まちの モデルが からです。');
      template={bounds:getModelBounds(model),parts};
      templates.set(resource,template);
      model.enabled=false;
      root.addChild(model);
    }
    const {bounds}=template;
    const {x,z,yaw,height,width,depth}=placement;
    const sy=height/(2*bounds.halfExtents.y);
    const sx=width===undefined?sy:width/(2*bounds.halfExtents.x);
    const sz=depth===undefined?sy:depth/(2*bounds.halfExtents.z);
    const rotation=new pc.Quat().setFromEulerAngles(0,yaw,0);
    const offset=rotation.transformVector(new pc.Vec3(-bounds.center.x*sx,-bounds.getMin().y*sy,-bounds.center.z*sz));
    const matrix=new pc.Mat4().setTRS(new pc.Vec3(x+offset.x,placement.y+offset.y,z+offset.z),rotation,new pc.Vec3(sx,sy,sz));
    let chunk=chunks.get(tile);
    if(!chunk){chunk=new Map();chunks.set(tile,chunk);}
    let placements=chunk.get(template);
    if(!placements){placements=[];chunk.set(template,placements);}
    const instance:InstancePlacement={matrix,visibility:[]};
    placements.push(instance);
    return (visible:boolean)=>{for(const setVisibility of instance.visibility)setVisibility(visible);};
  }

  function build(){
    const device=app.graphicsDevice,format=pc.VertexFormat.getDefaultInstancingFormat(device);
    const world=new pc.Mat4(),transformed=new pc.BoundingBox();
    for(const [tile,groups] of chunks){
      for(const [template,placements] of groups){
        const entity=new pc.Entity('Kenney '+template.parts[0].node.name+' '+tile);
        const instances=template.parts.map(part=>{
          const data=new Float32Array(placements.length*16);
          const bounds=new pc.BoundingBox();
          const transform=part.node.getWorldTransform();
          for(let i=0;i<placements.length;i++){
            world.mul2(placements[i].matrix,transform);
            data.set(world.data,i*16);
            transformed.setFromTransformedAabb(part.mesh.aabb,world);
            if(i===0)bounds.copy(transformed);else bounds.add(transformed);
          }
          const buffer=new pc.VertexBuffer(device,format,placements.length,{data});
          buffers.push(buffer);
          placements.forEach(({visibility},i)=>{
            const index=i*16+12,originalX=data[index];
            visibility.push(visible=>{
              // Keep the shared batch intact and clip the hidden instance outside the map.
              data[index]=visible?originalX:100000;
              buffer.unlock();
            });
          });
          const instance=new pc.MeshInstance(part.mesh,part.material);
          instance.setInstancing(buffer,true);
          return {instance,bounds};
        });
        entity.addComponent('render',{meshInstances:instances.map(part=>part.instance),castShadows:true,receiveShadows:true});
        for(const {instance,bounds} of instances)instance.setCustomAabb(bounds);
        root.addChild(entity);
      }
    }
    chunks.clear();
  }

  return {place,build,dispose(){for(const buffer of buffers)buffer.destroy();}};
}
