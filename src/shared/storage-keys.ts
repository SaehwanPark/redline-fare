export const productId = 'drive-lets-drive';
export const previousId = 'redline-fare';
export const firstId = 'philly-fare';
export const storageIds = [productId, previousId, firstId] as const;

export function storageKeys(key: string) {
  if (!key.startsWith(productId + ':')) return [key];
  const tail = key.slice(productId.length);
  return [key, previousId + tail, firstId + tail];
}

// Record stamps and replay bytes have a wire identity independent of the
// browser path. Never change the course, physics, setup or input suffix.
export function recordBinding(key: string) {
  if (key.startsWith(productId + ':')) return previousId + key.slice(productId.length);
  if (key.startsWith(firstId + ':')) return previousId + key.slice(firstId.length);
  return key;
}
