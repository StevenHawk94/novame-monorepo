import {router} from 'expo-router';
import {Linking, Platform} from 'react-native';
import {appAlert, type AppAlertButton} from '@/components/ui/app-dialog';
import type {RecoveryResult} from '@/lib/iap';
import {sessionEpoch,sessionUserId} from '@/lib/session-lifecycle';

// Called by both onboarding and the modal. Never initiate a purchase from a
// recovery action. A review is a request, not authorization to move Plus.
export function showRecoveryIssue(result:RecoveryResult,recheck:()=>void){
 const user=sessionUserId(), epoch=sessionEpoch();
 const current=()=>!!user&&sessionUserId()===user&&sessionEpoch()===epoch;
 const close:AppAlertButton={text:'Close',style:'cancel'};
 const help:AppAlertButton={text:'Get help',onPress:()=>{
  if(current())router.push('/(main)/(modals)/support');
 }};
 const again:AppAlertButton={text:'Check status',onPress:()=>{if(current())recheck();}};
 const login:AppAlertButton={text:'Recover original account',onPress:()=>appAlert(
   'Switch Burrow accounts?',
   'Use the sign-in method from your original account. Your data won’t be merged. Save any unsynced changes and connect this account first so you can return to it.',
   [close,{text:'Continue',onPress:()=>{if(current())router.push('/(auth)/sign-in');}}])};
 const conflict=result.ownershipConflict;
 const submit=conflict?.requestReview;
 let submitting=false;
 const inspect:AppAlertButton={text:'Review options',onPress:async()=>{
  if(!conflict?.diagnose||!current())return;
  let dismissed=false;
  appAlert('Checking your purchase…','No changes will be made.',[{...close,onPress:()=>{dismissed=true;}}],{dismissOnBackdrop:false});
  const details=await conflict.diagnose().catch(()=>null);
  if(!current()||dismissed)return;
  if(!details){appAlert('Check not completed','Try Restore Purchases again or contact support.',[again,help,close]);return;}
  if(details.same){appAlert('Check your current plan','This purchase is linked to your account.',[again,close]);return;}
  const actions:AppAlertButton[]=[];
  if(details.login&&!details.domain)actions.push(login);
  if(details.guest)actions.push({text:'Connect account',onPress:()=>{if(current())router.push('/(main)/(modals)/connect-account');}});
  if(!details.own&&!details.guest)actions.push(request);
  if(details.own)actions.push(manage);
  actions.push(help,close);
  const destination=details.destination?'Burrow '+details.destination:'this Burrow account';
  appAlert('Your subscription options','This store plan is active through '+new Date(details.periodEnd).toLocaleDateString()+'.\n\n'+
    (details.own?'You already have a plan on '+destination+'. Check for overlapping renewals before contacting support.':
     details.guest?'Connect this guest account to a sign-in method before requesting a review. Then use Restore Purchases again.':
     'You can request a review for '+destination+'. Only Plus access can be transferred.'),actions,{fitButtonLabels:true});
 }};
 const url=Platform.OS==='ios'?'https://apps.apple.com/account/subscriptions':'https://play.google.com/store/account/subscriptions';
 const manage:AppAlertButton={text:'Manage plan',onPress:()=>{void Linking.openURL(url).catch(()=>help.onPress?.());}};
 const request:AppAlertButton={text:'Request review',onPress:()=>{
  if(!submit||!current())return;
  appAlert('Request a subscription review?',
   'We’ll verify your store purchase. If you later transfer Plus here, the original account and anyone sharing this plan lose its benefits. Photos, coins and other data stay where they are.',
   [close,{text:'Request review',onPress:async()=>{
    if(!current()||submitting)return;
    submitting=true;
    appAlert('Sending request…','You can check the status with Restore Purchases.',[close]);
    try{
     const ticket=await submit();
     if(current())appAlert('Review requested','Keep this case ID for support.\n\n'+ticket.id,[close,help]);
    }catch{
     if(current())appAlert('Request not confirmed','Check the status before requesting another review.',[close,again,help]);
    }finally{submitting=false;}
   }}],{fitButtonLabels:true});
 }};
 if(result.review){
  const blocked=result.review.state==='blocked';
  appAlert(blocked?'Further verification needed':'Your review is in progress',
   'You don’t need to pay again. Your case ID is\n\n'+result.review.id,[again,help,close]);return;
 }
 if(result.pending){
  appAlert('Payment Pending','Your purchase is still being checked. Please don’t pay again.',[again,help,close]);return;
 }
 if(conflict||result.domainConflict){
  const domain=conflict?.domain||result.domainConflict;
  const actions:AppAlertButton[]=[];
  if(conflict?.diagnose)actions.push(inspect);
  actions.push(help,close);
  appAlert(domain?'This account needs a review':'We found a subscription',
   domain?'Purchases from a test account and the live store can’t be combined automatically. Contact support before buying again.':
   'This purchase couldn’t be matched to your current Burrow account. You don’t need to pay again. Check your options or contact support.',
   actions,{fitButtonLabels:true});return;
 }
 if(result.shared){
  appAlert('You have Plus through your partner.','Your shared access is active. You can still check your own store purchases.',[close,again]);return;
 }
 if(result.error){
  appAlert('Restore Not Finished',result.error,[again,help,close]);return;
 }
 if(result.expired){
  appAlert('No active subscription','This purchase no longer provides Plus.',[close,manage]);return;
 }
 appAlert('Nothing to Restore','Check that you’re using the store account you purchased with.',[again,help,close]);
}
