/** Everything about the business that isn't in the product. Set in .env (see .env.example). */
const env = import.meta.env;

export const site = {
  loginUrl: env.VITE_APP_URL || "http://localhost:5173",
  email: env.VITE_CONTACT_EMAIL || null,
  phone: env.VITE_CONTACT_PHONE || null,
  whatsapp: env.VITE_CONTACT_WHATSAPP?.replace(/\D/g, "") || null,
  address: env.VITE_CONTACT_ADDRESS || null,
  social: [
    { name: "LinkedIn", url: env.VITE_SOCIAL_LINKEDIN },
    { name: "Instagram", url: env.VITE_SOCIAL_INSTAGRAM },
    { name: "Facebook", url: env.VITE_SOCIAL_FACEBOOK },
    { name: "YouTube", url: env.VITE_SOCIAL_YOUTUBE },
  ].filter((s): s is { name: string; url: string } => !!s.url),
};
