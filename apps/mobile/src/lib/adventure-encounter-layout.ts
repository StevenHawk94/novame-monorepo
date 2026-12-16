import friendBounds from './adventure-friend-bounds.json';
import bodyAnchors from './adventure-friend-body-anchors.json';
import {friendPanelBudget} from './friend-text-layout';

export type FriendBounds = readonly [number, number, number, number];
export type FriendGeometry = readonly [FriendBounds, FriendBounds];
const FALLBACK_GEOMETRY: FriendGeometry = [[0, 0, 768, 768], [0, 0, 768, 768]];
export const FRIEND_MIN_GAP = 10;

const catalogue=Object.entries(friendBounds) as unknown as [keyof typeof bodyAnchors,FriendGeometry][];
const same=(a:FriendGeometry,b:FriendGeometry)=>a.every((pose,i)=>pose.every((v,j)=>v===b[i][j]));
// One width limit for the entire cast, including off-centre hands and tails.
const widestHalf=Math.max(...catalogue.flatMap(([name,poses])=>poses.map((b,i)=>
  Math.max(bodyAnchors[name][i]-b[0],b[2]-bodyAnchors[name][i])/(b[3]-b[1]))));

/** Guest Room's 1080 × 2400 artwork is top-centred with cover. The feet
 * sit just below the rug centre unless the reading panel needs more space. */
export function guestRoomStage(width:number,height:number,insets:{top:number;bottom:number}) {
  const top=insets.top+42,bottom=insets.bottom+16;
  const screenHeight=height+top+bottom;
  const paintedWidth=Math.max(width,screenHeight*1080/2400);
  const tall=Math.min(1,Math.max(0,(screenHeight/width-1.8)/.38));
  return {
    panelInset:Math.round(width*(.04-.015*tall)),
    panelBottom:Math.max(0,screenHeight*(.036+.03*tall)-bottom),
    preferredHeight:width*(.61+.025*tall),
    rugBaseline:paintedWidth*1.14-top,
  };
}

/** Equal alpha-visible height, equal baseline, centred on each character's
 * agreed anchor (midway between dress and left foot for Miss Fox, torso for others). Independent pose scales preserve aspect ratio. */
export function adventureEncounterLayout(width: number, height: number, geometry = FALLBACK_GEOMETRY, answered = false,
  stage:'dialogue'|ReturnType<typeof guestRoomStage>='dialogue', measuredPanelHeight?:number) {
  const budget=friendPanelBudget(height),panelHeight = measuredPanelHeight??budget.base;
  // Use spare room below the card without changing its text budget.
  const room=stage==='dialogue'?null:stage;
  const panelBottom=room?.panelBottom??Math.max(0,Math.min(36,(height-500)*.3,36-(height-620)*.28,
    height-panelHeight-92-FRIEND_MIN_GAP-height*.31));
  const panelTop = height - panelHeight - panelBottom;
  // The entire conversation is measured up front. Keep the feet on the
  // same baseline even when the artwork has different transparent margins.
  const headingBottom = room ? 20 : 92;
  const available=panelTop-headingBottom;
  const maxFeet=Math.min(panelTop-FRIEND_MIN_GAP,room?.rugBaseline??Infinity);

  const bounds = geometry[answered ? 1 : 0],name=catalogue.find(([,g])=>same(g,geometry))?.[0];
  const bodyCenter=name?bodyAnchors[name][answered?1:0]:(bounds[0]+bounds[2])/2;
  const visibleHeight=Math.max(1,Math.min((width/2-8)/widestHalf,
    width*.54, room ? 300 : height*.31, maxFeet-headingBottom));
  const gap=Math.max(FRIEND_MIN_GAP,Math.min(58,10+(height-620)*.6,available-visibleHeight));
  const baseline=room?maxFeet:panelTop-gap;
  const scale=visibleHeight/(bounds[3]-bounds[1]);
  return {
    panelHeight, panelTop, panelBottom, headingBottom,
    image: {
      left: width/2-bodyCenter*scale,
      top: baseline - bounds[3] * scale,
      width: 768 * scale, height: 768 * scale,
    },
    visibleTop: baseline - visibleHeight,
    visibleBottom: baseline,
    visibleHeight,bodyCenterX:width/2,
  };
}
