import * as pc from 'playcanvas';

export function loadModel(app:pc.Application,assets:pc.Asset[],file:string){
  return new Promise<pc.ContainerResource>((resolve,reject)=>{
    const asset=new pc.Asset(file,'container',{url:import.meta.env.BASE_URL+'models/'+file+'.glb'});
    assets.push(asset);
    app.assets.add(asset);
    asset.once('load',()=>asset.resource?resolve(asset.resource):reject(new Error('モデルが からです。')));
    asset.once('error',()=>reject(new Error('まちと くるまの モデルを よみこめませんでした。')));
    app.assets.load(asset);
  });
}

export async function loadKenneyModels(app:pc.Application,assets:pc.Asset[]){
  const loadPack=(pack:string,names:string[])=>Promise.all(names.map(name=>loadModel(app,assets,'kenney/'+pack+'/'+name)));
  const [houses,roadside,[sedan,delivery,ambulance,police,firetruck]]=await Promise.all([
    loadPack('suburban',['building-type-a','building-type-h','building-type-k']),
    loadPack('roads',['light-curved','traffic-light','road-sign-stop']),
    loadPack('car',['sedan','delivery','ambulance','police','firetruck']),
  ]);
  return {houses,roadside,traffic:{sedan,delivery,ambulance,police,firetruck}};
}

export function getModelBounds(model:pc.Entity){
  const bounds=new pc.BoundingBox();
  const instances=model.findComponents('render').flatMap(render=>render.meshInstances??[]);
  if(instances.length){
    bounds.copy(instances[0].aabb);
    for(const instance of instances.slice(1))bounds.add(instance.aabb);
  }
  return bounds;
}

export function fitModel(resource:pc.ContainerResource,width:number,height:number,depth:number,baseY=0){
  const model=resource.instantiateRenderEntity();
  const bounds=getModelBounds(model),extent=bounds.halfExtents;
  const fitted=new pc.Entity('モデル');
  fitted.addChild(model);
  model.setLocalPosition(-bounds.center.x,-bounds.getMin().y,-bounds.center.z);
  fitted.setLocalScale(width/(2*extent.x),height/(2*extent.y),depth/(2*extent.z));
  fitted.setLocalPosition(0,baseY,0);
  return fitted;
}
