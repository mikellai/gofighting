export const stages=['黃昏港口','雪月天守閣','櫻潮海上鳥居','熔火鍛冶場','花火河町','翠竹飛瀑'].map((name,i)=>{
 const id=i?'arena'+i:'harbor'
 return {id,name,file:'maps/'+id+'.webp',width:1672,height:941}
})
export function createRotation(random=Math.random){
 let bag=[],last=null,match=null
 return {
  start(key){
   if(key==null)throw Error('Pass a match ID')
   if(match===key)return last
   if(!bag.length){
    bag=stages.slice()
    for(let i=bag.length-1;i>0;i--){
     let j=Math.floor(random()*(i+1))
     ;[bag[i],bag[j]]=[bag[j],bag[i]]
    }
    if(bag.at(-1)===last){
     let j=Math.floor(random()*(bag.length-1)),i=bag.length-1
     ;[bag[i],bag[j]]=[bag[j],bag[i]]
    }
   }
   match=key;last=bag.pop();return last
  },
  current(){return last}
 }
}
