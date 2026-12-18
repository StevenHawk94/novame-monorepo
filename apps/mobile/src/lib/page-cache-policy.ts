// Static route names only. Controllers own data and permissions. Replaying a
// mounted React tree, intent, navigation parameter or server grant is unsafe.
type Policy='retained'|'personal'|'verified'|'transaction'|'task'|'redirect'|'room';
export const pagePolicies:Record<string,Policy>=Object.create(null);
function group(prefix:string,policy:Policy,names:string) {
  for(const name of names.split(' ')){
    pagePolicies[prefix+name]=policy;
  }
}
const main='(main)/', modal=main+'(modals)/', tabs=main+'(tabs)/';
group('','task','index auth-callback pairing-notification-settings (onboarding)/index (auth)/sign-in (auth)/signing-in');
group(tabs,'retained','index burrow collection friends quests shop');
group(tabs,'redirect','bags court love status');
group(modal,'task','account-management connect-account notification-settings support');
group(modal,'personal','me');
group(modal,'transaction','order-detail order-history partner-reflect-paywall product-detail reflection-plus-paywall shipping-form subscription-paywall');
group(modal,'redirect','payment-stub scene-select skin-select');
group(main,'room','burrow-detail');
group(main,'personal','menu music-player gift-library toy-collection');
group(main,'transaction','coin-shop insufficient-coins jar-shop shop-detail toy-shop');
group(main,'verified','affection-detail date-ideas date-list doodle-history doodle-room frame-photo-history gallery game-room gift-preview journal-history love-note-detail love-note-history moment-detail plushie-touch press-pass room-interaction surprise-room surprise-window tame-enemy');
group(main,'task','moods pair-partner pairing-notification-settings partner-connected reflect reflect-guided reflect-typing');
group(main,'redirect','ai-consent companion-sheet friend-add friend-detail friend-profile friend-reflect-detail friends-list guess guesses item-sheet my-logs new-lens quest-custom quest-pick quest-write-own quiet-wins reflect-detail shared-memory-create their-patterns thump true-north visit-master');
export const roomPolicies={
  burrow:'retained',shop:'retained',moments:'retained',collection:'retained',
  adventure:'personal',affection:'verified',decorate:'personal',partner_room:'verified',
  our_room:'redirect',friends_room:'verified',game_room:'verified',memories_room:'verified',carrot_shop:'redirect',
} satisfies Record<string,Policy>;
export function pageLabel(segments:readonly string[],section?:unknown){
  const raw=segments.join('/')||'index';
  const path=pagePolicies[raw]?raw:raw+'/index';
  if(pagePolicies[path]==='room' && section!==undefined)
    return typeof section==='string'&&Object.hasOwn(roomPolicies,section)?'room/'+section:'other';
  return pagePolicies[path]?path:'other';
}
