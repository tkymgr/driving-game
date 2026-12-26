export const CAR_OPTIONS=[
  {id:'family-van',label:'おうちのくるま'},
  {id:'sienta',label:'ばぁばのくるま'},
  {id:'revuelto',label:'ぼくのくるま'},
] as const;
export type CarId=typeof CAR_OPTIONS[number]['id'];
const storageKey='driving-game-car';

export function loadCar():CarId{
  try{
    const saved=localStorage.getItem(storageKey);
    return CAR_OPTIONS.find(car=>car.id===saved)?.id??CAR_OPTIONS[0].id;
  }catch{return CAR_OPTIONS[0].id;}
}

export function saveCar(id:CarId){
  try{localStorage.setItem(storageKey,id);}catch{/* 保存できない場合も今回の選択は有効 */}
}
