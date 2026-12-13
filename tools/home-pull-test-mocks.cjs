// Scene tests isolate native gesture plumbing; its actual lifecycle is tested
// separately in test-home-pull-preview.cjs.
const guard=action=>action;
module.exports={
  '@/lib/burrow-ui-assets':{BURROW_QUEST_ICONS:{send_affection:'daily quests-affection.webp',write_adventure_record:'daily quests-adventure.webp'}},
  '@/lib/use-home-pull-preview':{useHomePullPreview:()=>({gesture:{},animatedStyle:{},guard})},
  'react-native-gesture-handler':{GestureDetector:'GestureDetector'},
  'react-native-reanimated':{__esModule:true,default:{View:'AnimatedView'}},
};
