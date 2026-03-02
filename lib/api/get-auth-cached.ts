import { getPartnerAuthContext, type PartnerAuthContext } from "./auth"

/**
 * @deprecated getPartnerAuthContext is now internally cached via React cache().
 * Use getPartnerAuthContext() directly — it deduplicates within a single request.
 * This re-export is kept for backwards compatibility.
 */
export const getPartnerAuthCached = getPartnerAuthContext as () => Promise<PartnerAuthContext | null>
