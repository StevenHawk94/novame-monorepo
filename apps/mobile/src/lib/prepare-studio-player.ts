import {Asset} from 'expo-asset';
import * as FS from 'expo-file-system/legacy';

let playerSource:Promise<string>|undefined;
export function prepareStudioPlayer(){
  if(!playerSource)playerSource=Asset.fromModule(require('../../assets/surprise-studio/player.html')).downloadAsync()
    .then(asset=>FS.readAsStringAsync(asset.localUri??asset.uri)).catch(error=>{playerSource=undefined;throw error;});
  return playerSource;
}
