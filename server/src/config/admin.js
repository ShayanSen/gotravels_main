export const defaultAdminEmail = "brothers.sp1613@gmail.com";

export function getAdminEmail() {
  return (process.env.ADMIN_EMAIL || defaultAdminEmail).trim().toLowerCase();
}

export function isAdminEmail(email) {
  return Boolean(email) && email.trim().toLowerCase() === getAdminEmail();
}
