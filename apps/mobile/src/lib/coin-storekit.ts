import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { PurchaseIOS } from 'expo-iap';

type CoinStoreKitResult = { state: 'purchased'; purchase: PurchaseIOS }
  | { state: 'cancelled' | 'pending' | 'busy' | 'unavailable' | 'unverified' };

type CoinStoreKit = {
  prepare(storefront: string): Promise<Record<string, string>>;
  purchase(sku: string, userId: string, storefront: string): Promise<CoinStoreKitResult>;
};

export const iosCoinStore = Platform.OS === 'ios'
  ? requireOptionalNativeModule<CoinStoreKit>('BurrowCoinStoreKit')
  : null;
