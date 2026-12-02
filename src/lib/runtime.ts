/** True when code is running in a Netlify build, function, or local Netlify Dev. */
export function isNetlifyRuntime(): boolean {
  return (
    process.env.NETLIFY === "true" ||
    process.env.NETLIFY_DEV === "true" ||
    Boolean(process.env.SITE_ID) ||
    Boolean(process.env.NETLIFY_BLOBS_CONTEXT)
  );
}
