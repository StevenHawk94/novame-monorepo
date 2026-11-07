import type {ReactNode} from 'react';
/** Ordinary Android cards now own their reversible gesture through the native
 * screenLayout. Retained tabs keep their existing compositor. */
export function AndroidPageBackBoundary({children}:{children:ReactNode}){return <>{children}</>;}
