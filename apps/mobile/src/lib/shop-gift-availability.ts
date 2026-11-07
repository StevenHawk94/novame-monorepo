import type {MajorUpdateBootstrap} from './app-major-update-api';
/** Display guard only. The immutable server checkout remains authoritative. */
export function shopGiftAvailability(data:MajorUpdateBootstrap,itemId:string):'available'|'owned'|'pending'{
 const partner=data.partner?.id;if(!partner)return 'available';
 if(data.inventory.some(row=>row.owner_id===partner&&row.item_id===itemId))return 'owned';
 if(data.partnerGiftItemIds?.includes(itemId)||data.pendingGiftItemIds?.includes(itemId))return 'pending';
 return 'available';
}
export function shopGiftButtonLabel(status:ReturnType<typeof shopGiftAvailability>){
 return status==='owned'?'Gift My Partner (Already Owned)':status==='pending'?'Gift My Partner (Already Sent)':'Gift My Partner';
}
