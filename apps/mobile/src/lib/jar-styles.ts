export const jarShapes = [
  {id:1, name:'Classic Oval', path:'M47 50 C43 65 28 64 20 83 C12 102 11 121 11 143 C11 177 22 213 39 230 Q42 234 49 234 H187 Q194 234 197 230 C214 213 225 177 225 143 C225 121 224 102 216 83 C208 64 193 65 189 50 Z'},
  {id:3, name:'Soft Square', path:'M47 50 C45 60 38 63 32 68 C22 76 18 85 18 100 V212 Q18 234 40 234 H196 Q218 234 218 212 V100 C218 85 214 76 204 68 C198 63 191 60 189 50 Z'},
  {id:7, name:'Hex Cut', path:'M47 50 L41 64 Q40 66 38 68 L10 98 Q8 100 8 103 V182 Q8 185 10 187 L46 232 Q48 234 51 234 H185 Q188 234 190 232 L226 187 Q228 185 228 182 V103 Q228 100 226 98 L198 68 Q196 66 195 64 L189 50 Z'},
  {id:10, name:'Pumpkin Jar', path:'M47 50 C45 74 2 82 2 132 C2 168 17 185 32 202 C43 215 38 234 62 234 H174 C198 234 193 215 204 202 C219 185 234 168 234 132 C234 82 191 74 189 50 Z'},
] as const;
export const jarLids = [
  'Gold Diamond','Fig Stripe','Berry Plaid','Cherry Blossom','Honey Stripe','Marigold Dots',
  'Plum Blossom','Cherry Gingham','Sage Sprig','Starry Night','Sweetheart',
] as const;
export type JarLook = {shape:number;lid:number};
export type JarInventory = JarLook & {shapes:number[];lids:number[];revision:number};
export const starterJar:JarInventory = {shape:1,lid:0,shapes:[1],lids:[0],revision:0};
export const jarPrice = (stock:JarInventory, look:JarLook) =>
  (stock.shapes.includes(look.shape)?0:100)+(stock.lids.includes(look.lid)?0:100);
