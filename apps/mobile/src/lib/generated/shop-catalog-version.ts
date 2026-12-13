// Generated; capabilities alone must not eagerly register/decode Shop artwork.
export const BUNDLED_SHOP_RELEASE="2aab068f94942d240130ebee9a12f2414d9c4cc5d1bffa56b656bcf58c2e08d1";
const METRO_SHOP_RELEASE="2aab068f94942d240130ebee9a12f2414d9c4cc5d1bffa56b656bcf58c2e08d1";
export const SHOP_REQUEST_RELEASE=typeof __DEV__!=='undefined'&&__DEV__&&process.env.EXPO_PUBLIC_BURROW_SHOP_USE_CANDIDATE!=='1'
  ? METRO_SHOP_RELEASE : BUNDLED_SHOP_RELEASE;
