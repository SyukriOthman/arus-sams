// Pure rules for a disposal request. Port of handleConfirmDisposalAction (mode "request") in
// PWA features/assets/AssetMasterList.jsx. No app imports here, so `npm test` can run it in Node.

/** Storage bucket shared with the web app. */
export const DISPOSAL_BUCKET = 'disposal-evidence';
/** File size limit set on that bucket (512 KB). */
export const MAX_EVIDENCE_BYTES = 524288;

/** Returns the error to show, or null when the request can be sent. */
export function validateDisposalRequest(remarks: string, hasPhoto: boolean): string | null {
  if (!remarks.trim()) return 'Justification comment is required for disposal.';
  if (!hasPhoto) return 'An evidence photo is required to justify the disposal request.';
  return null;
}

/** Fields saved on the asset. The Ministry approves or rejects on the web dashboard. */
export function buildDisposalRequest(params: { userId: string | null; remarks: string; evidenceUrl: string; now: Date }) {
  return {
    status: 'Disposal Requested',
    disposal_requested_by: params.userId,
    disposal_requested_at: params.now.toISOString(),
    disposal_approved_by: null,
    disposal_approved_at: null,
    disposal_remarks: params.remarks.trim(),
    disposal_evidence_url: params.evidenceUrl,
  };
}

/** {school_id}/{asset_id}-{timestamp}.jpg, as on the web. Slashes in the asset ID would create extra folders. */
export function disposalEvidencePath(schoolId: string, assetId: string, now: Date): string {
  return `${schoolId}/${assetId.replace(/\//g, '-')}-${now.getTime()}.jpg`;
}
