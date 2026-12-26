import * as pc from 'playcanvas';

export function createCarShowcase(app:pc.Application,model:pc.Entity,backgroundCamera:pc.CameraComponent,sun:pc.LightComponent){
  const tintLayer=new pc.Layer({name:'展示背景の色合い'});
  const displayLayer=new pc.Layer({name:'展示車両'});
  app.scene.layers.push(tintLayer);
  app.scene.layers.push(displayLayer);
  backgroundCamera.layers=[...backgroundCamera.layers,tintLayer.id];
  sun.layers=[...sun.layers,displayLayer.id];

  const tintMaterial=new pc.StandardMaterial();
  tintMaterial.useLighting=false;
  tintMaterial.emissive.fromString('#dbeadd');
  tintMaterial.diffuse.set(0,0,0);
  tintMaterial.opacity=.68;
  tintMaterial.blendType=pc.BLEND_NORMAL;
  tintMaterial.depthTest=false;
  tintMaterial.depthWrite=false;
  tintMaterial.update();
  const tint=new pc.Entity('展示背景の色合い');
  tint.addComponent('render',{type:'plane',material:tintMaterial,layers:[tintLayer.id],castShadows:false});
  const tintDistance=3;
  tint.setLocalPosition(0,0,-tintDistance);
  tint.setLocalEulerAngles(90,0,0);
  backgroundCamera.entity.addChild(tint);

  // Keep the display model outside the town and independent of the rigid body.
  const stageX=160;
  const stage=new pc.Entity('くるまの展示');
  stage.setPosition(stageX,0,0);
  app.root.addChild(stage);
  model.setLocalScale(4.8,4.8,4.8);
  model.setLocalPosition(0,.16,0);
  stage.addChild(model);
  for(const render of model.findComponents('render')){
    render.layers=[displayLayer.id];
    render.castShadows=true;
  }

  const platformMaterial=new pc.StandardMaterial();
  platformMaterial.diffuse.fromString('#a4c1a9');
  platformMaterial.update();
  const platform=new pc.Entity('展示台');
  platform.addComponent('render',{type:'cylinder',material:platformMaterial,layers:[displayLayer.id],castShadows:false});
  platform.setLocalScale(5.8,.32,5.8);
  stage.addChild(platform);

  const camera=new pc.Entity('展示カメラ');
  camera.addComponent('camera',{fov:34,nearClip:.1,farClip:28,priority:1,layers:[displayLayer.id],clearColorBuffer:false});
  stage.addChild(camera);
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let angle=20;
  model.setLocalEulerAngles(0,angle,0);

  return {
    setActive(active:boolean){stage.enabled=active;tint.enabled=active;},
    resize(width:number,height:number,previewHeight:number){
      const tintHeight=2.1*tintDistance*Math.tan(backgroundCamera.fov*Math.PI/360);
      tint.setLocalScale(tintHeight*width/height,1,tintHeight);
      if(!previewHeight)return;
      const fraction=Math.min(1,previewHeight/height);
      camera.camera!.rect=new pc.Vec4(0,1-fraction,1,fraction);
      const distance=Math.max(1,1.25*previewHeight/width);
      camera.setLocalPosition(5.1*distance,.85+2.35*distance,5.8*distance);
      camera.lookAt(stageX,.85,0);
    },
    update(dt:number){
      if(reducedMotion.matches)return;
      angle=(angle+Math.min(dt,.05)*26)%360;
      model.setLocalEulerAngles(0,angle,0);
    },
    dispose(){platformMaterial.destroy();tintMaterial.destroy();},
  };
}
