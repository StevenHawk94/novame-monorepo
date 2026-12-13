import {createContext} from 'react';
export const galleryThemes={
 ruby:{control:'#6a2538',hover:'#9c3448',floor:['#ba7846','#cb8d52','#ac673e'],seam:'#a9633b',boards:8,stagger:.5,name:'Ruby',wall:'#781332',shade:'#711130',light:'#811436',panel:'#68132e',metal:'#ffcb69',frame:'#aa602c',edge:'#7e431e',special:'#a12846',plaque:'#f6c777',occasionPlaque:'#e89c4c',ink:'#502332'},
 forest:{control:'#385642',hover:'#527457',floor:['#b4875e','#a77d56','#9b7049'],seam:'#966f48',boards:6,stagger:.5,name:'Forest',wall:'#3c5943',shade:'#263e33',light:'#527057',panel:'#294234',metal:'#e0c28b',frame:'#89623b',edge:'#482f22',special:'#736139',plaque:'#e3caa0',occasionPlaque:'#a8be80',ink:'#30271e'},
 midnight:{control:'#353659',hover:'#55527e',floor:['#aaa2bb','#655f82'],seam:'#4f4b68',boards:10,stagger:0,name:'Midnight',wall:'#2c2d50',shade:'#202241',light:'#323456',panel:'#242441',metal:'#c9b9ee',frame:'#626181',edge:'#29263e',special:'#5d477a',plaque:'#e0d8ef',occasionPlaque:'#b3a1df',ink:'#24243b'},
 peach:{control:'#854a4c',hover:'#a65d56',floor:['#dfa489','#efbea6'],seam:'#b77c70',boards:10,stagger:0,name:'Peach',wall:'#a25d59',shade:'#aa625c',light:'#b26a62',panel:'#67393e',metal:'#ffe0ad',frame:'#efd9bd',edge:'#874c49',special:'#f1b99c',plaque:'#f8e0c6',occasionPlaque:'#f3a78a',ink:'#572c36'},
 coast:{control:'#356265',hover:'#487b7d',floor:['#dfcdb4','#d5c1a6','#dcc8ac'],seam:'#ad957a',boards:4,stagger:1/3,name:'Coast',wall:'#477d80',shade:'#44777c',light:'#669799',panel:'#254d4f',metal:'#d8ead8',frame:'#a2c0bf',edge:'#316568',special:'#447b81',plaque:'#e1ead2',occasionPlaque:'#8fc9be',ink:'#233e43'}
};
export type GalleryTheme=keyof typeof galleryThemes;
export const GalleryThemeContext=createContext(galleryThemes.ruby);
