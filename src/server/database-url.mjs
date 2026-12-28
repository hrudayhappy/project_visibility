const GAP = /\[YOUR-[A-Z-]*PASSWORD\]/;

/**
 * The address of the database, with the password put in. Supabase shows the address with a gap for the password,
 * so the two can be given apart and the password needs no special treatment for characters such as @.
 * @param {string | undefined} address
 * @param {string | undefined} password
 * @returns {string | undefined} nothing while the password is still missing
 */
export function databaseUrl(address, password) {
  if (!address?.trim()) return undefined;
  if (!password?.trim()) return GAP.test(address) ? undefined : address.trim();
  const url = new URL(address.trim().replace(GAP, 'x'));
  // Written out in full, because assigning url.password leaves a few characters unescaped.
  return `${url.protocol}//${url.username}:${encodeURIComponent(password.trim())}@${url.host}${url.pathname}${url.search}`;
}
